// tests/angular-bohr.test.mjs — Higham correlation cone, 2D Angular–Bohr & Cesàro–Fejér, and Fejér–Riesz Hydrogen composer (Lamb of Waves 1.1)
import assert from 'node:assert/strict';
import { highamCorrelation, angularBohrSpectrum, fejerRieszFactor, fejerRieszCompose, COMPOSE_PRESETS } from '../lab/angular-bohr.js';
import { BASIS, stateOf, psiAt } from '../lab/hydrogen.js';

/* Cyclic Jacobi helper matching equalizer.js */
function jacobi(M, N) {
  const V = new Float64Array(N * N); for (let i = 0; i < N; i++) V[i * N + i] = 1;
  for (let sw = 0; sw < 50; sw++) {
    let off = 0; for (let p = 0; p < N; p++) for (let q = p + 1; q < N; q++) off += M[p * N + q] ** 2;
    if (off < 1e-32) break;
    for (let p = 0; p < N; p++) for (let q = p + 1; q < N; q++) {
      const a = M[p * N + q]; if (!a) continue;
      const th = (M[q * N + q] - M[p * N + p]) / (2 * a), t = (th < 0 ? -1 : 1) / (Math.abs(th) + Math.hypot(th, 1)), c = 1 / Math.hypot(t, 1), s = t * c;
      for (let k = 0; k < N; k++) { const u = M[k * N + p], v = M[k * N + q]; M[k * N + p] = c * u - s * v; M[k * N + q] = s * u + c * v; }
      for (let k = 0; k < N; k++) { const u = M[p * N + k], v = M[q * N + k]; M[p * N + k] = c * u - s * v; M[q * N + k] = s * u + c * v;
        const y = V[k * N + p], z = V[k * N + q]; V[k * N + p] = c * y - s * z; V[k * N + q] = s * y + c * z; }
    }
  }
  return { d: Array.from({ length: N }, (_, i) => M[i * N + i]), V };
}
const embed = (G, D) => { const D2 = 2 * D, M = new Float64Array(D2 * D2); for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) { const re = G[(i * D + j) * 2], im = G[(i * D + j) * 2 + 1];
  M[i * D2 + j] = M[(i + D) * D2 + j + D] = re; M[(i + D) * D2 + j] = im; M[i * D2 + j + D] = -im; } return M; };

/* 1 · Higham Dykstra correlation-cone projection beats 1-step congruence in Frobenius distance */
{
  /* Classic Higham (2002) indefinite 3×3 test matrix [[1, 1, 0], [1, 1, 1], [0, 1, 1]] (λ_min = 1 − √2 < 0) + complex phase */
  const D = 3, G0 = Float64Array.of(1, 0, 1, 0.2, 0, 0, 1, -0.2, 1, 0, 1, 0.1, 0, 0, 1, -0.1, 1, 0);
  const Gh = Float64Array.from(G0);
  highamCorrelation(Gh, D, jacobi);
  const { d } = jacobi(embed(Gh, D), 2 * D);
  assert.ok(Math.min(...d) >= -1e-12, `Higham projection is PSD: λ_min = ${Math.min(...d)}`);
  for (let i = 0; i < D; i++) assert.ok(Math.abs(Gh[(i * D + i) * 2] - 1) < 1e-12 && Math.abs(Gh[(i * D + i) * 2 + 1]) < 1e-12, 'unit diagonal');
  /* Compare Frobenius distance against 1-step congruence D^{-1/2} P_+(G0) D^{-1/2} */
  const D2 = 2 * D, e0 = jacobi(embed(G0, D), D2), M1 = new Float64Array(D2 * D2), Gc = new Float64Array(2 * D * D);
  for (let i = 0; i < D2; i++) for (let j = 0; j < D2; j++) for (let q = 0; q < D2; q++) M1[i * D2 + j] += e0.V[i * D2 + q] * Math.max(e0.d[q], 0) * e0.V[j * D2 + q];
  for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) { const r = Math.sqrt(M1[i * (D2 + 1)] * M1[j * (D2 + 1)]); Gc[(i * D + j) * 2] = M1[i * D2 + j] / r; Gc[(i * D + j) * 2 + 1] = M1[(i + D) * D2 + j] / r; }
  const frob = (A, B) => Math.sqrt(A.reduce((s, v, k) => s + (v - B[k]) ** 2, 0));
  assert.ok(frob(Gh, G0) < frob(Gc, G0) - 1e-4, `Higham distance ${frob(Gh, G0).toFixed(6)} < congruence ${frob(Gc, G0).toFixed(6)}`);
}
console.log('PASS Higham Dykstra correlation-cone projection: PSD, unit diagonal, strictly closer in Frobenius norm than 1-step congruence');

/* 2 · 2D Angular–Bohr (Δm, |ΔE|) spectrogram & Cesàro–Fejér positive filter + L^∞ analytical bound */
{
  const re = new Float64Array(BASIS.length), im = new Float64Array(BASIS.length);
  re[stateOf(2, 1, -1).index] = 0.6;
  re[stateOf(3, 2, 2).index] = 0.5; im[stateOf(3, 2, 2).index] = 0.3;
  re[stateOf(4, 3, 3).index] = Math.sqrt(1 - 0.36 - 0.34);
  for (const Q of [1, 2, 4, 6]) {
    const sp = angularBohrSpectrum({ re, im, Z: 1, Q, nPhi: 128 });
    assert.ok(sp.minFejer >= -1e-14, `Cesàro–Fejér ring ρ_Q^F(φ) ≥ 0 at Q = ${Q} (min ${sp.minFejer})`);
    assert.ok(sp.supErr <= sp.bound + 1e-13, `L^∞ error ${sp.supErr} ≤ analytical bound ${sp.bound} at Q = ${Q}`);
    /* Verify ring density matches exact 3D psiAt(re, im, r* cos φ, r* sin φ, 0) */
    for (let j = 0; j < 128; j += 16) {
      const phi = 2 * Math.PI * j / 128, p = psiAt(re, im, sp.rStar * Math.cos(phi), sp.rStar * Math.sin(phi), 0);
      assert.ok(Math.abs(sp.rho[j] - (p.re ** 2 + p.im ** 2)) < 1e-13, 'ring Fourier synthesis matches 3D Hydrogen psiAt');
    }
  }
}
console.log('PASS 2D Angular–Bohr & Cesàro–Fejér: exact match to 3D Hydrogen ψ(r*, π/2, φ), ρ_Q^F ≥ 0, and sup error ≤ analytical bound');

/* 3 · Fejér–Riesz spectral factorization & Hydrogen-constrained inverse synthesis */
{
  for (const pre of COMPOSE_PRESETS) {
    const c = fejerRieszCompose({ preset: pre.id, M: 6, nShell: 7, Z: 1, nPhi: 64 });
    assert.ok(c.factorError < 5e-11, `${pre.id}: Fejér–Riesz |P(e^{iφ})|² = T_M(φ) to ${c.factorError}`);
    assert.ok(c.shellResidual < 5e-11, `${pre.id}: Hydrogen n=7 equatorial ring reproduces |P|² to ${c.shellResidual}`);
    let n2 = 0; for (let a = 0; a < BASIS.length; a++) n2 += c.re[a] ** 2 + c.im[a] ** 2;
    assert.ok(Math.abs(n2 - 1) < 1e-13, `${pre.id}: Hydrogen state normalised`);
  }
  /* Selection-rule obstruction: Trefoil (m = 3) cannot fit inside shell n = 3 (|m| ≤ 2), so shellResidual > 0.3 */
  const blocked = fejerRieszCompose({ preset: 'trefoil', M: 6, nShell: 3, Z: 1 });
  assert.ok(blocked.factorError < 1e-11, 'Fejér–Riesz polynomial itself still exact');
  assert.ok(blocked.shellResidual > 0.3, `Trefoil on n=3 reports angular-momentum obstruction (${blocked.shellResidual.toFixed(3)})`);

  /* Discontinuous spike target: Gibbs undershoot automatically repaired so |P|² ≥ 0 everywhere */
  const spike = new Float64Array(64); spike[0] = 1; spike[1] = 0.5; spike[63] = 0.5;
  const fSpike = fejerRieszFactor(spike, 6);
  assert.ok(fSpike.factorError < 1e-10, `spike factorError ${fSpike.factorError}`);
  /* a double zero on the unit circle: random targets of this kind measured up to 1.1e-5, so the tolerance is 1e-4, not the presets' 5e-11 */
  const dz = Float64Array.from({ length: 64 }, (_, j) => { const p = 2 * Math.PI * j / 64; return (1 - Math.cos(p)) * (1.5 + Math.cos(2 * p + 0.3)); });
  const fDz = fejerRieszFactor(dz, 6);
  assert.ok(fDz.factorError < 1e-4, `double zero at φ = 0: factorError ${fDz.factorError}`);
}
console.log('PASS Fejér–Riesz inverse composer: the presets to 5e-11, a double zero on the unit circle within 1e-4, n=7 Hydrogen ring synthesis, and n=3 selection-rule obstruction');
