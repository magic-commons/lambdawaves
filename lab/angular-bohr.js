/* angular-bohr.js — 2D Angular–Bohr (Δm, ΔE) spectrogram, Cesàro–Fejér positive ring filter, Higham correlation-cone
 * Dykstra projection, and Fejér–Riesz reverse-Lissajous Hydrogen wave composer (Lamb of Waves 1.1, SOL-6 §7).
 * Pure, DOM-free. */
import { BASIS, NMAX, radial, ylm, stateOf } from './hydrogen.js';

export const COMPOSE_PRESETS = [
  { id: 'eight', label: 'FIGURE-8', fn: (p) => Math.cos(p) ** 2 },
  { id: 'trefoil', label: 'TREFOIL', fn: (p) => 0.5 * (1 + Math.cos(3 * p)) },
  { id: 'cardioid', label: 'CARDIOID', fn: (p) => 0.25 * (1 + Math.cos(p)) ** 2 },
  { id: 'pinwheel', label: 'PINWHEEL', fn: (p) => Math.max(0, 1 + 0.75 * Math.cos(2 * p) + 0.55 * Math.sin(3 * p)) ** 2 },
];

/** Higham (2002) Dykstra alternating projections onto S_+^D ∩ {diag = 1} on Equalizer's 2D×2D real-symmetric embedding */
export function highamCorrelation(G, D, jacobi, maxIter = 20) {
  const D2 = 2 * D, Y = new Float64Array(D2 * D2), dS = new Float64Array(D2 * D2), X = new Float64Array(D2 * D2);
  for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) {
    const re = G[(i * D + j) * 2], im = G[(i * D + j) * 2 + 1];
    Y[i * D2 + j] = Y[(i + D) * D2 + j + D] = re; Y[(i + D) * D2 + j] = im; Y[i * D2 + j + D] = -im;
  }
  for (let it = 0; it < maxIter; it++) {
    const R = new Float64Array(D2 * D2), R0 = new Float64Array(D2 * D2);
    for (let i = 0; i < D2; i++) for (let j = i; j < D2; j++) {
      const v = 0.5 * ((Y[i * D2 + j] - dS[i * D2 + j]) + (Y[j * D2 + i] - dS[j * D2 + i]));
      R[i * D2 + j] = R[j * D2 + i] = R0[i * D2 + j] = R0[j * D2 + i] = v;
    }
    const { d, V } = jacobi(R, D2);
    X.fill(0);
    for (let q = 0; q < D2; q++) if (d[q] > 0) {
      const lam = d[q];
      for (let i = 0; i < D2; i++) { const vi = lam * V[i * D2 + q]; if (vi) for (let j = 0; j < D2; j++) X[i * D2 + j] += vi * V[j * D2 + q]; }
    }
    /* Symmetrise complex block structure [[A, −B], [B, A]] */
    for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) {
      const re = 0.25 * (X[i * D2 + j] + X[j * D2 + i] + X[(i + D) * D2 + j + D] + X[(j + D) * D2 + i + D]);
      const im = i === j ? 0 : 0.25 * (X[(i + D) * D2 + j] + X[j * D2 + i + D] - X[i * D2 + j + D] - X[(j + D) * D2 + i]);
      X[i * D2 + j] = X[(i + D) * D2 + j + D] = re; X[(i + D) * D2 + j] = im; X[i * D2 + j + D] = -im;
    }
    let diagErr = 0;
    for (let k = 0; k < D2 * D2; k++) dS[k] = X[k] - R0[k];
    Y.set(X);
    for (let i = 0; i < D; i++) {
      diagErr = Math.max(diagErr, Math.abs(X[i * D2 + i] - 1));
      Y[i * D2 + i] = Y[(i + D) * D2 + i + D] = 1; Y[(i + D) * D2 + i] = Y[i * D2 + i + D] = 0;
    }
    if (diagErr < 1e-13) break;
  }
  for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) {
    const r = i === j ? 1 : Math.sqrt(Math.max(X[i * D2 + i], 1e-30) * Math.max(X[j * D2 + j], 1e-30));
    G[(i * D + j) * 2] = i === j ? 1 : X[i * D2 + j] / r;
    G[(i * D + j) * 2 + 1] = i === j ? 0 : X[(i + D) * D2 + j] / r;
  }
}

/** Cesàro–Fejér positive ring synthesis ρ_Q^F(φ) ≥ 0 and analytical L^∞ truncation bound (SOL-6 §7.2) */
export function fejerRing(hRe, hIm, qMax, Q, nPhi = 64) {
  const Qc = Math.max(0, Math.min(qMax, Q | 0)), rho = new Float64Array(nPhi), fejer = new Float64Array(nPhi);
  let bound = 0, supErr = 0, minFejer = Infinity;
  for (let q = -qMax; q <= qMax; q++) {
    const mag = Math.hypot(hRe[q + qMax], hIm[q + qMax]), aq = Math.abs(q);
    if (aq > Qc) bound += mag; else if (aq >= 1) bound += (aq / (Qc + 1)) * mag;
  }
  for (let j = 0; j < nPhi; j++) {
    const phi = 2 * Math.PI * j / nPhi;
    let r = hRe[qMax], f = hRe[qMax];
    for (let q = 1; q <= qMax; q++) {
      const c = Math.cos(q * phi), s = Math.sin(q * phi);
      const term = 2 * (hRe[q + qMax] * c - hIm[q + qMax] * s);
      r += term;
      if (q <= Qc) f += (1 - q / (Qc + 1)) * term;
    }
    rho[j] = r; fejer[j] = Math.max(f < -1e-15 ? f : Math.max(0, f), f);
    if (f < minFejer) minFejer = f;
    supErr = Math.max(supErr, Math.abs(r - f));
  }
  return { rho, fejer, bound, supErr, minFejer };
}

/** 2D joint Angular–Bohr (Δm, |ΔE|) interference decomposition and equatorial ring moments at time t */
export function angularBohrSpectrum({ re, im, populated = null, Z = 1, gamma = null, energies = null, Q = 6, nPhi = 64 }) {
  const P = populated || BASIS.filter((s) => re[s.index] ** 2 + im[s.index] ** 2 > 1e-14).map((s) => s.index);
  const qMax = 2 * (NMAX - 1), qDisp = 6, cols = 2 * qDisp + 1;
  const hRe = new Float64Array(2 * qMax + 1), hIm = new Float64Array(2 * qMax + 1);
  if (!P.length) return { rStar: 1 / Z, qDisp, omegas: [0], grid: new Float64Array(cols), maxCell: 0, channels: 0, hRe, hIm, ...fejerRing(hRe, hIm, qMax, Q, nPhi) };
  const nTop = P.reduce((m, a) => Math.max(m, BASIS[a].n), 1), z32 = Z ** 1.5;
  let rStar = 1 / Z, bestP = -1;
  for (let s = 1; s <= 48; s++) {
    const r = (2.2 * nTop * nTop / Z) * (s / 48);
    let pr = 0; for (const a of P) { const st = BASIS[a], rv = z32 * radial(st.n, st.l, Z * r); pr += (re[a] ** 2 + im[a] ** 2) * r * r * rv * rv; }
    if (pr > bestP) { bestP = pr; rStar = r; }
  }
  const alRe = new Float64Array(P.length), alIm = new Float64Array(P.length), amp = new Float64Array(P.length), E = new Float64Array(P.length);
  P.forEach((a, i) => {
    const st = BASIS[a], g = z32 * radial(st.n, st.l, Z * rStar) * ylm(st.l, st.m, Math.PI / 2, 0).re;
    alRe[i] = re[a] * g; alIm[i] = im[a] * g;
    amp[i] = Math.hypot(re[a], im[a]);
    E[i] = energies ? energies[a] : -0.5 * Z * Z / (st.n * st.n);
  });
  const gEntry = (na, nb) => {
    if (!gamma || na === nb) return [1, 0];
    const k = ((na - 1) * NMAX + (nb - 1)) * 2;
    return [gamma[k], gamma[k + 1]];
  };
  const bands = [{ w: 0, row: new Float64Array(cols), total: 0 }];
  const findBand = (w) => {
    let b = bands.find((x) => Math.abs(x.w - w) < 1e-7);
    if (!b) { b = { w, row: new Float64Array(cols), total: 0 }; bands.push(b); }
    return b;
  };
  for (let i = 0; i < P.length; i++) for (let j = 0; j < P.length; j++) {
    const sa = BASIS[P[i]], sb = BASIS[P[j]], q = sa.m - sb.m, [gr, gi] = gEntry(sa.n, sb.n);
    /* Ring moment: Γ_{n_a n_b} α_a ᾱ_b */
    const pr = alRe[i] * alRe[j] + alIm[i] * alIm[j], pi = alIm[i] * alRe[j] - alRe[i] * alIm[j];
    hRe[q + qMax] += gr * pr - gi * pi; hIm[q + qMax] += gr * pi + gi * pr;
    const w = Math.abs(E[i] - E[j]), gm = Math.hypot(gr, gi), wt = amp[i] * amp[j] * gm;
    if (wt > 1e-15) {
      const b = findBand(w), qc = Math.max(-qDisp, Math.min(qDisp, q)) + qDisp;
      b.row[qc] += wt; b.total += wt;
    }
  }
  const zero = bands[0], rest = bands.slice(1).sort((a, b) => b.total - a.total).slice(0, 7).sort((a, b) => a.w - b.w);
  const kept = [zero, ...rest], grid = new Float64Array(kept.length * cols);
  let maxCell = 0, channels = 0;
  kept.forEach((b, r) => { for (let c = 0; c < cols; c++) { const v = b.row[c]; grid[r * cols + c] = v; if (v > maxCell) maxCell = v; if (v > 1e-12) channels++; } });
  return { rStar, qDisp, omegas: kept.map((b) => b.w), grid, maxCell, channels, hRe, hIm, ...fejerRing(hRe, hIm, qMax, Q, nPhi) };
}

/** Exact Fejér–Riesz spectral factorization T_M(φ) = |P(e^{iφ})|², P(z) = Σ_{m=0}^M p_m z^m (minimum-phase outer factor) */
export function fejerRieszFactor(samples, M = 6) {
  const N = samples.length, deg = Math.max(0, Math.min(6, M | 0)), rRe = new Float64Array(deg + 1), rIm = new Float64Array(deg + 1);
  for (let q = 0; q <= deg; q++) {
    let sr = 0, si = 0;
    for (let j = 0; j < N; j++) { const v = Math.max(0, samples[j]), ph = -2 * Math.PI * q * j / N; sr += v * Math.cos(ph); si += v * Math.sin(ph); }
    rRe[q] = sr / N; rIm[q] = q === 0 ? 0 : si / N;
  }
  if (!(rRe[0] > 1e-15)) { const z = new Float64Array(deg + 1); return { pRe: z, pIm: new Float64Array(deg + 1), rRe, rIm, factorError: 0 }; }
  /* Guarantee continuous nonnegativity of T_M(θ) on ALL θ ∈ [0, 2π) (grid scan + 4-step Newton polish on T_M'(θ) = 0) */
  const evalMin = (al) => {
    const valAt = (th) => {
      let v = rRe[0], d1 = 0, d2 = 0;
      for (let q = 1; q <= deg; q++) {
        const w = (1 - al) + al * (1 - q / (deg + 1)), c = Math.cos(q * th), s = Math.sin(q * th);
        const rq = w * rRe[q], iq = w * rIm[q], re = rq * c - iq * s, im = rq * s + iq * c;
        v += 2 * re; d1 -= 2 * q * im; d2 -= 2 * q * q * re;
      }
      return [v, d1, d2];
    };
    let mn = Infinity; const cands = [];
    for (let j = 0; j < 512; j++) { const th = 2 * Math.PI * j / 512, [v] = valAt(th); if (v < mn) mn = v; cands.push([v, th]); }
    for (const [, th0] of cands.sort((a, b) => a[0] - b[0]).slice(0, 6)) {
      let th = th0;
      for (let ns = 0; ns < 5; ns++) { const [v, d1, d2] = valAt(th); if (v < mn) mn = v; if (d2 > 1e-14) th -= d1 / d2; }
      const [vf] = valAt(th); if (vf < mn) mn = vf;
    }
    return mn;
  };
  const mn0 = evalMin(0);
  if (mn0 < -1e-11 * rRe[0]) {
    let lo = 0, hi = 1;
    for (let it = 0; it < 44; it++) { const mid = 0.5 * (lo + hi); if (evalMin(mid) >= 1e-14 * rRe[0]) hi = mid; else lo = mid; }
    for (let q = 1; q <= deg; q++) { const w = (1 - hi) + hi * (1 - q / (deg + 1)); rRe[q] *= w; rIm[q] *= w; }
  }
  const floor = evalMin(0); if (floor < 0) rRe[0] += -floor + 1e-15 * rRe[0];
  let d = deg; while (d > 0 && Math.hypot(rRe[d], rIm[d]) <= 1e-14 * rRe[0]) d--;
  const pRe = new Float64Array(deg + 1), pIm = new Float64Array(deg + 1);
  if (d === 0) { pRe[0] = Math.sqrt(rRe[0]); return { pRe, pIm, rRe, rIm, factorError: 0 }; }
  /* Monic reciprocal polynomial Q(z) = Σ_{k=0}^{2d} a_k z^k, a_k = r_{k−d} / r_d */
  const m = 2 * d, aRe = new Float64Array(m + 1), aIm = new Float64Array(m + 1), rd2 = rRe[d] ** 2 + rIm[d] ** 2;
  for (let k = 0; k <= m; k++) {
    const q = k - d, vr = rRe[Math.abs(q)], vi = q >= 0 ? rIm[q] : -rIm[-q];
    aRe[k] = (vr * rRe[d] + vi * rIm[d]) / rd2; aIm[k] = (vi * rRe[d] - vr * rIm[d]) / rd2;
  }
  /* Synchronous Durand–Kerner root solver (preserves Vieta sum Σ z_k = −a_{m−1} at every step!) */
  const zRe = new Float64Array(m), zIm = new Float64Array(m), dRe = new Float64Array(m), dIm = new Float64Array(m);
  for (let k = 0; k < m; k++) { const rad = 0.86 + 0.029 * k, ang = 2 * Math.PI * k / m + 0.173; zRe[k] = rad * Math.cos(ang); zIm[k] = rad * Math.sin(ang); }
  for (let it = 0; it < 200; it++) {
    let stepMax = 0;
    for (let k = 0; k < m; k++) {
      let qr = aRe[m], qi = aIm[m];
      for (let j = m - 1; j >= 0; j--) { const tr = qr * zRe[k] - qi * zIm[k] + aRe[j]; qi = qr * zIm[k] + qi * zRe[k] + aIm[j]; qr = tr; }
      let dr = 1, di = 0;
      for (let j = 0; j < m; j++) if (j !== k) {
        const xr = zRe[k] - zRe[j], xi = zIm[k] - zIm[j];
        const tr = dr * xr - di * xi; di = dr * xi + di * xr; dr = tr;
      }
      const dn = dr * dr + di * di || 1e-300;
      dRe[k] = (qr * dr + qi * di) / dn; dIm[k] = (qi * dr - qr * di) / dn;
      stepMax = Math.max(stepMax, Math.hypot(dRe[k], dIm[k]));
    }
    for (let k = 0; k < m; k++) { zRe[k] -= dRe[k]; zIm[k] -= dIm[k]; }
    if (stepMax < 1e-15) break;
  }
  /* Select d roots in |z| ≥ 1: cluster unit-circle multiple roots (2μ-gon around z₀) → μ copies of Vieta centroid */
  const roots = Array.from({ length: m }, (_, k) => ({ re: zRe[k], im: zIm[k], r: Math.hypot(zRe[k], zIm[k]), ang: Math.atan2(zIm[k], zRe[k]) }));
  const onC = roots.filter((z) => Math.abs(z.r - 1) <= 5e-3).sort((a, b) => a.ang - b.ang);
  let out = roots.filter((z) => z.r > 1 + 5e-3);
  if (onC.length % 2 === 0 && out.length + onC.length / 2 === d) {
    if (onC.length) {
      const clusters = [[onC[0]]];
      for (let k = 1; k < onC.length; k++) {
        if (Math.hypot(onC[k].re - onC[k - 1].re, onC[k].im - onC[k - 1].im) < 2e-2) clusters.at(-1).push(onC[k]);
        else clusters.push([onC[k]]);
      }
      if (clusters.length > 1 && Math.hypot(onC[0].re - onC.at(-1).re, onC[0].im - onC.at(-1).im) < 2e-2) {
        clusters[0].unshift(...clusters.pop());
      }
      if (clusters.every((cl) => cl.length % 2 === 0)) {
        const derivAt = (ord, zr, zi) => {
          let rr = 0, ri = 0;
          for (let k = m; k >= ord; k--) {
            let f = 1; for (let j = 0; j < ord; j++) f *= k - j;
            const tr = rr * zr - ri * zi + f * aRe[k]; ri = rr * zi + ri * zr + f * aIm[k]; rr = tr;
          }
          return [rr, ri];
        };
        for (const cl of clusters) {
          let zr = 0, zi = 0; for (const z of cl) { zr += z.re / cl.length; zi += z.im / cl.length; }
          const ord = cl.length - 1;   // Q^{(ord)} has a SIMPLE root at a cl.length-fold root of Q!
          for (let ns = 0; ns < 4; ns++) {
            const [fr, fi] = derivAt(ord, zr, zi), [gr, gi] = derivAt(ord + 1, zr, zi), gd = gr * gr + gi * gi;
            if (!(gd > 1e-24)) break;
            zr -= (fr * gr + fi * gi) / gd; zi -= (fi * gr - fr * gi) / gd;
          }
          const nr = Math.hypot(zr, zi) || 1, ur = zr / nr, ui = zi / nr;
          const [q0r, q0i] = derivAt(0, ur, ui);
          if (Math.hypot(q0r, q0i) < 1e-9 * (1 + Math.hypot(aRe[0], aIm[0]))) {
            for (let q = 0; q < cl.length / 2; q++) out.push({ re: ur, im: ui });
          } else {
            out.push(...[...cl].sort((a, b) => b.r - a.r).slice(0, cl.length / 2));
          }
        }
      } else {
        for (let k = 0; k < onC.length; k += 2) {
          const mr = 0.5 * (onC[k].re + onC[k + 1].re), mi = 0.5 * (onC[k].im + onC[k + 1].im), nr = Math.hypot(mr, mi) || 1;
          out.push({ re: mr / nr, im: mi / nr });
        }
      }
    }
  } else out = [...roots].sort((a, b) => b.r - a.r).slice(0, d);
  let cRe = [1], cIm = [0];
  for (const rt of out) {
    const nr = new Array(cRe.length + 1).fill(0), ni = new Array(cIm.length + 1).fill(0);
    for (let j = 0; j < cRe.length; j++) {
      nr[j + 1] += cRe[j]; ni[j + 1] += cIm[j];
      nr[j] -= cRe[j] * rt.re - cIm[j] * rt.im; ni[j] -= cRe[j] * rt.im + cIm[j] * rt.re;
    }
    cRe = nr; cIm = ni;
  }
  let n2 = 0; for (let j = 0; j <= d; j++) n2 += cRe[j] ** 2 + cIm[j] ** 2;
  const sc = Math.sqrt(rRe[0] / (n2 || 1));
  const j0 = cRe.findIndex((v, j) => Math.hypot(v, cIm[j]) > 1e-12);
  const ph0 = j0 >= 0 ? -Math.atan2(cIm[j0], cRe[j0]) : 0, cp = Math.cos(ph0), sp = Math.sin(ph0);
  for (let j = 0; j <= d; j++) { pRe[j] = sc * (cRe[j] * cp - cIm[j] * sp); pIm[j] = sc * (cRe[j] * sp + cIm[j] * cp); }
  let factorError = 0;
  for (let q = 0; q <= deg; q++) {
    let ar = 0, ai = 0;
    for (let j = 0; j <= deg - q; j++) { ar += pRe[j + q] * pRe[j] + pIm[j + q] * pIm[j]; ai += pIm[j + q] * pRe[j] - pRe[j + q] * pIm[j]; }
    factorError = Math.max(factorError, Math.hypot(ar - rRe[q], ai - rIm[q]) / rRe[0]);
  }
  return { pRe, pIm, rRe, rIm, factorError };
}

/** Synthesise the minimum-L²-norm Hydrogen superposition in shell `nShell` matching target angular ring ρ(φ) (SOL-6 §7.4) */
export function fejerRieszCompose({ target = null, preset = null, M = 6, nShell = 5, Z = 1, nPhi = 64 } = {}) {
  const pre = preset ? COMPOSE_PRESETS.find((p) => p.id === preset) : null;
  const samples = Float64Array.from({ length: nPhi }, (_, j) => (target ? Math.max(0, target[j % target.length]) : pre ? pre.fn(2 * Math.PI * j / nPhi) : 1));
  const n0 = Math.max(1, Math.min(NMAX, Math.round(nShell))), deg = Math.max(0, Math.min(6, M | 0)), rStar = n0 * n0 / Z, z32 = Z ** 1.5;
  const { pRe, pIm, factorError } = fejerRieszFactor(samples, deg);
  const re = new Float64Array(BASIS.length), im = new Float64Array(BASIS.length);
  for (let m = 0; m <= Math.min(deg, n0 - 1); m++) {
    const ls = [], gs = []; let g2 = 0;
    for (let l = m; l < n0; l += 2) { const g = z32 * radial(n0, l, Z * rStar) * ylm(l, m, Math.PI / 2, 0).re; ls.push(l); gs.push(g); g2 += g * g; }
    if (!(g2 > 1e-30)) continue;
    ls.forEach((l, i) => { const idx = stateOf(n0, l, m).index, w = gs[i] / g2; re[idx] = w * pRe[m]; im[idx] = w * pIm[m]; });
  }
  let norm2 = 0; for (let a = 0; a < BASIS.length; a++) norm2 += re[a] ** 2 + im[a] ** 2;
  const inv = norm2 > 0 ? 1 / Math.sqrt(norm2) : 0;
  if (inv) for (let a = 0; a < BASIS.length; a++) { re[a] *= inv; im[a] *= inv; }
  else re[0] = 1;
  /* Evaluate ideal |P(e^{iφ})|² and actual Hydrogen |ψ_H(r_*, π/2, φ)|² on the equatorial Bohr ring */
  const idealRho = new Float64Array(nPhi), hydrogenRho = new Float64Array(nPhi);
  const active = BASIS.filter((s) => re[s.index] || im[s.index]);
  for (let j = 0; j < nPhi; j++) {
    const phi = 2 * Math.PI * j / nPhi;
    let pr = 0, pi = 0, hr = 0, hi = 0;
    for (let m = 0; m <= deg; m++) { const c = Math.cos(m * phi), s = Math.sin(m * phi); pr += pRe[m] * c - pIm[m] * s; pi += pRe[m] * s + pIm[m] * c; }
    idealRho[j] = pr * pr + pi * pi;
    for (const st of active) {
      const g = z32 * radial(st.n, st.l, Z * rStar) * ylm(st.l, st.m, Math.PI / 2, 0).re;
      const c = Math.cos(st.m * phi), s = Math.sin(st.m * phi), cr = re[st.index] * g, ci = im[st.index] * g;
      hr += cr * c - ci * s; hi += cr * s + ci * c;
    }
    hydrogenRho[j] = hr * hr + hi * hi;
  }
  const normMean = (a) => { const m = a.reduce((s, v) => s + v, 0) / a.length || 1; return a.map((v) => v / m); };
  const tN = normMean(samples), iN = normMean(idealRho), hN = normMean(hydrogenRho);
  const relL2 = (u, v) => { let d2 = 0, v2 = 0; for (let j = 0; j < nPhi; j++) { d2 += (u[j] - v[j]) ** 2; v2 += v[j] ** 2; } return Math.sqrt(d2 / (v2 || 1)); };
  return { re, im, pRe, pIm, nShell: n0, rStar, samples, idealRho, hydrogenRho, factorError,
    shellResidual: relL2(hN, iN), totalResidual: relL2(hN, tN), activeModes: active.length };
}
