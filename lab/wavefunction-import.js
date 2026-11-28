/* wavefunction-import.js — a .fchk file (s, p, sp, 6D and 5D d shells) into md.js's Cartesian basis, refused unless max|CᵀSC − I| < 5e-4 and |Tr(DS) − N| < 5e-3. */
import { CART, COMPONENT_ORDER, ELEMENT, oneElectron, sha256Hex } from './md.js';
import { DENSITY_AO } from './library.js';
import { MOL_LIMITS } from './field.js';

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

/** Build md.js-compatible Cartesian basis + map file MO vectors (nMO × nFileAO) into row-major C (nAO × stride) */
function assembleBasis(atoms, rawShells, basisName) {
  const shells = [], bfs = [], order = [], mapOps = [], perAtom = new Map();
  let ao = 0, fileAo = 0;
  for (const rs of rawShells) {
    const t = rs.type, at = rs.atom;
    if (at < 0 || at >= atoms.length) refuse(`wavefunction shell references invalid atom index ${at + 1}`);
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
    const d = Math.abs(v - (p === q ? 1 : 0)); if (Number.isNaN(d)) return NaN; if (d > worst) worst = d;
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
      if (N > 6 * (lines.length - i)) refuse(`.fchk array ${key} declares more values than the file holds`);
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
    if (!(Z >= 1 && Z <= 36)) refuse(`element Z = ${Z} is outside H–Kr`);
    if (qNuc && !(Math.abs(qNuc[i] - Z) <= 1e-3)) refuse(`effective core potentials (ECP on Z = ${Z}, q = ${qNuc[i]}) are not supported`);
    return { Z, x: coords[3 * i], y: coords[3 * i + 1], z: coords[3 * i + 2] };
  });
  const sTypes = arrays['Shell types'], nPrim = arrays['Number of primitives per shell'], sMap = arrays['Shell to atom map'];
  const exps = arrays['Primitive exponents'], coefs = arrays['Contraction coefficients'], pCoefs = arrays['P(S=P) Contraction coefficients'];
  if (!sTypes || !nPrim || !sMap || !exps || !coefs) refuse('.fchk missing Gaussian basis shell tables');
  const rawShells = []; let pOff = 0;
  for (let s = 0; s < sTypes.length; s++) {
    const k = nPrim[s];
    if (!(k >= 1 && k <= MOL_LIMITS.prim)) refuse(`a shell of ${k} primitives is outside 1..${MOL_LIMITS.prim}`);
    if (pOff + k > exps.length || pOff + k > coefs.length) refuse('.fchk primitive tables are shorter than the shells declare');
    rawShells.push({ type: sTypes[s], atom: sMap[s] - 1, exps: Array.from(exps.subarray(pOff, pOff + k)),
      coefs: Array.from(coefs.subarray(pOff, pOff + k)), pCoefs: pCoefs ? Array.from(pCoefs.subarray(pOff, pOff + k)) : null });
    pOff += k;
  }
  const nBasis = scalars['Number of basis functions'], rawCa = arrays['Alpha MO coefficients'], rawEpsA = arrays['Alpha Orbital Energies'];
  if (!rawCa || !rawEpsA) refuse('.fchk missing Alpha MO coefficients or Alpha Orbital Energies');
  const nMO = scalars['Number of independent functions'] || rawEpsA.length;
  const nAlpha = scalars['Number of alpha electrons'] ?? 0, nBeta = scalars['Number of beta electrons'] ?? nAlpha;
  if (!(Number.isInteger(nAlpha) && Number.isInteger(nBeta) && nAlpha >= 0 && nBeta >= 0 && nAlpha + nBeta >= 1)) refuse(`electron counts ${nAlpha} α, ${nBeta} β are not whole and positive`);
  const charge = scalars.Charge ?? (atoms.reduce((s, a) => s + a.Z, 0) - (nAlpha + nBeta));
  const mult = scalars.Multiplicity ?? (Math.abs(nAlpha - nBeta) + 1), uhf = !!(arrays['Beta MO coefficients'] || nAlpha !== nBeta);
  const occA = new Float64Array(nMO), occB = uhf ? new Float64Array(nMO) : null;
  for (let k = 0; k < nMO; k++) { if (uhf) { occA[k] = k < nAlpha ? 1 : 0; occB[k] = k < nBeta ? 1 : 0; } else occA[k] = k < nAlpha ? 2 : 0; }
  return { format: 'FCHK', title, methodName, basisName, atoms, charge, mult, nElec: nAlpha + nBeta, nAlpha, nBeta, uhf,
    energy: scalars['Total Energy'] ?? scalars['SCF Energy'] ?? 0, rawShells, nBasis, nMO, epsMO: rawEpsA.subarray(0, nMO),
    rawCa, rawCb: uhf ? (arrays['Beta MO coefficients'] || rawCa) : null, occA, occB };
}

/** the shells, primitives, weights and AOs the field can draw (MOL_LIMITS), checked before any matrix is built */
function withinLimits(rawShells) {
  let shells = 0, prims = 0, weights = 0, ao = 0;
  for (const rs of rawShells) {
    const parts = rs.type === -1 ? [0, 1] : [Math.abs(rs.type)];
    shells += parts.length; prims += rs.exps.length;
    for (const l of parts) { weights += rs.exps.length * CART[l].length; ao += CART[l].length; }
  }
  if (shells > MOL_LIMITS.shells) refuse(`${shells} shells is more than the ${MOL_LIMITS.shells} the field draws`);
  if (prims > MOL_LIMITS.prims) refuse(`${prims} primitives is more than the ${MOL_LIMITS.prims} the field draws`);
  if (weights > MOL_LIMITS.weights) refuse(`${weights} primitive weights is more than the ${MOL_LIMITS.weights} the field draws`);
  if (ao > MOL_LIMITS.ao) refuse(`${ao} basis functions is more than the ${MOL_LIMITS.ao} the field draws`);
}

/** parse and check a .fchk text into the basis, orbitals and density the card lands */
export function parseWavefunction(text, filename = 'imported.fchk') {
  if (typeof text !== 'string' || !text.trim()) refuse('wavefunction file is empty');
  const P = parseFchk(text);
  const stem = String(filename || 'imported').replace(/^.*[\\/]/, '').replace(/\.fchk?$/i, '') || 'imported';
  for (const rs of P.rawShells) if (Math.abs(rs.type) > 2) refuse(`f/g shells (shell type ${rs.type}) are beyond λWAVES's Cartesian l ≤ 2 basis`);
  withinLimits(P.rawShells);
  const { basis, fileAo, mapMOs } = assembleBasis(P.atoms, P.rawShells, P.basisName);
  if (P.nBasis && P.nBasis !== fileAo) refuse(`shell basis count (${fileAo}) does not match declared Nbasis (${P.nBasis})`);
  const nAO = basis.n, nMO = P.nMO;
  if (!(Number.isInteger(nMO) && nMO >= 1 && nMO <= nAO)) refuse(`invalid orbital count nMO = ${nMO} for nAO = ${nAO}`);
  const { S, M } = oneElectron(basis, []);
  /* the file's own contraction scale first, then unit-normalised AOs */
  let C = mapMOs(P.rawCa, nMO, true), useRaw = true, ortho = maxOrthoDefect(C, S, nAO, nMO);
  if (!(ortho < 5e-4)) {
    const C2 = mapMOs(P.rawCa, nMO, false), o2 = maxOrthoDefect(C2, S, nAO, nMO);
    if (o2 < ortho || Number.isNaN(ortho)) { C = C2; ortho = o2; useRaw = false; }
  }
  if (!(ortho < 5e-4)) refuse(`orthonormality gate failed: max|CᵀSC − I| = ${ortho.toExponential(2)} ≥ 5.00e-4`);
  let Cb = null, nMOb = 0;
  if (P.uhf) {
    nMOb = P.occB.length; Cb = mapMOs(P.rawCb, nMOb, useRaw);
    const ob = maxOrthoDefect(Cb, S, nAO, nMOb);
    if (!(ob < 5e-4)) refuse(`β-spin orthonormality gate failed: max|CβᵀSCβ − I| = ${ob.toExponential(2)} ≥ 5.00e-4`);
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
  if (!(traceError < 5e-3)) refuse(`electron-count gate failed: |Tr(DS) − N_e| = ${traceError.toExponential(2)} (Tr(DS) = ${trDS.toFixed(6)}, N_e = ${P.nElec})`);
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
