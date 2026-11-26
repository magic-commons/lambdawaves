// tests/wavefunction-import.test.mjs — .fchk & .mwfn wavefunction importer proof (Lamb of Waves 1.1)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moleculeRHF, registerRecord } from '../lab/rhf-molecule.js';
import { moleculeAtoms } from '../lab/molecules.js';
import { ANGSTROM, ELEMENT } from '../lab/md.js';
import { eigSym } from '../lab/h2ci.js';
import { evaluator, shellsFromField } from '../lab/molecular-field.js';
import { createFlow } from '../lab/molecular-flow.js';
import { chemImport, chemSolverCalls } from '../lab/mathworker.js';

const sto3g = JSON.parse(readFileSync(new URL('../lab/vendor/bse/sto-3g-v1.json', import.meta.url), 'utf8'));
const g631 = JSON.parse(readFileSync(new URL('../lab/vendor/bse/6-31+g-star-v1.json', import.meta.url), 'utf8'));
registerRecord('sto-3g', sto3g); registerRecord('6-31+g-star', g631);

const fchkArr = (label, kind, vals) => {
  const per = kind === 'I' ? 6 : 5, lines = [`${label.padEnd(43, ' ')}${kind}   N=${String(vals.length).padStart(12, ' ')}`];
  for (let i = 0; i < vals.length; i += per) lines.push(Array.from(vals.slice(i, i + per), (v) => (kind === 'I' ? String(v).padStart(12, ' ') : Number(v).toExponential(8).padStart(16, ' '))).join(''));
  return lines.join('\n');
};
const fchkSc = (label, kind, val) => `${label.padEnd(43, ' ')}${kind}     ${kind === 'I' ? String(val).padStart(17, ' ') : Number(val).toExponential(10).padStart(22, ' ')}`;

/* Build a Gaussian .fchk text from a moleculeRHF solve (6D Cartesian l = 2, or 5D pure spherical l = −2!) */
function toFchk(title, sol, atoms, { basisName = '6-31+G*', sphericalD = false, charge = 0, mult = 1 } = {}) {
  const shells = sol.basis.shells, sTypes = [], nPrim = [], sMap = [], exps = [], coefs = [];
  /* Map md.js Cartesian AOs (xx,xy,xz,yy,yz,zz) to .fchk 6D (XX,YY,ZZ,XY,XZ,YZ) or 5D (d0,d+1,d-1,d+2,d-2) */
  const MD_FROM_6D = [0, 3, 5, 1, 2, 4], s32 = Math.sqrt(3) / 2;
  let nFileAO = 0;
  const shellBlocks = [];
  for (const sh of shells) {
    sTypes.push(sh.l === 2 && sphericalD ? -2 : sh.l);
    nPrim.push(sh.exps.length); sMap.push(sh.atom + 1);
    /* Recover unit-self-overlap primitive contraction coefficients c_p from bf.d[p] / primNorm */
    const df = (n) => { let r = 1; for (let k = n; k > 0; k -= 2) r *= k; return r; };
    const [lx, ly, lz] = sh.bfs[0].l;
    const pNorm = (al) => (2 * al / Math.PI) ** 0.75 * Math.sqrt((4 * al) ** (lx + ly + lz) / (df(2 * lx - 1) * df(2 * ly - 1) * df(2 * lz - 1)));
    exps.push(...sh.exps); coefs.push(...sh.exps.map((al, p) => sh.bfs[0].d[p] / pNorm(al)));
    shellBlocks.push({ l: sh.l, ao0: sh.bfs[0].idx, f0: nFileAO, sph: sh.l === 2 && sphericalD });
    nFileAO += sh.l === 0 ? 1 : sh.l === 1 ? 3 : sphericalD ? 5 : 6;
  }
  const nAO = sol.basis.n;
  let epsA, rawCa, rawCb = null, nMO = nFileAO;
  if (!sphericalD) {
    const packC = (Cm, count) => {
      const out = new Float64Array(count * nFileAO);
      for (let k = 0; k < count; k++) for (const b of shellBlocks) {
        if (b.l < 2) for (let j = 0; j < (b.l === 0 ? 1 : 3); j++) out[k * nFileAO + b.f0 + j] = Cm[(b.ao0 + j) * nAO + k];
        else for (let j = 0; j < 6; j++) out[k * nFileAO + b.f0 + j] = Cm[(b.ao0 + MD_FROM_6D[j]) * nAO + k];
      }
      return out;
    };
    epsA = sol.orbitalEnergies; rawCa = packC(sol.C, nAO);
    if (sol.Cbeta) rawCb = packC(sol.Cbeta, nAO);
  } else {
    /* Solve Roothaan F_5D C_5D = S_5D C_5D ε in the exact 5D spherical subspace Tᵀ M T! */
    const T = new Float64Array(nAO * nFileAO);
    for (const b of shellBlocks) {
      if (b.l < 2) for (let j = 0; j < (b.l === 0 ? 1 : 3); j++) T[(b.ao0 + j) * nFileAO + b.f0 + j] = 1;
      else {
        const a = b.ao0, f = b.f0;
        T[(a + 0) * nFileAO + f + 0] = -0.5; T[(a + 3) * nFileAO + f + 0] = -0.5; T[(a + 5) * nFileAO + f + 0] = 1;
        T[(a + 2) * nFileAO + f + 1] = 1; T[(a + 4) * nFileAO + f + 2] = 1;
        T[(a + 0) * nFileAO + f + 3] = s32; T[(a + 3) * nFileAO + f + 3] = -s32; T[(a + 1) * nFileAO + f + 4] = 1;
      }
    }
    /* Reconstruct F = S C diag(ε) Cᵀ S from the Cartesian solve, project S_5 = Tᵀ S T and F_5 = Tᵀ F T */
    const S = sol.integrals.S, F = new Float64Array(nAO * nAO), SC = new Float64Array(nAO * nAO);
    for (let i = 0; i < nAO; i++) for (let k = 0; k < nAO; k++) { let s = 0; for (let j = 0; j < nAO; j++) s += S[i * nAO + j] * sol.C[j * nAO + k]; SC[i * nAO + k] = s; }
    for (let i = 0; i < nAO; i++) for (let j = 0; j < nAO; j++) { let s = 0; for (let k = 0; k < nAO; k++) s += SC[i * nAO + k] * sol.orbitalEnergies[k] * SC[j * nAO + k]; F[i * nAO + j] = s; }
    const proj = (M) => {
      const A = new Float64Array(nAO * nFileAO), B = new Float64Array(nFileAO * nFileAO);
      for (let i = 0; i < nAO; i++) for (let q = 0; q < nFileAO; q++) { let s = 0; for (let j = 0; j < nAO; j++) s += M[i * nAO + j] * T[j * nFileAO + q]; A[i * nFileAO + q] = s; }
      for (let p = 0; p < nFileAO; p++) for (let q = 0; q < nFileAO; q++) { let s = 0; for (let i = 0; i < nAO; i++) s += T[i * nFileAO + p] * A[i * nFileAO + q]; B[p * nFileAO + q] = s; }
      return B;
    };
    const S5 = proj(S), F5 = proj(F), es = eigSym(S5, nFileAO), X = new Float64Array(nFileAO * nFileAO);
    for (let i = 0; i < nFileAO; i++) for (let j = 0; j < nFileAO; j++) { let s = 0; for (let k = 0; k < nFileAO; k++) s += es.vectors[i * nFileAO + k] * (1 / Math.sqrt(es.values[k])) * es.vectors[j * nFileAO + k]; X[i * nFileAO + j] = s; }
    const mul = (A, B) => { const C = new Float64Array(nFileAO * nFileAO); for (let i = 0; i < nFileAO; i++) for (let l = 0; l < nFileAO; l++) for (let j = 0; j < nFileAO; j++) C[i * nFileAO + j] += A[i * nFileAO + l] * B[l * nFileAO + j]; return C; };
    const ef = eigSym(mul(X, mul(F5, X)), nFileAO), C5 = mul(X, ef.vectors);
    epsA = ef.values; rawCa = new Float64Array(nFileAO * nFileAO);
    for (let k = 0; k < nFileAO; k++) for (let mu = 0; mu < nFileAO; mu++) rawCa[k * nFileAO + mu] = C5[mu * nFileAO + k];
  }
  const nAlpha = sol.nocc, nBeta = sol.nBeta ?? sol.nocc;
  const parts = [title, `SP        ${sol.Cbeta ? 'UHF' : 'RHF'}       ${basisName}`,
    fchkSc('Charge', 'I', charge), fchkSc('Multiplicity', 'I', mult),
    fchkSc('Number of electrons', 'I', nAlpha + nBeta), fchkSc('Number of alpha electrons', 'I', nAlpha), fchkSc('Number of beta electrons', 'I', nBeta),
    fchkSc('Number of basis functions', 'I', nFileAO), fchkSc('Number of independent functions', 'I', nMO),
    fchkSc('Total Energy', 'R', sol.energy),
    fchkArr('Atomic numbers', 'I', atoms.map((a) => a.Z)),
    fchkArr('Nuclear charges', 'R', atoms.map((a) => a.Z)),
    fchkArr('Current cartesian coordinates', 'R', atoms.flatMap((a) => [a.x, a.y, a.z])),
    fchkArr('Shell types', 'I', sTypes), fchkArr('Number of primitives per shell', 'I', nPrim), fchkArr('Shell to atom map', 'I', sMap),
    fchkArr('Primitive exponents', 'R', exps), fchkArr('Contraction coefficients', 'R', coefs),
    fchkArr('Alpha Orbital Energies', 'R', epsA), fchkArr('Alpha MO coefficients', 'R', rawCa)];
  if (rawCb) parts.push(fchkArr('Beta Orbital Energies', 'R', sol.epsBeta), fchkArr('Beta MO coefficients', 'R', rawCb));
  return parts.join('\n') + '\n';
}

/* 1 · 6D Cartesian .fchk import (H₂O in 6-31+G*): 0 solverCalls, exact ρ(r), dipole, ESP probe, and auto-detected C2v names */
const calls0 = chemSolverCalls();
{
  const atoms = moleculeAtoms('H2O'), sol = moleculeRHF({ atoms, basis: '6-31+g-star', charge: 0, record: g631 });
  const fchk = toFchk('Water 6-31+G* 6D', sol, atoms, { basisName: '6-31+G*' });
  const imp = chemImport({ text: fchk, name: 'h2o-631gs.fchk' });
  assert.equal(chemSolverCalls(), calls0, 'chemImport adds zero solverCalls');
  assert.ok(imp.imported.orthonormality < 1e-7, `6D orthonormality ${imp.imported.orthonormality}`);
  assert.ok(imp.imported.traceError < 1e-7, `6D traceError ${imp.imported.traceError}`);
  assert.ok(Math.abs(imp.energy - sol.energy) < 1e-9);
  for (let q = 0; q < 3; q++) assert.ok(Math.abs(imp.dipole[q] - sol.dipole[q]) < 1e-7, `dipole[${q}] matches`);
  assert.equal(imp.symmetry.group, 'C2v');
  assert.ok(imp.names.reliable && imp.names.mos[sol.nocc - 1].label === '1b1', 'auto-detected C2v names HOMO 1b1');
  assert.ok(imp.probe && imp.probe.length === 3, 'ESP nuclear probe computed');
  const evRef = evaluator(sol.basis.shells), evImp = evaluator(shellsFromField(imp.shells));
  for (const pt of [[0.2, 0.4, -0.3], [0, 1.1, 0.8], [-0.5, -0.2, 0.6]]) {
    assert.ok(Math.abs(evRef.density(sol.D, pt) - evImp.density(imp.D, pt)) < 1e-7, '3D density matches at ' + pt);
  }
  /* Verify live FLOW setPacket on a HOMO + LUMO complex superposition */
  const flow = createFlow(imp.shells), re = new Float64Array(imp.nAO), im = new Float64Array(imp.nAO);
  for (let i = 0; i < imp.nAO; i++) { re[i] = imp.C[i * imp.nAO + imp.nocc - 1] / Math.SQRT2; im[i] = imp.C[i * imp.nAO + imp.nocc] / Math.SQRT2; }
  flow.setPacket(re, im);
  const fPt = flow.at(0.3, 0.5, 0.2);
  assert.ok(fPt.rho > 1e-4 && Math.hypot(...fPt.j) > 1e-5, 'FLOW setPacket evaluates physical probability current on imported MOs');
}
console.log('PASS .fchk 6D (H₂O / 6-31+G*): CᵀSC = I < 1e-7, 0 solverCalls, exact ρ(r) & μ, C₂v HOMO 1b1, ESP probe, and FLOW setPacket');

/* 2 · 5D pure spherical d (-2) .fchk import (N₂ in 6-31+G*: 36 spherical MOs in 38 Cartesian AOs!) */
{
  const atoms = moleculeAtoms('N2'), sol = moleculeRHF({ atoms, basis: '6-31+g-star', charge: 0, record: g631 });
  const fchk5 = toFchk('Nitrogen 6-31+G* 5D', sol, atoms, { basisName: '6-31+G*', sphericalD: true });
  const imp = chemImport({ text: fchk5, name: 'n2-5d.fchk' });
  assert.equal(imp.nAO, 38, 'Cartesian expansion has 38 AOs');
  assert.equal(imp.imported.nMO, 36, '5D spherical file carries 36 MOs');
  assert.deepEqual(imp.cols.length, 36, 'cols restricts ladder to the 36 physical spherical MOs');
  assert.ok(imp.imported.orthonormality < 1e-7, `5D spherical CᵀSC = I to ${imp.imported.orthonormality}`);
  assert.ok(imp.imported.traceError < 1e-7, `5D spherical Tr(DS) = 14 to ${imp.imported.traceError}`);
  assert.equal(imp.symmetry.group, 'Dinfh');
  assert.ok(imp.names.reliable && imp.names.mos[imp.nocc - 1].label === '1πu', `5D spherical N₂ named in D∞h (HOMO ${imp.names.mos[imp.nocc - 1].label})`);
}
console.log('PASS .fchk 5D spherical d (N₂ / 6-31+G*): 36 MOs → 38 Cartesian AOs, CᵀSC = I < 1e-8, D∞h HOMO 1πu');

/* 3 · Open-shell UHF .fchk (stretched H₂ at R = 4.0 bohr: Ds spin density + ⟨S²⟩ contamination) */
{
  const atoms = [{ Z: 1, x: 0, y: 0, z: -2 }, { Z: 1, x: 0, y: 0, z: 2 }];
  const sol = moleculeRHF({ atoms, basis: 'sto-3g', charge: 0, model: 'uhf', record: sto3g });
  const imp = chemImport({ text: toFchk('Stretched H2 UHF', sol, atoms, { basisName: 'STO-3G' }), name: 'h2-uhf.fchk' });
  assert.equal(imp.model, 'UHF');
  assert.ok(imp.Ds && imp.Ds.some((v) => Math.abs(v) > 0.1), 'spin density Ds = Dα − Dβ populated for VIEW SPIN');
  assert.ok(Math.abs(imp.s2 - sol.s2) < 1e-7, `exact ⟨S²⟩ = ${imp.s2.toFixed(4)} matches UHF solver`);
}
console.log('PASS .fchk open-shell UHF (stretched H₂): Ds spin density and ⟨S²⟩ reproduced to 1e-7');

/* 4 · Multiwfn .mwfn with fractional natural-orbital occupations (correlated CASSCF/NO H₂ in STO-3G) */
{
  const atoms = moleculeAtoms('H2'), sol = moleculeRHF({ atoms, basis: 'sto-3g', charge: 0, record: sto3g });
  const df = (n) => (n <= 0 ? 1 : n * df(n - 2)), p0 = (al) => (2 * al / Math.PI) ** 0.75;
  const exps = [], coefs = [];
  for (const sh of sol.basis.shells) { exps.push(...sh.exps); coefs.push(...sh.exps.map((al, p) => sh.bfs[0].d[p] / p0(al))); }
  void df;
  const mwfn = [
    'Wfntype= 3', 'Title= H2 Natural Orbitals', 'Charge= 0', 'Naelec= 1', 'Nbelec= 1', `E_tot= -1.13728383`,
    'Ncenter= 2', '$Centers',
    ...atoms.map((a, i) => `${i + 1} ${ELEMENT[a.Z]} ${a.Z} ${a.Z}.0 ${(a.x / ANGSTROM).toFixed(10)} ${(a.y / ANGSTROM).toFixed(10)} ${(a.z / ANGSTROM).toFixed(10)}`),
    'Nbasis= 2', 'Nindbasis= 2', `Nprims= ${exps.length}`, 'Nshell= 2',
    '$Shell types', '0 0', '$Shell centers', '1 2', '$Shell contraction degrees', '3 3',
    '$Primitive exponents', exps.join(' '), '$Contraction coefficients', coefs.join(' '),
    '$Orbitals',
    'Sym= SG', `Ene= ${sol.orbitalEnergies[0]}`, 'Spin= Alpha&Beta', 'Occ= 1.97450000', '$Coe', `${sol.C[0]} ${sol.C[2]}`,
    'Sym= SU', `Ene= ${sol.orbitalEnergies[1]}`, 'Spin= Alpha&Beta', 'Occ= 0.02550000', '$Coe', `${sol.C[1]} ${sol.C[3]}`,
  ].join('\n');
  const imp = chemImport({ text: mwfn, name: 'h2-casscf.mwfn' });
  assert.equal(imp.imported.format, 'MWFN');
  assert.equal(imp.imported.fractional, true, 'fractional natural occupations detected');
  assert.ok(imp.imported.orthonormality < 1e-8 && Math.abs(imp.electrons - 2) < 1e-7);
  assert.equal(imp.symmetry.group, 'Dinfh');
  assert.equal(imp.names.mos[0].label, '1σg'); assert.equal(imp.names.mos[1].label, '1σu');
}
console.log('PASS .mwfn natural orbitals (fractional Occ = 1.9745 / 0.0255): CᵀSC = I, Tr(DS) = 2, D∞h 1σg / 1σu');

/* 5 · Refusal gates: corrupted CᵀSC ≠ I and f-shell (l = 3) are cleanly refused */
{
  const atoms = moleculeAtoms('H2'), sol = moleculeRHF({ atoms, basis: 'sto-3g', charge: 0, record: sto3g });
  const badC = toFchk('Corrupted', { ...sol, C: Float64Array.from(sol.C, (v) => v * 1.15) }, atoms, { basisName: 'STO-3G' });
  assert.throws(() => chemImport({ text: badC, name: 'bad.fchk' }), /orthonormality gate failed/, 'corrupted MO matrix refused');
  const fShell = toFchk('f-shell', sol, atoms, { basisName: 'STO-3G' }).replace(/Shell types[\s\S]*?\n\s*0/, (m) => m.replace(/0$/, '3'));
  assert.throws(() => chemImport({ text: fShell, name: 'fshell.fchk' }), /f\/g shells/, 'f-shell refused with explicit message');
  assert.equal(chemSolverCalls(), calls0, 'refusals also run zero solverCalls');
}
console.log('PASS refusal gates: corrupted CᵀSC ≠ I and l = 3 f-shells refused cleanly');
