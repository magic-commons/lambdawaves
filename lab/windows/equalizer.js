/* lab/windows/equalizer.js — THE BEAT EQUALIZER window (`equalizer`): SHELLS, the Δm × ΔE beat map, COMPOSE, its AUDIO IN and THE CHORD; returns syncEq for the loop. */
import { TIER } from '../tier.js';
import { el, sw, seg, knob, readout, group, fader, stepper, hint } from '../mir/kit.js';
import { createEqualizer, EQ_PRESETS, EQ_SHELLS } from '../equalizer.js'; import { createEqAudio } from '../eq-audio.js'; import { createChord } from '../chord-audio.js';
import { angularBohrSpectrum, fejerRieszCompose, COMPOSE_PRESETS } from '../angular-bohr.js';
import { VIEW } from '../field.js';
import { BASIS } from '../hydrogen.js';
import { getHamiltonian, getZ } from '../hamiltonian.js';
import { keepT } from './spectrum.js';
export function createEqualizerCard(app) {
  const { ui, device, reg, hNote, clock, appPlay, sturm, mat, rates } = app, { schedule, MOTION } = app.loop, { rack } = app.host, { field } = app.ctl, { wSpec } = app.w;   // backward
  const wEq = device({ id: 'equalizer', eyebrow: 'EQUALIZER', status: '', closed: true, onPower: () => syncEq(false) }); rack.appendChild(wEq.root);
  const eq = app.state.eq = createEqualizer(), gEq = group(wEq.body, '');
  let viewMode = 'shells', fejerQ = 6, compPreset = 'eight', compN = 5, lastComp = null, dragging = false;
  const NPHI = 64, compSamples = Float64Array.from({ length: NPHI }, (_, j) => COMPOSE_PRESETS[0].fn(2 * Math.PI * j / NPHI));
  const modeRow = el('div', 'row tight fit', gEq), eqHead = el('div', 'row tight eq-head', gEq), bohrHead = el('div', 'row tight fit', gEq), compHead = el('div', 'row tight fit eq-comp', gEq);
  bohrHead.hidden = compHead.hidden = true;
  const modeSeg = seg({ aria: 'Equalizer view', value: 'shells', options: [
    { id: 'shells', label: 'SHELLS', title: '7×7 shell coherence mixer' },
    { id: 'bohr', label: 'Δm × ΔE', title: 'The beats by Δm and by energy' },
    { id: 'compose', label: 'COMPOSE', title: 'Draw a ring for hydrogen to play' }],
    onChange: (v) => { viewMode = v; eqHead.hidden = rFd.hidden = v !== 'shells'; bohrHead.hidden = v !== 'bohr'; compHead.hidden = v !== 'compose';
      eqNote.textContent = v === 'shells' ? 'the beats fade, the shells stay' : v === 'bohr' ? 'the beats by Δm and by energy, and the ring they draw, never below zero' : 'drag on the ring to draw a shape; one hydrogen shell plays it';
      if (v === 'compose' && !lastComp) lastComp = fejerRieszCompose({ target: compSamples, M: 6, nShell: compN, Z: getZ(), nPhi: NPHI });
      eqKey = ''; syncEq(false); } });
  modeRow.appendChild(modeSeg.root);
  const mix = el('div', 'eq-mix', gEq), eqCv = el('canvas', 'eq-grid', mix); eqCv.setAttribute('role', 'img'); eqCv.setAttribute('aria-label', 'EQUALIZER: the shell grid, the beat map, or the ring COMPOSE draws on');
  const eqStep = stepper({ aria: 'Equalizer preset', items: EQ_PRESETS.map((p) => ({ id: p.id, label: p.label })), value: eq.preset, cls: 'mol-step', onChange: (id) => { eq.setPreset(id); syncEq(true); hNote(); } });
  ui.eqPick = (id) => { eqStep.set(id); eq.setPreset(id); syncEq(true); hNote(); };   // 0.6.6 G1: the stepper's road for THE VERB TABLE's switch
  const eqRo = readout({ label: 'PURITY', value: '1.000', sub: 'pure' }), rFd = el('div', 'eq-faders', mix);
  const eqFd = Array.from({ length: EQ_SHELLS }, (_, i) => i).map((i) => fader({ label: 'n ' + (i + 1), min: 0, max: 1, value: 1, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => { eq.setGain(i, v); syncEq(true); }, onChange: hNote }));
  eqHead.append(eqStep.root, eqRo.root); eqFd.forEach((f, i) => { hint(f.root, 'Shell n = {n} · lower it to fade its beats', { n: i + 1 }); rFd.appendChild(f.root); });   // 039 V7: the label is hidden (skin.css), the hint says n
  /* Δm × ΔE: the Fejér cutoff Q and its error bound */
  const qKnob = knob({ label: 'FEJÉR Q', min: 1, max: 12, step: 1, value: fejerQ, title: 'Cesàro–Fejér angular cutoff Q', fmt: (v) => 'Q = ' + Math.round(v), onInput: (v) => { fejerQ = Math.round(v); eqKey = ''; syncEq(false); } });
  const bohrRo = readout({ label: 'FEJÉR BOUND', cls: 'wide', value: '0.00', sub: 'ρ_Q(φ) ≥ 0' });
  bohrHead.append(qKnob.root, bohrRo.root);
  /* COMPOSE: a drawn ring played by one hydrogen shell; a drag composes at most once a frame */
  const applyCompose = (commit) => {
    if (whyNow()) return;
    const res = lastComp = fejerRieszCompose({ target: compSamples, M: 6, nShell: compN, Z: getZ(), nPhi: NPHI });
    if (reg.transition) reg.clearTransition(clock.t);
    reg.setAnchorAt(res.re, res.im, clock.t); app.state.lastNmax = -1;
    schedule(TIER.REBUILD); eqKey = ''; syncEq(false);
    if (commit) hNote();
  };
  const compStep = stepper({ aria: 'Compose shape', items: [...COMPOSE_PRESETS.map((p) => ({ id: p.id, label: p.label })), { id: 'custom', label: 'CUSTOM' }], value: compPreset, cls: 'mol-step',
    onChange: (id) => { compPreset = id; const p = COMPOSE_PRESETS.find((x) => x.id === id); if (p) { for (let j = 0; j < NPHI; j++) compSamples[j] = p.fn(2 * Math.PI * j / NPHI); applyCompose(true); } } });
  compStep.root.title = 'Target angular density profile';
  const nKnob = knob({ label: 'SHELL n', min: 2, max: 7, step: 1, value: compN, title: 'Carrier Hydrogen shell n (|m| < n)', fmt: (v) => 'n = ' + Math.round(v),
    onInput: (v) => { compN = Math.round(v); applyCompose(false); }, onChange: () => hNote() });
  const compRo = readout({ label: 'RESIDUAL', cls: 'wide', value: '0.0%', sub: 'against the drawn ring' });
  let composeDue = false; const composeSoon = () => { if (composeDue) return; composeDue = true; requestAnimationFrame(() => { composeDue = false; applyCompose(false); }); };
  compHead.append(compStep.root, nKnob.root, compRo.root);
  const paintStrokeAt = (e) => {
    const r = eqCv.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = 0.42 * Math.min(r.width, r.height);
    if (!(R > 4)) return;
    const dx = e.clientX - cx, dy = cy - e.clientY, ang = (Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI), amp = Math.min(1, Math.max(0.02, Math.hypot(dx, dy) / R));
    const idx = Math.round(ang / (2 * Math.PI) * NPHI) % NPHI;
    for (const [d, w] of [[-1, 0.4], [0, 1], [1, 0.4]]) { const k = (idx + d + NPHI) % NPHI; compSamples[k] = compSamples[k] * (1 - w) + amp * w; }
    if (compPreset !== 'custom') { compPreset = 'custom'; compStep.set('custom'); }
    composeSoon();
  };
  eqCv.addEventListener('pointerdown', (e) => { if (viewMode !== 'compose' || whyNow()) return; dragging = true; eqCv.setPointerCapture(e.pointerId); paintStrokeAt(e); });
  eqCv.addEventListener('pointermove', (e) => { if (dragging && viewMode === 'compose') paintStrokeAt(e); });
  const endDrag = () => { if (!dragging) return; dragging = false; hNote(); };
  eqCv.addEventListener('pointerup', endDrag); eqCv.addEventListener('pointercancel', endDrag);
  /* 017 X1 · AN EFFECT SHOWS ITS WINDOW: × or POWER OFF stands the table down (syncEq's `why`); a reopen re-arms it from the knobs */
  for (const t of ['devclose', 'devopen']) wEq.root.addEventListener(t, () => syncEq(false));   // 044 A2: the power press is the card's `onPower`, above
  const aud = createEqAudio(app, { eq, host: gEq, sync: () => { eqKey = ''; syncEq(false); } });   // iteration 002: AUDIO IN (lab/eq-audio.js)
  const eqNote = el('div', 'note', gEq); eqNote.textContent = 'the beats fade, the shells stay';
  /* 0.6.4 S2 · THE CHORD (lab/chord-audio.js): SOUND and LEVELS · BEATS, shown only while SETTINGS › AUDIO is on; not saved (a hand press each session) */
  const chord = app.state.chord = createChord({ reg, clock, motion: MOTION, onPlay: appPlay.onChange }), snd = el('div', null, gEq), sndCap = el('div', 'note', null), paintChord = () => { sndCap.textContent = chord.caption; };
  const sndSw = sw({ label: 'SOUND', value: false, title: 'SOUND · the populated levels as tones', onChange: (v) => { chord.set({ on: v }); paintChord(); } });
  sndSw.root.dataset.keyAction = 'eq.sound';   // 021 I1: the action presses it
  el('div', 'row tight fit', snd).append(sndSw.root, seg({ label: '', value: 'levels', options: [{ id: 'levels', label: 'LEVELS' }, { id: 'beats', label: 'BEATS' }], onChange: (v) => { chord.set({ mode: v }); paintChord(); } }).root); snd.append(sndCap); snd.hidden = true; sndSw.setDisabled(true);
  ui.setAudio = (v) => { snd.hidden = !v; sndSw.setDisabled(!v); if (!v && sndSw.get()) { sndSw.set(false); chord.set({ on: false }); } chord.retune(); paintChord(); };
  let eqKey = '', eqT = null, eqMode = 0;
  const whyNow = () => { const H = getHamiltonian(); return app.state.chem && app.state.chem.on ? 'MOLECULES owns the field' : wEq.root.classList.contains('closed') || wEq.root.classList.contains('off') ? 'its window is closed or off' : sturm.P ? 'STURMIAN is on' : H.id !== 'hydrogen' ? 'the operator is not HYDROGEN' : H.mass ? H.mass + ' (its beats are written at μ = mₑ)' : app.state.space !== 'x' ? 'momentum space is on' : ''; };
  function syncEq(hand) {
    if (chord.retune() && !snd.hidden) paintChord();   // S2: keyed on version, RATE, mode — the bank moves only on change
    const why = whyNow(), liveBohr = viewMode === 'bohr' && !why && clock.playing;
    const key = why + viewMode + ':' + fejerQ + ':' + compN + ':' + eq.preset + eq.gains.join() + reg.version + (liveBohr ? ':' + clock.t.toFixed(2) : '');
    if (key === eqKey) return; eqKey = key;
    const P = reg.populated(), pops = reg.re0.map((r, a) => r * r + reg.im0[a] ** 2), w = new Array(EQ_SHELLS).fill(0); for (const a of P) w[BASIS[a].n - 1] += pops[a];
    const t = why ? null : eq.table({ Z: getZ(), rates, populated: P, pops }), G = t && t.gamma, m = G ? t.mode : 0;
    if (t || eqT) { field.setEqualizer(t); schedule(TIER.RECONSTRUCT); } eqT = eq.last = t;
    gEq.classList.toggle('eq-off', !!why); gEq.title = why ? 'Hydrogen only: ' + why : ''; eqFd.forEach((f, i) => { f.setDisabled(!!why || aud.on); f.set(eq.gains[i]); });
    qKnob.setDisabled(!!why); nKnob.setDisabled(!!why); compStep.setDisabled(!!why);
    eqStep.set(eq.preset); eqRo.set(G ? t.purity.toFixed(3) : '1.000'); eqRo.setSub(t && !G ? t.gate : G && t.repaired ? 'repaired to the nearest valid mix' : ['pure', 'mixture · no phase', 'signed · relative floor 2·10⁻⁴'][m]);
    if (hand && m === 2 && eqMode !== 2) { mat.view = VIEW.real; ui.viewSeg.set('real'); wSpec.setStatus('a signed table: VIEW is Re ψ, its lobes in two colours', 'live'); }
    eqMode = m; const nn = app.state.eqNoNodes = !!(G && m === 1 && t.lambdaMin > 1e-3 * t.lambda[t.lambda.length - 1]);   // E4: a positive-definite mixture has no zeros
    if (ui.vorOn) ui.vorOn.disabled = nn; if (ui.pOn) ui.pOn.setDisabled(nn);   // VORTEX's switch is its module's (no handle here)
    for (const b of [ui.vorOn, ui.pOn && ui.pOn.root]) if (b) { keepT(b, nn, `the equalized picture has no nodes (λ_min = ${nn ? t.lambdaMin.toPrecision(3) : ''})`); }
    const K = EQ_SHELLS, cell = Array.from({ length: K * K }, (_, i) => (G ? Math.hypot(G[2 * i], G[2 * i + 1]) : 1) * Math.sqrt(w[i / K | 0] * w[i % K])), top = Math.max(...cell) || 1;
    drawGrid(cell, top);
  }
  const views = new Set(); let last = null; eq.views = views; eq.redraw = () => { if (last) drawGrid(...last); };
  function drawGrid(cell, top) {
    last = [cell, top]; for (const c of views) gridOn(c, cell, top);
    if (viewMode === 'bohr') drawBohr(eqCv); else if (viewMode === 'compose') drawCompose(eqCv); else gridOn(eqCv, cell, top);
  }
  function setupCv(cv, bare) {
    const g = cv.getContext('2d'), cs = getComputedStyle(eqCv), ink = getComputedStyle(cv).color, dpr = Math.min(2, devicePixelRatio || 1);
    const css = bare ? Math.min(cv.clientWidth, cv.clientHeight) : eqCv.clientWidth || parseFloat(cs.getPropertyValue('--eq-size')), px = Math.round(css * dpr);
    if (cv.width !== px) cv.width = cv.height = px;
    const C = ['--eq-near', '--eq-mid', '--eq-far'].map((v) => cs.getPropertyValue(v).trim() || '#888');
    g.clearRect(0, 0, px, px); g.globalAlpha = 1; g.fillStyle = g.strokeStyle = ink; g.font = `${9 * dpr}px ${cs.fontFamily}`;
    return { g, ink, dpr, px, C };
  }
  function gridOn(cv, cell, top) {
    const bare = cv !== eqCv, { g: eqG, ink, dpr, px, C } = setupCv(cv, bare), pad = bare ? 0 : 14 * dpr, K = EQ_SHELLS, sz = (px - pad) / K, gap = Math.max(1, 2 * dpr), r = 3 * dpr;
    const box = (x, y, w, h) => { eqG.beginPath(); if (eqG.roundRect) eqG.roundRect(x, y, w, h, r); else eqG.rect(x, y, w, h); };
    eqG.textAlign = 'center'; eqG.textBaseline = 'middle';
    if (!bare) for (let i = 0; i < K; i++) { eqG.globalAlpha = 0.5; eqG.fillText(String(i + 1), pad + (i + 0.5) * sz, pad / 2); eqG.fillText(String(i + 1), pad / 2, pad + (i + 0.5) * sz); }
    cell.forEach((s, i) => { const n = (i / K | 0) + 1, k = i % K + 1, dE = getZ() ** 2 * Math.abs(1 / (n * n) - 1 / (k * k)) / 2, x = pad + (k - 1) * sz + gap / 2, y = pad + (n - 1) * sz + gap / 2, w = sz - gap;
      eqG.globalAlpha = 0.07; eqG.fillStyle = ink; box(x, y, w, w); eqG.fill();
      if (s > 0) { eqG.globalAlpha = s / top; eqG.fillStyle = dE < 0.0263 ? C[0] : dE < 0.113 ? C[1] : C[2]; box(x, y, w, w); eqG.fill(); }
      if (n === k) { eqG.globalAlpha = 0.35; eqG.lineWidth = dpr; box(x + dpr / 2, y + dpr / 2, w - dpr, w - dpr); eqG.stroke(); } });
    eqG.globalAlpha = 1;
  }
  function drawBohr(cv) {
    const { g, ink, dpr, px, C } = setupCv(cv, false), ct = reg.at(clock.t);
    const sp = angularBohrSpectrum({ re: ct.re, im: ct.im, populated: reg.populated(), Z: getZ(), gamma: eqT && eqT.gamma, Q: fejerQ, nPhi: NPHI });
    bohrRo.set(sp.bound > 0 ? sp.bound.toExponential(1) : '0.0', '');
    bohrRo.setSub(`${sp.channels} (Δm, ΔE) ch · r* ${sp.rStar.toFixed(1)} a₀ · Fejér ≥ 0`);
    const padL = 16 * dpr, padT = 12 * dpr, H1 = Math.round(px * 0.64), cols = 2 * sp.qDisp + 1, rows = sp.omegas.length;
    const cw = (px - padL) / cols, ch = (H1 - padT) / Math.max(1, rows), gap = Math.max(1, dpr), top = sp.maxCell || 1;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = 0.55;
    for (const q of [-6, -3, 0, 3, 6]) g.fillText((q > 0 ? '+' : '') + q, padL + (q + sp.qDisp + 0.5) * cw, padT / 2);
    for (let r = 0; r < rows; r++) {
      const rr = rows - 1 - r, w = sp.omegas[rr], y = padT + r * ch + gap / 2;
      if (r === 0 || rr === 0) { g.globalAlpha = 0.5; g.fillStyle = ink; g.fillText(w === 0 ? '0' : w.toFixed(2), padL / 2, y + (ch - gap) / 2); }
      for (let c = 0; c < cols; c++) {
        const x = padL + c * cw + gap / 2, v = sp.grid[rr * cols + c];
        g.globalAlpha = 0.07; g.fillStyle = ink; g.fillRect(x, y, cw - gap, ch - gap);
        if (v > 0) { g.globalAlpha = Math.sqrt(v / top); g.fillStyle = w === 0 ? C[0] : w < 0.06 ? C[1] : C[2]; g.fillRect(x, y, cw - gap, ch - gap); }
      }
    }
    /* Bottom strip: positive Cesàro–Fejér ρ_Q^F(φ) (filled) vs exact ρ(φ) (line) */
    const y0 = H1 + 6 * dpr, h2 = px - y0 - 4 * dpr, pk = Math.max(...sp.rho, ...sp.fejer, 1e-30);
    g.globalAlpha = 0.25; g.fillStyle = C[0]; g.beginPath(); g.moveTo(padL, y0 + h2);
    for (let j = 0; j < NPHI; j++) g.lineTo(padL + (j / (NPHI - 1)) * (px - padL - 2 * dpr), y0 + h2 * (1 - Math.max(0, sp.fejer[j]) / pk));
    g.lineTo(px - 2 * dpr, y0 + h2); g.closePath(); g.fill();
    g.globalAlpha = 0.9; g.strokeStyle = C[2]; g.lineWidth = 1.3 * dpr; g.beginPath();
    for (let j = 0; j < NPHI; j++) { const x = padL + (j / (NPHI - 1)) * (px - padL - 2 * dpr), y = y0 + h2 * (1 - Math.max(0, sp.rho[j]) / pk); if (j) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke(); g.globalAlpha = 1;
  }
  function drawCompose(cv) {
    const { g, ink, dpr, px, C } = setupCv(cv, false);
    const res = lastComp || (lastComp = fejerRieszCompose({ target: compSamples, M: 6, nShell: compN, Z: getZ(), nPhi: NPHI }));
    compRo.set((100 * res.totalResidual).toFixed(1) + '%', res.totalResidual > 0.05 ? 'warn' : 'ok');   // how far the atom's ring is from the drawn one, whatever the shell can hold
    compRo.setSub(`shell n=${res.nShell} (|m| ≤ ${res.nShell - 1}) ${(100 * res.shellResidual).toFixed(1)}% from its ideal ring` + (res.shellResidual > 0.05 ? ', a higher |m| cut' : '') + ` · |P|² ${res.factorError.toExponential(1)}`);
    const cx = px / 2, cy = px / 2, R = 0.42 * px;
    g.globalAlpha = 0.14; g.strokeStyle = ink; g.lineWidth = dpr;
    for (const f of [0.5, 1]) { g.beginPath(); g.arc(cx, cy, R * f, 0, 2 * Math.PI); g.stroke(); }
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    const drawPolar = (arr, col, fillAlpha, dash) => {
      const pk = Math.max(...arr, 1e-12);
      g.save(); if (dash) g.setLineDash([3 * dpr, 3 * dpr]);
      g.beginPath();
      for (let j = 0; j <= NPHI; j++) {
        const k = j % NPHI, phi = 2 * Math.PI * k / NPHI, rr = R * (arr[k] / pk), x = cx + rr * Math.cos(phi), y = cy - rr * Math.sin(phi);
        if (j) g.lineTo(x, y); else g.moveTo(x, y);
      }
      if (fillAlpha > 0) { g.globalAlpha = fillAlpha; g.fillStyle = col; g.fill(); }
      g.globalAlpha = dash ? 0.65 : 0.95; g.strokeStyle = col; g.lineWidth = (dash ? 1.1 : 1.6) * dpr; g.stroke(); g.restore();
    };
    drawPolar(res.hydrogenRho, C[1], 0.22, false);
    drawPolar(compSamples, ink, 0, true);
    g.globalAlpha = 1;
  }
  return { syncEq };
}
