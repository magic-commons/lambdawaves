// lab/names.js — THE NAMES (0.4.0 S1): the ten probed anchors reproduce names-probe.json, the controls refuse, the
// tables self-test, the Cartesian d block is a symmetry of S, and forms() writes every surface's spelling.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moleculeRHF, registerRecord } from '../lab/rhf-molecule.js';
import { MOLECULE_BY_ID, moleculeAtoms, moleculeCharge } from '../lab/molecules.js';
import { nameOrbitals, selfTest, forms, atomForms, coreCount, frontierName, GROUP_IDS, orbitalName, symmetryDefects, subgroupOf, detectSymmetry } from '../lab/names.js';
import { fieldShells } from '../lab/molecular-field.js';
import { clusterRanges } from '../lab/canon-gauge.js';

const record = JSON.parse(readFileSync(new URL('../lab/vendor/bse/sto-3g-v1.json', import.meta.url), 'utf8'));
registerRecord('sto-3g', record);
const probe = JSON.parse(readFileSync(new URL('../tests/fixtures/names-probe.json', import.meta.url), 'utf8'));
const solve = (id, atoms = moleculeAtoms(id), extra = {}) => moleculeRHF({ atoms, basis: 'sto-3g', charge: moleculeCharge(id), record, ...extra });
const input = (sol, atoms) => ({ atoms, S: sol.integrals.S, C: sol.C, eps: sol.orbitalEnergies, nocc: sol.nocc, basis: sol.basis, converged: sol.converged });
const sym = (id) => MOLECULE_BY_ID.get(id).symmetry;

/* 1 · every table */
for (const g of GROUP_IDS.filter((g) => !/inf/.test(g))) assert.ok(selfTest(g).ok, `${g} self-test`);
assert.deepEqual(selfTest('Ih').vector, { T1u: 1 }); assert.deepEqual(selfTest('Oh').vector, { T1u: 1 }); assert.deepEqual(selfTest('Td').vector, { T2: 1 });
console.log('PASS the 15 finite tables self-test (orthogonality, Σdim² = h, the vector rep: Td T2, Oh T1u, Ih T1u)');

/* 2 · the ten anchors, exactly the probe's configuration and by-level frontier names */
const kept = {};
for (const id of ['H2O', 'NH3', 'CH4', 'N2', 'CO', 'HF', 'CO2', 'C2H4', 'H2CO', 'C6H6']) {
  const atoms = moleculeAtoms(id), sol = solve(id), r = nameOrbitals(input(sol, atoms), sym(id)), p = probe.molecules[id];
  kept[id] = { sol, atoms, r };
  assert.ok(r.reliable, `${id}: ${r.reason}`);
  assert.equal(r.config, p.configuration, `${id} configuration`);
  assert.equal(r.mos[sol.nocc - 1].label, p.homoLabel); assert.equal(r.mos[sol.nocc].label, p.lumoLabel);
  assert.deepEqual(r.mos.map((m) => m.frontier.replace('−', '-')), p.mos.map((m) => m.frontier), `${id} frontier by level`);
  assert.deepEqual(r.mos.map((m) => m.label), p.mos.map((m) => m.label), `${id} every label`);
}
assert.deepEqual(kept.CH4.r.mos.slice(2, 5).map((m) => m.frontier), ['HOMO', 'HOMO', 'HOMO'], 'CH₄: a degenerate HOMO is one HOMO');
assert.deepEqual(kept.C6H6.r.mos.slice(19, 21).map((m) => forms(m).plain), ['1e1g (a)', '1e1g (b)']);
assert.ok(kept.C6H6.r.ms < 50, `benzene named in ${kept.C6H6.r.ms} ms`);
console.log(`PASS the ten anchors reproduce names-probe.json label for label; a degenerate HOMO is one HOMO; benzene ${kept.C6H6.r.ms} ms`);

/* 3 · the controls */
{ const atoms = moleculeAtoms('H2O').map((a) => ({ ...a })); atoms[1].y += 0.02 * 1.8897259886;
  const r = nameOrbitals(input(solve('H2O', atoms), atoms), sym('H2O'));
  assert.ok(!r.reliable && /not a symmetry of this framework/.test(r.reason), 'distorted water refused');
  assert.ok(r.mos.every((m) => m.label === null) && r.mos[4].frontier === 'HOMO', 'refused: indices throughout, the frontier stays'); }
{ const { sol, atoms } = kept.C2H4, r = nameOrbitals(input(sol, atoms), sym('C2H4'), { energyTol: 5e-3 });
  assert.ok(!r.reliable && /Ag \+ B1u/.test(r.reason), 'a too-wide tolerance reports the mixed level, not a label: ' + r.reason);
  assert.ok(r.mos.every((m) => m.label === null), 'all or nothing'); }
{ let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };
  for (const id of ['CH4', 'CO2', 'C6H6']) {
    const { sol, atoms, r } = kept[id], n = sol.integrals.n, C2 = Float64Array.from(sol.C);
    for (const [a, b] of clusterRanges(Array.from(sol.orbitalEnergies), 2e-10)) {
      const g = b - a; if (g < 2) continue;
      const Q = Array.from({ length: g }, () => Array.from({ length: g }, rnd));
      for (let i = 0; i < g; i++) { for (let j = 0; j < i; j++) { let d = 0; for (let k = 0; k < g; k++) d += Q[i][k] * Q[j][k]; for (let k = 0; k < g; k++) Q[i][k] -= d * Q[j][k]; }
        const nr = Math.hypot(...Q[i]); for (let k = 0; k < g; k++) Q[i][k] /= nr; }
      for (let u = 0; u < n; u++) for (let j = 0; j < g; j++) { let t = 0; for (let k = 0; k < g; k++) t += Q[j][k] * sol.C[u * n + a + k]; C2[u * n + a + j] = t; }
    }
    const re = nameOrbitals({ ...input(sol, atoms), C: C2 }, sym(id));
    assert.deepEqual(re.mos.map((m) => m.label), r.mos.map((m) => m.label), `${id}: a rotation inside every degenerate level changes no label`);
  } }
{ const { atoms, sol } = kept.N2, sol2 = solve('N2', atoms, { guess: 'core', detect: false, hessian: false, stability: false });
  assert.ok(sol2.energy > sol.energy + 0.5, 'the core guess lands on the second aufbau solution');
  const r = nameOrbitals(input(sol2, atoms), sym('N2'));
  assert.ok(!r.reliable, 'N₂\'s symmetry-broken solution is refused: ' + r.reason); }
console.log('PASS the controls: distorted water refused, a wide tolerance says "Ag + B1u", gauge rotations change nothing, N₂\'s broken solution refused');

/* 4 · the Cartesian d block: DᵀSD = S on GeH4, and the d-shell molecules named */
{ const atoms = moleculeAtoms('GeH4'), sol = solve('GeH4'), r = nameOrbitals(input(sol, atoms), sym('GeH4'));
  assert.ok(sol.basis.shells.some((s) => s.l === 2), 'GeH4 has a d shell');
  assert.ok(r.verification.overlap < 1e-12, `GeH4 DᵀSD = S to ${r.verification.overlap}`);
  assert.ok(r.reliable && r.mos[sol.nocc - 1].label === '4t2', r.config); }
{ /* the teaching moment (the N₂ demo): 6-31+G* puts a Cartesian d shell on N, and its names swap the HOMO to 1πu */
  const rec = JSON.parse(readFileSync(new URL('../lab/vendor/bse/6-31+g-star-v1.json', import.meta.url), 'utf8')); registerRecord('6-31+g-star', rec);
  const atoms = moleculeAtoms('N2'), sol = moleculeRHF({ atoms, basis: '6-31+g-star', charge: 0, record: rec }), r = nameOrbitals(input(sol, atoms), sym('N2'));
  assert.ok(r.reliable, r.reason); assert.equal(r.config, '(1σg)²(1σu)²(2σg)²(2σu)²(3σg)²(1πu)⁴'); assert.equal(r.mos[sol.nocc - 1].label, '1πu'); }
console.log('PASS the Cartesian d block: GeH₄ DᵀSD = S to 1e-12 and named (HOMO 4t2); N₂ in 6-31+G* names its HOMO 1πu (3σg below it)');

/* 5 · the forms, the atoms, the core */
assert.deepEqual(Object.fromEntries(Object.entries(forms('3σg')).filter(([k]) => k !== 'parts')),
  { plain: '3σg', typeset: '3σ_g', latex: '$3\\sigma_{g}$', ascii: '3sg', speech: 'three sigma g' });
assert.deepEqual(Object.fromEntries(Object.entries(forms('1e1g', 'a')).filter(([k]) => k !== 'parts')),
  { plain: '1e1g (a)', typeset: '1e₁g (a)', latex: '$1e_{1g}^{(a)}$', ascii: '1e1g_a', speech: 'one e one g, component a' });
assert.equal(forms('1b1').typeset, '1b₁'); assert.equal(forms('1b1').latex, '$1b_{1}$'); assert.equal(forms('1b1').speech, 'one b one');
assert.equal(forms('1t2').typeset, '1t₂'); assert.equal(forms('1t2').ascii, '1t2');
assert.equal(forms("1a1′").latex, "$1a_{1}^{\\prime}$");
assert.equal(orbitalName(kept.H2O.r, 4, 5, 'typeset'), '1b₁ · HOMO'); assert.equal(orbitalName(kept.H2O.r, 3, 5), '3a1');
assert.equal(orbitalName(null, 2, 5), 'HOMO−2', 'no record: the frontier by index');
assert.deepEqual(atomForms({ n: 2, l: 1, m: -1 }), { plain: '2p₋1', typeset: '2p₋₁', latex: '2p_{-1}', ascii: '2p-1', speech: 'two p minus one' });
assert.equal(frontierName(-2), 'HOMO−2'); assert.equal(frontierName(3), 'LUMO+2');
assert.equal(coreCount(moleculeAtoms('C6H6')), 6); assert.equal(coreCount(moleculeAtoms('Br2')), 28); assert.equal(coreCount(moleculeAtoms('H2O')), 1);
console.log('PASS forms(): 3σg / 1e1g (a) / 1b1 / 1t2 in plain, typeset, latex, ascii and speech; atomForms; coreCount (Br₂ 28: Ar + 3d¹⁰)');

/* 6 · live complex & vibrational symmetry stabilizer + auto point-group detection (Lamb of Waves 1.1) */
{
  for (const id of ['H2O', 'NH3', 'CH4', 'N2', 'CO', 'HF', 'CO2', 'C2H4', 'H2CO', 'C6H6']) {
    const { sol, atoms } = kept[id], det = detectSymmetry(atoms);
    assert.equal(det.group, sym(id).group, `${id} detectSymmetry group`);
    const rn = nameOrbitals(input(sol, atoms), det);
    assert.ok(rn.reliable, `${id} named from auto-detected frame: ${rn.reason}`);
  }
  const oct = [{ Z: 16, x: 0, y: 0, z: 0 }, ...[[3, 0, 0], [-3, 0, 0], [0, 3, 0], [0, -3, 0], [0, 0, 3], [0, 0, -3]].map(([x, y, z]) => ({ Z: 9, x, y, z }))];
  assert.equal(detectSymmetry(oct).group, 'Oh', 'octahedral framework detected as Oh');

  /* Benzene chiral RING current on 1e1g HOMO pair (indices 19, 20): Im D skew-symmetric breaks D6h → C6h (12 of 24 kept) */
  const { sol: bz, atoms: bzAt } = kept.C6H6, n = bz.integrals.n, bzSh = fieldShells(bz.basis);
  const still = symmetryDefects({ atoms: bzAt, shells: bzSh, D: bz.D, group: 'D6h', frame: sym('C6H6').frame });
  assert.equal(still.length, 24);
  assert.ok(still.every((o) => o.eps < 1e-12), 'benzene ground state keeps all 24 D6h ops');
  const Dim = new Float64Array(n * n);
  for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) Dim[u * n + v] = bz.C[u * n + 19] * bz.C[v * n + 20] - bz.C[u * n + 20] * bz.C[v * n + 19];
  const ring = symmetryDefects({ atoms: bzAt, shells: bzSh, D: bz.D, Dim, group: 'D6h', frame: sym('C6H6').frame });
  const ringKept = ring.filter((o) => o.eps < 1e-9), ringBad = ring.filter((o) => o.eps > 1e-2);
  assert.equal(ringKept.length, 12, 'chiral ring current keeps 12 ops of D6h');
  assert.equal(ringBad.length, 12, 'chiral ring current breaks 12 vertical mirror / C2′ ops');
  assert.equal(subgroupOf('D6h', ringKept), 'C₆h', 'D6h chiral ring current stabilizer is C₆h');

  /* Linear D∞h (N₂): z-polarizing mix of σg HOMO with σu virtual breaks inversion i → C∞v */
  const { sol: n2, atoms: n2At } = kept.N2, nn = n2.integrals.n, n2Sh = fieldShells(n2.basis);
  const n2Still = symmetryDefects({ atoms: n2At, shells: n2Sh, D: n2.D, group: 'Dinfh', frame: sym('N2').frame });
  assert.ok(n2Still.length === 8 && n2Still.every((o) => o.eps < 1e-12), 'N2 ground state keeps all sampled D∞h ops');
  const su = kept.N2.r.mos.findIndex((m, idx) => idx >= n2.nocc && m.irrep === 'σu'), sg = kept.N2.r.mos.findIndex((m, idx) => idx < n2.nocc && m.irrep === 'σg');
  const Dpol = Float64Array.from(n2.D);
  for (let u = 0; u < nn; u++) for (let v = 0; v < nn; v++) Dpol[u * nn + v] += 0.2 * (n2.C[u * nn + sg] * n2.C[v * nn + su] + n2.C[u * nn + su] * n2.C[v * nn + sg]);
  const n2Pol = symmetryDefects({ atoms: n2At, shells: n2Sh, D: Dpol, group: 'Dinfh', frame: sym('N2').frame });
  assert.equal(subgroupOf('Dinfh', n2Pol.filter((o) => o.eps < 1e-9)), 'C∞v', 'polarised N₂ breaks D∞h → C∞v');

  /* Vibrational asymmetric stretch on H₂O (in the molecular plane): breaks C2 and one mirror, keeps molecular-plane Cs */
  const { sol: w, atoms: wAt } = kept.H2O, wDisp = wAt.map((a) => ({ ...a }));
  wDisp[1].y += 0.08; wDisp[1].z += 0.06;
  const wSh = fieldShells(w.basis).map((sh) => {
    const i = wAt.findIndex((a) => Math.hypot(a.x - sh.center[0], a.y - sh.center[1], a.z - sh.center[2]) < 1e-6);
    return { ...sh, center: [wDisp[i].x, wDisp[i].y, wDisp[i].z] };
  });
  const wVib = symmetryDefects({ atoms: wDisp, shells: wSh, D: w.D, group: 'C2v', frame: sym('H2O').frame });
  const wKept = wVib.filter((o) => o.eps < 1e-9);
  assert.equal(wKept.length, 2, 'in-plane asymmetric H₂O distortion keeps E and molecular plane');
  assert.ok(wVib.some((o) => o.geomBroken), 'broken operations report geomBroken');
  assert.equal(subgroupOf('C2v', wKept), 'Cs', 'H₂O asymmetric stretch reduces C₂v → Cs');
}
console.log('PASS live stabilizer: detectSymmetry (10 anchors + Oh), C₆H₆ chiral current D₆h → C₆h, N₂ D∞h → C∞v, H₂O VIBRATE C₂v → Cs');

/* 7 · every proper subgroup of D6h, Oh, Td, D3d and Ih (closed from pairs of operations, and triples for h ≤ 48) is named rightly by subgroupOf, or not at all:
   the truth is each group's whole multiset of operation kinds (det, trace), written out from the definitions, never subgroupOf's own tests */
{
  const { GROUPS, operations } = await import('../lab/names.js');
  const KIND = { E: '+3', C2: '+-1', C3: '+0', C4: '+1', C6: '+2', i: '--3', s: '-1', S4: '--1', S6: '-0', S3: '--2' };
  const sig = (spec) => Object.entries(spec).flatMap(([k, m]) => Array(m).fill(KIND[k])).sort().join(' ');
  const TRUTH = new Map(Object.entries({ Cs: { E: 1, s: 1 }, Ci: { E: 1, i: 1 }, 'C₂': { E: 1, C2: 1 }, 'C₂h': { E: 1, C2: 1, i: 1, s: 1 }, 'C₂v': { E: 1, C2: 1, s: 2 },
    'S₄': { E: 1, C2: 1, S4: 2 }, 'C₄': { E: 1, C2: 1, C4: 2 }, 'D₂': { E: 1, C2: 3 }, 'C₆': { E: 1, C6: 2, C3: 2, C2: 1 }, 'D₃': { E: 1, C3: 2, C2: 3 },
    'S₆': { E: 1, C3: 2, i: 1, S6: 2 }, 'C₃h': { E: 1, C3: 2, s: 1, S3: 2 }, 'C₃v': { E: 1, C3: 2, s: 3 }, 'C₄h': { E: 1, C4: 2, C2: 1, i: 1, S4: 2, s: 1 },
    'D₂h': { E: 1, C2: 3, i: 1, s: 3 }, 'D₄': { E: 1, C4: 2, C2: 5 }, 'C₄v': { E: 1, C4: 2, C2: 1, s: 4 }, 'D₂d': { E: 1, C2: 3, S4: 2, s: 2 },
    'D₆': { E: 1, C6: 2, C3: 2, C2: 7 }, 'C₆h': { E: 1, C6: 2, C3: 2, C2: 1, i: 1, S6: 2, S3: 2, s: 1 }, 'D₃d': { E: 1, C3: 2, C2: 3, i: 1, S6: 2, s: 3 },
    'D₃h': { E: 1, C3: 2, C2: 3, s: 4, S3: 2 }, 'C₆v': { E: 1, C6: 2, C3: 2, C2: 1, s: 6 } }).map(([name, spec]) => [sig(spec), name]));
  const det = (R) => R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]);
  const kind = (R) => (det(R) > 0 ? '+' : '-') + Math.round(R[0] + R[4] + R[8]);
  for (const g of ['D6h', 'Oh', 'Td', 'D3d', 'Ih']) {
    const ops = operations(g).map(({ R, col }) => ({ R, col, name: GROUPS[g].cols[col][0] })), h = ops.length, key = (R) => R.map((v) => Math.round(v * 1e6)).join(',');
    const at = new Map(ops.map((o, i) => [key(o.R), i])), mul = ops.map((a) => ops.map((b) => { const C = Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[3 * i + j] += a.R[3 * i + k] * b.R[3 * k + j]; return at.get(key(C)); }));
    const close = (gen) => { const s = new Set([at.get(key([1, 0, 0, 0, 1, 0, 0, 0, 1])), ...gen]); for (let grow = true; grow;) { grow = false; for (const a of [...s]) for (const b of gen) { const c = mul[a][b]; if (!s.has(c)) { s.add(c); grow = true; } } } return [...s].sort((a, b) => a - b); };
    const subs = new Map();
    for (let a = 0; a < h; a++) for (let b = a; b < h; b++) { const s = close([a, b]); subs.set(s.join(','), s); }
    if (h <= 48) for (const s0 of [...subs.values()]) for (let c = 0; c < h; c++) { const s = close([...s0, c]); subs.set(s.join(','), s); }
    let named = 0;
    for (const s of subs.values()) {
      if (s.length === h) continue;
      const said = subgroupOf(g, s.map((i) => ops[i])); if (!said || said === 'C₁') continue;
      const truth = TRUTH.get(s.map((i) => kind(ops[i].R)).sort().join(' '));
      assert.equal(said, truth, `${g} ⊃ a subgroup of order ${s.length} named ${said}, which is ${truth || 'none of the listed groups'}`); named++;
    }
    assert.ok(named > 0, `${g}: some subgroup is named`);
  }
}
console.log('PASS subgroupOf: every proper subgroup of D₆h, Oh, Td, D₃d and Ih it names is named rightly (by the whole multiset of operation kinds)');
