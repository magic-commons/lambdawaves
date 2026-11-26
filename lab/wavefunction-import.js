/* wavefunction-import.js — .fchk (Gaussian / PySCF / Psi4 / ORCA / Q-Chem) and .mwfn (Multiwfn) importer (Lamb of Waves 1.1).
 * Pure, DOM-free.  Maps s, p, sp (−1), 6D Cartesian (2: XX,YY,ZZ,XY,XZ,YZ → xx,xy,xz,yy,yz,zz), and 5D pure spherical (−2:
 * d₀, d₊₁, d₋₁, d₊₂, d₋₂ → 6 Cartesian d AOs with exact unit S-norm) into lab/md.js's Cartesian basis, then certifies the C_K
 * orthonormality gate max|CᵀSC − I| < 5e-4 and electron count |Tr(DS) − N_e| < 5e-3 before any orbital reaches the GPU. */
import { ANGSTROM, CART, COMPONENT_ORDER, ELEMENT, etable, sha256Hex } from './md.js';
import { DENSITY_AO } from './library.js';

export class WavefunctionRefused extends Error {}
const refuse = (msg) => { throw new WavefunctionRefused(msg); };
const df = (n) => { let r = 1; for (let k = n; k > 0; k -= 2) r *= k; return r; };
const primNorm = (al, l, m, n) => (2 * al / Math.PI) ** 0.75 * Math.sqrt((4 * al) ** (l + m + n) / (df(2 * l - 1) * df(2 * m - 1) * df(2 * n - 1)));
const primOv = (a, b, l, m, n) => { const p = a + b, ax = (k) => df(2 * k - 1) / (2 * p) ** k * Math.sqrt(Math.PI / p); return ax(l) * ax(m) * ax(n); };
const LABEL = [['s'], ['x', 'y', 'z'], ['xx', 'xy', 'xz', 'yy', 'yz', 'zz']], SHL = ['s', 'p', 'd'];
const FCHK_6D = [0, 3, 5, 1, 2, 4], S32 = Math.sqrt(3) / 2, SUBD = '₀₁₂₃₄₅₆₇₈₉';
const numTok = (s) => Number(s.replace(/[dD]/g, 'E'));

function hillFormula(atoms, charge = 0) {
  const cnt = new Map(); for (const a of atoms) { const sym = ELEMENT[a.Z] || 'Z' + a.Z; cnt.set(sym, (cnt.get(sym) || 0) + 1); }
  const keys = [...cnt.keys()].sort((a, b) => (cnt.has('C') ? (a === 'C' ? -1 : b === 'C' ? 1 : a === 'H' ? -1 : b === 'H' ? 1 : a.localeCompare(b)) : a.localeCompare(b)));
  const sub = (n) => (n > 1 ? String(n).replace(/\d/g, (d) => SUBD[+d]) : '');
  const ch = charge ? (Math.abs(charge) > 1 ? String(Math.abs(charge)).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]) : '') + (charge > 0 ? '⁺' : '⁻') : '';
  return keys.map((k) => k + sub(cnt.get(k))).join('') + ch;
}

/** S and position-dipole matrices M[0..2] on `basis` (O(N_prim²), no 1/r nuclear potential loop) */
function overlapAndDipole(basis) {
  const { shells, n } = basis, S = new Float64Array(n * n), M = [new Float64Array(n * n), new Float64Array(n * n), new Float64Array(n * n)];
  for (const sa of shells) for (const sb of shells) {
    const A = sa.c, B = sb.c;
    for (let ip = 0; ip < sa.exps.length; ip++) for (let jp = 0; jp < sb.exps.length; jp++) {
      const a = sa.exps[ip], b = sb.exps[jp], pre = (Math.PI / (a + b)) ** 1.5;
      const ex = etable(sa.l, sb.l + 1, a, b, A[0], B[0]), ey = etable(sa.l, sb.l + 1, a, b, A[1], B[1]), ez = etable(sa.l, sb.l + 1, a, b, A[2], B[2]);
      for (const ba of sa.bfs) for (const bb of sb.bfs) {
        const la = ba.l, lb = bb.l, w = ba.d[ip] * bb.d[jp], k = ba.idx * n + bb.idx;
        const ov = (dx, dy, dz) => ex.E[ex.at(la[0], lb[0] + dx, 0)] * ey.E[ey.at(la[1], lb[1] + dy, 0)] * ez.E[ez.at(la[2], lb[2] + dz, 0)] * pre;
        const s0 = ov(0, 0, 0); S[k] += w * s0;
        M[0][k] += w * (B[0] * s0 + ov(1, 0, 0)); M[1][k] += w * (B[1] * s0 + ov(0, 1, 0)); M[2][k] += w * (B[2] * s0 + ov(0, 0, 1));
      }
    }
  }
  return { S, M };
}

/** Build md.js-compatible Cartesian basis + map file MO vectors (nMO × nFileAO) into row-major C (nAO × stride) */
function assembleBasis(atoms, rawShells, basisName) {
  const shells = [], bfs = [], order = [], mapOps = [], perAtom = new Map();
  let ao = 0, fileAo = 0;
  for (const rs of rawShells) {
    const t = rs.type, at = rs.atom;
    if (at < 0 || at >= atoms.length) refuse(`wavefunction shell references invalid atom index ${at + 1}`);
    if (Math.abs(t) > 2) refuse(`f/g shells (shell type ${t}, |l| = ${Math.abs(t)}) are beyond λWAVES's Cartesian l ≤ 2 basis engine`);
    const pushShell = (l, coefs) => {
      const seen = (perAtom.get(`${at}:${l}`) ?? 0) + 1; perAtom.set(`${at}:${l}`, seen);
      const atom = atoms[at], c = [atom.x, atom.y, atom.z], sbfs = [], scales = [];
      for (let ci = 0; ci < CART[l].length; ci++) {
        const [lx, ly, lz] = CART[l][ci], d = rs.exps.map((al, i) => coefs[i] * primNorm(al, lx, ly, lz));
        let ss = 0; for (let i = 0; i < d.length; i++) for (let j = 0; j < d.length; j++) ss += d[i] * d[j] * primOv(rs.exps[i], rs.exps[j], lx, ly, lz);
        if (!(ss > 0)) refuse('shell contraction has zero self-overlap');
        const scale = Math.sqrt(ss), dn = d.map((v) => v / scale); scales.push(scale);
        const bf = { idx: ao, atom: at, Z: atom.Z, c, l: [lx, ly, lz], shell: l, exps: rs.exps, d: dn };
        sbfs.push(bf); bfs.push(bf); order.push(`${at} ${ELEMENT[atom.Z] ?? 'Z' + atom.Z} ${seen + l}${SHL[l]}${l ? LABEL[l][ci] : ''}`); ao++;
      }
      shells.push({ atom: at, Z: atom.Z, c, l, exps: rs.exps, bfs: sbfs });
      return scales[0];
    };
    if (t === 0) { const ao0 = ao, sc = pushShell(0, rs.coefs); mapOps.push({ t, fileAo, ao0, sc }); fileAo += 1; }
    else if (t === 1) { const ao0 = ao, sc = pushShell(1, rs.coefs); mapOps.push({ t, fileAo, ao0, sc }); fileAo += 3; }
    else if (t === -1) {
      if (!rs.pCoefs) refuse('sp shell (type −1) requires P(S=P) contraction coefficients');
      const ao0 = ao, scS = pushShell(0, rs.coefs), scP = pushShell(1, rs.pCoefs);
      mapOps.push({ t, fileAo, ao0, scS, scP }); fileAo += 4;
    } else if (t === 2) { const ao0 = ao, sc = pushShell(2, rs.coefs); mapOps.push({ t, fileAo, ao0, sc }); fileAo += 6; }
    else if (t === -2) { const ao0 = ao, sc = pushShell(2, rs.coefs); mapOps.push({ t, fileAo, ao0, sc }); fileAo += 5; }
  }
  const canon = [`imported ${basisName}`, `components ${COMPONENT_ORDER.join(' | ')}`,
    ...shells.map((s) => `A${s.atom} Z${s.Z} l${s.l} c[${s.c.join(',')}] e[${s.exps.join(' ')}] d[${s.bfs[0].d.join(' ')}]`)].join('\n');
  const basis = { n: ao, nbf: ao, shells, bfs, order, kind: 'cartesian', componentOrder: COMPONENT_ORDER,
    atoms: atoms.map((a) => ({ Z: a.Z, c: [a.x, a.y, a.z] })), cart: true, hash: sha256Hex(canon), record: { name: basisName, version: 'imported', revision: null } };
  const mapMOs = (fileVecs, nMO, useRawScale) => {
    const C = new Float64Array(ao * ao);
    for (let k = 0; k < nMO; k++) {
      const src = fileVecs.subarray(k * fileAo, (k + 1) * fileAo);
      for (const op of mapOps) {
        const s = useRawScale ? op.sc : 1, base = op.ao0, m = op.fileAo;
        if (op.t === 0) C[base * ao + k] = s * src[m];
        else if (op.t === 1) for (let j = 0; j < 3; j++) C[(base + j) * ao + k] = s * src[m + j];
        else if (op.t === -1) {
          C[base * ao + k] = (useRawScale ? op.scS : 1) * src[m];
          const sp = useRawScale ? op.scP : 1; for (let j = 0; j < 3; j++) C[(base + 1 + j) * ao + k] = sp * src[m + 1 + j];
        } else if (op.t === 2) for (let j = 0; j < 6; j++) C[(base + FCHK_6D[j]) * ao + k] = s * src[m + j];
        else if (op.t === -2) {
          const d0 = src[m], dp1 = src[m + 1], dm1 = src[m + 2], dp2 = src[m + 3], dm2 = src[m + 4];
          C[(base + 0) * ao + k] = s * (-0.5 * d0 + S32 * dp2);
          C[(base + 1) * ao + k] = s * dm2;
          C[(base + 2) * ao + k] = s * dp1;
          C[(base + 3) * ao + k] = s * (-0.5 * d0 - S32 * dp2);
          C[(base + 4) * ao + k] = s * dm1;
          C[(base + 5) * ao + k] = s * d0;
        }
      }
    }
    return C;
  };
  return { basis, fileAo, mapMOs };
}

function maxOrthoDefect(C, S, nAO, nMO) {
  const SC = new Float64Array(nAO * nMO);
  for (let i = 0; i < nAO; i++) for (let j = 0; j < nAO; j++) { const s = S[i * nAO + j]; if (s) for (let q = 0; q < nMO; q++) SC[i * nMO + q] += s * C[j * nAO + q]; }
  let worst = 0;
  for (let p = 0; p < nMO; p++) for (let q = p; q < nMO; q++) {
    let v = 0; for (let i = 0; i < nAO; i++) v += C[i * nAO + p] * SC[i * nMO + q];
    const d = Math.abs(v - (p === q ? 1 : 0)); if (d > worst) worst = d;
  }
  return worst;
}

function parseFchk(text) {
  const lines = text.split(/\r?\n/);
  if (lines.length < 4) refuse('empty or truncated .fchk file');
  const title = lines[0].trim(), hdr = lines[1].trim().split(/\s+/).filter(Boolean);
  const methodName = hdr[1] || 'SCF', basisName = hdr[2] || 'FCHK';
  const scalars = {}, arrays = {};
  for (let i = 2; i < lines.length; i++) {
    const ln = lines[i]; if (!ln.trim()) continue;
    const mArr = /^(.{1,43}?)\s+([IRC])\s+N=\s*(\d+)/.exec(ln);
    if (mArr) {
      const key = mArr[1].trim(), kind = mArr[2], N = +mArr[3];
      if (kind === 'C') { let got = 0; while (got < N && i + 1 < lines.length) got += Math.ceil(lines[++i].length / 12) || 1; continue; }
      const out = kind === 'I' ? new Int32Array(N) : new Float64Array(N);
      let pos = 0;
      while (pos < N && i + 1 < lines.length) {
        const toks = lines[++i].trim().split(/\s+/);
        for (const t of toks) if (t && pos < N) out[pos++] = kind === 'I' ? parseInt(t, 10) : numTok(t);
      }
      arrays[key] = out; continue;
    }
    const mSc = /^(.{1,43}?)\s+([IR])\s+(\S+)/.exec(ln);
    if (mSc) scalars[mSc[1].trim()] = mSc[2] === 'I' ? parseInt(mSc[3], 10) : numTok(mSc[3]);
  }
  const Zs = arrays['Atomic numbers'], coords = arrays['Current cartesian coordinates'], qNuc = arrays['Nuclear charges'];
  if (!Zs || !coords || coords.length !== 3 * Zs.length) refuse('.fchk missing Atomic numbers or Current cartesian coordinates');
  const atoms = Array.from(Zs, (Z, i) => {
    if (Z < 1 || Z > 36) refuse(`element Z = ${Z} is outside H–Kr`);
    if (qNuc && Math.abs(qNuc[i] - Z) > 1e-3) refuse(`effective core potentials (ECP on Z = ${Z}, q = ${qNuc[i]}) are not supported`);
    return { Z, x: coords[3 * i], y: coords[3 * i + 1], z: coords[3 * i + 2] };
  });
  const sTypes = arrays['Shell types'], nPrim = arrays['Number of primitives per shell'], sMap = arrays['Shell to atom map'];
  const exps = arrays['Primitive exponents'], coefs = arrays['Contraction coefficients'], pCoefs = arrays['P(S=P) Contraction coefficients'];
  if (!sTypes || !nPrim || !sMap || !exps || !coefs) refuse('.fchk missing Gaussian basis shell tables');
  const rawShells = []; let pOff = 0;
  for (let s = 0; s < sTypes.length; s++) {
    const k = nPrim[s];
    rawShells.push({ type: sTypes[s], atom: sMap[s] - 1, exps: Array.from(exps.subarray(pOff, pOff + k)),
      coefs: Array.from(coefs.subarray(pOff, pOff + k)), pCoefs: pCoefs ? Array.from(pCoefs.subarray(pOff, pOff + k)) : null });
    pOff += k;
  }
  const nBasis = scalars['Number of basis functions'], rawCa = arrays['Alpha MO coefficients'], rawEpsA = arrays['Alpha Orbital Energies'];
  if (!rawCa || !rawEpsA) refuse('.fchk missing Alpha MO coefficients or Alpha Orbital Energies');
  const nMO = scalars['Number of independent functions'] || rawEpsA.length;
  const nAlpha = scalars['Number of alpha electrons'] ?? 0, nBeta = scalars['Number of beta electrons'] ?? nAlpha;
  const charge = scalars.Charge ?? (atoms.reduce((s, a) => s + a.Z, 0) - (nAlpha + nBeta));
  const mult = scalars.Multiplicity ?? (Math.abs(nAlpha - nBeta) + 1), uhf = !!(arrays['Beta MO coefficients'] || nAlpha !== nBeta);
  const occA = new Float64Array(nMO), occB = uhf ? new Float64Array(nMO) : null;
  for (let k = 0; k < nMO; k++) { if (uhf) { occA[k] = k < nAlpha ? 1 : 0; occB[k] = k < nBeta ? 1 : 0; } else occA[k] = k < nAlpha ? 2 : 0; }
  return { format: 'FCHK', title, methodName, basisName, atoms, charge, mult, nElec: nAlpha + nBeta, nAlpha, nBeta, uhf,
    energy: scalars['Total Energy'] ?? scalars['SCF Energy'] ?? 0, rawShells, nBasis, nMO, epsMO: rawEpsA.subarray(0, nMO),
    rawCa, rawCb: uhf ? (arrays['Beta MO coefficients'] || rawCa) : null, occA, occB };
}

function parseMwfn(text) {
  const lines = text.split(/\r?\n/), sc = {};
  const readNums = (start, count, isInt = false) => {
    const out = isInt ? new Int32Array(count) : new Float64Array(count);
    let pos = 0, i = start;
    while (pos < count && i < lines.length) {
      const ln = lines[i++].trim(); if (!ln || ln.startsWith('#')) continue;
      for (const t of ln.split(/\s+/)) if (t && pos < count) out[pos++] = isInt ? parseInt(t, 10) : numTok(t);
    }
    return { out, next: i };
  };
  let atoms = null, sTypes = null, sMap = null, nPrim = null, exps = null, coefs = null, pCoefs = null;
  const orbs = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i].trim(); if (!ln || ln.startsWith('#')) continue;
    const kv = /^([A-Za-z_]+)\s*=\s*(.+)$/.exec(ln);
    if (kv && !ln.startsWith('$')) { sc[kv[1]] = kv[2].trim(); continue; }
    const tag = ln.toLowerCase();
    if (tag === '$centers') {
      const N = parseInt(sc.Ncenter, 10) || 0; atoms = [];
      const bohr = /bohr/i.test(sc.Unit_coord || '');
      while (atoms.length < N && i + 1 < lines.length) {
        const p = lines[++i].trim().split(/\s+/); if (p.length < 7) continue;
        const Z = parseInt(p[2], 10), q = numTok(p[3]), u = bohr ? 1 : ANGSTROM;
        if (Z < 1 || Z > 36) refuse(`element Z = ${Z} is outside H–Kr`);
        if (Math.abs(q - Z) > 1e-3) refuse(`effective core potentials (ECP on Z = ${Z}, q = ${q}) are not supported`);
        atoms.push({ Z, x: numTok(p[4]) * u, y: numTok(p[5]) * u, z: numTok(p[6]) * u });
      }
    } else if (tag === '$shell types') { const r = readNums(i + 1, +sc.Nshell, true); sTypes = r.out; i = r.next - 1; }
    else if (tag === '$shell centers') { const r = readNums(i + 1, +sc.Nshell, true); sMap = r.out; i = r.next - 1; }
    else if (tag === '$shell contraction degrees') { const r = readNums(i + 1, +sc.Nshell, true); nPrim = r.out; i = r.next - 1; }
    else if (tag === '$primitive exponents') { const r = readNums(i + 1, +sc.Nprims); exps = r.out; i = r.next - 1; }
    else if (tag === '$contraction coefficients') { const r = readNums(i + 1, +sc.Nprims); coefs = r.out; i = r.next - 1; }
    else if (tag === '$p(s=p) contraction coefficients') { const r = readNums(i + 1, +sc.Nprims); pCoefs = r.out; i = r.next - 1; }
    else if (tag === '$orbitals') {
      const nb = parseInt(sc.Nbasis, 10); if (!nb) refuse('.mwfn missing Nbasis before $Orbitals');
      let cur = {};
      while (i + 1 < lines.length) {
        const oln = lines[++i].trim(); if (!oln) continue;
        if (oln.startsWith('$') && !/^\$coe/i.test(oln)) { i--; break; }
        if (/^\$coe/i.test(oln)) {
          const inline = oln.replace(/^\$coe\s*=?\s*/i, '').trim();
          const r = inline ? (() => { lines[i] = inline; return readNums(i, nb); })() : readNums(i + 1, nb);
          cur.coe = r.out; orbs.push(cur); cur = {}; i = r.next - 1;
        } else { const m = /^([A-Za-z]+)\s*=\s*(.+)$/.exec(oln); if (m) cur[m[1].toLowerCase()] = m[2].trim(); }
      }
    }
  }
  if (!atoms || !sTypes || !sMap || !nPrim || !exps || !coefs || !orbs.length) refuse('.mwfn missing centers, shells, or $Orbitals');
  const rawShells = []; let pOff = 0;
  for (let s = 0; s < sTypes.length; s++) {
    const k = nPrim[s];
    rawShells.push({ type: sTypes[s], atom: sMap[s] - 1, exps: Array.from(exps.subarray(pOff, pOff + k)),
      coefs: Array.from(coefs.subarray(pOff, pOff + k)), pCoefs: pCoefs ? Array.from(pCoefs.subarray(pOff, pOff + k)) : null });
    pOff += k;
  }
  const wfnType = parseInt(sc.Wfntype ?? '0', 10), nb = parseInt(sc.Nbasis, 10);
  const isBeta = (o) => /^(2|beta)$/i.test(o.spin || '');
  const aOrbs = orbs.filter((o) => !isBeta(o)), bOrbs = orbs.filter(isBeta);
  const uhf = wfnType === 1 || wfnType === 2 || wfnType === 4 || bOrbs.length > 0;
  const nMO = aOrbs.length, epsMO = Float64Array.from(aOrbs, (o) => numTok(o.ene || '0'));
  const rawCa = new Float64Array(nMO * nb); aOrbs.forEach((o, k) => rawCa.set(o.coe, k * nb));
  const occA = Float64Array.from(aOrbs, (o) => numTok(o.occ ?? '0'));
  let rawCb = null, occB = null;
  if (uhf) {
    const bList = bOrbs.length ? bOrbs : aOrbs;
    rawCb = new Float64Array(bList.length * nb); bList.forEach((o, k) => rawCb.set(o.coe, k * nb));
    occB = bOrbs.length ? Float64Array.from(bOrbs, (o) => numTok(o.occ ?? '0')) : Float64Array.from(aOrbs, (o) => Math.max(0, numTok(o.occ ?? '0') - 1));
    if (!bOrbs.length) for (let k = 0; k < occA.length; k++) occA[k] = Math.min(1, occA[k]);
  }
  const sumA = occA.reduce((s, v) => s + v, 0), sumB = occB ? occB.reduce((s, v) => s + v, 0) : 0;
  const nAlpha = Number.isFinite(+sc.Naelec) ? +sc.Naelec : (uhf ? Math.round(sumA) : Math.round(sumA / 2));
  const nBeta = Number.isFinite(+sc.Nbelec) ? +sc.Nbelec : (uhf ? Math.round(sumB) : nAlpha);
  const nElec = uhf ? sumA + sumB : sumA, charge = Number.isFinite(+sc.Charge) ? parseInt(sc.Charge, 10) : Math.round(atoms.reduce((s, a) => s + a.Z, 0) - nElec);
  return { format: 'MWFN', title: sc.Title || 'Multiwfn', methodName: wfnType >= 3 ? 'NO' : uhf ? 'UHF' : 'RHF', basisName: sc.Basis || 'MWFN',
    atoms, charge, mult: Math.round(Math.abs(nAlpha - nBeta)) + 1, nElec, nAlpha, nBeta, uhf,
    energy: Number.isFinite(numTok(sc.E_tot || '')) ? numTok(sc.E_tot) : 0, rawShells, nBasis: nb, nMO, epsMO, rawCa, rawCb, occA, occB };
}

/** Parse and certify a .fchk or .mwfn text into λWAVES's internal basis + MO/density representation */
export function parseWavefunction(text, filename = 'imported.fchk') {
  if (typeof text !== 'string' || !text.trim()) refuse('wavefunction file is empty');
  const isMwfn = /\.mwfn$/i.test(filename) || /^\s*Wfntype\s*=/m.test(text) || /^\s*\$Centers\s*$/im.test(text);
  const P = isMwfn ? parseMwfn(text) : parseFchk(text);
  const stem = String(filename || 'imported').replace(/^.*[\\/]/, '').replace(/\.(fchk?|mwfn)$/i, '') || 'imported';
  const { basis, fileAo, mapMOs } = assembleBasis(P.atoms, P.rawShells, P.basisName);
  if (P.nBasis && P.nBasis !== fileAo) refuse(`shell basis count (${fileAo}) does not match declared Nbasis (${P.nBasis})`);
  const nAO = basis.n, nMO = P.nMO;
  if (nMO < 1 || nMO > nAO) refuse(`invalid orbital count nMO = ${nMO} for nAO = ${nAO}`);
  const { S, M } = overlapAndDipole(basis);
  /* Certify CᵀSC = I: standard .fchk/.mwfn uses primitive-normalised AOs (useRawScale = true); fallback checks unit-AO convention */
  let C = mapMOs(P.rawCa, nMO, true), useRaw = true, ortho = maxOrthoDefect(C, S, nAO, nMO);
  if (ortho >= 5e-4) {
    const C2 = mapMOs(P.rawCa, nMO, false), o2 = maxOrthoDefect(C2, S, nAO, nMO);
    if (o2 < ortho) { C = C2; ortho = o2; useRaw = false; }
  }
  if (ortho >= 5e-4) refuse(`orthonormality gate failed: max|CᵀSC − I| = ${ortho.toExponential(2)} ≥ 5.00e-4`);
  let Cb = null, nMOb = 0;
  if (P.uhf) {
    nMOb = P.occB.length; Cb = mapMOs(P.rawCb, nMOb, useRaw);
    const ob = maxOrthoDefect(Cb, S, nAO, nMOb);
    if (ob >= 5e-4) refuse(`β-spin orthonormality gate failed: max|CβᵀSCβ − I| = ${ob.toExponential(2)} ≥ 5.00e-4`);
  }
  const fractional = P.occA.some((w) => Math.min(Math.abs(w), Math.abs((P.uhf ? 1 : 2) - w)) > 1e-4);
  const buildD = (Cm, occ, count) => {
    const D = new Float64Array(nAO * nAO);
    for (let k = 0; k < count; k++) { const w = occ[k]; if (!w) continue;
      for (let i = 0; i < nAO; i++) { const wi = w * Cm[i * nAO + k]; if (wi) for (let j = 0; j < nAO; j++) D[i * nAO + j] += wi * Cm[j * nAO + k]; } }
    return D;
  };
  let D = null, Ds = null, trDS = 0, s2 = null;
  if (nAO <= DENSITY_AO || P.uhf || fractional) {
    if (P.uhf) {
      const Da = buildD(C, P.occA, nMO), Db = buildD(Cb, P.occB, nMOb);
      D = new Float64Array(nAO * nAO); Ds = new Float64Array(nAO * nAO);
      for (let i = 0; i < nAO * nAO; i++) { D[i] = Da[i] + Db[i]; Ds[i] = Da[i] - Db[i]; }
      const na = Math.min(P.nAlpha, nMO), nb = Math.min(P.nBeta, nMOb), Sz = 0.5 * (P.nAlpha - P.nBeta);
      let sab2 = 0;
      for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) {
        let s = 0; for (let i = 0; i < nAO; i++) for (let j = 0; j < nAO; j++) s += C[i * nAO + a] * S[i * nAO + j] * Cb[j * nAO + b];
        sab2 += s * s;
      }
      s2 = Math.max(0, Sz * (Sz + 1) + P.nBeta - sab2);
    } else D = buildD(C, P.occA, nMO);
    for (let i = 0; i < nAO * nAO; i++) trDS += D[i] * S[i];
  } else trDS = P.occA.reduce((s, v) => s + v, 0);
  const traceError = Math.abs(trDS - P.nElec);
  if (traceError >= 5e-3) refuse(`electron-count gate failed: |Tr(DS) − N_e| = ${traceError.toExponential(2)} (Tr(DS) = ${trDS.toFixed(6)}, N_e = ${P.nElec})`);
  let Enuc = 0;
  for (let i = 0; i < P.atoms.length; i++) for (let j = i + 1; j < P.atoms.length; j++) {
    const r = Math.hypot(P.atoms[i].x - P.atoms[j].x, P.atoms[i].y - P.atoms[j].y, P.atoms[i].z - P.atoms[j].z);
    if (r > 0) Enuc += P.atoms[i].Z * P.atoms[j].Z / r;
  }
  const dipole = [0, 1, 2].map((q) => {
    let mu = P.atoms.reduce((s, a) => s + a.Z * [a.x, a.y, a.z][q], 0);
    if (D) for (let i = 0; i < nAO * nAO; i++) mu -= D[i] * M[q][i];
    else for (let k = 0; k < nMO; k++) if (P.occA[k]) for (let i = 0; i < nAO; i++) for (let j = 0; j < nAO; j++) mu -= P.occA[k] * C[i * nAO + k] * M[q][i * nAO + j] * C[j * nAO + k];
    return mu;
  });
  if (nAO > DENSITY_AO) { D = null; Ds = null; }
  const nocc = P.uhf ? Math.max(1, P.nAlpha) : Math.max(1, P.occA.filter((w) => w >= 0.5).length || Math.round(P.nElec / 2));
  const epsFull = new Float64Array(nAO), topE = P.epsMO[nMO - 1] ?? 0;
  for (let k = 0; k < nAO; k++) epsFull[k] = k < nMO ? P.epsMO[k] : topE + 10 + k;
  const cols = nMO < nAO || !D ? Array.from({ length: nMO }, (_, k) => k) : null;
  return { format: P.format, name: stem, title: P.title, formula: hillFormula(P.atoms, P.charge), methodName: P.methodName, basisName: P.basisName,
    atoms: P.atoms, charge: P.charge, multiplicity: P.mult, uhf: P.uhf, nElectrons: Math.round(P.nElec), electrons: trDS, nocc, nBeta: P.nBeta, s2,
    energy: P.energy, Enuc, dipole, basis, S, C, D, Ds, eps: epsFull, epsMO: Float64Array.from(P.epsMO), nAO, nMO, cols,
    orthonormality: ortho, traceError, fractional };
}
