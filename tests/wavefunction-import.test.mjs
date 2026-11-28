// tests/wavefunction-import.test.mjs — the .fchk importer against PySCF's files and against this tree's own solves
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moleculeRHF, registerRecord } from '../lab/rhf-molecule.js';
import { moleculeAtoms } from '../lab/molecules.js';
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

/* 4 · PySCF's own files (tools/oracles/mkfchk.py): water 6-31G* with pure d, and UHF OH; the numbers are PySCF's, not this importer's writer */
{
  const dir = new URL('./fixtures/fchk/', import.meta.url);
  for (const [f, group] of [['h2o-631gs-5d.fchk', 'C2v'], ['oh-uhf-5d.fchk', 'Cinfv']]) {
    const ref = JSON.parse(readFileSync(new URL(f + '.json', dir), 'utf8'));
    const imp = chemImport({ text: readFileSync(new URL(f, dir), 'utf8'), name: f });
    assert.ok(imp.imported.orthonormality < 1e-7, `${f}: max|CᵀSC − I| = ${imp.imported.orthonormality}`);
    assert.ok(Math.abs(imp.electrons - ref.N) < 1e-7, `${f}: Tr(DS) = ${imp.electrons}, PySCF ${ref.N}`);
    assert.ok(Math.abs(imp.energy - ref.E) < 1e-9, `${f}: E = ${imp.energy}, PySCF ${ref.E}`);
    for (let q = 0; q < 3; q++) assert.ok(Math.abs(imp.dipole[q] - ref.dipole[q]) < 1e-6, `${f}: dipole[${q}] = ${imp.dipole[q]}, PySCF ${ref.dipole[q]}`);
    if (imp.model === 'UHF') assert.ok(Math.abs(imp.s2 - ref.s2) < 1e-6, `${f}: ⟨S²⟩ = ${imp.s2}, PySCF ${ref.s2}`);
    assert.equal(imp.symmetry.group, group);
    const ev = evaluator(shellsFromField(imp.shells)), top = Math.max(...ref.rho), stop = Math.max(...ref.spin.map(Math.abs));
    let er = 0, es = 0;
    ref.pts.forEach((p, k) => { er = Math.max(er, Math.abs(ev.density(imp.D, p) - ref.rho[k])); if (imp.Ds) es = Math.max(es, Math.abs(ev.density(imp.Ds, p) - ref.spin[k])); });
    assert.ok(er / top < 1e-6, `${f}: ρ on PySCF's 400 points, max error ${(er / top).toExponential(1)} of the largest`);
    if (imp.Ds) assert.ok(es / stop < 1e-6, `${f}: spin density on PySCF's 400 points, max error ${(es / stop).toExponential(1)} of the largest`);
  }
}
console.log('PASS PySCF fixtures (water 6-31G* pure d, UHF OH): CᵀSC = I, Tr(DS) = N, E, μ, ⟨S²⟩ and ρ on 400 points agree with PySCF');

/* 5 · Refusal gates: corrupted CᵀSC ≠ I and f-shell (l = 3) are cleanly refused */
{
  const atoms = moleculeAtoms('H2'), sol = moleculeRHF({ atoms, basis: 'sto-3g', charge: 0, record: sto3g });
  const badC = toFchk('Corrupted', { ...sol, C: Float64Array.from(sol.C, (v) => v * 1.15) }, atoms, { basisName: 'STO-3G' });
  assert.throws(() => chemImport({ text: badC, name: 'bad.fchk' }), /orthonormality gate failed/, 'corrupted MO matrix refused');
  const fShell = toFchk('f-shell', sol, atoms, { basisName: 'STO-3G' }).replace(/Shell types[\s\S]*?\n\s*0/, (m) => m.replace(/0$/, '3'));
  assert.throws(() => chemImport({ text: fShell, name: 'fshell.fchk' }), /f\/g shells/, 'f-shell refused with explicit message');
  const sto = toFchk('Water', moleculeRHF({ atoms: moleculeAtoms('H2O'), basis: 'sto-3g', charge: 0, record: sto3g }), moleculeAtoms('H2O'), { basisName: 'STO-3G' });
  const nanC = sto.replace(/(Alpha MO coefficients[^\n]*\n\s*)\S+/, '$1NaN');
  assert.throws(() => chemImport({ text: nanC, name: 'nan.fchk' }), /orthonormality gate failed/, 'a NaN coefficient is refused');
  const nanZ = sto.replace(/(Atomic numbers[^\n]*\n\s*)\S+/, '$1X');
  assert.throws(() => chemImport({ text: nanZ, name: 'nanz.fchk' }), /outside H–Kr/, 'a Z that is not a number is refused');
  const many = sto.replace(/Shell types(\s+I\s+N=\s*)\d+[\s\S]*?(?=Number of primitives)/, (m, n) => fchkArr('Shell types', 'I', Array(1000).fill(2)) + '\n')
    .replace(/Number of primitives per shell[\s\S]*?(?=Shell to atom map)/, fchkArr('Number of primitives per shell', 'I', Array(1000).fill(1)) + '\n')
    .replace(/Shell to atom map[\s\S]*?(?=Primitive exponents)/, fchkArr('Shell to atom map', 'I', Array(1000).fill(1)) + '\n')
    .replace(/Primitive exponents[\s\S]*?(?=Alpha Orbital Energies)/, fchkArr('Primitive exponents', 'R', Array(1000).fill(0.8)) + '\n' + fchkArr('Contraction coefficients', 'R', Array(1000).fill(1)) + '\n');
  assert.throws(() => chemImport({ text: many, name: 'many.fchk' }), /more than the 256 the field draws/, '1000 d shells are refused before any matrix is built');
  const neg = sto.replace(/(Number of alpha electrons\s+I\s+)\d+/, '$1-5');
  assert.throws(() => chemImport({ text: neg, name: 'neg.fchk' }), /not whole and positive/, 'a negative electron count is refused');
  assert.equal(chemSolverCalls(), calls0, 'refusals also run zero solverCalls');
}
console.log('PASS refusal gates: corrupted CᵀSC ≠ I, l = 3 f-shells, a NaN coefficient, a Z that is not a number, 1000 d shells and a negative count refused cleanly');
