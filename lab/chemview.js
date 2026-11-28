/* chemview.js — THE CHEMISTRY WINDOW: contract B-H2O-8 of research/MATH-H2O-2026-09-11.md as an instrument.
 * lab/molecules.js's library, RHF through the worker, the RPA/TDA inspector beside the live δ-kick trace, the fitted
 * poles with their certificate, and the AO density on the field.  Atomic units; atoms in bohr through ANGSTROM.
 *
 * THE MOLECULE CONTROL IS A DROPDOWN (2026-09-12, Josh: "this should be a dropdown menu hehe") holding ONE SECTION of the
 * library (0.4.0 S4b: the page turner ‹ SECTION › above it), in the table's <optgroup>s, each option carrying its Cartesian AO count and lab/molecules.js's PREDICTED
 * solve time, and each over-cap or unsolvable entry disabled WITH ITS REASON on the option itself.  The node is
 * paletteview.js's `<select class="sel">` — the same element, the same class, the same 44-px seat — because the
 * lab already had a dropdown and a second one would have been a second design.  The CAP is benzene: ~1.7 s
 * predicted (COST refit 2026-10-08; 9.6 s before), 36 AOs, 42 electrons, which is the longest wait this window asks
 * anyone to accept.  Past it a molecule opens only from its LIBRARY record (0.4.0 S4a, lab/library.js): its row says
 * DOWNLOAD until the record is on this device, and its open is the worker's chem.open — no solver call.
 *
 * THE FIELD IS NOT THIS WINDOW'S (2026-09-18).  lab/molecular-session.js owns the volume; this card is a PRODUCER
 * of two of its models, 'ground' and 'tdhf', and hands it one tagged product a frame.  Nothing here calls the
 * field, so nothing here depends on the order the frame loop updates the two molecular windows in.
 *
 * THE DIVISION OF LABOUR.  Nothing here does chemistry on the frame thread: `api.solve` is rack.js's chem worker
 * road and every op lands there (SYNTHESIS decision 3 — Δt = 0.01 on screen; decision 2 — unrestarted MMUT by
 * default, Magnus-2 as the reference).  The ONE exception is the pole fit (lab/response-fit.js), which is cheap and
 * throttled, and the fallback solve, which exists only for a browser with no Worker at all and says so.
 * SCREEN ALLOCATION is ROUND 3 · SOL answer 11: the main plot is 0–1.6 hartree with the inspector, and the O 1s
 * window is a collapsible inset, off by default, on its own amplitude scale, badged as a timestep diagnostic.
 * MUST NOT CLAIM: quantitative UV/X-ray spectroscopy, ionisation, correlation beyond RHF, or nuclear motion.
 */
import { el, seg, sw, knob, trig, readout, stepper, graphHover, themeInk, fitText, nRGB, accentRGB, vividInk, hint, ariaLabel, mathPlain, arcRing } from './mir/kit.js'; import { glyphEl } from './mir/glyph.js';
import { rackPager } from './pager.js'; import { select as listSelect } from './mir/controls/select.js';
import { MOLECULES, RECORD_ONLY, RECORD_GROUP, GROUPS, SECTIONS, moleculeAtoms, moleculeCharge, optionLabel, showMs, CAP_RULE, basis631, MAX_Z } from './molecules.js';
import { statusOf, FIELD_LAW } from './status.js'; import { MAX_MOL_AO, MOL_LIMITS, setPivot } from './field.js'; import { COMPONENT_ORDER } from './md.js';   // 0.5.4 P4: the status line and capability()'s limits
import { orbitalName, forms, coreCount, symmetryDefects, subgroupOf } from './names.js'; import { sto3gH2 } from './h2ci.js'; import { h2Curve, h2Point, drawCurve } from './h2curve.js';
import { fetchRecord, installed, removeRecord, persistOnce, keepSection, storageInfo, safariTab, decodeVibrate } from './library.js'; import { aliasOf, FLASH_HZ } from './flash-law.js';
import { CATALOGUE } from './catalogue.js'; import { ATOMS } from './atoms.js';   // 0.7.4 C2 · THE SHELF: the tiles' status words, and ‹ ATOMS ›' H–Kr
import { planePoints } from './slice.js';   // iteration 005 P2: THE CONTINUITY RECORD samples PLANE's own geometry
import * as V from './volumes.js'; import { setPic } from './picker-fx.js'; import { parseLwm, rungRecord, espOf, espGrid } from './volumes-format.js'; import { BASIS_LABEL } from './latex-state.js';   // iteration 004 V2: a volume's molecule on the stage
import { fold } from './fold.js';   // 044 A3.3: MOLECULES' MORE folds through the one fold

/* ── the library, under the names this window has always used ─────────────────────────────────────────────────
 * The geometries and their sources moved to lab/molecules.js on 2026-09-12; the eight ids the laws pin are still
 * the first eight of their groups and their arrays are frozen there.  CHEM_PRESETS keeps its old shape so nothing
 * that read it has to change: `label` is the entry's formula markup, `ang` its ångström array. */
export const CHEM_PRESETS = [...MOLECULES, ...RECORD_ONLY].map((m) => ({ ...m, label: m.formula }));
const PRESET_BY_ID = new Map(CHEM_PRESETS.map((p) => [p.id, p]));

const AXES = ['x', 'y', 'z'], AXIS_N = { x: 2, y: 5, z: 6 };
const W_MAX = 1.6, CORE_LO = 19, CORE_HI = 21;              // answer 11: the valence plot, and the core inset's own window
const DTS = ['0.02', '0.01', '0.005'];
const CERT = 1e-4;                                          // the precision the fitted poles are certified AT (4ε/σ)
/* THE FIT'S WINDOW, and why it is not the whole trace.  fitPoles runs absorb.js's transform over its own ω grid,
   which is O(samples × grid): the worker's accumulated trace is capped at 2e6 and 2e6 × 1550 is three billion
   multiply-adds on the frame thread.  The fit takes the first T = 300 a.u. — 30 000 samples at Δt = 0.01, the
   ledger's own configuration, at T/τ = 12 — while the DISPLAYED curve is the worker's transform of everything. */
const FIT_CAP = 30000;
/* THE CARD'S MMUT RESTART POLICY, and it is a decision and not a dial: SYNTHESIS decision 2 (MATH-H2O, line 712)
   makes the UNRESTARTED leapfrog the default on screen, with Magnus-2 as the reference integrator.  0 means never
   restart on the wire (lab/density.js normalises it); the worker's own default for a caller that says nothing is
   still 50, and what the readout prints is whatever chem.rt.init reports back, never this constant. */
const RESTART_EVERY = 0;
/* 0.7.3 K2 · RKS LDA: PySCF's RKS lda,vwn energies on the same grid (tests/fixtures/oracles/rks-v1.json, K1's oracle), and the stand-downs' sentences (the worker's own) */
const LDA_E = { H2O: -74.73204101826778, C6H6: -227.26271535054755, N2: -107.14784546338231, CH4: -39.61684762933404, NH3: -55.29017963855679, HF: -98.24584098961836, CO2: -184.5641630932059, C2H4: -76.85777172746918 };
/* iteration 004 V2 · A VOLUME'S MOLECULE (lab/volumes.js, THE VOLUME FORMAT v1): its ladder is its record — every rung opens through chem.open, no solve */
const VOL = 'a volume molecule is its record; the live roads are the catalogue’s', LIVE = new Set(['sto-3g', '6-31+g-star']);
/* 034 F2c (Josh: "Buckyball seems like the most broken molecule"): a FRONTIER record (C₆₀: ε and a few whole columns of C, no D) says what stands
   down in one line instead of leaving KICK, RUN, TDA and VIBRATE pressable and their rows empty; nothing else is promised */
const FRONT = 'ORBITALS ONLY · DENSITY BY FACTOR · no spectrum — a frontier record carries ε and its columns of C, no density matrix: KICK, RUN, TDA, the drive and VIBRATE stand down', FRONT_HINT = 'stands down: a frontier record has no density matrix';
const LDA_RT = 'RT stands down under RKS LDA: its operators (the TDHF Fock build) are RHF\'s', LDA_TDA = 'TDA and the register stand down under RKS LDA: their operators are RHF\'s', LDA_VIB = 'VIBRATE stands down under RKS LDA: its modes and dD/dQ are RHF\'s';

export function createChem(host, api) {
  let on = false, active = api.active ? !!api.active() : true;
  let preset = 'H2O', basis = 'sto-3g', view = 'density', orbital = null, axis = 'y', method = 'rhf', kept = new Map();   // 0.7.3 K2: kept = this molecule's solves by key (RHF · UHF · LDA), so a METHOD switch back is free
  let kappa = 1e-3, speed = 10, dt = 0.01, integrator = 'mmut', tda = false, core = false, valence = false, pulse = 'none', delta = false;   // iteration 008 U: Δρ is a switch (`delta`) beside KICK, no longer a VIEW
  let sol = null, rt = null, running = false, inflight = false, said = null;   // said: 0.5.4 P4's status of what is on stage (tell)
  let solveSeq = 0, specTask = 0, spec = null, fit = null, fitErr = null, lastSpec = 0, lastFit = 0, selected = null;
  let fieldHash = null, mBuf = null, oBuf = null, dRef = null, dBuf = null, statusText = 'No molecule solved yet', pending = null;
  let vib = null, vibOn = false, vibK = 0, vibAmp = 1, vibFr = null, vibBusy = false, vibAgain = false, vibD = null, vibJ = -1, vibRate = 0, vibSh = null, vibAt = null, pendingVib = null;   // 0.7.0 V1 VIBRATE
  /* THE RESTORED ORBITAL INDEX HAS TO SURVIVE THE RE-SOLVE THAT RESTORING IT CAUSES.  A solve sets `orbital` to
     HOMO, which is right for a molecule the hand just picked and WRONG for one a file just reopened: load() puts a
     different molecule up, the solve that follows overwrote the saved index with nocc, and the round trip lost it.
     (Invisible while there were eight presets and the laws only ever restored H₂O onto H₂O.)  One pending value,
     consumed by the next solve and then cleared. */
  /* iteration 007 O (ADR-0001) · THE ORBITAL DIAL IS A STEPPED TARGET, `chem.orbital` (lab/shell/modulation.js registers it and re-registers its
     range on every landing).  `handK` is the index the HAND owns — the dial, a landing, a file, a verb; a modulator never writes it — so a
     saved orbital's name (orbitalKey) is the base's, never wherever an LFO stood at SAVE.  038 C2 · THE ROUTE TAKES THE HAND'S ROAD (Josh 11-06:
     "By hand it moves super fast and smoothly … I see no reason for it to be laggy and only 2 steps per second when in mod/clip mode"): the
     10-18 cap of one step per 334 ms is retired by his word.  Every step rebuilds the volume, so a modulator's writes still coalesce — the first
     lands at once, as the hand's does, and the rest of that frame's wait for the next one, the latest value winning — so a routed sweep steps
     every orbital it crosses at the frame's pace. */
  let curKey = '', handK = null, stepWant = null, stepHeld = false, stepFrame = 0, clamped = null, stepParked = false, stepSay = true;
  let pendingOrbital = null, pendingKey = null, wantRef = null;               // 0.4.0 S4a: the { id, hash, nameKey } a project or link named                                   // 0.4.0 S2: and a link's orbital by its S1 name, which wins over the index when the solve names it
  const keyed = (N, K) => (K && N && N.reliable && N.group === K.group ? N.mos.find((m) => m.irrep === K.irrep && m.count === K.count && (m.member || null) === (K.member || null)) || null : null);
  const subs = new Set(), notify = () => { for (const f of subs) { try { f(sol); } catch (e) { console.warn('chem subscriber', e); } } };   // the ORBITALS register listens here
  /* V2 · A VOLUME'S MOLECULE is not a preset: `volRef` holds the one on screen and `preset` is its key ('vol-1:aspirin'); `catPreset` the catalogue
     molecule a project falls back to; `volKeep` the last opened (an undo re-opens it unread); `volWant` a project's, opened on the next solve;
     `holds` the catalogue ids an INSTALLED volume carries */
  let volRef = null, volKeep = null, volWant = null, volSeq = 0, impRef = null, catPreset = preset, holds = new Map();
  /* 034 F2b · THE HAND DECIDES THE PIVOT: a molecule a HAND picked (the MOLECULE picker, the Picker, the chooser, a link, a volume) turns
     the camera about its nuclei's centroid (field.js setPivot), and so do its later landings (a basis, a method, a stretch); a landing no
     hand asked for (a restore, a project, an undo, a gate's solve; a verb picks by the hand) puts the pivot home, and MOLECULES OFF puts it home (hydrogen sits at
     the origin).  The box, the data, the records and every solve keep the catalogue's frame */
  let pivotHand = false, pivotFor = null;
  const centroidOf = (A) => { let x = 0, y = 0, z = 0; for (const a of A) { x += a.x; y += a.y; z += a.z; } const n = A.length || 1; return [x / n, y / n, z / n]; };
  const pivotTo = () => { if (sol && on && pivotFor === preset) setPivot(centroidOf(chemAtoms(preset))); else setPivot(null); };
  let loadingNow = '';   // 034 F5: what is loading (a name), '' when nothing is — ESC's stop reads it
  const loading = (v, what) => { loadingNow = v ? String(what || loadingNow || 'the load') : ''; if (api.loading) api.loading(!!v); };
  const volName = (v) => `${String(v.name).toUpperCase()} · VOL. ${v.numeral}`;
  const rungRec = () => volRef.lwm.header.rungs[basis].record;
  function chemCharge(id) { return impRef && id === impRef.key ? impRef.charge : volRef && id === volRef.key ? volRef.charge : moleculeCharge(id); }   // the card's own: shadows the module's export with a volume or imported molecule's
  /** the molecule on screen as a row the stage words, the caption and EDIT › COPY read: the catalogue's, a volume molecule's, or an imported wavefunction's */
  const row = () => (impRef ? { id: impRef.key, name: impRef.name, formula: impRef.formula, charge: impRef.charge, sub: impRef.sub } : volRef ? { id: volRef.key, name: volRef.name, formula: volRef.meta.formulaM || volRef.meta.formula, charge: volRef.charge, volume: 'VOL. ' + volRef.numeral, sub: volRef.sub } : PRESET_BY_ID.get(preset) || null);

  /** the dial's own label: knob() paints on construction and calls fmt() at once, so this is HOISTED */
  const sayOrbital = () => { if (api.say && sol && on) api.say('orbital', 'ORBITAL · ' + orbFmt(orbital), { hold: true }); };   // iteration 007: the dial under the hand, on the stage while INFORMATIONAL › ORBITAL DIAL is on; 046 R2: and MOLECULES is (a lane stepping chem.orbital under HYDROGEN says nothing)
  function orbFmt(k) { return sol ? orbitalName(sol.names, k - 1, sol.nocc) : String(k); }   // lab/names.js: '1b1 · HOMO' (a dial's text takes the plain form)
  /* ── the rows ─────────────────────────────────────────────────────────────────────────────────── */
  /* THE SECTION HEADER IS THE PAGE TURNER (0.4.0 S4b · PLAN F5, the expansion seat): ‹ SECTION › above the dropdown, which then
     holds that one section; the name, its record count and bytes, how many are on this device, and INSTALLED — the switch's lamp
     is lit when every record of the section is kept here, and its press installs them all (persist() asked once) or removes
     them.  A section with no record solves live and offers nothing to keep; in a Safari tab nothing is offered to keep (S4a: the
     M5 has not measured persist there).  The page is the molecule's own section, or the one the hand turned to — never saved.
     0.5.3 M8 (Josh: "section picker and molecules picker should look like palette window's selector"): both pickers are the kit's
     stepper, PALETTE's preset look — SECTION's name opens the kit's list; the section's record line rides its hover. Josh's rows:
     ‹ SECTION › · INSTALLED · MOLECULES ON, then the MOLECULE picker alone, then BASIS · ORBITAL, then VIEW · the chevron.
     Iteration 007 M (Josh: "move 'installed' and 'molecules on' to the top … the two pickers on top of each other … basis, view, then
     method"): INSTALLED · MOLECULES ON (`.mol-top`), then ‹ SECTION › and ‹ MOLECULE › stacked, then BASIS, VIEW (three and three),
     METHOD · VALENCE or the ORBITAL dial · the chevron.
     Iteration 008 U (Josh: "MERGE Molecules with MO-registry … put the orbital and states toggle on the same row as the 'on' switch … the
     horizontal lines underneath"): the top row is MOLECULES ON · ORBITAL | STATES (the register's seg, registerview.js seats it in `.mol-top`),
     the register's panes are `.mol-reg` right under it, and INSTALLED has left the card — a record-only molecule not yet on this device shows
     the kit's download glyph in the MOLECULE stepper's name, and a press fetches it (the DOWNLOAD road that exists). */
  let page = PRESET_BY_ID.get(preset).section, sub = '';
  const rTop = el('div', 'row tight mol-top', host), regHost = el('div', 'mol-reg', host), rH = el('div', 'row tight mol-section', host);
  /* iteration 008 V · THE LIBRARY ROAD (Josh: "upgrade the molecules picker and selector thing to make it much more elegant and feel satisfying for
     a user to load up a downloaded library").  A VOLUME IS A SHELF OF SECTIONS: after the catalogue's six, ‹ SECTION › turns the pages of every
     volume whose catalogue this device can read (on the device, or fetchable) — one page per tag, the molecule's PRIMARY tag (the catalogue's
     first), ‹ VOL. I · AMIDE ›, so a page is a shelf (≤ 252 rows today) and never the whole 2,809; a one-atom entry is an atom (the Picker's
     ATOMIC deck) and is on no page.  The MOLECULE stepper's name carries the molecule's small picture (t/<id>.webp, read only for the molecule
     chosen; a shelf tile's when it scrolls into view) and the option its formula; a molecule not on this device wears the kit's download glyph
     in the picture's seat, and a press keeps THAT molecule (volumes.js installMolecule: the fetch road's own keys, installStatus then partial) with
     the kit's ring round the glyph.  A pick opens the molecule (from this device, else the network) through openVolume, unchanged.  INSTALLED
     has left the card: the whole volume is the Picker's, a section's records too (keep() stays a verb).  The pages are read when the hand comes
     near the pickers, never at boot, and again when volumes.js says a volume changed (the Picker's INSTALL / REMOVE); the page is never saved. */
  let vPages = [], vByPage = new Map(), vMolPage = new Map(), vMols = new Map(), vKept = new Map(), vShelf = new Map(), vRead = null;
  const ONE_ATOM = /^[A-Z][a-z]?$/, plainF = (m) => mathPlain(m.formulaM || m.formula || ''), capName = (s) => (s ? String(s)[0].toUpperCase() + String(s).slice(1) : '');
  const volLabelOf = (v) => 'VOL. ' + (v.numeral || v.id), molOf = (k) => vMols.get(k.volume + ':' + k.id) || {};
  const vKey = (id) => { const i = typeof id === 'string' ? id.indexOf(':') : -1; return i > 0 ? { volume: id.slice(0, i), id: id.slice(i + 1) } : null; };   // a catalogue id never holds ':'
  const secItems = () => [...['ATOMS', ...SECTIONS].map((id) => ({ id, label: id })), ...vPages.map((p) => ({ id: p.id, label: p.label }))];
  const secStep = stepper({ aria: 'Library section', items: secItems(), value: page, cls: 'mol-step', onChange: (id) => { page = id; fillSel(); if (id === 'ATOMS') setShelf(true); } });
  const impIn = el('input', ''); impIn.type = 'file'; impIn.accept = '.fchk,.fch'; impIn.hidden = true;
  const impB = trig({ label: 'FILE', title: 'Open a .fchk wavefunction (or drop one here)', onFire: () => impIn.click() }); impB.root.dataset.keyAction = 'chem.import';
  const readImport = (f) => { if (f.size > 32 * 2 ** 20) { status(`Import refused: ${f.name} is larger than 32 MiB`, 'warn'); return; } f.text().then((t) => openWavefunction(t, f.name), (e) => status(`Could not read ${f.name}: ${String(e && e.message || e)}`, 'warn')); };
  impIn.addEventListener('change', () => { const f = impIn.files && impIn.files[0]; impIn.value = ''; if (f) readImport(f); });
  host.addEventListener('dragover', (e) => { if (e.dataTransfer && e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  host.addEventListener('drop', (e) => { const f = e.dataTransfer && [...(e.dataTransfer.files || [])].find((x) => /\.fchk?$/i.test(x.name)); if (f) { e.preventDefault(); readImport(f); } });
  rH.append(secStep.root, impB.root, impIn);
  const onSw = sw({ label: 'ON', value: false, title: 'Give the field to this molecule', onChange: (v) => { setOn(v); if (v && api.hand) api.hand(preset); } });   // 0.5.1 D2: ON with a molecule chosen is a hand pick
  rTop.appendChild(onSw.root);
  /* 022 H2 · A LABEL IS NEVER WIDER THAN ITS CONTROL: MOLECULES ON is the molecule's glyph + ON (lab/icons.js `molecule`); its name is its aria-label */
  onSw.root.insertBefore(glyphEl('molecule', 'gly gly-molecule mol-on-gly', 16), onSw.root.querySelector('.sw-lbl')); ariaLabel(onSw.root, 'MOLECULES ON');
  const r0 = el('div', 'row tight mol-r0', host);   // iteration 014 D3: the chooser's row; the CONTROL SURFACE takes the chooser (A1), so the empty row folds away (lab.css .mol-r0:empty)
  /* 0.7.4 C2 · THE SHELF: SECTION's name opens the page as TILES under the picker (formula, name, AOs, the catalogue's word, the lamp); a tap is the hand's
     pick and the shelf folds.  ‹ ATOMS ›, the first page, is the periodic table: a tile sets OPERATOR ATOM and its element (api.atom).  Alt+↓ keeps the kit's list. */
  const shelf = el('div', 'mol-shelf', host), ATOM_W = CATALOGUE.find((r) => r.id === 'atom'); shelf.id = 'mol-shelf'; shelf.hidden = true;
  secStep.name.setAttribute('aria-controls', shelf.id); secStep.root.addEventListener('click', (e) => { if (e.target.closest('.mir-step-name')) { e.stopPropagation(); setShelf(shelf.hidden); } }, true);
  /* iteration 017 R2 · THE SHELF IN PAGES (Josh: "avoid scrolling in rack windows"): the shelf shows one page of tiles that fits the card — three
     rows of a volume's pictured tiles, four of the others — under the rack pager (pager.js: the kit's page turner round the Picker's dots); it opens
     at the page holding the molecule (or element) on screen.  Only the page's tiles are made, so only its pictures are asked for. */
  let shelfAt = 0, shelfFor = null;
  const shelfPg = rackPager({ aria: 'Shelf page', cls: 'mol-shelf-pager', onPage: (k) => { shelfAt = k; shelfFill(); } });
  shelf.after(shelfPg.root);
  function setShelf(open) { shelf.hidden = !open; secStep.name.setAttribute('aria-expanded', String(open)); shelfAt = -1; shelfFill(); }
  let shelfUrls = [], shelfSeen = null;
  function shelfFill() {
    if (shelf.hidden) { shelfPg.paint(0, 0); return; } shelf.replaceChildren();
    if (shelfFor !== page) { shelfFor = page; shelfAt = -1; }   // another section opens at its own molecule's page
    for (const u of shelfUrls) URL.revokeObjectURL(u); shelfUrls = []; if (shelfSeen) { shelfSeen.disconnect(); shelfSeen = null; }
    const VP = vByPage.get(page); shelf.classList.toggle('mol-shelf-vol', !!VP);
    const rows = [];   // the page's tiles as makers, one page made at a time
    const tile = (title, lines, pick, here, off) => rows.push({ here, make: () => { const b = el('button', 'pk-c mol-tile' + (here ? ' on' : ''), shelf); b.type = 'button'; b.title = title; b.disabled = !!off;
      lines.forEach((t, i) => el(i ? 'span' : 'b', '', b, t)); b.addEventListener('click', () => { setShelf(false); pick(); }); return b; } });
    const lay = () => {
      const cols = Math.max(1, getComputedStyle(shelf).gridTemplateColumns.split(' ').filter(Boolean).length), per = cols * (VP ? 3 : 4);
      const n = Math.max(1, Math.ceil(rows.length / per)), here = rows.findIndex((r) => r.here);
      shelfAt = Math.max(0, Math.min(n - 1, shelfAt < 0 ? (here < 0 ? 0 : Math.floor(here / per)) : shelfAt));
      return { n, page: rows.slice(shelfAt * per, (shelfAt + 1) * per) };
    };
    if (VP) {   // iteration 008 V: a volume's page — each tile its picture (read as it scrolls into view), formula, name, tags and its lamp
      const kept = vKept.get(VP.vol.id) || new Set();
      shelfSeen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const i = e.target; shelfSeen.unobserve(i);
        V.picture(VP.vol.id, i.dataset.mol).then((u) => { if (!i.isConnected) { if (u.startsWith('blob:')) URL.revokeObjectURL(u); return; } if (u.startsWith('blob:')) shelfUrls.push(u); i.src = u; }, () => {}); } }, { root: shelf, rootMargin: '120px' }) : null;
      for (const m of VP.mols) {
        const key = VP.vol.id + ':' + m.id;
        tile(`${capName(m.name)} · ${volLabelOf(VP.vol)} · ${(m.tags || []).join(' · ') || 'untagged'}`,
          [plainF(m), capName(m.name), (m.tags || []).join(' · ') || '—', kept.has(m.id) ? 'INSTALLED' : 'DOWNLOAD'], () => { handPick(key); }, key === preset, false);
        const make = rows.at(-1).make;
        rows.at(-1).make = () => { const b = make(), i = el('img', 'mol-tile-pic'); i.alt = ''; i.decoding = 'async'; i.dataset.mol = m.id; b.prepend(i); if (shelfSeen) shelfSeen.observe(i);
          i.addEventListener('error', () => i.replaceWith(el('b', 'mol-tile-pic mol-tile-ph', null, plainF(m))), { once: true }); return b; };   // 018 A3: every row has its t/<id>.webp; a miss → the formula holds the square
      }
    } else if (page === 'ATOMS') ATOMS.forEach((a) => tile(`${a.name} · Z = ${a.Z} · ${a.term} · ${ATOM_W.word} · ${ATOM_W.oracle.what}`, [a.symbol, 'Z = ' + a.Z, ATOM_W.word],
      () => { if (on) setOn(false); api.atom(a.Z); }, api.atomZ() === a.Z));
    else for (const g of [...GROUPS, RECORD_GROUP]) for (const p of CHEM_PRESETS.filter((q) => q.group === g.id && q.section === page)) {
      const w = (CATALOGUE.find((r) => r.id === p.id && r.shelf === 'molecules') || {}).word || '—', lamp = p.disabled ? p.shortReason.toUpperCase() : !p.recordOnly ? 'LIVE' : have.get(p.records['sto-3g'].hash) ? 'INSTALLED' : 'DOWNLOAD';
      tile(p.name + (p.disabled ? ' — ' + p.reason : p.over ? ' — past the cap: it opens from its record' : '') + ' · ' + p.source, [p.formula, p.name, `${p.nAO} AO`, w, lamp], () => { handPick(p.id); }, p.id === preset, p.disabled);
    }
    const L = lay(); for (const r of L.page) r.make(); shelfPg.paint(shelfAt, L.n);
  }
  /* ── THE MOLECULE DROPDOWN ────────────────────────────────────────────────────────────────────────────────
   * paletteview.js:22's node and class, and its lesson too: a `<select>` fires `change` only when the VALUE
   * changes, so re-picking what you are already on fires nothing.  Here that is correct rather than a trap —
   * `solve()` returns the cached answer for the molecule already up, so a re-pick would be a no-op anyway, and
   * the one road that must still work (force a re-solve) is `__LW.chem.solve(id, { force: true })`.
   * A DISABLED option carries its reason in its own title, so the menu explains itself where it refuses.
   * 0.5.3 M8: the select IS the kit stepper's name (PALETTE's ‹ NAME ›): the arrows (and ← →) walk the page's enabled rows as a hand pick. */
  const mStep = stepper({ aria: 'Molecule', list: false, items: [], value: preset, cls: 'mol-step mol-pick', onChange: (id) => { mSel.value = id; handPick(id); } });
  r0.appendChild(mStep.root);
  /* 022 P3 · A POPUP WEARS THE SKIN: the chooser is the kit's select() — its list the menu pane, 44-px rows, each molecule's picture at its
     left (loaded lazily, only when the list opens), a group's name a row that is never chosen; no native <select>.  `mSel` keeps the old
     reads: value (set: chosen only when it is on this page) · options (the rows) · selectedIndex = −1 (nothing chosen) */
  let mRows = [];
  const mList = listSelect({ aria: 'Molecule', items: [], value: preset, cls: 'mol-sel', repick: true, onChange: (id) => { mStep.set(id); rowPic(); handPick(id); } });   // a hand press: a DOWNLOAD row installs (and asks persist once)
  const mSel = { get value() { return mList.get() || ''; }, set value(id) { mList.set(mRows.some((r) => r.id === id && !r.coming) ? id : null); }, set selectedIndex(_) { mList.set(null); }, get options() { return mRows; } };
  /* iteration 008 U · THE DOWNLOAD GLYPH: the molecule chosen is a record not yet on this device — the kit's `download` beside its name, a press fetches
     it (checked against its sha-256 name, persist asked once) and opens it: the same road a DOWNLOAD row's pick takes */
  const dlB = trig({ glyph: 'download', word: false, label: 'Download this molecule’s record', cls: 'mol-dl' }).root; dlB.hidden = true;   // 044 A8 (L89): the kit's glyph trig
  /* iteration 008 V: the glyph sits in the PICTURE's seat (left of the name) and wears the kit's ring (arcRing) while a molecule is kept; the
     picture is the molecule's own (a volume's t/<id>.webp, the catalogue's img/menu/<id>.webp), read for the molecule chosen only.  037 D3 (Josh 11-05: "Let it
     show the perspective diagram instead"): it is the molecule's DIAGRAM — the catalogue's img/menu/<id>.diagram.svg, a volume page's when the page
     carries one (volumes.js picture 'labels'), else the plain picture — drawn in the CSB's ink (picker-fx.js setPic) */
  const pic = el('img', 'mol-thumb'); pic.alt = ''; pic.decoding = 'async'; pic.hidden = true;
  const ring = arcRing(dlB); mStep.name.replaceChildren(pic, dlB, mList.root);
  let picFor = null, picUrl = null, dlBusy = false, near = false;   // near: the hand has come to the pickers (or picked) — no picture is fetched before, so a boot reads nothing (a DATA fetch would make lw-data-v1)
  pic.addEventListener('load', () => { if (pic.getAttribute('src')) pic.hidden = false; }); pic.addEventListener('error', () => { const u = pic.getAttribute('src') || ''; if (u.endsWith('.diagram.svg')) setPic(pic, u.slice(0, -12) + '.webp'); else pic.hidden = true; });
  const ringTo = (r) => { if (r === null) { delete dlB.dataset.busy; ring.set(0); return; } dlB.dataset.busy = ''; ring.set(360 * Math.min(1, Math.max(0.02, r))); };
  dlB.addEventListener('click', (e) => { e.stopPropagation(); const id = mSel.value; if (!id || dlBusy) return; const k = vKey(id);
    if (k) { keepMolecule(k); return; }
    dlBusy = true; dlB.disabled = true; ringTo(0); Promise.resolve(handPick(id)).then(() => lamps()).finally(() => { dlBusy = false; dlB.disabled = false; ringTo(null); rowPic(); }); });
  function rowPic() {
    const id = mSel.value, k = vKey(id), P = !k && id ? PRESET_BY_ID.get(id) : null;
    /* 039 X5: the time the chip's face left.  039 F2 (X-REVIEW #4: "the cap is benzene" on all 64 chips, a phrase WALK-D could not read): a live
       molecule's chip says its name and its time; the cap is said once, as the select's help where no time is (a record, a volume's molecule),
       in a newcomer's words (022 H1: one line; the rule in full is the window's note, below) — fillSel's header() always comes here */
    if (P && !P.recordOnly && Number.isFinite(P.predictedMs)) hint(mList.button, '{name} · computed in about {t}', { name: capName(P.name), t: showMs(P.predictedMs) });
    else hint(mList.button, 'Over the cap (slower than benzene): greyed, or a download');
    let glyph = false, src = null;
    if (k) {
      const v = vShelf.get(k.volume), kept = vKept.get(k.volume);
      if (!v || !kept) ensureVol(k.volume);
      else if (kept.has(k.id)) src = 'vol';
      else if (v.index && !safariTab()) { glyph = true; hint(dlB, `${capName(molOf(k).name || k.id)} · ${((molOf(k).bytes || 0) / 1048576).toFixed(1)} MB`); }
    } else if (P) {
      const r = P.recordOnly && P.records && P.records['sto-3g'];
      if (r && !have.get(r.hash) && !safariTab()) { glyph = true; hint(dlB, `${P.name} · ${(r.bytes / 1048576).toFixed(1)} MB`); }
      else src = './img/menu/' + P.id + '.diagram.svg';
    }
    dlB.hidden = !glyph && !dlBusy;
    if (!src || glyph || !near) { pic.hidden = true; picFor = null; return; }
    if (picFor === id) return;
    picFor = id; pic.hidden = true; pic.removeAttribute('src'); if (picUrl) { URL.revokeObjectURL(picUrl); picUrl = null; }
    if (src !== 'vol') { setPic(pic, src); return; }
    V.picture(k.volume, k.id, 'labels').then((u) => { if (picFor !== id) { if (u.startsWith('blob:')) URL.revokeObjectURL(u); return; } if (u.startsWith('blob:')) picUrl = u; setPic(pic, u); }, () => {});
  }
  /** the dropdown holds the page's section, in the table's groups; the molecule on screen stays chosen when it is on this page */
  function fillSel() {
    const rows = [], head = (w) => rows.push({ id: '#' + w, label: w, coming: true }), VP = vByPage.get(page);
    if (VP) {   // iteration 008 V: a volume's page — its molecules by name, each row its formula; the hint its tags, point group and size
      head(VP.label);
      for (const m of VP.mols) {
        const r0 = m.rungs && m.rungs['sto-3g'], why = `${capName(m.name)} · ${volLabelOf(VP.vol)} · ${(m.tags || []).join(' · ') || 'untagged'}` + (m.pg ? ' · ' + m.pg : '') + (r0 ? ` · ${r0.nAO} AO at STO-3G` : '') + ` · ${Object.keys(m.rungs || {}).length} rungs`;
        rows.push({ id: VP.vol.id + ':' + m.id, label: `${capName(m.name)} · ${plainF(m)}`, title: why, pic: V.pictureUrl(VP.vol, m) }); }
    }
    for (const g of VP ? [] : [...GROUPS, RECORD_GROUP]) {
      const list = CHEM_PRESETS.filter((p) => p.group === g.id && p.section === page);
      if (!list.length) continue;
      head(g.label);
      for (const p of list) rows.push({ id: p.id, label: optionLabel(p, !p.recordOnly || !!have.get(p.records['sto-3g'].hash)), coming: !!p.disabled,
        title: p.name + (p.disabled ? ' — ' + p.reason : '') + ' · ' + p.nAO + ' atomic orbitals' + (p.recordOnly || p.disabled ? '' : ' · computed in about ' + showMs(p.predictedMs)) + ' · ' + p.source, pic: './img/menu/' + p.id + '.webp' });   // 039 F2: the AO count the face left, in words
    }
    if (impRef) { head('IMPORTED'); rows.push({ id: impRef.key, label: `${impRef.name} · ${impRef.formula}`, title: impRef.sub }); }
    if (volRef && !(VP && vMolPage.get(volRef.key) === page)) { head('VOL. ' + volRef.numeral); rows.push({ id: volRef.key, label: volName(volRef), title: volRef.name + ' · ' + volRef.geometry }); }   // V2: the volume molecule on screen, until a catalogue pick
    mRows = rows; mList.setItems(rows); mSel.value = preset;   // turned away from the molecule on screen: nothing chosen here yet
    mStep.setItems(rows.filter((o) => !o.coming).map((o) => ({ id: o.id, label: o.label })), mSel.value || null); secStep.set(page);
    header();
  }
  /** THE HAND'S PICK (the dropdown; a notebook link, 0.5.1 D8): the solve as a press, and the app told — its head waits for this solve (D2) */
  function handPick(id) { near = true; pivotHand = true; if (api.wake) api.wake(); const k = vKey(id); if (k) return openVolume(k.volume, k.id, null, { on: false });   // iteration 008 V: a volume page's row opens its molecule (openVolume tells the app); 034 F2b: the hand's molecule takes the pivot; 038 C1: a powered-off card wakes
    const p = solve(id, { press: true }); if (api.hand) api.hand(preset); return p; }
  /* THE INSTALLED LAMP, read off the store (lw-data-v1): a record-only row says DOWNLOAD until its record is on this device, and
     the store is re-read when the menu is opened (the browser may have evicted it: then the row says DOWNLOAD again, never broken) */
  const have = new Map(), optOf = (id) => mRows.find((o) => o.id === id);
  const sectionRecs = () => CHEM_PRESETS.filter((p) => p.section === page).flatMap((p) => Object.values(p.records || {}));
  async function lamps() {
    const recs = CHEM_PRESETS.flatMap((p) => Object.values(p.records || {})), got = await Promise.all(recs.map((r) => installed(r.hash)));   // every record asked at once (the boot's and each focus's read)
    recs.forEach((r, i) => have.set(r.hash, got[i]));
    for (const p of CHEM_PRESETS) if (p.recordOnly) { const o = optOf(p.id); if (o) o.label = optionLabel(p, have.get(p.records['sto-3g'].hash)); }
    mList.setItems(mRows);
    header(); return have;
  }
  function header() {
    const VP = vByPage.get(page);
    if (VP) { const kept = vKept.get(VP.vol.id) || new Set(), here = VP.mols.filter((m) => kept.has(m.id)).length;
      sub = `${VP.mols.length} molecules · ${here} on this device · ${volLabelOf(VP.vol)}` + (VP.vol.title ? ' · ' + VP.vol.title : '');
      secStep.root.title = `${VP.label} · ${sub}`;
      shelfFill(); rowPic(); return; }
    const recs = sectionRecs(), on = recs.filter((r) => have.get(r.hash)).length, n = CHEM_PRESETS.filter((p) => p.section === page).length;
    const mb = (recs.reduce((s, r) => s + r.bytes, 0) / 1048576).toFixed(1);
    sub = page === 'ATOMS' ? `${ATOMS.length} elements, H–${ATOMS.at(-1).symbol} · ${ATOM_W.word}` : recs.length ? `${recs.length} record${recs.length > 1 ? 's' : ''} · ${mb} MB · ${on} here` : `${n} molecules, all live`;
    secStep.root.title = `${page} · ${sub}`;
    shelfFill(); rowPic();
  }
  /** a section kept or removed (library.js keepSection, the Picker's road too): the page's records fetched (each checked against its sha-256 name) and kept, or all removed */
  async function keep(v) {
    const recs = sectionRecs(), sec = page;
    const info = await keepSection(recs, v, { onStep: (k, n) => status(`installing ${sec}… ${k} of ${n}`, 'warn') }); if (info) storageNote(info);
    await lamps(); const on = recs.filter((r) => have.get(r.hash)).length;
    status(`${sec}: ${on} of ${recs.length} records on this device` + (v && on < recs.length ? ' — the rest did not download (offline?)' : ''), on === (v ? recs.length : 0) ? 'ok' : 'warn');
    return { section: sec, records: recs.length, installed: on };
  }
  fillSel(); lamps(); mList.button.addEventListener('focus', () => { lamps(); });
  /* iteration 008 V · THE PAGES: every shelf volume whose catalogue this device can read, its molecules (never a one-atom entry) by PRIMARY tag,
     alphabetical, each page's rows by name.  Read once when the hand comes near the pickers (or a hand opens a volume molecule), again after a change */
  function readPages() {
    return vRead || (vRead = (async () => {
      const s = await V.shelf().catch(() => ({ volumes: [] })), pages = [], molPage = new Map(), mols = new Map(), shelfBy = new Map(), keptBy = new Map();
      for (const v of s.volumes) {
        const idx = await V.index(v.id).catch(() => null); if (!idx) continue;   // an archive volume not on this device: no page (its file is the Picker's)
        shelfBy.set(v.id, v); keptBy.set(v.id, await V.kept(v.id).catch(() => new Set()));
        const byTag = new Map();
        for (const m of idx.molecules) { if (ONE_ATOM.test(plainF(m).trim())) continue; const t = (m.tags && m.tags[0]) || 'untagged'; if (!byTag.has(t)) byTag.set(t, []); byTag.get(t).push(m); mols.set(v.id + ':' + m.id, m); }
        for (const t of [...byTag.keys()].sort((a, b) => a.localeCompare(b, 'en'))) {
          const id = v.id + '/' + t, list = byTag.get(t).sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' }));
          pages.push({ id, vol: v, tag: t, label: `${volLabelOf(v)} · ${t.toUpperCase()}`, mols: list });
          for (const m of list) molPage.set(v.id + ':' + m.id, id);
        }
      }
      vPages = pages; vByPage = new Map(pages.map((p) => [p.id, p])); vMolPage = molPage; vMols = mols; vShelf = shelfBy; vKept = keptBy;
      applyPages(); return vPages;
    })().catch((e) => { vRead = null; console.warn('volume pages', e); return vPages; }));
  }
  function applyPages() {   // the pages into ‹ SECTION ›; the molecule on screen turns to its own page, a page that has gone turns back to the catalogue
    const onScreen = volRef && mSel.value === volRef.key && vMolPage.get(volRef.key);
    if (onScreen) page = onScreen;
    else if (!(page === 'ATOMS' || SECTIONS.includes(page) || vByPage.has(page))) page = (PRESET_BY_ID.get(catPreset) || CHEM_PRESETS[0]).section;
    secStep.setItems(secItems(), page); fillSel();
  }
  function ensureVol(volId) { readPages().then(() => { if (vShelf.has(volId) && vKept.has(volId)) rowPic(); }); }
  const approach = () => { if (!near) { near = true; rowPic(); } readPages(); };
  for (const r of [rH, r0]) { r.addEventListener('pointerenter', approach); r.addEventListener('focusin', approach); }
  /** THE GLYPH's press on a volume molecule: THAT molecule kept on this device, the kit's ring round the glyph following its bytes */
  async function keepMolecule(k) {
    if (dlBusy) return { ok: false, why: 'a molecule is being kept already' };
    const m = molOf(k), v = vShelf.get(k.volume) || { id: k.volume }, name = capName(m.name || k.id), key = k.volume + ':' + k.id;
    dlBusy = true; dlB.disabled = true; ringTo(0); if (mSel.value === key) { dlB.hidden = false; pic.hidden = true; }
    status(`keeping ${name} · ${volLabelOf(v)} on this device…`, 'warn');
    const r = await V.installMolecule(k.volume, k.id, { onProgress: (p) => { ringTo(p.ratio); } });
    if (r.ok) { ringTo(1); await new Promise((f) => setTimeout(f, 240)); }   // the full ring a beat before the picture takes the seat
    vKept.set(k.volume, await V.kept(k.volume).catch(() => vKept.get(k.volume) || new Set()));
    const st = r.ok ? await V.installStatus(k.volume).catch(() => null) : null;
    dlBusy = false; dlB.disabled = false; ringTo(null); header();
    status(r.ok ? `${name} is on this device` + (st ? ` — ${volLabelOf(v)}: ${st.n.toLocaleString('en')} of ${st.N.toLocaleString('en')} molecules here (${st.state})` : '') : `${name} was not kept: ${r.why || 'cancelled'}`, r.ok ? 'ok' : 'warn');
    return { ...r, status: st };
  }
  /* the Picker's INSTALL / REMOVE (and a molecule kept anywhere) reach the card through volumes.js' watchers: the lamps, the pages, and a removal said */
  V.watch((e) => {
    if (e.what === 'molecule') { V.kept(e.volume).then((k) => { if (vShelf.has(e.volume)) { vKept.set(e.volume, k); header(); } }, () => {}); return; }
    const was = !!vRead, mine = !!(volRef && volRef.volume === e.volume); vRead = null;
    const done = was || mine ? readPages() : Promise.resolve();
    if (e.what === 'remove' && (was || mine)) done.then(() => { const v = vShelf.get(e.volume) || { id: e.volume, numeral: mine ? volRef.numeral : null }, paged = vPages.some((p) => p.vol.id === e.volume);
      status(`${volLabelOf(v)} was removed from this device — ` + (paged ? 'its molecules wear the download glyph and open from the network' : 'its pages have left ‹ SECTION ›') + (mine ? `; ${capName(volRef.name)} stays on the stage until the next pick` : ''), 'warn'); });
  });
  const mSeg = { root: mStep.root, set(v) { const s = (PRESET_BY_ID.get(v) || {}).section || vMolPage.get(v); if (s && s !== page) { page = s; fillSel(); } if (mSel.value !== v) mSel.value = v; mStep.set(v); shelfFill(); rowPic(); }, get() { return mSel.value; }, el: mSel };
  /* V2 · THE BASIS SEG IS THE LADDER: a catalogue molecule keeps the live law (STO-3G; 6-31+G* under the cap), its other rungs from an INSTALLED volume
     holding its id; a volume molecule's every rung is its record, a rung its file lacks disabled with the header's reason */
  const B_TITLE = { 'sto-3g': 'Minimal Cartesian basis, the oracle for all eight',
    '6-31+g-star': 'Split valence + diffuse + polarisation (≤ 46 AOs)' };
  const bSeg = seg({ aria: 'BASIS', value: 'sto-3g', options: Object.entries(BASIS_LABEL).map(([id, label]) => ({ id, label, title: B_TITLE[id] || label + ': in a volume' })),
    onChange: (v) => { pressBasis(v); if (api.say) api.say('basis', 'BASIS · ' + bSeg.button(v).textContent); } });
  bSeg.root.addEventListener('pointerenter', () => { readHolds(); }); bSeg.root.addEventListener('focusin', () => { readHolds(); });   // the volumes are read when the hand comes near, never at boot
  const liveOk = (P) => (P.recordOnly ? { ok: false, nAO: P.nAO, why: `${P.name} is past the live cap and opens only from its STO-3G record; another basis would be a live solve, which is not offered` } : basis631(P.id));
  function paintBasis() {
    const P = (volRef || impRef) ? null : PRESET_BY_ID.get(preset), big = P && liveOk(P), h = P && holds.get(P.id);
    for (const b of Object.keys(BASIS_LABEL)) {
      const btn = bSeg.button(b); let why = '';
      if (impRef) why = 'imported file carries its own basis';
      else if (volRef) why = volRef.rungs.includes(b) ? '' : volRef.why[b] || 'not in this file';
      else if (b === 'sto-3g' || (b === '6-31+g-star' && big.ok)) why = '';
      else if (h && h.rungs.includes(b)) why = '';
      else why = b === '6-31+g-star' ? big.why : 'in a volume';
      btn.disabled = !!why; btn.title = btn.dataset.help = why || (volRef ? `${BASIS_LABEL[b]} · ${volName(volRef)}'s record, no solve` : B_TITLE[b] && (b === 'sto-3g' || big.ok) ? B_TITLE[b] : `${BASIS_LABEL[b]} · from VOL. ${h.numeral}'s record, no solve`);
    }
  }
  /** a press on the ladder: a volume molecule opens that rung; a catalogue molecule solves live where the law allows, else opens it from the volume that holds it */
  function pressBasis(v) {
    if (!BASIS_LABEL[v]) return Promise.resolve(null);
    if (impRef) { bSeg.set(basis); return Promise.resolve(null); }
    const P = volRef ? null : PRESET_BY_ID.get(preset), h = P && holds.get(P.id);
    if (volRef ? volRef.rungs.includes(v) : v === 'sto-3g' || (v === '6-31+g-star' && liveOk(P).ok)) { basis = v; return solve(preset); }
    if (h && h.rungs.includes(v)) return openVolume(h.volume, h.id, v);
    bSeg.set(basis); return Promise.resolve(null);
  }
  /** the catalogue ids an INSTALLED volume holds, with their rungs (the index's) */
  async function readHolds() {
    const next = new Map(), s = await V.shelf().catch(() => ({ volumes: [] }));
    for (const v of s.volumes) {
      const st = await V.installStatus(v.id).catch(() => null), idx = st && st.state === 'installed' ? await V.index(v.id).catch(() => null) : null;
      for (const m of (idx && idx.molecules) || []) if (PRESET_BY_ID.has(m.id) && !next.has(m.id)) next.set(m.id, { volume: v.id, numeral: v.numeral, id: m.id, rungs: Object.keys(m.rungs || {}) });
    }
    holds = next; paintBasis(); return holds;
  }
  paintBasis();
  const r1 = el('div', 'row tight', host), rV = el('div', 'row tight', host), rM = el('div', 'row tight fit mol-mrow', host);   // iteration 007 M: BASIS, VIEW, then METHOD with the dial's seat and the chevron
  r1.appendChild(bSeg.root);
  /* 0.7.3 K2 · METHOD beside BASIS: RHF · LDA, and U2's UHF on H₂ (folded in here); an open shell's RHF reads UHF and LDA waits for UKS. LDA always solves live
     (never a record), and only up to benzene's 36 STO-3G AOs: the grid's AO table is points × AOs (78 MB for benzene). A press is a hand pick (its head) */
  const LDA_T = 'Kohn–Sham LDA (Slater + VWN5), solved live';
  const mthS = seg({ aria: 'METHOD', value: 'rhf', options: [{ id: 'rhf', label: 'RHF', title: 'Restricted Hartree–Fock: one spatial orbital for both spins' }, { id: 'uhf', label: 'UHF', title: 'H₂ by UHF: α and β may part' }, { id: 'lda', label: 'LDA', title: LDA_T }],
    onChange: (v) => { method = v; if (api.say) api.say('basis', 'METHOD · ' + mthS.button(v).textContent); solve(preset).then((r) => { if (r && api.hand) api.hand(preset); }); } });
  rM.appendChild(mthS.root);
  const ldaWhy = (P) => (P.multiplicity > 1 ? 'LDA is closed-shell in this cut: an open shell is UHF (no UKS until a later cut)' : basis !== 'sto-3g' ? 'LDA is STO-3G only in this cut'
    : P.recordOnly || P.nAO > 36 ? `LDA is offered up to benzene’s 36 STO-3G AOs (the grid’s AO table is points × AOs): ${P.name} has ${P.nAO}` : '');
  function methods(P) {   // the seg for this molecule and basis; a method it cannot offer falls back to RHF, said on the status line
    const h2 = preset === 'H2' && basis === 'sto-3g', why = ldaWhy(P), b = mthS.button('lda'), fell = (method === 'uhf' && !h2) || (method === 'lda' && !!why);
    if (fell) method = 'rhf';
    mthS.button('uhf').style.display = h2 ? '' : 'none'; mthS.button('rhf').textContent = P.multiplicity > 1 ? 'UHF' : 'RHF'; b.disabled = !!why; b.title = b.dataset.help = why || LDA_T; mthS.set(method);
    return fell && why ? why + ': solved by RHF' : '';
  }
  /* iteration 008 U (Josh: "make it so that 'view' in the molecules window shifts into registry mode (replacing delta p?)") · REGISTRY takes Δρ's
     seat: the register's packet (the ORBITAL or STATES pane shown) is what the field draws — ORBITAL draws the dial's one orbital whatever the
     ladder holds, and a stroke on the ladder turns VIEW to REGISTRY.  Δρ is the Δρ switch beside KICK in the fold (`delta`, the same signed road).
     Iteration 008 R (Josh: "'registry' … needs a better name … 'orbital' and 'registry' needs to be unified"): the option READS MIX — the register's
     superposition mixed on the field — and its id stays `registry` (projects, lw:view=registry, the view verb, LW.setView).  THE HAND DECIDES THE
     VIEW: a stroke on the ladder → MIX (molecules.js `stroked`), a HAND turn of the ORBITAL dial → ORBITAL (orbInput); a modulator stepping
     chem.orbital (stepApply), an undo, a restore, a project or a link move neither.  The dial's orbital is the ladder's CURSOR (orbitalsview.js
     paint): the same MOs, so it always lands on a line */
  const vSeg = seg({ aria: 'VIEW', value: 'density', cls: 'mol-view', options: [   // iteration 007 M: two rows of three (lab.css .mol-view), never five over one
    { id: 'density', label: 'DENSITY', title: 'ρ(r) = Σ D_ij χ_i χ_j on the field' },
    { id: 'orbital', label: 'ORBITAL', title: 'One molecular orbital, the ORBITAL dial’s' },
    { id: 'registry', label: 'MIX', title: 'MIX: the lit lines in phase' },
    { id: 'esp', label: 'ESP', title: 'Electrostatic potential: + electron-poor · − electron-rich' },   // 039 X3: the formula is the ⓘ's (below)
    { id: 'spin', label: 'SPIN', title: 'Spin density ρα − ρβ (UHF open shell)' },
    { id: 'dlda', label: 'Δ LDA−RHF', title: 'ρ_LDA − ρ_RHF: where LDA puts more' }],
    onChange: (v) => { view = v; seats(); pushMatrix(); refresh(); tell(); if (api.say) api.say('view', 'VIEW · ' + vSeg.button(v).textContent); if (api.viewed) api.viewed(true); } });
  rV.appendChild(vSeg.root);
  /** the hand on the ORBITAL dial: routed, it moves the BASE (the modulator keeps the picture); else it is the orbital, said on the stage */
  function orbInput(v) {
    if (api.wake) api.wake();                                        // 038 C4: a hand on the dial — a CSB favourite's face turns it while the card is quiet
    const k = Math.round(v), routed = !!(api.modHand && api.modHand('chem.orbital', k)); handK = k;
    if (!routed) { orbital = k; baseHand(); }
    if (view !== 'orbital') toView('orbital', true);                 // iteration 008 R: the HAND on the dial picks VIEW ORBITAL (and the ladder's ORBITAL pane)
    else { if (!routed) pushMatrix(); if (api.viewed) api.viewed(true); }
    if (!routed) { refresh(); sayOrbital(); }
  }
  /** VIEW from a road that is not the seg (a verb, the register's ON, a stroke, the dial): `hand` says it on the stage as the seg does; 'diff' is the Δρ switch */
  function toView(v, hand) { if (v === 'diff') { setDelta(true); return view; }
    if (!['density', 'orbital', 'registry', 'esp', 'spin', 'dlda'].includes(v) || (v === 'spin' && !(sol && sol.Ds)) || (v === 'dlda' && !pair()) || (v !== 'orbital' && v !== 'registry' && sol && !sol.D && !(v === 'density' && factor()))) return view;
    if (v === view) { if (api.viewed) api.viewed(hand); return view; }
    view = v; vSeg.set(v); seats(); pushMatrix(); refresh(); tell(); if (hand && api.say) api.say('view', 'VIEW · ' + vSeg.button(v).textContent); if (api.viewed) api.viewed(hand); return view; }
  /** the hand's index is the registry's base at once, routed or not — so a route added while paused rides on it, and a file's name for it (orbitalKey)
      is the base's.  An orbital not chosen (null: HOMO on the next landing) has the placeholder base 1, so a project's base table reads the same
      after an undo of MOLECULES ON as before it; stepApply never lets that placeholder choose an orbital */
  function baseHand() { if (api.modBase) api.modBase('chem.orbital', Number.isFinite(handK) ? handK : 1); }
  let orbKnob = knob({ label: 'ORBITAL', min: 1, max: 7, value: 5, step: 1, title: 'The molecular orbital index, ascending in ε; HOMO by default',   // 039 R1: one key, one orbital (unstepped, an arrow moved 1 % of the range and the rounding ate it)
    fmt: (v) => orbFmt(Math.round(v)), onInput: orbInput });
  rM.appendChild(orbKnob.root);
  /* 0.4.0 S4c · VALENCE, A SWITCH ON DENSITY (PLAN F5 iii): D − 2 Σ_core C_c C_cᵀ in f64, drawn by the density kind; the core is S1's
     coreCount(atoms).  It takes the ORBITAL dial's seat while DENSITY is the view (the dial reads nothing there): no wider row. */
  const valSw = sw({ label: 'VALENCE', value: false, title: 'Valence density (core removed)',
    onChange: (v) => { valence = v; pushMatrix(); refresh(); tell(); } });
  rM.insertBefore(valSw.root, orbKnob.root);
  function seats() { valSw.root.style.display = view === 'density' ? '' : 'none'; orbKnob.root.style.display = view === 'density' ? 'none' : ''; orbKnob.root.classList.toggle('off', view !== 'orbital' && view !== 'registry'); }   // iteration 008 R: under MIX the dial moves the ladder's cursor
  seats();
  /* THE TDA TOGGLE SWAPS THE WHOLE LADDER, positions AND strengths.  It used to draw each RPA root's height and
     polarisation at the k-th TDA root's ω — and the two ladders CROSS: for benzene RPA root 2 is the bright line
     while TDA root 2 is dark, its bright pair sitting at roots 3 and 4.  The TDA ladder is its own ascending list
     now (lab/rpa-inspector.js `tda`), and this switch shows that list, with ITS f and ITS μ. */
  const tdaSw = sw({ label: 'TDA', value: false, title: 'The TDA ladder: its own ω, f, polarisation', onChange: (v) => { tda = v; selected = null; paint(); } });
  rM.appendChild(tdaSw.root);
  const coreSw = sw({ label: 'CORE', value: false, title: 'O 1s window, 19–21 Eh: a timestep check', onChange: (v) => { core = v; cvCore.hidden = !core; paint(); } });
  rM.appendChild(coreSw.root);

  const r2 = el('div', 'row tight', host);
  const aSeg = seg({ label: 'KICK AXIS', value: 'y', options: AXES.map((a) => ({ id: a, label: a.toUpperCase(), title: 'Strike the density with exp(−iκ ' + a + ')' })),
    onChange: (v) => { axis = v; requestSpectrum(true); paint(); } });
  r2.appendChild(aSeg.root); const PULSES = ['none', 'step', 'ramp', 'wave', 'gaussian'];   // 0.7.0 V1 · PULSES: κ·f(t) along the kick axis for 40 a.u. (density.js fieldOf), the WAVE at the first bright root — instead of the δ-kick
  const pSeg = seg({ label: 'PULSE', value: 'none', options: PULSES.map((id) => ({ id, label: id.toUpperCase(), title: id === 'none' ? 'The δ-kick exp(−iκ q̂)' : 'κ·' + { step: '1', ramp: 't', wave: 'cos ωt (ω: first bright root)', gaussian: 'e^{−0.05 t²}' }[id] + ' for 40 a.u., not a δ-kick' })), onChange: (v) => { pulse = v; setRun(false); rt = spec = fit = null; pushMatrix(); refresh(); } }); r2.appendChild(pSeg.root);
  const kapKnob = knob({ label: '<m>κ</m>', min: 1e-4, max: 1e-2, value: 1e-3, log: true, title: 'δ-kick strength κ: smaller is more linear',
    fmt: (v) => v.toExponential(1), onInput: (v) => { if (api.wake) api.wake(); if (api.modHand && api.modHand('chem.kick', v)) return; kappa = v; } });   // iteration 007 (MIR check B2): routed, the hand moves the base; 038 C4: a favourite's turn wakes the card
  r2.appendChild(kapKnob.root);
  const kickT = trig({ label: 'KICK', title: 'exp(−iκ q̂), then field-free propagation', onFire: () => { if (api.wake) api.wake(); kick(); if (api.strike) api.strike(Math.sqrt(kappa / 1e-3)); } }); r2.appendChild(kickT.root); kickT.root.dataset.keyAction = 'chem.kick';   // 021 I1: the action presses it; 034 I: a hand's KICK; 039 F1: it, VIBRATE and BREATHE (the api below, their rows' road) wake a quiet card, as its dials do strikes the register too
  /* iteration 008 U · Δρ, the VIEW that left the seg: the induced density against the reference stored at the kick, over whatever VIEW the card draws */
  const deltaSw = sw({ label: 'Δρ', value: false, title: 'ΔD since the kick, signed', onChange: (v) => { setDelta(v); } });
  r2.appendChild(deltaSw.root);
  function setDelta(v) { delta = !!v && !!(sol ? sol.D : true); deltaSw.set(delta); pushMatrix(delta && !rt); refresh(); tell(); return delta; }   // a run already HAS its t = 0 reference; only a still molecule needs one stored now
  const runSw = sw({ label: 'RUN', value: false, title: 'Propagate the density in real time', onChange: (v) => { setRun(v); } });
  r2.appendChild(runSw.root);
  const flowSw = sw({ label: 'FLOW', value: false, title: 'Current tracers (kick + RUN)', onChange: (v) => { setFlow(v); } });
  r2.appendChild(flowSw.root);
  const srcSeg = seg({ label: 'FLOW SOURCE', value: 'computed', options: [{ id: 'computed', label: 'AS COMPUTED', title: 'v = j/ρ, the run’s own current' }, { id: 'balanced', label: 'BALANCED', title: 'v + ∇φ: grid divergence projected on 32³' }], onChange: (v) => { flowSrc = v; if (flow) { flow.setSource(v); paintFlow(); } api.repaint(); } });
  r2.appendChild(srcSeg.root);
  const fr = el('div', 'row tight', host), roRep = readout({ label: 'REPAIR', cls: 'wide', value: '—' }), roGate = readout({ label: 'GATED', value: '—' }); fr.append(roRep.root, roGate.root); fr.hidden = true;
  /* iteration 005 P2 · THE CONTINUITY RECORD, CALCULUS's tile shape (readout + canvas) seated with FLOW — CALCULUS itself is hidden in MOLECULES mode (iteration 002) */
  const roCon = readout({ label: 'CONTINUITY  ‖∂ρ/∂t + ∇·j‖₂ / ‖∂ρ/∂t‖₂ on PLANE\'s sample · ∇·j the full 3-D divergence (the in-plane one would miss ∂j⊥/∂n)', cls: 'wide calc-ray', value: '—' }), conCv = el('canvas', '', roCon.root), conG = conCv.getContext('2d');
  conCv.style.height = '112px'; roCon.root.hidden = true;
  const spdKnob = knob({ label: 'SPEED', min: 1, max: 50, value: 10, step: 1, title: 'Propagation steps per frame',   // 039 R1: one key, one step a frame
    fmt: (v) => Math.round(v) + '/frame', onInput: (v) => { if (api.wake) api.wake(); if (api.modHand && api.modHand('chem.speed', v)) return; speed = Math.max(1, Math.round(v)); } });
  r2.appendChild(spdKnob.root);
  const dSeg = seg({ label: '<m>STEP  Δt</m>', value: '0.01', options: DTS.map((d) => ({ id: d, label: d, title: 'Δt = ' + d + ' a.u. (0.01 the default)' })),
    onChange: (v) => { dt = Number(v); reset(); } });
  r2.appendChild(dSeg.root);
  const iSeg = seg({ label: 'INTEGRATOR', value: 'mmut', options: [
    { id: 'mmut', label: 'MMUT', title: 'Modified-midpoint unitary step (default)' },
    { id: 'magnus2', label: 'MAGNUS-2', title: 'The startup and the reference; the same Δt² frequency error' }],
    onChange: (v) => { integrator = v; reset(); } });
  r2.appendChild(iSeg.root);

  const cv = el('canvas', 'mol-c', host); const g = cv.getContext('2d');
  const cvCore = el('canvas', 'mol-c mol-core', host); cvCore.hidden = true; const gc = cvCore.getContext('2d');

  const rr = el('div', 'row tight', host);
  const roE = readout({ label: 'E  (hartree)', value: '—', sub: '' });
  const roEps = readout({ label: '<m>ε_HOMO · ε_LUMO</m>', value: '—', sub: '' });
  const roTr = readout({ label: '<m>Tr(DS)</m>', value: '—', sub: '' });
  const roIdem = readout({ label: 'IDEMPOTENCY', value: '—', sub: '' });
  const roT = readout({ label: '<m>t</m>  (a.u.)', value: '—', sub: '' });
  const roPick = readout({ label: 'INSPECTOR', cls: 'wide', value: '—', sub: 'hover or click a stick' });
  const roSym = readout({ label: 'SYMMETRY', cls: 'wide', value: '—', sub: '' });   // 0.6.1 F2: symmetryLine
  const roXc = readout({ label: '<m>E_xc · ∫ρ</m>', cls: 'wide', value: '—', sub: '' }); roXc.root.hidden = true;   // 0.7.3 K2: RKS LDA's own numbers, the reply's
  for (const r of [roE, roEps, roTr, roIdem, roT, roXc, roSym, roPick]) rr.appendChild(r.root);
  el('div', 'note', host).innerHTML = '<b>Model.</b> Hartree–Fock (RHF; UHF for an open shell) or, by METHOD, Kohn–Sham LDA, in a vendored Cartesian basis at a fixed geometry this window never optimises: measured for a molecule solved live (AlH₃’s is the RHF/STO-3G minimum: no gas-phase structure has been determined), computed for most library records (the head says which). Sticks are singlet RPA (or TDA) roots with height proportional to oscillator strength; the curve is Im α(ω) from the real-time δ-kick trace. Peaks are fitted poles with a 4ε/σ certificate: an uncertified reading is labelled as the raw maximum. The electron count is Tr(DS), never a voxel sum.';
  { const capNote = el('div', 'note', host); el('b', null, capNote, 'The cap. '); capNote.append(CAP_RULE); }   // 022 H1: the chooser's old hint, kept in the ⓘ
  { const espNote = el('div', 'note', host); el('b', null, espNote, 'ESP. '); espNote.append('Φ(r) = Σ Z_A/|r−R_A| − ∫ρ/|r−r′| on a 64³ grid; + where the nuclei win, − where the electrons do; the bar on the stage keys the two colours.'); }   // 039 X3
  /* 2026-10 (Josh) · EVERYTHING BELOW VIEW + ORBITAL sits in `.mol-more`: TDA / CORE, the kick and run controls, the
     spectrum, the readouts and the note — every control keeps its state, save/load and API (__LW.chem.kick(), run, setTda …),
     and `shown()` makes a folded canvas's paint a no-op.
     0.4.0 S0 · wave 136: it is a FOLD, not a permanently hidden div — the README's KICK / RUN / TDA / RPA spectra were
     unreachable on a first run.  The chevron at the end of the VIEW row is the in-card details idiom SHADOW and CAMERA
     already use (a trig with the kit's chevronDown, aria-expanded); FOLDED on every first run since iteration 001 (Josh;
     `api.moreOpen`, first-run.js), and the open state rides in the window's WORKSPACE record (rack.js
     captureLayout `more`). */
  const note = host.lastElementChild;
  const more = el('div', 'mol-more', host); more.id = 'mol-more';
  /* 0.7.0 V1 · VIBRATE, the fold's first row: the molecule's normal-mode record (tools/vibrate-library.mjs), fetched on the first press; the nuclei at
     R₀ + A·Q₀·cos(ωt)·L and the density LINEAR + one McWeeny step — 32 phase samples from the worker (chem.vib.frames), posed per frame in update() */
  const rVib = el('div', 'row tight mol-vib', more), vibSw = sw({ label: 'VIBRATE', value: false, title: 'Breathe in one normal mode (STO-3G RHF)', onChange: (v) => { setVib(v); } });
  const modeStep = stepper({ aria: 'Normal mode', list: false, items: [], value: null, cls: 'mol-step', onChange: (id) => { setVib(vibOn, +id); } }), roVib = readout({ label: 'MODE', cls: 'wide', value: '—' });
  const ampKnob = knob({ label: 'SWING', min: 0, max: 4, value: 1, title: 'Amplitude in Q₀ (harmonic to 2 Q₀)', fmt: (v) => v.toFixed(1) + ' Q₀', onInput: (v) => { setVib(vibOn, vibK, v); } });
  rVib.append(vibSw.root, modeStep.root, ampKnob.root, trig({ label: 'BREATHE', title: 'One breath a second, the clock playing', onFire: () => { breathe(); } }).root, roVib.root);
  const rTda = el('div', 'row tight', more); rTda.appendChild(tdaSw.root); rTda.appendChild(coreSw.root);
  for (const n of [r2, fr, roCon.root, cv, cvCore, rr, note]) more.appendChild(n);
  const h2Note = el('div', 'note', more); h2Note.hidden = true;   // 0.6.2 H2: H₂'s hidden correlation, STO-3G only
  /* 0.7.1 U2 · THE CURVE under it (lab/h2curve.js): RHF · UHF · FCI along R against 2E(H); STRETCH re-poses H₂'s nuclei at ±R/2 on z and re-solves by the ordinary road
     (h2R null = the row's own geometry, byte for byte); METHOD UHF (the card's seg since 0.7.3) asks moleculeRHF for model 'uhf' (U1's arg); PROJECT `h2 { R, method }`, absent by default */
  let h2R = null, h2T = null; const R0 = moleculeAtoms('H2')[1].z, h2Box = el('div', 'mol-h2', more), h2Cv = el('canvas', 'mol-c mol-curve', h2Box), h2Row = el('div', 'row tight', h2Box);
  const h2Key = () => (preset === 'H2' && basis === 'sto-3g' && h2R ? '|' + h2R : '') + (method !== 'rhf' ? '|' + method : ''), eh = (x) => x.toFixed(2).replace('-', '−');   // and the METHOD (methods() keeps UHF to H₂)
  let atId = null, atR = null, atMemo = null;   // one array a molecule and stretch: the frame's readers (field.setAtoms, the skeleton, the widget) meet the same object
  function chemAtoms(id) { if (impRef && id === impRef.key) return impRef.atoms; if (volRef && id === volRef.key) return volRef.atoms; const R = id === 'H2' && basis === 'sto-3g' ? h2R : null;   // the STRETCH's pose (and V2's volume / imported molecule)
    if (id !== atId || R !== atR) { atId = id; atR = R; atMemo = moleculeAtoms(id, R); } return atMemo; }
  const h2K = knob({ label: 'STRETCH', min: 0.8, max: 6, value: R0, title: 'R(H–H) in bohr, re-solved (0.741 Å first)', fmt: (v) => v.toFixed(2) + ' bohr',
    onInput: (v) => { h2Read(v); }, onChange: (v) => { h2R = Math.abs(v - R0) < 5e-3 ? null : v; solve(preset); } });
  const roH2 = readout({ label: 'THE H₂ CURVE · STO-3G', cls: 'wide', value: '—', sub: '' }); h2Row.append(h2K.root, roH2.root);
  function h2Read(R = h2K.get()) { h2T = h2T || h2Curve(Array.from({ length: 53 }, (_, i) => +(0.8 + 0.1 * i).toFixed(1))); const p = h2Point(R);
    roH2.set(`R ${R.toFixed(2)} bohr · RHF ${eh(p.rhf)} · UHF ${eh(p.uhf)} · FCI ${eh(p.fci)} Eh · S ${p.S.toFixed(2)} of ln 2 · ⟨S²⟩ ${p.s2.toFixed(2)}`);
    roH2.setSub(`UHF leaves RHF at the Coulson–Fischer point, ${h2T.cf.toFixed(3)} bohr · S: the one-orbital entanglement entropy of the FCI state, ln 2 = 0.693 at the break`); drawCurve(h2Cv, h2T, R); }
  const probeLine = el('div', 'note', more); probeLine.hidden = true; probeLine.title = 'Electron potential at each nucleus (a.u.)';   // 0.6.5 X1 THE PROBE
  /* 044 A3.3 (L109, C23): MORE folds through the one fold (lab/fold.js), was a hand-made press.  It keeps its own WORKSPACE key (`more`, read by
     `.mol-more-toggle` in shell/rack-wiring.js) and its open first run, so it wears no `data-fold`: the card's `folds` list never names it */
  { const f = fold(rM, more, { what: 'the kick, run and spectrum controls', cls: 'mol-more-toggle', open: api.moreOpen !== false }); delete f.button.dataset.fold;
    const drawn = () => { if (f.get()) requestAnimationFrame(() => paint()); }; f.button.addEventListener('click', drawn); drawn(); }

  /* ── the worker road ─────────────────────────────────────────────────────────────────────────── */
  const call = (msg, fallback) => Promise.resolve(api.solve(msg, fallback || (() => null), (r) => r));
  /* THE FALLBACK IS FOR A BROWSER WITH NO WORKER, and only that: the worker's OWN exported ops (lab/mathworker.js installs its
     message handler only inside a real worker), run here on the frame thread — one road and one reply, never a second
     implementation (0.4.0 S4a: the hand-built copy this replaced answered its TDA ladder outside the canonical gauge, with
     its own `half`).  It answers the GROUND stage with the spectrum attached, so the staged road skips stage two. */
  const here = (basis) => Promise.all([import('./mathworker.js'), import('./rhf-molecule.js')]).then(async ([W, R]) => { W.chemRegister(basis, await R.loadRecord(basis)); return W; });
  async function localSolve(msg) {
    const W = await here(msg.basis), g = W.chemGround(msg), s = g.model ? {} : W.chemSpectrum(msg);   // 0.7.1: an open shell has no spectrum road
    return { ...g, roots: s.roots, tda: s.tda, timings: s.timings, stage: 'full', local: true };
  }

  /* ── solve ────────────────────────────────────────────────────────────────────────────────────── */
  function solve(id = preset, { force = false, press = false } = {}) {
    if (id !== preset) {   // another molecule: a volume file still being read is left behind (openVolume's seq law); V2: a catalogue pick puts the volume or imported molecule away (its option goes)
      volSeq++; volWant = null; if (volRef || impRef) { volRef = impRef = null; fillSel(); } preset = id; mSeg.set(id); }
    if (impRef) { refresh(); return Promise.resolve(sol); }
    if (volRef) return volSolve({ force, press });
    if (volWant) { const w = volWant; volWant = null; return openVolume(w.volume, w.id, w.basis, { hand: false, network: false, on: false, sha: w.sha256 }); }   // a project's volume molecule, on its first solve
    catPreset = preset;
    const P = PRESET_BY_ID.get(preset) || CHEM_PRESETS[0];
    if (wantRef && wantRef.id !== preset) wantRef = null;                   // a project's record reference lasts until the molecule changes
    /* A DISABLED ENTRY IS REFUSED HERE AND NOT SENT.  CuH and ZnH₂ converge to an RHF solution that is not a
       minimum (both A ± B blocks negative), so lab/rpa-inspector.js refuses them and chem.solve cannot answer at
       all — the refusal belongs in front of the worker, with the reason, rather than as a failed solve. */
    if (P.disabled) { status(P.name + ': ' + P.reason, 'warn'); return Promise.resolve(null); }
    /* THE BENZENE-CAP LAW (PLAN B2): a molecule past the cap opens only from its record — a basis change would be a solve */
    const big = liveOk(P);
    const back = !LIVE.has(basis) ? `${P.name}: back to STO-3G — ${BASIS_LABEL[basis]} opens from a volume (the BASIS seg)` : !big.ok && basis !== 'sto-3g' ? `${P.name}: back to STO-3G — ${big.why}` : null;   // a refusal is a sentence, not a solve
    if (back) { basis = 'sto-3g'; bSeg.set('sto-3g'); status(back, 'warn'); }
    paintBasis();
    /* THE ANSWER WE ALREADY HAVE IS THE ANSWER.  Beyond not paying twice, this is load-bearing: the worker caches
       its report on (atoms, basis, charge) and TRANSFERS that report's typed arrays, so a second chem.solve for the
       same key posts detached buffers, throws inside the worker's own handler, and never replies at all — the call
       then sits until its timeout.  Re-solving is what changing the molecule or the basis does; asking twice is not. */
    const fell = methods(P), key = preset + '|' + basis + '|' + chemCharge(preset) + h2Key(), k0 = kept.get(key);
    if (!force && sol && sol.key === key) { refresh(); if (back) status(back, 'warn'); return Promise.resolve(sol); }
    if (!force && pending && pending.key === key) return back ? pending.p.then((r) => { status(back, 'warn'); return r; }) : pending.p;   // …and one IN FLIGHT is the same answer
    setRun(false); rt = null; spec = null; fit = null; fitErr = null; selected = null; if (vibOn) setVib(false);
    if (!force && k0 && (k0.roots || k0.model)) { k0.seq = ++solveSeq; loading(false); if (api.derived) api.derived(() => land(k0)); else land(k0); return Promise.resolve(sol); }   // 0.7.3 K2: a kept solve of this molecule (METHOD back) lands again, no worker call
    const atoms = chemAtoms(preset), charge = chemCharge(preset);
    /* TWO STAGES, ONE SEQUENCE NUMBER.  The ground state lands first — the molecule appears on the field, the
       ORBITALS register gets its ladder, the readouts fill — and the spectrum follows, because it is the roots
       that cost the seconds.  Both replies are guarded by the same `solveSeq`: a reply for a molecule the hand has
       already left behind must not publish.  `solve()` itself resolves only when the roots are in, so every caller
       that awaits it (the gate included) still gets the whole answer. */
    const seq = ++solveSeq, msg = { op: 'chem.ground', atoms, basis, charge, symmetry: P.symmetry, ...(P.multiplicity > 1 ? { multiplicity: P.multiplicity } : {}), ...(method !== 'rhf' ? { model: method } : {}) };   // 0.7.1: U1's multiplicity, U2's METHOD UHF on H₂; 0.7.3: LDA (K1's model)
    const rec = method === 'rhf' && P.records && P.records[basis];   // a record is an RHF solve: UHF and LDA always solve live
    status(rec && (P.recordOnly || wantRef || have.get(rec.hash)) ? `opening ${P.name} from its record… ${P.nAO} AOs, ${P.nElectrons} electrons`
      : method === 'lda' ? `solving ${P.name} by RKS LDA… ${P.nAO} AOs, ${P.nElectrons} electrons on a ${(atoms.length * 22650).toLocaleString('en')}-point grid`
      : basis === 'sto-3g' ? `solving ${P.name}… ${P.nAO} AOs, ${P.nElectrons} electrons, ~${showMs(P.predictedMs)} predicted`
      : `solving ${P.name} in 6-31+G*… ${big.nAO} Cartesian AOs, ${P.nElectrons} electrons — up to a few seconds at the 46-AO cap`, 'warn');
    loading(true, P.name);
    /* THE RECORD ROAD (0.4.0 S4a · PLAN B2).  A molecule whose record this device holds opens from it — the worker's chem.open,
       zero solver calls, chem.ground's own reply — and so does one past the cap (DOWNLOAD: fetched, checked against its sha-256
       name and kept) or one a project or link names (`wantRef`: the exact record when this device still holds it, else the
       catalogue's, the orbital then found by its name).  Under the cap, a record that cannot be had is the live solve; past it
       there is no live solve, and the row says what refused.  `why` is the sentence; `note` rides on the status line. */
    let why = null, note = fell;
    const viaRecord = async () => {
      const exact = wantRef && wantRef.hash !== rec.hash && await installed(wantRef.hash), hash = exact ? wantRef.hash : rec.hash;
      const net = P.recordOnly || !!wantRef, o = P.recordOnly ? optOf(P.id) : null;
      if (press && net && !have.get(hash)) persistOnce().then(storageNote);      // the user's install press: persist() asked once (lab/library.js)
      const got = await fetchRecord(hash, { network: net, onProgress: (n, t) => {
        const pc = t ? Math.round(100 * n / t) + '%' : Math.round(n / 1024) + ' KB';
        if (seq === solveSeq) status(`downloading ${P.name}'s record… ${pc}`, 'warn');
        if (dlBusy) ringTo(t ? n / t : 0.5);   // iteration 008 V: the glyph's press — the kit's ring follows the record's bytes
        if (o) { o.label = optionLabel(P, false).replace('DOWNLOAD', 'downloading ' + pc); mList.setItems(mRows); } } });
      if (!got.record) { why = `${P.name}'s record is not open: ${got.why}` + (P.recordOnly ? ' — it opens only from its record (DOWNLOAD when the network is back)' : ''); lamps(); return null; }
      if (got.from === 'network') lamps();
      if (seq !== solveSeq) return null;   /* S4a-VERIFY B1: the hand has moved on while the record was read — an abandoned chem.open would replace the worker's ONE cache */
      const m = { op: 'chem.open', lib: got.record, hash, basis };
      const r = await call(m, () => here(basis).then((W) => { try { return W.chemOpen(m); } catch (e) { return { refused: String(e && e.message || e) }; } }));
      if (!r || r.refused) { why = (r && r.refused) || `${P.name}'s record did not open`; return null; }
      if (wantRef && hash !== wantRef.hash) { pendingKey = pendingKey || wantRef.nameKey || null; note = 'the project named an older record; this is the current one, its orbital found by name'; }
      r.opened = { bytes: got.bytes, from: got.from }; r.stem = got.record.stem || null;   // 0.5.1 D2: the head of a record-opened molecule is its stem's
      return r;
    };
    const first = () => (rec ? viaRecord() : Promise.resolve(null)).then((r) => {
      if (r || P.recordOnly) return r;
      if (seq !== solveSeq) return null;   /* S4a-VERIFY B1: the same law for a live solve — never post for a molecule the hand has left */
      if (why) note = why.replace(/ —.*$/, '') + ': solved live';
      return call(msg, () => localSolve(msg));
    });
    const task = Promise.all([first(), loadMS()]).then(([r]) => {        // M8: the record module lands with the first solve
      if (seq !== solveSeq) return null;
      /* 0.5.3 M2 · a failed open (C₆₀'s record offline) gives the dropdown BACK before the solution goes: the last solved molecule
         is chosen again (or, with none, nothing), so a hand re-pick of the one that failed is a change and is answered */
      if (!r || r.error || !Number.isFinite(r.energy)) { if (sol) { preset = sol.key.split('|')[0]; mSeg.set(preset); } else mSel.selectedIndex = -1;
        return failed(why || 'Could not solve: ' + ((r && (r.refused || r.error)) || 'no answer')); }
      /* 0.3.1 · S4: the defaults this landing fills (the orbital, and through notify() the register's selection and the STATES
         ground lane — one task, probes/S4/chem-fill-timing.js) belong to the history row that asked for the solve */
      const fill = () => {
        r.key = key; r.seq = seq; r.note = note;
        r.identity = MS ? MS.identityOf({ atoms, basisHash: r.hash, charge, multiplicity: P.multiplicity || 1, model: r.model || 'RHF' }) : null;   // 0.5.4 P1: DATA, never a stamp (R13)
        land(r);
      };
      if (api.derived) api.derived(fill); else fill();
      if (r.roots || r.model) return r;                                      // the frame-thread fallback answers whole; an open shell has no spectrum (0.7.1)
      if (seq !== solveSeq) return null;                                       // S4a-VERIFY B1: no stale spectrum post either
      return call({ op: 'chem.spectrum', atoms, basis, charge }, () => Promise.resolve(null)).then((s) => {
        if (seq !== solveSeq || sol !== r) return null;
        if (!s || s.error || !s.roots) { status((s && s.refused) || 'Could not find the spectrum: ' + ((s && s.error) || 'no answer'), 'warn'); return r; }
        sol.roots = s.roots; sol.tda = s.tda; sol.timings = s.timings || sol.timings;
        refresh(); return r;
      });
    }).catch((e) => (seq === solveSeq ? failed('Could not solve: ' + String(e && e.message || e)) : null))
      .finally(() => { if (pending && pending.key === key) pending = null; if (seq === solveSeq) loading(false); });
    pending = { key, p: task };
    return task;
  }
  /** an imported .fchk wavefunction: checked in the worker (CᵀSC = I, Tr(DS) = N), no solver call */
  async function openWavefunction(text, name = 'imported.fchk', { hand = true, on: turnOn = true } = {}) {
    if (hand) { pivotHand = true; if (api.wake) api.wake(); }
    setRun(false); rt = null; spec = null; fit = null; fitErr = null; selected = null; if (vibOn) setVib(false);
    const seq = ++solveSeq, m = { op: 'chem.import', text, name };
    status(`importing ${name}… checking CᵀSC = I and Tr(DS) = N_e`, 'warn'); loading(true, name);
    try {
      const [r] = await Promise.all([call(m, () => import('./mathworker.js').then((W) => { try { return W.chemImport(m); } catch (e) { return { refused: String(e && e.message || e) }; } })), loadMS()]);
      if (seq !== solveSeq) return null;
      if (!r || r.refused || r.error || !Number.isFinite(r.energy)) { loading(false); status('Import refused: ' + ((r && (r.refused || r.error)) || 'no answer'), 'warn'); return null; }
      const imp = r.imported, key = 'import:' + r.hash;
      volRef = null; volWant = null;
      impRef = { key, name: imp.name, formula: imp.formula, charge: r.charge, atoms: r.atoms, format: imp.format, basisName: imp.basisName,
        sub: `${imp.format} · ${imp.methodName}/${imp.basisName} · max|CᵀSC−I| ${imp.orthonormality.toExponential(1)}` };
      preset = key; basis = r.basis || 'imported'; methodsVol(); paintBasis(); fillSel(); mSeg.set(key);
      const fill = () => { r.key = key; r.seq = seq; r.note = `${imp.format} imported (${imp.nMO} MOs, max|CᵀSC−I| = ${imp.orthonormality.toExponential(1)})`;
        r.identity = MS ? MS.identityOf({ atoms: r.atoms, basisHash: r.hash, charge: r.charge, multiplicity: r.multiplicity || 1, model: r.model || imp.methodName }) : null; land(r); };
      if (hand || !api.derived) fill(); else api.derived(fill);   // a hand's import is a hand's edit: its own history row and the unsaved mark
      if (turnOn && !on) setOn(true);
      if (hand && api.edited) api.edited('FILE · MOLECULES');
      if (hand && api.hand) api.hand(preset);
      return r;
    } catch (e) { if (seq === solveSeq) status('Could not import: ' + String(e && e.message || e), 'warn'); return null; }
    finally { if (seq === solveSeq) loading(false); }
  }
  /** a solve or an open that did not land: the solution goes, said, and every reader told (the readouts, the status, the register) */
  function failed(why) { sol = null; status(why, 'warn'); refresh(); tell(); notify(); return null; }
  /* ── V2 · A VOLUME'S MOLECULE: the .lwm (lab/volumes.js, sha-256 checked) parsed once, each rung opened by THE RECORD ROAD's chem.open with its
     ground.hash under the same `seq` law.  `network: false` is a project's road (installed only, else the sentence, no solve) ── */
  async function openVolume(volId, molId, want = null, { hand = true, network = true, on: turnOn = true, sha = null } = {}) {
    if (hand) { pivotHand = true; if (api.wake) api.wake(); }   // 034 F2b · 038 C1
    const seq0 = ++volSeq, same = (v) => v && v.volume === volId && v.id === molId;
    const left = () => { if (!pending && loadingNow === String(molId)) loading(false); return null; };   // a later pick or a restore moved on while the file was read: its busy mark goes unless a later road holds it
    let v = same(volRef) ? volRef : same(volKeep) ? volKeep : null;
    if (!v) {
      status(`opening ${molId} from ${volId}…`, 'warn'); loading(true, molId);
      let idx = null, m = null;
      try {
        idx = await V.index(volId); m = idx.molecules.find((x) => x.id === molId);
        if (!m) throw new Error(`there is no ${molId} in ${volId}`);
        let buf = null, from = 'device';
        try { buf = await V.file(volId, molId, { network: false }); } catch (e) { if (!network) throw e; buf = await V.file(volId, molId); from = 'network'; }
        const lwm = parseLwm(buf), H = lwm.header;
        v = { key: volId + ':' + molId, volume: volId, id: molId, numeral: idx.numeral, lwm, meta: H.meta, name: H.meta.name || molId, charge: H.meta.charge || 0,
          atoms: H.geometry.atoms.map((a) => ({ Z: +a.Z, x: +a.x, y: +a.y, z: +a.z })), geometry: H.geometry.source || '', rungs: Object.keys(H.rungs),
          why: { ...(H.skipped || {}), ...(H.failed || {}) }, sub: [...(m.tags || []), m.pg].filter(Boolean).join(' · '), sha256: m.sha256 || null, bytes: buf.byteLength, from, bonds: H.geometry.bonds || H.meta.bonds || m.bonds || null };
      } catch (e) {
        if (seq0 !== volSeq) return left();
        loading(false); status(network ? String(e && e.message || e) : `${String((m && m.name) || molId).toUpperCase()} · VOL. ${(idx && idx.numeral) || volId} is not on this device — install it in the MAIN MENU's EXPANSIONS`, 'warn');
        return null;
      }
      if (seq0 !== volSeq) return left();
    }
    v.note = sha && v.sha256 && sha !== v.sha256 ? 'the project named an older file of this molecule; this is the current one' : null;
    const b = want && v.rungs.includes(want) ? want : v.rungs[0];
    if (want && b !== want) v.note = `${volName(v)} has no ${BASIS_LABEL[want] || want} rung (${v.why[want] || 'not in the file'}): opened at ${BASIS_LABEL[b]}`;
    volRef = volKeep = v; volWant = null; preset = v.key; basis = b; bSeg.set(b);
    if (vMolPage.has(v.key)) page = vMolPage.get(v.key);   // iteration 008 V: the stepper turns to the molecule's own page (never saved)
    if (hand) near = true; fillSel(); mSeg.set(v.key); if (hand && !vRead) readPages();
    const p = solve(v.key, { press: hand });
    if (turnOn && !on) setOn(true);
    const r = await p; if (r && hand && api.hand) api.hand(preset);
    readHolds(); return r;
  }
  /** the volume road of solve(): the rung's record through chem.open, kept and landed exactly as a library record is */
  function volSolve({ force = false } = {}) {
    const v = volRef;
    if (!v.rungs.includes(basis)) basis = v.rungs[0];
    bSeg.set(basis); paintBasis(); method = 'rhf'; methodsVol();
    const key = v.key + '|' + basis + '|' + v.charge;
    if (!force && sol && sol.key === key) { refresh(); return Promise.resolve(sol); }
    if (!force && pending && pending.key === key) return pending.p;
    setRun(false); rt = null; spec = null; fit = null; fitErr = null; selected = null; if (vibOn) setVib(false);
    const seq = ++solveSeq, lib = rungRecord(v.lwm, basis), m = { op: 'chem.open', lib, hash: lib.ground.hash, basis };
    status(`opening ${volName(v)} at ${BASIS_LABEL[basis]} from its record… ${lib.ground.nAO} AOs, ${lib.ground.electrons} electrons`, 'warn');
    loading(true, volName(v));
    const task = Promise.all([call(m, () => here(basis).then((W) => { try { return W.chemOpen(m); } catch (e) { return { refused: String(e && e.message || e) }; } })), loadMS()]).then(([r]) => {
      if (seq !== solveSeq) return null;
      if (!r || r.refused || r.error || !Number.isFinite(r.energy)) return failed(`${volName(v)} at ${BASIS_LABEL[basis]} did not open: ` + ((r && (r.refused || r.error)) || 'no answer'));
      r.opened = { bytes: v.bytes, from: v.from }; r.stem = lib.stem || null; r.volume = { volume: v.volume, id: v.id, numeral: v.numeral };
      try { r.mulliken = Array.from(v.lwm.blob(basis, 'mulliken')); } catch (_) { r.mulliken = null; }   // iteration 014 D6: the rung's Mulliken charges, for BALL AND STICK's IONIC
      if (v.esp === undefined) v.esp = espOf(v.lwm);   // iteration 014 C1: the file's potential grid ({ n, box, f16, basis … }) or null — the live Poisson is the fallback
      r.esp = v.esp;
      r.bonds = Array.isArray(v.meta && v.meta.bonds) ? v.meta.bonds : Array.isArray(v.bonds) ? v.bonds : null;   // iteration 014 C2 / D6: [[i, j, order]] from the file's meta (a C2 pack day), else the index row, else null: the length rule
      r.espGrid = espGrid(v.lwm, basis);   // iteration 014 B3: φ's grid as field.js setEspGrid takes it (C1's layout or B's), else null: the Poisson pass
      const fill = () => { r.key = key; r.seq = seq; r.note = v.note; v.note = null;
        r.identity = MS ? MS.identityOf({ atoms: v.atoms, basisHash: r.hash, charge: v.charge, multiplicity: 1, model: 'RHF' }) : null; land(r); };
      if (api.derived) api.derived(fill); else fill();
      return r;
    }).catch((e) => (seq === solveSeq ? failed('Could not open: ' + String(e && e.message || e)) : null))
      .finally(() => { if (pending && pending.key === key) pending = null; if (seq === solveSeq) loading(false); });
    pending = { key, p: task };
    return task;
  }
  /** 034 F5 · ESC = THE EMERGENCY STOP (Josh: "If loading something takes too long … let 'Esc' be the emergency stop that just cancels the
      request stably"): the load in flight is forgotten — its replies fall to the seq law, `pending` is cleared (the same pick asks afresh), the
      busy mark drops, the MOLECULE picker goes back to the molecule on screen, and a worker job still running is ended by the pool's reset (a
      fresh worker for the next job, its one life unspent).  What landed before stays on screen. */
  function halt() {
    if (!loadingNow) return false;
    const what = loadingNow;
    solveSeq++; volSeq++; pending = null; loading(false);
    if (api.stopWorker) api.stopWorker();
    if (sol) { const [p, b] = sol.key.split('|'); if (volKeep && p === volKeep.key) volRef = volKeep; else if (volRef && volRef.key !== p) volRef = null; if (impRef && impRef.key !== p) impRef = null;
      preset = p; if (b && b !== basis) { basis = b; bSeg.set(b); } fillSel(); mSeg.set(preset); paintBasis(); }
    else mSel.selectedIndex = -1;
    status('STOPPED · ' + what, 'warn'); tell();
    return true;
  }
  function methodsVol() { const b = mthS.button('lda'); mthS.button('uhf').style.display = 'none'; mthS.button('rhf').textContent = 'RHF'; b.disabled = true; b.title = b.dataset.help = VOL; mthS.set('rhf'); }
  const stem = (k) => k.replace(/\|(uhf|lda)$/, '');   // a solve's key without its METHOD: the molecule, basis, charge and H₂'s stretch
  /** a landing: `r` goes on stage and is kept beside this molecule's other solves (Δ LDA−RHF reads the pair) */
  /* iteration 012 O1 · THE FRAMING (Josh: "some molecules are going outside of the box … keep scale and size consistent between molecules and
     atoms").  DOMAIN AUTO's half under a molecule was the worker's / the record's max|coordinate| + 6 bohr: a cube that holds every nucleus,
     but a chain on a diagonal (colfosceril palmitate: nuclei to 32.5 bohr from the centre in a ±34.6 box) put its density at the faces and,
     turned toward the eye, off the stage, while water filled 63 % of its box and an atom ~45 %.  The half is now also at least FRAME × (R + 3),
     R the farthest nucleus from the box's centre and 3 bohr the valence density's visible edge past it: the molecule's visible sphere is at most
     65 % of the half at every turn — an atom's order of size on screen — and never less than the old cube (so H₂ and water keep their boxes, and
     tests/field-law's water with them).  Set once at the landing, so the field, the flow, THE POTENTIAL and the rack's domain read one number */
  const FRAME = 20 / 13;
  function framed(r) { let R = 0; for (const a of chemAtoms(preset)) R = Math.max(R, Math.hypot(a.x, a.y, a.z)); if (Number.isFinite(r.half)) r.half = Math.max(r.half, FRAME * (R + 3)); }
  function land(r) {
    framed(r);
    pivotFor = pivotHand || pivotFor === preset ? preset : null; pivotHand = false;   // 034 F2b
    kept = new Map([...kept].filter(([k]) => stem(k) === stem(r.key))); kept.set(r.key, r);
    sol = r; mBuf = oBuf = dBuf = dRef = vibSh = null; fieldHash = null;
    const named = keyed(r.names, pendingKey), [lo, hi] = span(), P = pendingOrbital;
    /* iteration 007 O: a file's index the molecule does not have CLAMPS to its span (was: HOMO) — a route or a lane saved on chem.orbital reopens
       on the nearest orbital the molecule holds, and STATE says so (modulation.js reads `clamped`); a step still in flight is the old molecule's */
    orbital = handK = named ? named.k : Number.isFinite(P) ? Math.min(hi, Math.max(lo, Math.round(P))) : r.nocc;
    clamped = !named && Number.isFinite(P) && orbital !== P ? { asked: P, lo, hi, k: orbital, key: r.key } : null;
    const parked = stepParked ? stepWant : null; stepParked = false;
    pendingOrbital = pendingKey = null; stepWant = null;
    rebuildOrbKnob(); standDown(); pivotTo(); pushField();
    if (Number.isFinite(parked)) { stepWant = parked; stepApply(); }   // 034 F2a: the lane's last write, once, on the new molecule's span
    refresh(); tell(); notify(); symmetryLine(sol.D, 'still'); vibSay(); vibLand();
  }
  /* Δ LDA−RHF: the pair [LDA, RHF] of this molecule when both are kept; asked for in VIEW (a project, a verb) with one missing, the other is solved quietly */
  const pair = () => { const s = sol && stem(sol.key), L = s && kept.get(s + '|lda'), R = s && kept.get(s); return L && R && L.D && R.D ? [L, R] : null; };
  let asked = null;
  function partner() { const s = sol, k = stem(s.key) + (method === 'lda' ? '' : '|lda'); if (view !== 'dlda' || pair() || volRef || impRef || ldaWhy(PRESET_BY_ID.get(preset)) || s.model === 'UHF') return false; if (asked === s) return true; asked = s;
    return !!call({ op: 'chem.ground', atoms: chemAtoms(preset), basis, charge: chemCharge(preset), ...(method === 'lda' ? {} : { model: 'lda' }) }).then((r) => { if (r && r.D && sol === s) { r.key = k; kept.set(k, r); views(); pushMatrix(); refresh(); tell(); } }); }
  /* THE ORBITAL DIAL'S RANGE IS THE BASIS'S, so the dial is rebuilt with the molecule rather than clamped after
     the fact.  The handle is a `let` and is REASSIGNED: kit.js's knob() publishes `get shown()`, so copying the new
     widget's members over the old object throws "setting getter-only property" in a module's strict mode — which
     is exactly how the first H₂O solve failed, silently, inside the promise chain. */
  /* 0.4.0 S4c · A FRONTIER RECORD (C₆₀) carries columns of C and no D: the dial spans the columns it carries and Δρ refuses with a
     sentence (no reference).  0.6.1 F1: where those columns hold every occupied index DENSITY is the FACTOR road, ρ = 2 Σ_k φ_k² */
  const span = () => (sol && sol.cols ? [sol.cols[0] + 1, sol.cols[sol.cols.length - 1] + 1] : [1, sol ? sol.nAO : 7]);
  const noSpectrum = (r) => !!(r && r.record && !r.record.caps.rpa);
  const factor = () => !!(sol && !sol.D && sol.cols && sol.cols[sol.nocc - 1] === sol.nocc - 1);   // ascending, so cols[0 … nocc) = 0 … nocc − 1
  const ORB_ONLY = 'needs the density matrix; this record has orbitals', vTitle = new Map(['density', 'esp', 'spin', 'dlda'].map((id) => [id, vSeg.button(id).title])), dTitle = deltaSw.root.title;
  function views() {
    { const d = !!(sol && sol.D); deltaSw.setDisabled(!d); deltaSw.root.title = d ? dTitle : ORB_ONLY; if (!d && delta) { delta = false; deltaSw.set(false); } }
    for (const [id, t] of vTitle) { const d = id === 'spin' ? !!(sol && sol.Ds) : id === 'dlda' ? !!pair() : !!(sol && (sol.D || (id === 'density' && factor()))), b = vSeg.button(id); b.disabled = !d;
    b.title = d ? t : id === 'spin' ? 'A closed shell has no spin density: ρα = ρβ' : id === 'dlda' ? 'Needs both solves: METHOD LDA (RHF kept)' : ORB_ONLY;
    if (!d && view === id && !(id === 'dlda' && partner())) { view = id === 'spin' || id === 'dlda' ? 'density' : 'orbital'; vSeg.set(view); } } }
  vSeg.button('spin').disabled = vSeg.button('dlda').disabled = true;   // SPIN lights only on a UHF solve, Δ LDA−RHF on a kept pair (views())
  const uhf = () => !!sol && sol.model === 'UHF', lda = () => !!sol && sol.model === 'RKS LDA', nel = () => (uhf() ? sol.nocc + sol.nBeta : 2 * sol.nocc);   // UHF: nocc is nα
  /* 0.7.1 · AN OPEN SHELL STANDS THE CLOSED-SHELL ROADS DOWN: KICK, RUN, FLOW, PULSE, TDA and VIBRATE take the kit's disabled look and say why (the worker refuses them too); 0.7.3: so does RKS LDA, each with its sentence */
  const OPEN = 'open shell (UHF): the real-time run, TDA, the drive and the register are closed-shell roads in this cut', openNote = el('div', 'note', more); openNote.hidden = true; more.insertBefore(openNote, r2);
  let stood = '';                                                         // a closed shell never touches a control's help
  const IMP = 'IMPORTED FILE · a file holds no two-electron integrals, so KICK, PULSE, RUN, FLOW, TDA, VIBRATE and STATES stand down · the file is not saved with the project', IMP_HINT = 'stands down: the imported file has no 2e integrals';
  const frontier = () => !!(sol && sol.cols && !sol.D);   // 034 F2c
  function standDown() { const o = sol.imported ? IMP : sol.volume ? VOL : frontier() ? FRONT : !sol.model ? '' : uhf() ? OPEN : 'RKS LDA: the real-time run, TDA, the drive, the register and VIBRATE stand down — their operators are RHF\'s'; if (o === stood) return; stood = o; openNote.hidden = !o; openNote.textContent = o; if (o) { setRun(false); if (flowOn) setFlow(false); if (vibOn) setVib(false); }
    for (const b of [kickT.root, runSw.root, flowSw.root, tdaSw.root, vibSw.root, ...pSeg.root.querySelectorAll('button')]) { b.dataset.help0 ??= b.dataset.help || b.title || ''; b.disabled = !!o; b.title = b.dataset.help = !o ? b.dataset.help0 : sol.imported ? IMP_HINT : sol.volume ? VOL : frontier() ? FRONT_HINT : uhf() ? OPEN : b === tdaSw.root ? LDA_TDA : b === vibSw.root ? LDA_VIB : LDA_RT; } }
  function rebuildOrbKnob() {
    views();
    const [lo, n] = span(), k = Math.min(Math.max(lo, orbital || lo), n);
    const help = orbKnob.root.dataset.help || 'The molecular orbital index, ascending in ε; HOMO by default';
    const next = knob({ label: 'ORBITAL', min: lo, max: n, value: k, step: 1, title: help,
      fmt: (v) => orbFmt(Math.round(v)), onInput: orbInput });
    /* iteration 007 O: the rebuilt dial keeps its target — the `data-param` stamp the TIMELINE and the drop read, and the held look (the
       port's restamp, after the re-registration this landing triggers, hands the new dial its base road) */
    if (orbKnob.root.dataset.param) next.root.dataset.param = orbKnob.root.dataset.param;
    next.root.classList.toggle('mod-held', orbKnob.root.classList.contains('mod-held'));
    orbKnob.root.replaceWith(next.root); orbKnob = next;
    seats();
  }
  /** the modulator's road (chem.orbital's set): one step a frame, the latest value wins; `held` paints the dial over the base (show), else sets it */
  function stepOrbital(v, held, say = true) { stepWant = v; stepHeld = !!held; stepSay = say !== false; if (!stepFrame) stepTick(); }   // 040 A3: `say` false under a restore (a parked write keeps it)
  /** a step now, and the road shut until the next frame, which takes the latest write that came meanwhile (a parked write waits for its landing) */
  function stepTick() { stepFrame = 0; if (stepWant === null) return; stepApply(); if (stepWant === null) stepFrame = requestAnimationFrame(stepTick); }
  function stepApply() {
    /* 034 F2a (Josh: "When orbital knob in molecules is a clip on the timeline, switching to another molecule breaks it"): while the NEXT
       molecule solves, a lane's write waits for it — the old dial is not stepped on the old molecule's range — and the last one is applied
       once on the landing (land), on the new molecule's span; the re-registration's applyAll follows it there */
    if (pending && !(sol && sol.key === pending.key)) { stepParked = true; return; }
    const v = stepWant; stepWant = null;
    if (!Number.isFinite(v) || !sol || (!stepHeld && !Number.isFinite(handK))) return;   // the registry writing back a not-chosen orbital's placeholder base chooses nothing
    const [lo, hi] = span(), k = Math.min(hi, Math.max(lo, Math.round(v)));
    if (stepHeld && orbKnob.show) orbKnob.show(k); else orbKnob.set(k);
    if (k === orbital) return;
    orbital = k;
    if (view === 'orbital') pushMatrix();
    refresh();
    if (stepSay) sayOrbital();   // 040 A3 · THE LANE ANNOUNCES AS THE HAND DOES: the lane's step on the stage, as the dial under the hand (INFORMATIONAL › ORBITALS)
  }

  /* ── the real-time run ────────────────────────────────────────────────────────────────────────── */
  function kick() {
    if (!sol || sol.model || sol.volume || sol.imported || frontier()) { if (sol) status(sol.imported ? IMP : sol.volume ? VOL : frontier() ? FRONT : uhf() ? OPEN : LDA_RT, 'warn'); return Promise.resolve(null); }   // 0.7.1: never a closed-shell RT run of an open shell (0.7.3: nor of an LDA solve)
    const seq = solveSeq;
    /* SYNTHESIS decision 2: the card's MMUT is UNRESTARTED, and 0 is how that is spelled on the wire.  It was
       never sent before, so the engine took its own default of 50 while this window said "unrestarted". */
    return call({ op: 'chem.rt.init', atoms: chemAtoms(preset), basis, charge: chemCharge(preset), dt, integrator, kick: { axis, kappa }, restartEvery: RESTART_EVERY, factors: flowOn,
      pulse: pulse === 'none' ? null : { shape: pulse, omega: (bright().find((k) => k.f > 1e-3) || {}).omega || 0 } }).then((r) => {   // 0.7.0 V1 PULSES
      if (seq !== solveSeq) return null;
      if (!r || r.error || !r.ok) { status('Could not kick: ' + ((r && (r.refused || r.error)) || 'no real-time engine'), 'warn'); setRun(false); return null; }   // a kick that did not land leaves no run: RUN goes down and hands the field back
      rt = { t: r.t || 0, D_re: r.D_re || null, D_im: r.D_im || null, F: factorsOf(r), electrons: r.electrons, idempotency: r.idempotency || 0, energy: r.E0, E0: r.E0, trace: [], samples: 1, steps: 0, msPerStep: 0,
        restartEvery: r.restartEvery, restartPolicy: r.restartPolicy, sinceRestart: r.sinceRestart || 0 };
      spec = null; fit = null; fitErr = null;
      pushMatrix(true);                                        // Δρ's reference IS the kicked t = 0
      refresh(); symmetryLine(rt.D_re, 'RUN', rt.D_im); return r;
    });
  }
  function reset() {
    setRun(false); rt = null; spec = null; fit = null; fitErr = null;
    if (sol) call({ op: 'chem.rt.reset' }).then(() => { pushMatrix(); refresh(); symmetryLine(sol && sol.D, 'still'); });
    else refresh();
  }
  function setRun(v) {
    const next = !!v && !!sol;
    if (next === running) { if (runSw.get() !== next) runSw.set(next); return running; }
    running = next; runSw.set(running); if (running && vibOn) setVib(false);
    /* the RUN switch IS the tdhf model's claim: while it is up the run outranks the register and the still card,
       and when it goes down the session hands the field to whoever is next, in one place, by rank */
    if (S()) S().claim('tdhf', running, 'MOLECULES RT RUN is propagating the density');
    if (running && !rt) kick();
    refresh(); return running;
  }
  /** one outstanding propagation request at a time — the frame loop asks, the worker answers when it can */
  function pump() {
    if (!running || inflight || !rt || !sol) return;
    inflight = true; const seq = solveSeq, run = rt;
    call({ op: 'chem.rt.run', steps: speed, factors: flowOn }).then((r) => {
      inflight = false;
      if (seq !== solveSeq || rt !== run) return;
      if (!r || r.error) { status('real time stopped: ' + ((r && r.error) || 'no answer'), 'warn'); setRun(false); return; }
      landRun(r); requestSpectrum(); refresh();
    }).catch(() => { inflight = false; });
  }
  /** a chem.rt.run reply onto the run: the live pump's and the scripted run's (run(n)) one landing */
  function landRun(r) {
    rt.t = r.t; rt.electrons = r.electrons; rt.idempotency = r.idempotency; rt.energy = r.energy;
    rt.steps = r.steps || rt.steps; rt.msPerStep = r.msPerStep;   // `steps` is the worker's CUMULATIVE count
    if (r.restartPolicy) { rt.restartPolicy = r.restartPolicy; rt.sinceRestart = r.sinceRestart; }
    if (r.D_re) rt.D_re = r.D_re; if (r.D_im) rt.D_im = r.D_im; rt.F = factorsOf(r);
    rt.samples = r.samples || rt.samples; append(r.trace);
    pushMatrix(); if (r.D_re && symDue()) symmetryLine(rt.D_re, 'RUN', rt.D_im);
  }
  /** the fit's own copy of the trace, capped at its window; the worker keeps the authoritative one */
  function append(tr) { if (!tr || !rt) return; for (let i = 0; i < tr.length && rt.trace.length < FIT_CAP; i++) rt.trace.push(tr[i]); }
  /** the transform is the worker's (it holds the trace); throttled to ~2 Hz, one in flight.
   *  2026-09-24 · ONE IN FLIGHT, AND NO FASTER THAN IT COSTS (optimization LB5, AUDIT-F F4).  The transform covers the
   *  whole accumulated trace and shares the worker's one queue with chem.rt.run, so once it cost more than its 500 ms
   *  cadence the queue alternated spectrum / run and the moving field got one batch per spectrum (557 → 27 steps/s at
   *  125 k samples).  A request now waits for the last one to land, and the cadence is max(500 ms, 4 × the last round
   *  trip) — the reader law's own rule.  Every spectrum shown is still absorb.js of the whole trace; a forced request
   *  (a KICK AXIS change, the end of a scripted run) still posts at once. */
  let specBusy = 0, specRtt = 0;
  function requestSpectrum(force) {
    if (!sol || !rt || (rt.samples || 0) < 16) return;
    const nowMs = performance.now();
    if (!force && (specBusy || nowMs - lastSpec < Math.max(500, 4 * specRtt))) return;
    lastSpec = nowMs;
    const seq = ++specTask, run = rt, tau = Math.max(10, (rt.samples || rt.trace.length) * dt / 12);
    specBusy = seq;
    call({ op: 'chem.rt.spectrum', dt, kappa, tau, wMin: 5e-4, wMax: W_MAX }).then((r) => {
      if (specBusy === seq) { specBusy = 0; specRtt = performance.now() - nowMs; }
      if (seq !== specTask || rt !== run || !r || r.error || !r.omega) return;   // a run the card has left (a new molecule, a reset, a new kick): its transform is not this plot's
      spec = { omega: r.omega, S: r.S, ImAlpha: r.ImAlpha, peaks: r.peaks || [], tau };
      refit(); paint();
    }).catch(() => { if (specBusy === seq) specBusy = 0; });
  }
  /* THE POLES ARE FITTED, NOT PICKED (decision 4).  R ≈ 1550 grid points over a handful of poles, throttled to 2 s, and
     the only road to the certificate.  2026-09-24 · IN THE CHEM WORKER (optimization LB5, AUDIT-F F4): it cost the frame
     thread 125–153 ms every 2 s on a long run.  The card sends the window it has always fitted — a copy of its own
     ≤ FIT_CAP samples — with the same options, so the poles and the certificate are the same doubles (mathworker.js
     chemRtFit); one fit at a time; an answer for a run the card has since left is dropped; a browser with no Worker fits
     here, as before. */
  let fitBusy = false;
  const fitWire = (F) => ({ poles: F.poles, certified: !!F.certified(CERT), bound: F.bound, epsilon: F.epsilon, sigma: F.sigma,
    refusal: F.refusal ? F.refusal(CERT) : null, raw: F.raw });
  function refit() {
    const nowMs = performance.now();
    if (fitBusy || !spec || !rt || rt.trace.length < 400 || nowMs - lastFit < 2000) return;
    lastFit = nowMs;
    const init = bright().filter((k) => k.omega > 0.05 && k.omega < W_MAX).slice(0, 6).map((k) => k.omega).sort((a, b) => a - b);
    if (!init.length) return;
    const run = rt, trace = Float64Array.from(rt.trace), opts = { dt, kappa, tau: spec.tau, init, wMin: 0.05, wMax: W_MAX };
    const local = () => import('./response-fit.js').then(({ fitPoles }) => {
      try { return fitWire(fitPoles(Float64Array.from(trace), opts)); } catch (e) { return { fitError: String(e && e.message || e) }; } });
    fitBusy = true;
    call({ op: 'chem.rt.fit', trace, cert: CERT, ...opts }, local).then((r) => {
      fitBusy = false;
      if (!spec || rt !== run || !r) return;
      if (r.fitError !== undefined) { fit = null; fitErr = r.fitError; }
      else { fit = { poles: r.poles, certified: r.certified, bound: r.bound, epsilon: r.epsilon, sigma: r.sigma, refusal: r.refusal, raw: r.raw }; fitErr = null; }
      paint();
    }).catch(() => { fitBusy = false; });
  }

  /* ── the field: THIS WINDOW IS A PRODUCER, lab/molecular-session.js is the owner ───────────────────────────────
   * Two models come from here, and the session decides which of them (or the ORBITALS register) is playing:
   *   'ground'  the still molecule — its density, one canonical orbital, or the difference against the reference
   *   'tdhf'    the real-time run, which outranks everything while it propagates
   * Nothing in this file calls the field directly any more, so nothing here depends on when the frame loop runs it.
   */
  const S = () => api.session || null;
  /* 0.6.5 X2 · ESP: the worker's Φ volume (`chem.esp`, X1's pump) OWNS the field as a CARD once it lands — signed, so READ as 'real'; while it computes
     the view drawn before stays (`was`).  The card goes when VIEW leaves ESP, another model publishes, or the molecule is re-uploaded or dropped. */
  let esp = null, was = 'density';                                       // esp: { card, N, min, max, ms, of: the solve it was computed from }
  const espOn = () => view === 'esp' && !!esp && esp.of === sol;
  /* VIEW REGISTRY: the card's own product is the density (the register outranks it on the field).  A view this solve cannot draw yet — Δ LDA−RHF
     while its partner solves, SPIN (or ESP's `was`) on a closed shell — draws the density: a landing always publishes (no frame bakes the new
     shells with the last molecule's matrix), and never reads a matrix the solve does not have */
  const drawn = () => { const d = delta && sol && sol.D ? 'diff' : view !== 'esp' ? view : espOn() ? 'density' : was;
    return (d === 'dlda' && !pair()) || (d === 'spin' && !(sol && sol.Ds)) ? 'density' : d; };
  const molView = () => (espOn() || ['orbital', 'diff', 'spin', 'dlda'].includes(drawn()) ? 'real' : 'density');   // a signed Δρ (and SPIN's ρα − ρβ) is READ as 'real': two-colour lobes
  const sgn = (x) => (x < 0 ? '−' : '+') + Math.abs(x).toFixed(2);
  function onEsp(r) {                                                     // the pump's consumer: the reply { N, half, phi, min, max, ms } becomes the card
    if (!r || !r.phi || view !== 'esp' || !sol) return false;
    const cap = 4 * Math.abs(r.min) || 1, data = r.max > cap ? Float32Array.from(r.phi, (v) => (v > cap ? cap : v)) : r.phi;   // the nuclei's Z/r peaks are tens of a.u.: shown clipped at +4|min| so the lone pairs read; the numbers are not
    const first = !esp || esp.of !== sol;   // 027 D1: this solve's first potential moves the view (espOn) — the solve's derived fill; the rest are frames
    const fill = () => { esp = { card: { N: r.N, half: r.half, data }, N: r.N, min: r.min, max: r.max, cap: r.max > cap ? cap : null, ms: r.ms, of: sol }; pushMatrix(); refresh(); tell(); };
    if (first && api.derived) api.derived(fill); else fill();
    return true;
  }
  let scripted = false;                       // chem.run(n) is propagating: the tdhf model's products, whichever road asked
  const model = () => (running || scripted ? 'tdhf' : 'ground');
  const product = { kind: 'density', matrix: null, view: 'density', hash: null, solution: -1 };   // ONE record, reused: the frame loop allocates nothing
  function pushField() {
    const s = S(); if (!s) return false;
    if (!on || !sol) { if (fieldHash !== null) { s.drop(); fieldHash = null; } return false; }
    /* the hash is recorded only if the session ACTUALLY took the molecule: a browser with no WebGPU device must
       not end up believing it owns a volume that was never uploaded, and never try again */
    if (fieldHash !== sol.hash) {
      if (!s.adopt({ hash: sol.hash, nAO: sol.nAO, half: sol.half, shells: sol.shells }, sol.seq)) return false;
      fieldHash = sol.hash;
    }
    return pushMatrix();
  }
  function pushMatrix(ref) {
    const s = S(); if (!s || !on || !sol || fieldHash === null) return false;
    if (ref) captureRef();
    if (view !== 'esp') was = view;
    product.hash = sol.hash; product.solution = sol.seq; product.view = molView();
    const v = drawn();
    if (v === 'orbital') { product.kind = 'orbital'; product.matrix = orbitalColumn(); }
    else if (v === 'diff') { product.kind = 'signed'; product.matrix = deltaD(); }
    else if (v === 'spin') { product.kind = 'signed'; product.matrix = sol.ds32 || (sol.ds32 = Float32Array.from(sol.Ds)); }   // 0.7.1 VIEW SPIN: Dα − Dβ, the Δρ road
    else if (v === 'dlda') { const p = pair(); product.kind = 'signed'; product.matrix = p[0].dl32 && p[0].dlOf === p[1] ? p[0].dl32 : (p[0].dlOf = p[1], p[0].dl32 = Float32Array.from(p[0].D, (x, i) => x - p[1].D[i])); }   // 0.7.3 K2: D_LDA − D_RHF in f64, once per pair
    else if (!sol.D) { product.kind = 'factor'; product.matrix = factorCols(); }
    else { product.kind = 'density'; product.matrix = densityRe(); }
    const ok = s.publish(model(), product);
    if (espOn()) s.card(esp.card); else if (view === 'esp') espPump(); else if (esp) { s.card(null); esp = null; }   // espPump: X1's (0.6.5), its reply lands in onEsp
    if (ok && flowOn) feedFlow();
    return ok;
  }
  /* ── FLOW for the real-time run (stage 6): the TDHF density matrix carries a current too ───────────────────
     Re D is the whole density; Im D is NEGATED on the way in, because density.js keeps D_μν = Σ c_μ c̄_ν and the flow
     evaluator is written for ⟨a†_μ a_ν⟩ = its transpose-conjugate.  (MO-REGISTRY's packet has no such seam: it hands ψ itself,
     `setPacket`, and builds no D.  Nor do THE FACTORS, iteration 005 P2: the worker's factorsOf covers the seam once, where they are made.)
     A still molecule has Im D = 0 and no flow.
     BALANCED's Re Ḋ is the difference of the two latest landings over their Δt: centred half a landing behind the D it repairs.
     P2 · THE FACTORS: while FLOW is on each landing carries P(t)'s eigenpairs (mathworker factorsOf) and the tracers ride them, O(n·K) a point;
     these dense matrices stay for `pump`, REPAIR's road.  The two latest landings' factors are THE CONTINUITY RECORD's (continuityOn, the
     cards worker, ≤ 2 Hz): ∂ρ/∂t and the full 3-D ∇·j on PLANE's sample — every 4th point of its N², h its own spacing. */
  let flowOn = false, flow = null, flowRe = null, flowIm = null, flowEpoch = 0, flowSrc = 'computed', flowDot = null, flowT = null, dotOK = false, flowF = [], planeKey = '', planePts = null, conP = null;
  const factorsOf = (r) => (r.F_w ? { w: r.F_w, re: r.F_re, im: r.F_im, sum: r.F_sum } : null);
  const paintFlow = () => { if (!flow) return; const w = flow.said(); roRep.set(w[0]); roRep.setSub(w[1]); roGate.set(w[2]); roGate.setSub(w[3]); srcSeg.root.title = flowMod.FLOW_ORACLE[preset] || ''; paintContinuity(); };
  /** the plane payload for the worker: PLANE's own geometry (rotor, mode, EXTENT) at a quarter of its N, h its own spacing, the two latest landings, the nuclei */
  function planeOf() {
    const S = api.plane && api.plane(), [a, b] = flowF;
    if (!S || !b || !(b.t > a.t)) return null;
    const N = Math.max(8, S.res >> 2), k = `${S.mode}|${S.half}|${N}|${S.rotor.qL}|${S.rotor.qR}|${sol.hash}`;
    if (k !== planeKey) { planeKey = k; planePts = planePoints(S.rotor, { mode: S.mode, half: S.half, N }); }
    return { pts: planePts, h: 2 * S.half / S.res, dt: b.t - a.t, F0: a, F1: b, nuclei: chemAtoms(preset).flatMap((q) => [q.x, q.y, q.z]) };
  }
  /** the tile: the number, its sub, and the residual's sign on the plane (ACCENT A where ∂ρ/∂t + ∇·j > 0, B where < 0, alpha √(|r|/max)) — or one sentence */
  function paintContinuity() {
    const P = flow && flow.plane, F = rt && rt.F, why = !sol ? '' : sol.volume ? 'a volume molecule has no run (its record carries no integrals): no current to check' : sol.model ? sol.model + ': no real-time run in this cut, so no current to check'
      : !rt ? 'a still molecule: ∂ρ/∂t = 0 and j = 0 — KICK and RUN first' : !P ? 'RUN: the record needs two landings' : '';
    roCon.root.hidden = !flowOn;
    if (why || !flowOn) { conP = null; roCon.set('—'); roCon.setSub(why); conCv.width = 0; return; }
    if (P === conP) return; conP = P;
    roCon.set(P.defect.toFixed(3));
    roCon.setSub(roCon.root.title = `Basis defect · ${P.M} pts · ${Math.round(100 * P.core)}% near nuclei · ${P.ms.toFixed(0)} ms` + (F ? ` · K ${F.w.length}` : ''));
    const N = Math.round(Math.sqrt(P.M)), W = conCv.clientWidth || 240, Hh = 112, d = Math.min(2, window.devicePixelRatio || 1), A = accentRGB(conG, 1), B = accentRGB(conG, 2);
    let mx = 0; for (let k = 0; k < P.M; k++) mx = Math.max(mx, Math.abs(P.r[k]));
    const img = new ImageData(N, N); for (let k = 0; k < P.M; k++) { const v = P.r[k], c = v > 0 ? A : B, i = ((N - 1 - Math.floor(k / N)) * N + (k % N)) * 4; img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = Math.round(255 * Math.sqrt(Math.abs(v) / (mx || 1))); }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = N; tmp.getContext('2d').putImageData(img, 0, 0);
    conCv.width = Math.round(W * d); conCv.height = Hh * d; conG.setTransform(d, 0, 0, d, 0, 0); conG.imageSmoothingEnabled = false; conG.drawImage(tmp, (W - Hh) / 2, 0, Hh, Hh);
  }
  function feedFlow() {
    if (!sol || !flowMod) return;
    const n = sol.nAO;
    if (!flow || flow.n !== n || flowHash !== sol.hash) { flow = flowMod.createFlow(sol.shells, api.balance); flow.setSource(flowSrc); flowRe = new Float64Array(n * n); flowIm = new Float64Array(n * n); flowDot = new Float64Array(n * n); flowT = null; dotOK = false; flowHash = sol.hash; flowEpoch++; }
    const re = (rt && rt.D_re) || sol.D, im = rt && rt.D_im, t = rt ? rt.t : 0, dt = flowT === null ? 0 : t - flowT, F = rt && rt.F;
    for (let i = 0; i < n * n; i++) { if (dt > 0) flowDot[i] = (re[i] - flowRe[i]) / dt; flowRe[i] = re[i]; flowIm[i] = im ? -im[i] : 0; }
    if (dt) dotOK = dt > 0; if (dt || flowT === null) flowT = t; flow.set(flowRe, flowIm);
    if (F) { flow.setFactors(F.w, F.re, F.im); if (!flowF.length || flowF[flowF.length - 1].t !== t) { flowF.push({ ...F, t }); if (flowF.length > 2) flowF.shift(); } } else flowF = [];
    const f32 = !F && re instanceof Float32Array;
    flow.setFloor(0, F ? 'f64 factors' : f32 ? 'f32 D' : 'f64 D');   // f32 rounding of D is a relative error (about 1e-7 of ρ at every decade), so it never raises the floor
    flow.time = t;                              // the run keeps its OWN clock: the tracers ride rt.t, not the transport's
    flow.pump(Number.isFinite(sol.half) ? sol.half : 10.3, () => (dotOK ? flowDot : null), paintFlow, planeOf);
    paintContinuity();
  }
  let flowMod = null, flowHash = null;
  /* 0.6.5 X1 · THE POTENTIAL's volume: one chem.esp in flight on the cards queue, the newest D asked next (H1's pump shape); only where THE PROBE is (≤ 46 AOs: the cost is nAO² × 64³) */
  let espBusy = false, espD = null, espLast = null;
  function espPump() {
    const D = (rt && rt.D_re) || (sol && sol.D);
    if (!D || espBusy || D === espD || !sol.probe) return;
    espBusy = true; espD = D; const of = sol;
    Promise.resolve(api.balance({ op: 'chem.esp', N: 64, half: Number.isFinite(sol.half) ? sol.half : 10.3, shells: sol.shells, D, atoms: sol.probe })).then((r) => {
      espBusy = false; if (of !== sol) { espD = null; return; }   // a molecule since left: its potential is dropped, and the next pump asks for this one's
      if (!r || r.error || !r.phi) return; espLast = r; onEsp(r);   // 0.6.5: the reply becomes the card (X2's consumer)
    }, () => { espBusy = false; });
  }
  function setFlow(v) {
    flowOn = !!v; if (flowSw) flowSw.set(flowOn); fr.hidden = roCon.root.hidden = !flowOn;
    if (flowOn && !flowMod) import('./molecular-flow.js').then((m) => { flowMod = m; if (flowOn) { feedFlow(); api.repaint(); } });
    else if (flowOn) feedFlow();
    tell(); api.repaint(); return flowOn;
  }
  function densityRe() {
    const n = sol.nAO, src = vibD || (rt && rt.D_re) || sol.D, P = valence ? corePart() : null;
    if (!P && src instanceof Float32Array && src.length === n * n) return src;
    if (!mBuf || mBuf.length !== n * n) mBuf = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) mBuf[i] = P ? src[i] - P[i] : src[i];
    return mBuf;
  }
  let fac = null, facOf = null;                                          // the FACTOR road's columns, f32 n × K, once per solve and VALENCE
  const coreK = () => (valence ? Math.min(coreCount(chemAtoms(preset)), sol.nocc) : 0);
  function factorCols() {   // the occupied columns k ≥ coreK(): VALENCE is these columns only — exact, no subtraction
    const n = sol.nAO, k0 = coreK(), K = sol.nocc - k0;
    if (facOf === sol && fac.K === K) return fac;
    const C = new Float32Array(n * K); for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) C[i * K + k] = sol.C[i * n + k0 + k];
    fac = { C, K }; facOf = sol; return fac;
  }
  const summed = () => (factor() && view === 'density' ? (valence ? `${sol.nocc - coreK()} valence orbitals summed · ${coreK()} core frozen` : `${sol.nocc} orbitals summed`) : '');
  let coreP = null, coreOf = null;                                       // VALENCE's subtrahend 2 Σ_core C_c C_cᵀ, f64, once per solve
  function corePart() {
    if (coreOf === sol) return coreP;
    const n = sol.nAO, C = sol.C, nc = Math.min(coreCount(chemAtoms(preset)), sol.nocc); coreP = new Float64Array(n * n); coreOf = sol;
    for (let c = 0; c < nc; c++) for (let i = 0; i < n; i++) { const a = 2 * C[i * n + c]; if (a) for (let j = 0; j < n; j++) coreP[i * n + j] += a * C[j * n + c]; }
    return coreP;
  }
  /* ── Δρ, AND WHY IT IS A MATRIX DIFFERENCE AND NOT A VOLUME DIFFERENCE (2026-09-18) ────────────────────────────
   * DIFF used to upload ρ(t) and ρ_ref as two rgba16float volumes of √ρ and subtract them in the fragment shader.
   * An 11-bit mantissa on √ρ is about 1e-3 relative on ρ, and a κ = 1e-3 δ-kick moves ρ by about 1e-3 relative —
   * so the picture was at best the same size as the format's own noise, and at κ = 1e-4 it was ten times under it.
   * ΔD = Re D(t) − D_ref is formed HERE, in f64, and uploaded ONCE as a signed matrix: the quantisation then lands
   * on the difference itself and not on the two large numbers it came from.  The reference is the matrix at the
   * moment REF was taken (the kick, or switching to DIFF on a still molecule), kept in f64 beside it. */
  function captureRef() {
    const n = sol.nAO, src = vibD || (rt && rt.D_re) || sol.D;
    if (!dRef || dRef.length !== n * n) dRef = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) dRef[i] = src[i];
  }
  function deltaD() {
    const n = sol.nAO, src = vibD || (rt && rt.D_re) || sol.D;
    if (!dRef || dRef.length !== n * n) captureRef();                    // no reference yet: this instant IS the reference, Δ ≡ 0
    if (!dBuf || dBuf.length !== n * n) dBuf = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) dBuf[i] = src[i] - dRef[i];
    return dBuf;
  }
  function orbitalColumn() {
    const n = sol.nAO, k = Math.min(Math.max(0, (orbital || sol.nocc) - 1), n - 1);
    if (!oBuf || oBuf.length !== n) oBuf = new Float32Array(n);
    for (let i = 0; i < n; i++) oBuf[i] = sol.C[i * n + k];
    return oBuf;
  }

  /* ── the readouts and the header ──────────────────────────────────────────────────────────────── */
  const status = (t, cls) => { statusText = t; if (api.status) api.status(t, cls === undefined ? '' : cls); };
  /* PLAN B2's iPad law: after an install press the persisted answer and the quota are SHOWN, never assumed */
  let stored = '';
  const storageNote = (i) => { stored = !i ? '' : (i.persisted ? 'persisted' : i.safariTab ? 'a Safari tab: kept until the browser clears it — add λWAVES to the Home Screen to keep it' : 'not persisted')
    + (Number.isFinite(i.usage) && Number.isFinite(i.quota) ? ` · ${(i.usage / 1048576).toFixed(1)} of ${Math.round(i.quota / 1048576)} MB used` : ''); if (sol) refresh(); };
  /** iteration 008 R · THE CURSOR: the ladder (orbitalsview.js) marks the dial's orbital, prominent under VIEW ORBITAL — told when the orbital,
      the VIEW or ON moved (every road to them ends in refresh() or setOn), never in a frame; MOLECULES OFF dims the ladder as an inert control */
  function cursor() { const c = view + ':' + orbital + ':' + on; if (c === curKey) return; curKey = c; regHost.classList.toggle('mol-reg-off', !on); if (api.cursor) api.cursor(); }
  function refresh() {
    cursor();
    if (!sol) { for (const r of [roE, roEps, roTr, roIdem, roT, roSym]) r.set('—', ''); h2Note.hidden = probeLine.hidden = roXc.root.hidden = true; paint(); return; }
    const pr = (sol.probe || []).map((a) => a.sym + ' ' + a.phiEl.toFixed(2).replace('-', '−')), many = (t) => pr.filter((v) => v === t).length;   // THE PROBE: three or more alike are one ×n
    probeLine.hidden = !pr.length; probeLine.textContent = 'Φ at nuclei · ' + [...new Set(pr)].map((t) => (many(t) > 2 ? t + ' ×' + many(t) : Array(many(t)).fill(t).join(' · '))).join(' · ') + ' a.u. · exact';
    /* Slater–Condon: σg² and σu² differ by two orbitals, so the 1-RDM has no cross term and ±b share it; ⟨H⟩ differs by 4abK */
    h2Box.hidden = h2Note.hidden = !(preset === 'H2' && basis === 'sto-3g');
    if (!h2Note.hidden && h2Note.dataset.k !== sol.key) {
      const A = chemAtoms(preset), R = Math.hypot(A[1].x - A[0].x, A[1].y - A[0].y, A[1].z - A[0].z), m = sto3gH2(R), a = m.ciVector[0], b = m.ciVector[3], K = m.gMO[5], d = 4 * Math.abs(a * b) * K;   // gMO[5] = (σgσu|σgσu)
      h2Note.dataset.k = sol.key; h2Note.innerHTML = `<b>Hidden correlation.</b> Two states share one density and one current: <m>a|σg²⟩ + b|σu²⟩</m> and <m>a|σg²⟩ − b|σu²⟩</m> differ by two orbitals, so every one-body observable is blind to the sign of <m>ab</m>; their energies differ by <m>4|ab|K</m> = ${d.toFixed(4)} Eh — ${m.fci.toFixed(6)} (the full CI) and ${(m.fci + d).toFixed(6)} Eh, with a ${a.toFixed(4)}, b ${b.toFixed(4)}, K ${K.toFixed(4)} at R ${R.toFixed(4)} bohr (lab/h2ci.js).`; h2Read();
    }
    roE.set(sol.energy.toFixed(9), 'ok');
    const P = impRef ? { name: `${impRef.name} (${impRef.formula})`, source: impRef.sub } : volRef ? { name: volName(volRef), source: volRef.geometry } : PRESET_BY_ID.get(preset) || {};
    roE.setSub(`${P.name} · ${(impRef && impRef.basisName) || BASIS_LABEL[basis] || basis.toUpperCase()} · E_nuc ${Number(sol.Enuc).toFixed(6)}` + (sol.local ? ' · on the frame thread (no worker)' : ''));
    roE.root.title = (P.source || '') + ' — a FIXED geometry, never optimised by this window';
    const eH = sol.eps[sol.nocc - 1], eL = sol.eps[sol.nocc];
    roEps.set(`${eH.toFixed(6)} · ${Number.isFinite(eL) ? eL.toFixed(6) : '—'}`, '');
    const nmH = orbitalName(sol.names, sol.nocc - 1, sol.nocc), nmL = orbitalName(sol.names, sol.nocc, sol.nocc);
    roEps.setSub((uhf() ? 'the α set · ' : lda() ? 'Kohn–Sham · ' : '') + `${nmH}${Number.isFinite(eL) ? ' · ' + nmL : ''} · gap ${Number.isFinite(eL) ? (eL - eH).toFixed(6) : '—'} hartree · ${sol.nocc} occupied of ${sol.nAO}`
      + (sol.names && sol.names.group ? ` · ${sol.names.reliable ? sol.names.group : 'no names: ' + sol.names.reason}` : ''));
    const ne = rt ? rt.electrons : (Number.isFinite(sol.electrons) ? sol.electrons : nel());
    roTr.set(Number(ne).toFixed(10), Math.abs(ne - nel()) < 1e-8 ? 'ok' : 'warn');
    roTr.setSub('Tr(DS), never a voxel sum · ' + nel() + ' electrons' + (uhf() ? ` · ${sol.nocc} α ${sol.nBeta} β · ⟨S²⟩ ${sol.s2.toFixed(4)}` : ''));
    roIdem.set(rt ? Number(rt.idempotency).toExponential(2) : '—', rt && rt.idempotency < 1e-8 ? 'ok' : rt ? 'warn' : '');
    /* THE POLICY IN FORCE, NOT THE ONE WE MEANT.  This line used to say "unrestarted MMUT" while the engine
       restarted every 50 steps, which is a different trajectory; it now prints what chem.rt.init came back with. */
    roIdem.setSub(rt ? `‖P² − P‖ · ${integrator === 'mmut' ? 'MMUT, ' + (rt.restartPolicy || 'policy unknown') : 'Magnus-2'} · Δt ${dt}` : 'kick to begin');
    roT.set(rt ? Number(rt.t).toFixed(3) : '—', running ? 'live' : '');
    roT.setSub(rt ? `${rt.samples || rt.trace.length} samples · E ${Number(rt.energy).toFixed(6)} · ΔE ${(rt.energy - rt.E0).toExponential(2)}` + (rt.msPerStep ? ` · ${Number(rt.msPerStep).toFixed(2)} ms/step` : '') : '');
    const tm = sol.timings || {};
    roXc.root.hidden = !lda(); if (lda()) { roXc.set(`${sol.exc.toFixed(6)} · ${sol.intRho.toFixed(6)}`, Math.abs(sol.intRho - nel()) < 1e-3 ? 'ok' : 'warn');
      roXc.setSub(`E_xc (Eh) · ∫ρ on the grid, ${nel()} electrons · ${sol.gridPoints.toLocaleString('en')} points in ${Math.round(sol.gridMs)} ms · SCF ${sol.converged ? `converged in ${sol.iterations} iterations to |ΔE| < 1e-10` : `not converged after ${sol.iterations} iterations`}, ${Math.round(tm.scf - tm.integrals - sol.gridMs)} ms`); }
    /* `ground` is the whole ground-state wall and `integrals` is the pass INSIDE it, measured by the pass itself */
    status(`${sol.nAO} AOs · ${nel()} electrons` + (sol.model ? ' · ' + sol.model : '')
      + (Number.isFinite(tm.scf) ? ` · ground ${Math.round(tm.scf)} ms` : '')
      + (Number.isFinite(tm.integrals) ? ` (integrals ${Math.round(tm.integrals)} of it)` : '')
      + (frontier() ? ' · ORBITALS ONLY · DENSITY BY FACTOR' + (summed() ? ` (${summed()})` : '') + ' · no spectrum' : Number.isFinite(tm.rpa) ? ` · rpa ${Math.round(tm.rpa)} ms` : summed() ? ' · ' + summed() : noSpectrum(sol) ? ' · orbitals only' : sol.model ? (uhf() ? ' · no spectrum (open shell)' : ' · no spectrum (RKS LDA)') : sol.roots ? '' : ' · spectrum pending')
      + (sol.opened ? ` · from its record (${Math.round(sol.opened.bytes / 1024)} KB, ${sol.opened.from === 'device' ? 'on this device' : 'downloaded'}) in ${tm.open} ms, no solver call` + (stored ? ' · ' + stored : '') : '')
      + (sol.note ? ' · ' + sol.note : '') + (view !== 'esp' ? '' : espOn() ? ` · ESP ${esp.N}³ in ${Math.round(esp.ms)} ms` : ' · ESP computing…') + (running ? ' · running' : ''), running ? 'live' : 'ok');
    paint();
  }

  /* 0.5.4 P4 · THE STATUS of what this card puts on stage (lab/status.js): built on a landing, a VIEW change, a FLOW toggle or a load and KEPT — never in a frame */
  function tell() { const P = impRef ? { records: { [basis]: { status: { energy: 'IMPORTED' }, geometry: 'imported' } } } : volRef ? { records: { [basis]: { oracle: rungRec().oracle, status: { energy: 'IMPORTED' }, geometry: volRef.meta.app ? null : 'computed' } } } : PRESET_BY_ID.get(preset), row = (!lda() && (P.records || {})[basis]) || null; said = sol ? statusOf({ record: row, sol, oracle: lda() ? (LDA_E[preset] ? { what: 'PySCF RKS lda,vwn', energy: LDA_E[preset] } : null) : row ? null : basis === 'sto-3g' ? P.oracle : (P.oracle && P.oracle[basis]) || null, view: flowOn ? 'flow' : delta && sol.D ? 'diff' : view, esp: espOn() ? esp : null, label: summed() && 'DENSITY · exact · ' + summed() }) : null; if (api.said) api.said(said); }
  /* 0.6.1 F2 · THE SYMMETRY CERTIFICATE (names.js symmetryDefects) once per landing of a density — the still, the kick, RUN's D(t) and the
     register's D₀ + ΔD (`certify`) at ≤ 5 Hz, never in a frame; kept ε < 1e-9 · broken > 1e-6 · nearly between; the catalogue's group and frame */
  let symAt = 0; const symDue = () => { const t = performance.now(); return t - symAt >= 200 && !!(symAt = t); }, gsub = (g) => g.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]);
  const num = (x) => (x >= 1e-3 ? String(+x.toPrecision(2)) : x.toExponential(0).replace(/e-(\d+)/, (_, e) => '·10⁻' + e.replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])));
  function symmetryLine(D, src, Dim = null, atOverride = null, shOverride = null) {
    const sym = (sol && sol.symmetry) || (volRef ? rungRec().input.symmetry : (PRESET_BY_ID.get(preset) || {}).symmetry) || { group: 'C1' }, g = sym.group, say = (v, line, cls = '') => { roSym.set(v, cls); roSym.setSub(line); };
    if (!sol || !D || g === 'C1') return say(sol && D ? 'C₁' : '—', sol && D ? 'C1 · no symmetry declared' : '');
    let ops; try { ops = symmetryDefects({ atoms: atOverride || chemAtoms(preset), shells: shOverride || sol.shells, D, Dim, group: g, frame: sym.frame }); } catch (e) { return say(gsub(g), String(e.message || e), 'warn'); }
    if (!ops.length) return say(gsub(g), 'declared · no table');
    const tol = D instanceof Float32Array || Dim instanceof Float32Array ? 1e-6 : 1e-9;   // f32 densities (RUN, VIBRATE) carry about 2e-8 of rounding on a kept operation
    const kept = ops.filter((o) => o.eps < tol), bad = ops.filter((o) => o.eps > 1e-6), h = ops.length, k = kept.length, sub = subgroupOf(g, kept);
    const worst = Math.max(...ops.map((o) => o.eps)), lo = Math.min(...bad.map((o) => o.eps)), near = h - k - bad.length;
    say(k === h ? gsub(g) : !bad.length ? `nearly ${gsub(g)} (ε = ${num(worst)})` : sub ? `${gsub(g)} → ${gsub(sub)} (ε ≥ ${num(lo)})` : src === 'RUN' ? `broken by ${num(lo)} after the kick` : `${k} of ${h} kept`,
      `${src} · ` + (k === h ? `${h} of ${h} kept · worst ${num(worst)}` : `{${[...new Set(kept.map((o) => o.name))].join(', ')}} kept` + (bad.length ? ` · ${bad.length} broken ≥ ${num(lo)}` : '') + (near ? ` · ${near} nearly` : '')), k === h ? 'ok' : bad.length ? 'warn' : '');
  }
  /* ── the plot ─────────────────────────────────────────────────────────────────────────────────── */
  const bright = () => (sol && sol.roots ? sol.roots : []);
  /** the ladder on screen: the RPA roots, or the TDA ladder in its own order with its own strengths */
  const ladder = () => (tda ? (sol && sol.tda ? sol.tda : []) : bright());
  const wOf = (k) => k.omega;
  /** the polarisation of a root: the axis carrying most of |μ|² */
  const polOf = (k) => { const m = k.mu || [0, 0, 0]; let b = 0; for (let q = 1; q < 3; q++) if (m[q] * m[q] > m[b] * m[b]) b = q; return AXES[b]; };
  const dominantOf = (k) => {
    const d = (k.dominant || [])[0];
    return d ? `${d.i + 1}→${d.a + 1} (X ${d.x.toFixed(3)}, Y ${d.y.toFixed(3)})` : '—';
  };
  /* A LINE NAMES ITS OWN LADDER.  The TDA number printed beside an RPA root is the k-th TDA ROOT BY INDEX and not
     that root's partner — the matching by character is an open problem (JUDGMENT.md §8.3), so it is not implied. */
  const infoOf = (k, i) => (tda
    ? `ω_TDA ${k.omega.toFixed(9)} · f_TDA ${k.f.toFixed(6)} · ${polOf(k)} · TDA root ${i + 1}`
    : `ω_RPA ${k.omega.toFixed(9)} · f ${k.f.toFixed(6)} · ${polOf(k)} · dominant ${dominantOf(k)}`
      + (Number.isFinite(k.omegaTDA) ? ` · TDA root ${i + 1} (by index, not this root's partner) ${k.omegaTDA.toFixed(9)}` : ''));

  let rect = null, coreRect = null;
  const hover = graphHover(cv, { repaint: () => paint(), plot: () => rect });
  const coreHover = graphHover(cvCore, { repaint: () => paint(), plot: () => coreRect });
  cv.addEventListener('click', () => { const h = hover.hit(); if (h && h.root) pick(h.root, h.index); });
  cvCore.addEventListener('click', () => { const h = coreHover.hit(); if (h && h.root) pick(h.root, h.index); });
  /* THE REGISTER's TWO HOOKS (stage 3).  `popOf(K)` lights a TDA stick with the STATES register's |b_K|² while that
     register is the model playing; `pickHook(K)` tells it a TDA stick was clicked, which is how a stick is PLAYED.
     Both speak TDA indices only: an RPA root has no partner in the register (JUDGMENT.md §8.3). */
  let popOf = null, pickHook = null;
  function pick(k, i) { if (tda && pickHook && Number.isInteger(i)) pickHook(i); selected = k; roPick.set(`ω ${wOf(k).toFixed(6)} · f ${k.f.toFixed(6)}`, k.f > 1e-6 ? 'ok' : ''); roPick.setSub(infoOf(k, i || 0)); paint(); }

  const size = (canvas, ctx) => {
    const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (W < 32 || H < 24) return null;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    return { W, H };
  };
  /* OPTIMIZATION 2026-09-24 · N8: both canvases sit in this card, and a CLOSED or hidden card is `display: none
     !important` (mir base.css): size() would read 0 and return null for each — after forcing the document's style +
     layout, which at construction (a first visit ships MOLECULES closed) was the boot's next full flush in the chain lane
     M measured.  The reveal road is unchanged: graphHover's ResizeObserver on each canvas repaints once it has a size,
     and setActive(true) paints. */
  const shown = () => cv.isConnected && !cv.closest('[hidden], .dev.closed');
  function paint() { if (!shown()) return; paintMain(); if (core) paintCore(); if (h2T && !h2Box.hidden) drawCurve(h2Cv, h2T, h2K.get()); }
  function paintMain() {
    const s = size(cv, g); if (!s) return;
    const { W, H } = s, L = 42, Rt = W - 8, Tp = 12;
    g.font = '8px ui-monospace, monospace';
    const CAP = sol ? `${tda ? 'TDA' : 'RPA'} sticks, h ∝ f · Im α from the ${axis} kick`
      + (noSpectrum(sol) ? ' · no spectrum in its record' : sol.model ? (uhf() ? ' · no spectrum: an open shell' : ' · no spectrum: TDA and RPA are RHF\'s') : sol.roots ? '' : ' · spectrum pending')
      + (fit ? (fit.certified ? ` · ▲ poles, 4ε/σ = ${fit.bound.toExponential(1)}` : ` · ▽ raw maxima, UNCERTIFIED`) : spec ? ' · fitting…' : ' · kick and RUN')
      : 'no molecule solved';
    const caps = wrap(g, CAP, Rt - L);
    /* the ω tick row gets its OWN 10 px: the caption's baselines and the labels' tops were 2 px apart on a
       150 px canvas and the two ran through each other (measured at three caption lines). */
    const Bt = H - 6 - caps.length * 9 - 10;
    const T = themeInk(g);
    rect = { x0: L, y0: Tp, x1: Rt, y1: Bt };
    const x = (w) => L + (w / W_MAX) * (Rt - L);
    const roots = ladder().map((k, i) => ({ k, i })).filter(({ k }) => wOf(k) >= 0 && wOf(k) <= W_MAX);
    let fMax = 0; for (const { k } of roots) fMax = Math.max(fMax, k.f);
    let aMax = 0; if (spec) for (let i = 0; i < spec.ImAlpha.length; i++) if (spec.omega[i] <= W_MAX) aMax = Math.max(aMax, Math.abs(spec.ImAlpha[i]));
    const hovers = [];
    /* the axis, and the frame the sticks stand on */
    g.strokeStyle = T.ink(0.4); g.lineWidth = 1; g.beginPath(); g.moveTo(L, Bt); g.lineTo(Rt, Bt); g.stroke();
    g.font = '8px ui-monospace, monospace'; g.fillStyle = T.ink(0.75); g.textBaseline = 'top';
    for (let w = 0; w <= W_MAX + 1e-9; w += 0.4) { const px = x(w);
      g.strokeStyle = T.ink(0.18); g.beginPath(); g.moveTo(px, Tp); g.lineTo(px, Bt); g.stroke();
      if (w > 0) fitText(g, w.toFixed(1), px, Bt + 2, { x0: 2, y0: 0, x1: W - 2, y1: H }, 'center'); }   // the origin's label is the gutter's axis name
    g.textAlign = 'right'; g.textBaseline = 'middle';
    fitText(g, 'Im α', L - 4, Tp + 6, { x0: 2, y0: 0, x1: W - 2, y1: H }, 'right');
    fitText(g, 'ω  Eh', L - 4, Bt + 8, { x0: 2, y0: 0, x1: W - 2, y1: H }, 'right');
    /* Im α(ω) — the measured curve, in the accent, under the sticks so a line never hides a root */
    if (spec && aMax > 0) {
      const acc = accentRGB(g, 1);
      g.strokeStyle = `rgba(${acc[0]},${acc[1]},${acc[2]},0.92)`; g.lineWidth = 1.4; g.beginPath();
      let pen = false, pts = [];
      for (let i = 0; i < spec.omega.length; i++) { const w = spec.omega[i]; if (w > W_MAX) break;
        const px = x(w), py = Bt - Math.abs(spec.ImAlpha[i]) / aMax * (Bt - Tp) * 0.94;
        pts.push(px, py); if (!pen) { g.moveTo(px, py); pen = true; } else g.lineTo(px, py); }
      g.stroke();
      if (pts.length >= 4) hovers.push({ kind: 'curve', key: 'imalpha', points: pts, lw: 1.4, colour: `rgb(${acc.join(',')})`,
        info: `Im α_${axis}${axis}(ω) · δ-kick trace, ${rt ? (rt.samples || rt.trace.length) : 0} samples · τ = ${spec.tau.toFixed(1)} · peak ${aMax.toExponential(3)}` });
    }
    /* the sticks: the kicked axis in its own ink at full weight, the others thin — a dark root still gets a foot */
    for (const { k, i } of roots) {
      const pol = polOf(k), px = x(wOf(k)), mine = pol === axis;
      const rgb = mine ? accentRGB(g, 2) : vividInk(nRGB(AXIS_N[pol]));
      const hgt = fMax > 0 ? Math.max(2, k.f / fMax * (Bt - Tp) * 0.88) : 2;
      g.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${mine ? 0.95 : 0.5})`; g.lineWidth = mine ? 2 : 1;
      g.beginPath(); g.moveTo(px, Bt); g.lineTo(px, Bt - hgt); g.stroke();
      const hit = { kind: 'line', key: 'stick-' + wOf(k).toFixed(6) + pol, points: [px, Bt - hgt, px, Bt], lw: mine ? 3 : 2,
        colour: `rgb(${rgb.join(',')})`, info: () => infoOf(k, i), root: k, index: i };
      hovers.push(hit);
      if (tda && popOf) { const p = popOf(i); if (p > 1e-6) { g.fillStyle = T.fg(0.92); g.beginPath(); g.arc(px, Bt - hgt, 2 + 5 * Math.sqrt(p), 0, 2 * Math.PI); g.fill(); } }   // the register's population on this state
      if (selected && selected === k) { g.fillStyle = T.fg(0.95); g.beginPath(); g.arc(px, Bt - hgt, 2.6, 0, 2 * Math.PI); g.fill(); }
    }
    /* the fitted poles, or the raw maxima when the certificate refuses */
    const marks = fit ? (fit.certified ? fit.poles.map((p) => ({ w: p.omega, up: true, txt: `fitted pole ${p.omega.toFixed(7)} · amplitude ${p.amplitude.toExponential(3)} · bias ${Number(p.bias || 0).toExponential(2)} · certified to ${fit.bound.toExponential(2)}` }))
      : (fit.raw || []).map((p) => ({ w: p.omega, up: false, txt: `raw maximum ${p.omega.toFixed(7)} · UNCERTIFIED (4ε/σ = ${fit.bound.toExponential(2)} > ${CERT.toExponential(0)})${fit.refusal ? ' · ' + fit.refusal : ''}` })))
      : [];
    for (const m of marks) {
      if (!(m.w >= 0 && m.w <= W_MAX)) continue;
      const px = x(m.w), col = m.up ? T.fg(0.9) : T.ink(0.8);
      g.fillStyle = col; g.beginPath();
      if (m.up) { g.moveTo(px, Bt - 3); g.lineTo(px - 3, Bt + 3); g.lineTo(px + 3, Bt + 3); } else { g.moveTo(px, Bt + 3); g.lineTo(px - 3, Bt - 3); g.lineTo(px + 3, Bt - 3); }
      g.closePath(); g.fill();
      hovers.push({ kind: 'dot', key: 'fit-' + m.w.toFixed(6), x: px, y: Bt, r: 4, colour: String(col), info: m.txt });
    }
    if (fitErr) { g.fillStyle = T.ink(0.85); g.textAlign = 'left'; g.textBaseline = 'top'; fitText(g, 'fit declined: ' + fitErr, L + 4, Tp + 2, rect, 'left', true); }
    g.font = '8px ui-monospace, monospace'; g.fillStyle = T.ink(0.8); g.textBaseline = 'alphabetic';
    caps.forEach((t, i) => fitText(g, t, L, H - 3 - (caps.length - 1 - i) * 9, { x0: 4, y0: 0, x1: W - 4, y1: H }, 'left', true));
    hover.set(hovers, rect);
  }
  /* THE CORE INSET (answer 11): its own amplitude scale, off by default, badged for what it is */
  function paintCore() {
    const s = size(cvCore, gc); if (!s) return;
    const { W, H } = s, L = 42, Rt = W - 8, Tp = 10, Bt = H - 18;
    const T = themeInk(gc);
    coreRect = { x0: L, y0: Tp, x1: Rt, y1: Bt };
    const x = (w) => L + (w - CORE_LO) / (CORE_HI - CORE_LO) * (Rt - L);
    const roots = ladder().map((k, i) => ({ k, i })).filter(({ k }) => wOf(k) >= CORE_LO && wOf(k) <= CORE_HI);
    let fMax = 0; for (const { k } of roots) fMax = Math.max(fMax, k.f);
    gc.strokeStyle = T.ink(0.4); gc.lineWidth = 1; gc.beginPath(); gc.moveTo(L, Bt); gc.lineTo(Rt, Bt); gc.stroke();
    gc.font = '8px ui-monospace, monospace'; gc.fillStyle = T.ink(0.75); gc.textBaseline = 'top'; gc.textAlign = 'center';
    for (let w = CORE_LO; w <= CORE_HI + 1e-9; w += 0.5) fitText(gc, w.toFixed(1), x(w), Bt + 2, { x0: 2, y0: 0, x1: W - 2, y1: H }, 'center');
    const hovers = [];
    for (const { k, i } of roots) {
      const pol = polOf(k), px = x(wOf(k)), rgb = vividInk(nRGB(AXIS_N[pol]));
      const hgt = fMax > 0 ? Math.max(2, k.f / fMax * (Bt - Tp) * 0.8) : 2;
      gc.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.9)`; gc.lineWidth = 1.6;
      gc.beginPath(); gc.moveTo(px, Bt); gc.lineTo(px, Bt - hgt); gc.stroke();
      hovers.push({ kind: 'line', key: 'core-' + wOf(k).toFixed(6), points: [px, Bt - hgt, px, Bt], lw: 3, colour: `rgb(${rgb.join(',')})`, info: () => infoOf(k, i), root: k, index: i });
    }
    gc.fillStyle = T.ink(0.85); gc.textBaseline = 'top';
    fitText(gc, 'core 19–21 Eh · Δt diagnostic', 6, Tp, { x0: 2, y0: 0, x1: W - 2, y1: H }, 'left', true);
    if (!roots.length) fitText(gc, 'no root in 19–21 Eh for this molecule', L, (Tp + Bt) / 2, { x0: 2, y0: 0, x1: W - 2, y1: H }, 'left', true);
    coreHover.set(hovers, coreRect);
  }
  function wrap(ctx, txt, room) {
    const out = []; let ln = '';
    for (const word of String(txt).split(' ')) { const nx = ln ? ln + ' ' + word : word; if (ln && ctx.measureText(nx).width > room) { out.push(ln); ln = word; } else ln = nx; }
    if (ln) out.push(ln); return out;
  }

  /* ── the frame, the field-owner switch, and the saved state ───────────────────────────────────── */
  function update(t) { if (!on) return; pump(); if (view === 'esp') espPump(); if (vibFr && sol) vibPose(t); }
  /* 0.7.0 V1 · VIBRATE: on/off, the mode, the amplitude (× Q₀); the record decoded once a molecule; ONE chem.vib.frames in flight, the newest asked next */
  async function setVib(v, k = vibK, a = vibAmp) {
    const row = !volRef && !impRef && PRESET_BY_ID.get(preset).vibrate, was = vibOn; vibK = k | 0; vibAmp = Math.min(4, Math.max(0, +a || 0));
    vibOn = !!(v && row && sol && sol.D && basis === 'sto-3g' && !sol.model); vibSw.set(vibOn); if (v && !vibOn && sol && (sol.model || sol.volume)) { status(sol.volume ? VOL : uhf() ? OPEN : LDA_VIB, 'warn'); return false; }
    if (!vibOn) { vibFr = vibD = vibAt = null; vibJ = -1; if (was && S() && sol && S().pose(model(), sol.shells)) { pushMatrix(); symmetryLine(sol.D, 'still'); } if (v) status(row ? 'VIBRATE plays the STO-3G record of a solved molecule' : 'no modes recorded for this molecule', 'warn'); vibSay(); tell(); return false; }
    setRun(false);
    if (!vib || vib.id !== preset) { const at = preset, got = await fetchRecord(row.hash, { network: true }); if (!vibOn || preset !== at) return false;   /* a molecule left while its modes were read: the later press reads its own */ if (!got.record) { status('VIBRATE: the mode record did not open — ' + got.why, 'warn'); return setVib(false); }
      vib = decodeVibrate(got.record); vibSh = null; modeStep.setItems(vib.name.map((nm, j) => ({ id: String(j), label: `${nm} ${Math.round(vib.omega[j])} cm⁻¹ · ${vib.irrep[j]}` }))); }
    vibK = Math.min(vibK, vib.K - 1); modeStep.set(String(vibK)); vibAsk(); vibSay(); tell(); return true;
  }
  function vibAsk() {
    if (!vibOn || !vib) return; if (vibBusy) { vibAgain = true; return; }
    const k = vibK, seq = solveSeq; vibBusy = true;
    call({ op: 'chem.vib.frames', atoms: chemAtoms(preset), basis, charge: chemCharge(preset), vib, k, amp: vibAmp, K: 32 }).then((r) => { vibBusy = false;
      if (r && r.refused) status(r.refused, 'warn'); else if (r && r.D && seq === solveSeq && vibOn) { vibFr = { D: r.D, dipole: r.dipole, q: r.q, k }; vibJ = -1; api.repaint(); }
      if (vibAgain) { vibAgain = false; vibAsk(); } }, () => { vibBusy = false; });
  }
  const vibW = () => vib.omega[vibK] / 219474.6313632, flash = () => { const fps = api.fps(), w = aliasOf([0, vibW()], api.clock.rate, fps >= 10 ? Math.round(fps) : 60); return w && w.alias > FLASH_HZ ? w : null; };
  /** the frame: j = round(K·frac(ωt/2π)) — held at Q = 0 (j = K/4) when the breath would flash — the shells moved to R₀ + Q·L and D[j] published */
  function vibPose(t) {
    const K = vibFr.q.length, held = flash(), j = held ? K / 4 : Math.round(K * ((vibW() * t / (2 * Math.PI)) % 1 + 1)) % K;
    if (j === vibJ && api.clock.rate === vibRate) return; vibJ = j; vibRate = api.clock.rate;
    const Q = vibFr.q[j], o = 3 * vib.atoms.length * vibFr.k, n = sol.nAO, L = vib.L;
    vibAt = vib.atoms.map((a, i) => ({ Z: a.Z, x: a.x + Q * L[o + 3 * i], y: a.y + Q * L[o + 3 * i + 1], z: a.z + Q * L[o + 3 * i + 2] }));
    if (!vibSh) vibSh = sol.shells.map((s) => ({ ...s, center: s.center.slice(), at: vib.atoms.findIndex((a) => a.x === s.center[0] && a.y === s.center[1] && a.z === s.center[2]) }));
    for (const s of vibSh) { const a = vibAt[s.at]; s.center[0] = a.x; s.center[1] = a.y; s.center[2] = a.z; }
    vibD = vibFr.D.subarray(j * n * n, (j + 1) * n * n); if (S() && S().pose(model(), vibSh)) pushMatrix(); if (symDue()) symmetryLine(vibD, 'VIBRATE', null, vibAt, vibSh); vibSay(held);
  }
  function vibSay(held = vibOn && vib && flash()) {
    const row = !volRef && !impRef && PRESET_BY_ID.get(preset).vibrate, w = vibOn && vib ? vibW() : 0; rVib.classList.toggle('off', !row);
    roVib.set(!w ? (row ? '—' : volRef ? VOL : 'no modes recorded for this molecule') : `${vib.name[vibK]} ${Math.round(vib.omega[vibK])} cm⁻¹ · ${vib.irrep[vibK]} · ${vibAmp.toFixed(1)} Q₀ = ${(vibAmp * vib.q0[vibK]).toFixed(3)} bohr · T ${Math.round(2 * Math.PI / w)} a.u. · `
      + (held ? `held: ${held.alias.toFixed(1)} Hz at this RATE, above ${FLASH_HZ} a second — RATE ≤ ${Math.floor(2 * Math.PI * FLASH_HZ / w)} breathes` : `${(w * api.clock.rate / (2 * Math.PI)).toFixed(1)} Hz on screen`) + (vibAmp > 2 ? ' · not harmonic here' : ''));
  }
  async function breathe() { if (!(await setVib(true))) return false; api.breathe(Math.min(3000, 2 * Math.PI / vibW())); return true; }   // one breath a second: always under the flash law
  const vibLine = (tail = '') => (vibOn && vib ? `${vib.name[vibK]} ${Math.round(vib.omega[vibK])} cm⁻¹ · ${vib.irrep[vibK]} at ${vibAmp.toFixed(1)} Q₀${tail}` : null);
  const vibLand = () => { const p = pendingVib; pendingVib = null; if (p && sol) { ampKnob.set(Math.min(4, Math.max(0, +p.amp || 0))); setVib(true, p.mode, p.amp); } };
  function setOn(v) {
    on = !!v; if (onSw.get() !== on) onSw.set(on); pivotTo();   // 034 F2b: MOLECULES OFF puts the pivot home, ON brings the hand's back
    if (!on) { setRun(false); if (vibOn) setVib(false); if (S() && fieldHash !== null) { S().drop(); fieldHash = null; } }
    /* the claim is the whole handover: ON asks the session for the field (and it asserts this card's observable
       even before the solve lands, as the old fieldView() call did), OFF lets go and the session restores the
       observable the user had before any molecule took it.  021 R5: CLAIM FIRST, THEN THE MODE — the field's owner is settled before
       moleculeMode turns the windows and schedules its REBUILD, so the frame it asks for draws the right owner once */
    if (S()) S().claim('ground', on, 'MOLECULES has the field: the card’s own view');
    api.setOn(on);
    if (on && sol) pushField();
    else if (on) solve(preset);
    if (api.viewed) api.viewed();   // iteration 008 U: the register follows the one switch — after the field holds the molecule, so its claim can land
    cursor(); return on;
  }
  const presentation = () => ({ preset: (volRef || impRef) ? catPreset : preset, basis: (volRef || impRef) && !LIVE.has(basis) ? 'sto-3g' : basis, view, orbital, axis, kappa, speed, dt, integrator, tda, core, valence, on, ...(delta ? { delta } : {}), ...(vibOn ? { vibrate: { mode: vibK, amp: vibAmp } } : {}), ...(pulse !== 'none' ? { pulse } : {}), ...(preset === 'H2' && (h2R || method === 'uhf') ? { h2: { R: h2R || R0, method: method === 'uhf' ? 'uhf' : 'rhf' } } : {}), ...(method === 'lda' ? { method } : {}) });   // 0.7.3 K2: `method` only for LDA (UHF stays H₂'s h2.method)
  /* ── THE SAVED STATE, and the one place this window departs from its commission ──────────────────────────────
   * save() returns THE PRESENTATION ONLY, not lab/molecule-state.js's record.  Two reasons, both in the tree:
   *   · rack.js:5048's law — "Solver caches, traces, collisions, particles and pulse runs do not [belong to the
   *     composition]" — and serializeMolecule's schema REQUIRES rhf.C and rhf.D, which for benzene is 2 × 36²
   *     numbers, about 50 kB of JSON in every project AND in every undo record that carries a presentation.
   *   · the molecule is fully determined by (preset, basis, charge), all three of which ARE saved, and the worker
   *     caches its solve on exactly that key — so reopening a project re-derives the same state for free.
   * The record is still built, validated and handed out by `record()` below for the callers it is FOR: a state
   * link, a fixture, an export.  load() accepts one through restoreMolecule so a file that carries it still opens.
   */
  let MS = null, msLoad = null;
  /* OPTIMIZATION 2026-09-24 · M8: the record module (and its five chemistry imports, ~88 KB) is fetched on the FIRST
     solve — every road into one: prepare(), setOn, the dropdown, the basis control, __LW.chem.solve — or when a file
     carries a full record, instead of on every boot.  record() answers null until a solve exists, and a solve now
     waits for this import before it publishes, so record() is never null after one where it was not before. */
  const loadMS = () => msLoad || (msLoad = import('./molecule-state.js').then((m) => { MS = m; }).catch(() => { MS = null; }));
  /** THE LIBRARY REFERENCE a project holds (PLAN B2: { id, hash, nameKey } — PROJECT, one history row per change of molecule;
      the record itself is device content and never rides in a file): the record in use, else the one the opened project named,
      else the catalogue's — and `nameKey` is the orbital's S1 name, the portable half for when the hash has moved on. */
  function save() {
    const o = presentation(), vw = volRef ? { volume: volRef.volume, id: volRef.id, basis, sha256: volRef.sha256 } : volWant;
    if (vw) { o.volume = { ...vw }; return o; }                                   // V2: the volume molecule on screen (or the one a project named, still to open) — never `library`
    const P = PRESET_BY_ID.get(preset), rec = P && P.records && P.records[basis];
    if (!rec) return o;
    const mine = sol && sol.key === preset + '|' + basis + '|' + chemCharge(preset);
    o.library = { id: preset, hash: mine && sol.record ? sol.record.hash : wantRef ? wantRef.hash : rec.hash,
      nameKey: mine ? orbitalKey() : wantRef ? wantRef.nameKey || null : null };
    return o;
  }
  /** the chosen orbital as its S1 name { group, irrep, count, member }; null when none is chosen or named */
  function orbitalKey() { const K = Number.isFinite(handK) ? handK : orbital, N = sol && sol.names, mo = N && N.reliable && Number.isFinite(K) ? N.mos[K - 1] : null; return mo && mo.irrep ? { group: N.group, irrep: mo.irrep, count: mo.count, member: mo.member || null } : null; }
  /** the canonical lab/molecule-state.js record of what is on screen — validated by serializeMolecule, or null */
  function record() {
    if (!MS || typeof MS.serializeMolecule !== 'function' || !sol) return null;
    try {
      return MS.serializeMolecule({ atoms: chemAtoms(preset), charge: chemCharge(preset),
        basis: { name: basis, version: '1', hash: sol.hash },
        rhf: { energy: sol.energy, eps: sol.eps, C: sol.C, D: sol.D },
        presentation: { view, orbital: Number.isFinite(orbital) ? orbital - 1 : null, showCore: core } });
    } catch (e) { return { error: String(e && e.message || e) }; }
  }
  function load(o = {}) {
    /* a file that DOES carry the full record gets it validated here; a project's presentation-only record does not */
    if (o.molecule) loadMS();                                                     // M8: a file carrying a full record asks for the module too
    if (o.molecule && MS && typeof MS.restoreMolecule === 'function') { try { MS.restoreMolecule(o.molecule); } catch (_) {} }
    let resolve = false;
    /* V2 · `volume`: the one on screen keeps its file; another opens on the next solve, from this device only (`preset` is what a missing one leaves) */
    const W = o.volume, vw = W && typeof W.volume === 'string' && typeof W.id === 'string' && BASIS_LABEL[W.basis] ? { volume: W.volume, id: W.id, basis: W.basis, sha256: typeof W.sha256 === 'string' ? W.sha256 : null } : null;
    const same = !!(vw && volRef && vw.volume === volRef.volume && vw.id === volRef.id);
    volSeq++;   // a volume file still being read is the hand's last pick, not this record's: it is left behind
    if (impRef || (volRef && !same)) { impRef = null; volRef = null; preset = catPreset; resolve = true; fillSel(); }
    if (same) { volWant = null; if (vw.basis !== basis) { basis = vw.basis; bSeg.set(basis); resolve = true; } }
    else {
      if ((volWant = vw)) resolve = true;
      if (typeof o.preset === 'string' && PRESET_BY_ID.has(o.preset)) { if (o.preset !== preset) resolve = true; preset = catPreset = o.preset; mSeg.set(preset); }
      if (typeof o.basis === 'string') { if (o.basis !== basis) resolve = true; basis = o.basis; bSeg.set(basis); }
    }
    const h2 = (preset === 'H2' && o.h2) || {}, nR = h2.R > 0 && Math.abs(h2.R - R0) >= 5e-3 ? Math.min(6, Math.max(0.8, h2.R)) : null, nM = o.method === 'lda' ? 'lda' : h2.method === 'uhf' ? 'uhf' : 'rhf';   // 0.7.1 U2: absent = the row's R, RHF
    if (nR !== h2R || nM !== method) { resolve = true; h2R = nR; method = nM; } h2K.set(h2R || R0); mthS.set(method);
    const L = o.library;                                                          // 0.4.0 S4a: the record this file names, fetched on open if absent
    wantRef = L && L.id === preset && /^[0-9a-f]{64}$/.test(L.hash) ? { id: L.id, hash: L.hash, nameKey: L.nameKey || null } : null;
    if (typeof o.view === 'string' && (o.view === 'diff' || vSeg.button(o.view))) { view = o.view === 'diff' ? 'density' : o.view; vSeg.set(view); }   // 043 O5: a view the card has not (a stray name) is refused, never thrown on (status.js read VIEW[view])   // iteration 008 U: a file saved on VIEW Δρ opens on DENSITY with the Δρ switch on
    delta = o.view === 'diff' || o.delta === true; deltaSw.set(delta);
    pendingKey = o.orbitalKey || null;                                            // 0.4.0 S2: a link's orbital by its S1 name, resolved when the solve lands
    if (Number.isFinite(o.orbital)) { orbital = handK = Math.round(o.orbital); pendingOrbital = orbital; }
    else if (o.orbital === null) orbital = handK = pendingOrbital = null;   // 0.3.1 · S4: the record's "not chosen" (HOMO by default) lands too — an undo of ON and NEW clear the fill
    if (typeof o.axis === 'string' && AXES.includes(o.axis)) { axis = o.axis; aSeg.set(axis); }
    if (Number.isFinite(o.kappa)) { kappa = o.kappa; kapKnob.set(kappa); }
    if (Number.isFinite(o.speed)) { speed = Math.max(1, Math.round(o.speed)); spdKnob.set(speed); }
    if (Number.isFinite(o.dt) && DTS.includes(String(o.dt))) { dt = o.dt; dSeg.set(String(o.dt)); }
    if (typeof o.integrator === 'string') { integrator = o.integrator; iSeg.set(integrator); }
    if (o.tda !== undefined) { tda = !!o.tda; tdaSw.set(tda); }
    if (o.core !== undefined) { core = !!o.core; coreSw.set(core); cvCore.hidden = !core; }
    if (o.valence !== undefined) { valence = !!o.valence; valSw.set(valence); }
    if (vibOn) setVib(false); pendingVib = o.vibrate && Number.isFinite(o.vibrate.mode) ? o.vibrate : null; pulse = PULSES.includes(o.pulse) ? o.pulse : 'none'; pSeg.set(pulse);   // 0.7.0 V1: VIBRATE plays once this molecule's solve is in (vibLand)
    setRun(false); rt = null; spec = null; fit = null; selected = null;
    if (resolve && sol) sol = null;
    if (sol && pendingKey) { const m = keyed(sol.names, pendingKey); if (m) orbital = handK = m.k; pendingKey = null; }
    if (Number.isFinite(o.orbital) || o.orbital === null) baseHand();   // iteration 007 O: the file's index is chem.orbital's base (a route restored after this re-bases it from the file's table)   // S2: the same molecule, already solved: the name lands now
    seats(); tell(); if (api.viewed) api.viewed();
    if (o.on !== undefined) setOn(!!o.on);
    else if (sol) { pushField(); refresh(); } else refresh();
    vibLand(); return save();
  }

  /* the two models this window produces, named to the session once.  `push` is how the session asks this card to
     paint when it becomes the owner; `view` is the observable that product wants shown. */
  if (S()) { S().register('ground', { push: () => pushMatrix(), view: molView });
    S().register('tdhf', { push: () => pushMatrix(), view: molView }); }

  refresh();
  return {
    update, refresh, paint,
    prepare() { return sol ? Promise.resolve(sol) : solve(preset); },
    setActive(v) { const next = !!v; if (next === active) return active; active = next; if (active) paint(); return active; },
    get on() { return on; }, setOn, get half() { return sol && Number.isFinite(sol.half) ? sol.half : 10.3; },
    /** what the worker needs to find this solution again — the STATES register asks it for the canonical ladder */
    setFlow, get flowOn() { return flowOn; }, get flowEpoch() { return flowEpoch; }, flowSource() { return flowOn && rt ? flow : null; }, get said() { return said; },   // 044 RD: no run, no source — a still molecule's j = 0, and the rack seeds once per source, so a zero seed before KICK kept the tracers away for good
    query() { return sol && !uhf() && !impRef ? { atoms: chemAtoms(preset), basis, charge: chemCharge(preset), ...(lda() ? { model: 'lda' } : {}) } : null; },   // 0.7.1: an open shell has no ladder to ask for; 0.7.3: an LDA one is asked so, and refused with its sentence; an imported file is never re-solved
    /** the names an export carries (0.4.0 S1): the group and configuration, and the ORBITAL on the field when VIEW is one */
    exportNames() {
      if (!sol || !sol.names) return null;
      const N = sol.names, k = (orbital || sol.nocc) - 1, mo = N.mos[k], f = mo && mo.label ? forms(mo) : null;
      return { group: N.reliable ? N.group : null, config: N.reliable ? N.config : null, reason: N.reliable ? null : N.reason,
        orbital: view === 'orbital' ? { k: k + 1, frontier: mo ? mo.frontier : null, plain: f ? f.plain : null, latex: f ? f.latex : null, ascii: f ? f.ascii : null } : null };
    },
    /** the chosen orbital as its S1 name { group, irrep, count, member } — what a link carries (0.4.0 S2); null when none is chosen or named */
    orbitalKey,
    /** 0.6.5 X2 · ESP: the caption a capture carries while its card is on the field */
    espCaption: () => [espOn() ? `ESP · ${esp.N}³ · min ${sgn(esp.min)} · max ${sgn(esp.max)} a.u.${esp.cap ? ` · shown clipped at ${sgn(esp.cap)}` : ''}` : '', vibLine(' · STO-3G RHF harmonic, as computed'), drawn() === 'dlda' && pair() ? 'Δ LDA−RHF · where LDA puts more density' : '', said && said.lda, drawn() === 'spin' && sol && sol.Ds ? 'SPIN · UHF' : ''].filter(Boolean).join(' · '),   // 0.7.0 V1: and the mode while VIBRATE plays
    /** 0.7.0 · the nuclei and the dipole AS DRAWN this frame (bohr, a.u.): the preset's atoms and the solve's dipole until VIBRATE poses them (V1); the skeleton and the atom labels read these, never moleculeAtoms */
    atomsNow: () => (vibFr && vibAt) || chemAtoms(preset), /** iteration 014 D6: the open rung's Mulliken charges and a record's bonds, or null */ /** iteration 014 B3: a volume rung's φ grid, or null (field.js's Poisson pass) */ espGrid: () => (sol && sol.espGrid) || null, chargesNow: () => (sol && sol.mulliken) || null, bondsNow: () => (sol && sol.bonds) || null, dipoleNow: () => (vibFr && vibJ >= 0 ? Array.from(vibFr.dipole.subarray(3 * vibJ, 3 * vibJ + 3)) : (sol && sol.dipole) || null),
    /** 0.7.0 V1 · VIBRATE from outside (the verb, __LW.chem): the row's own controls; `breathe` presses BREATHE; → the line while it plays, or null */
    async vibrate({ on: v = true, mode, amp, breathe: b } = {}) { if (api.wake) api.wake(); if (Number.isFinite(amp)) ampKnob.set(Math.min(4, Math.max(0, amp))); await (b ? breathe() : setVib(v, Number.isFinite(mode) ? mode : vibK, Number.isFinite(amp) ? amp : vibAmp)); return vibLine(); },
    vibLine,
    /* THE LIBRARY (0.4.0 S4a): every record row with its installed lamp, and the INSTALL / REMOVE a section header (S4b) presses */
    async records() { await lamps(); return CHEM_PRESETS.flatMap((p) => Object.values(p.records || {}).map((r) => ({ id: p.id, basis: r.basis, hash: r.hash, bytes: r.bytes,
      caps: r.caps, recordOnly: !!p.recordOnly, installed: !!have.get(r.hash), label: optOf(p.id) ? optOf(p.id).label : null }))); },
    async install(id, b = 'sto-3g') {
      const r = ((PRESET_BY_ID.get(id) || {}).records || {})[b]; if (!r) return { ok: false, why: 'no record for ' + id + ' in ' + b };
      const info = await persistOnce(); storageNote(info);
      const got = await fetchRecord(r.hash, { network: true }); await lamps();
      return { ok: !!got.record, why: got.why || null, from: got.from || null, bytes: got.bytes || 0, storage: info };
    },
    async remove(id, b = 'sto-3g') { const r = ((PRESET_BY_ID.get(id) || {}).records || {})[b]; const ok = !!r && await removeRecord(r.hash); await lamps(); return ok; },
    /** THE PAGE TURNER (S4b): turn to a section by name (the hand's ‹ › road) and read its header back */
    section(s) { if ((SECTIONS.includes(s) || vByPage.has(s)) && s !== page) { page = s; fillSel(); } const recs = sectionRecs(), VP = vByPage.get(page);
      return { name: page, molecules: VP ? VP.mols.map((m) => VP.vol.id + ':' + m.id) : CHEM_PRESETS.filter((p) => p.section === page).map((p) => p.id), records: recs.length, bytes: recs.reduce((t, r) => t + r.bytes, 0),
        installed: recs.filter((r) => have.get(r.hash)).length, keepOffered: recs.length > 0 && !safariTab(), lamp: recs.length > 0 && recs.every((r) => have.get(r.hash)), sub }; },
    /** a section's records kept (true) or removed (false) — INSTALLED's road, a verb since iteration 008 V (the switch left the card; the Picker's LIBRARY installs a section since iteration 011 Q4, once its MOLECULAR deck) */
    keep(v) { return keep(!!v); },
    /** iteration 008 V · THE LIBRARY ROAD: the volumes' pages (read now if they were not); one volume molecule kept as the glyph's press keeps it; the name row's picture */
    async library() { await readPages(); return vPages.map((p) => { const kept = vKept.get(p.vol.id) || new Set(); return { id: p.id, label: p.label, volume: p.vol.id, tag: p.tag, molecules: p.mols.length, kept: p.mols.filter((m) => kept.has(m.id)).length }; }); },
    keepMolecule(key) { const k = vKey(key); return k ? keepMolecule(k) : Promise.resolve({ ok: false, why: 'not a volume molecule: ' + key }); },
    get picture() { return { src: pic.hidden ? null : pic.getAttribute('src'), glyph: !dlB.hidden, busy: dlBusy }; },
    storage: () => storageInfo(),
    /** the chem worker's own ledger — `solverCalls` counts every moleculeRHF and rpa it ran (a record's open adds none) */
    workerStat() { return call({ op: 'stat' }); },
    /** 0.5.4 P4 · what is on stage and how far it goes (PLAN R8; R25 §12.5): a thin caller — tell()'s status, the engine's own limits; null before a solve; never a frame's call */
    capability() { if (!sol) return null; const row = impRef ? { caps: { orbitals: true, states: false, rpa: false, tdhf: false } } : volRef ? { caps: rungRec().caps } : (PRESET_BY_ID.get(preset).records || {})[basis] || null;
      return { caps: row ? row.caps : null, observables: { density: !!sol.D || factor(), orbital: true, flow: !!sol.D, states: !row || row.caps.states }, derivatives: 'UNKNOWN', identity: sol.identity, status: said,
        limits: { lmax: COMPONENT_ORDER.length - 1, Z: MAX_Z, densityAO: MAX_MOL_AO, orbitalAO: MOL_LIMITS.ao }, precision: { path: 'f64 → f32 → f16 texel', law: FIELD_LAW },
        online: 'the ground solve or the record\'s open; the spectrum; a kick\'s run; the field on the GPU', cached: 'the worker\'s solve on (atoms, basis, charge); a record on this device; the field per product',
        invalidates: 'a new molecule, basis or charge: a new solve; a kick: the real-time density; VIEW, ORBITAL or VALENCE: the field only' }; },
    onPick(fn) { pickHook = typeof fn === 'function' ? fn : null; },
    setPopulations(fn) { popOf = typeof fn === 'function' ? fn : null; paint(); },
    get esp() { return espLast; }, espPump() { espPump(); return espLast; },   // 0.6.5 X1: the last chem.esp reply; VIEW ESP pumps from update()
    solution() { return sol; }, subscribe(fn) { subs.add(fn); if (sol) fn(sol); return () => subs.delete(fn); },   // the register's road: the last ground state, and every new one
    /* the modulation registry's targets — chem.kick and chem.speed (PRESENT-only setters) and their dials; chem.orbital's stepped road is above */
    get kappa() { return kappa; }, setKappa(v) { if (!Number.isFinite(v)) return kappa; kappa = Math.min(1e-2, Math.max(1e-4, v)); return kappa; },
    get speed() { return speed; }, setSpeed(v) { if (!Number.isFinite(v)) return speed; speed = Math.min(50, Math.max(1, Math.round(v))); return speed; },
    knobs: { kick: () => kapKnob, speed: () => spdKnob, orbital: () => orbKnob },
    /* 040 A4 · the BASIS and VIEW segs (shell/modulation.js' chem.basis · chem.view EVENT targets) and the seg's own basis road, the say left to the caller */
    segs: { basis: () => bSeg, view: () => vSeg }, pressBasis,
    /* iteration 007 O · chem.orbital: the range a landing re-registers, the modulator's stepped road, and a file's clamp */
    span() { return span(); }, stepOrbital, get clamped() { return clamped; }, get hand() { return handK; },   // 043 O2: the hand's index, the base a landing hands the registry
    /* ── __LW.chem ─────────────────────────────────────────────────────────────────────────────── */
    solve(id, opts) { return solve(id === undefined ? preset : id, opts || {}); }, pick: handPick,
    preset() { return preset; }, row,
    /** V2 · a volume's molecule on the stage (the PICKER's LIBRARY, an `lw:volume=` link, __LW.chem): → the landing, or null with the reason on the status line */
    openVolume(volId, molId, b = null, opts) { return openVolume(volId, molId, b, opts); },
    openWavefunction(text, name, opts) { return openWavefunction(text, name, opts); },
    get imported() { return impRef ? { ...impRef } : null; },
    get volume() { return volRef ? { volume: volRef.volume, id: volRef.id, numeral: volRef.numeral, name: volRef.name, basis, rungs: volRef.rungs.slice(), sha256: volRef.sha256 } : null; },
    /** 0.7.3 K2 · METHOD from outside (the verb, __LW.chem): the seg's own road, a hand press; → the solve, or null where it is not offered */
    setMethod(v) { const b = mthS.button(v); if (!b || b.disabled || b.style.display === 'none') return Promise.resolve(null); if (v === method) return solve(preset); mthS.set(v); method = v; return solve(preset).then((r) => { if (r && api.hand) api.hand(preset); return r; }); }, get method() { return method; },
    /** VIEW from outside (a verb, the register's ON, a stroke on the ladder): toView, above */
    setView: toView, halt,   // 034 F5: ESC's emergency stop (`stop` is RUN's, below)
    get loading() { return loadingNow; },
    get view() { return view; }, get delta() { return delta; }, setDelta,
    /** iteration 008 U · the card's two seats the register fills: the ON row (its ORBITAL | STATES seg) and the panes under it */
    slots: { top: rTop, register: regHost },
    /** 039 X2 · a click on the ladder's level under VIEW ORBITAL: the dial's hand (orbInput), routed or not */
    handOrbital(k) { if (Number.isFinite(k)) orbInput(k); },
    orbital(k) { if (Number.isFinite(k)) { if (api.wake) api.wake(); const [lo, hi] = span(); orbital = handK = Math.min(hi, Math.max(lo, Math.round(k))); orbKnob.set(orbital); baseHand(); if (view === 'orbital') pushMatrix(); refresh(); } return orbital; },
    setAxis(a) { if (!AXES.includes(a)) return axis; axis = a; aSeg.set(a); paint(); return axis; },
    setIntegrator(v) { if (v !== 'mmut' && v !== 'magnus2') return integrator; integrator = v; iSeg.set(v); reset(); return integrator; },
    setDt(v) { if (!DTS.includes(String(v))) return dt; dt = Number(v); dSeg.set(String(v)); reset(); return dt; },
    setTda(v) { tda = !!v; tdaSw.set(tda); paint(); return tda; },
    setCore(v) { core = !!v; coreSw.set(core); cvCore.hidden = !core; paint(); return core; },
    setValence(v) { valence = !!v; valSw.set(valence); pushMatrix(); refresh(); return valence; },
    kick() { return kick(); },
    certify(dD, im = null) { if (sol && sol.D && symDue()) symmetryLine(sol.D.map((v, k) => v + dD[k]), 'STATES', typeof im === 'function' ? im() : im); },   // the register's ΔD + i·Im D against the ground (statesview.js), at ≤ 5 Hz; `im` may be a function, read only when due
    /** RUN n steps and settle — the gate's road, and it never leaves the switch on behind it */
    async run(n) {
      if (!sol) return null;
      if (!rt) { const k = await kick(); if (!k) return null; }
      const run0 = rt; if (!run0) return null;
      const want = run0.steps + Math.max(1, Math.round(n || speed)), t0 = Date.now();
      /* THE SCRIPTED ROAD CLAIMS THE FIELD TOO.  `running` is the RUN switch; this road never set it, so a scripted
         propagation was the `ground` model and the register out-ranked a run in progress.  The claim is the tdhf
         model's, whichever road is propagating, and it is handed back in `finally` unless the switch holds it. */
      const mine = !running; if (mine) { scripted = true; if (S()) S().claim('tdhf', true, 'a scripted RT run is propagating the density'); }
      try {
      while (rt === run0 && rt.steps < want && Date.now() - t0 < 120000) {
        if (!inflight) { const left = want - rt.steps; inflight = true;
          /* eslint-disable no-await-in-loop */
          const r = await call({ op: 'chem.rt.run', steps: Math.min(left, Math.max(1, speed)), factors: flowOn });
          inflight = false;
          if (!r || r.error || rt !== run0) return null;   // a new molecule, a reset or a kick has left this run
          landRun(r);
        } else await new Promise((res) => setTimeout(res, 8));
      }
      } finally { if (mine) { scripted = false; if (!running && S()) S().claim('tdhf', false, 'the scripted RT run has finished'); pushMatrix(); } }   // and the card's own model repaints the last density
      refresh(); requestSpectrum(true); if (rt) symmetryLine(rt.D_re, 'RUN', rt.D_im);
      return this.state();
    },
    /** the BASIS control from outside: the same road as the segment — it re-solves, and falls back with a sentence where 6-31+G* is not offered */
    setBasis(v) { if (!BASIS_LABEL[v]) v = 'sto-3g'; if (!volRef && LIVE.has(v)) { basis = v; bSeg.set(basis); return solve(preset); } return readHolds().then(() => pressBasis(v)); }, get basis() { return basis; },   // V2: the ladder's other rungs are the seg's own road
    /** the RUN switch itself, from outside: the live pump (`run(n)` is the scripted, bounded road) */
    setRun(v) { return setRun(v); },
    stop() { setRun(false); return false; },
    reset() { reset(); return true; },
    state() {
      return { preset, basis, view, on, running, nAO: sol ? sol.nAO : 0, nocc: sol ? sol.nocc : 0,
        energy: sol ? sol.energy : null, epsHOMO: sol ? sol.eps[sol.nocc - 1] : null, epsLUMO: sol ? sol.eps[sol.nocc] : null,
        names: sol && sol.names ? { group: sol.names.group, reliable: sol.names.reliable, reason: sol.names.reason, config: sol.names.config, ms: sol.names.ms } : null,
        orbitalName: sol ? orbFmt(orbital || sol.nocc) : null,
        electrons: rt ? rt.electrons : (sol ? nel() : 0), ...(sol && sol.model ? { model: sol.model, s2: sol.s2 } : {}), idempotency: rt ? rt.idempotency : null,
        t: rt ? rt.t : 0, steps: rt ? rt.steps : 0, trace: rt ? (rt.samples || rt.trace.length) : 0, fitWindow: rt ? rt.trace.length : 0, E0: rt ? rt.E0 : null,
        energyRT: rt ? rt.energy : null, half: sol ? sol.half : null, hash: sol ? sol.hash : null,
        record: sol && sol.record ? { ...sol.record, ...sol.opened, ms: sol.timings && sol.timings.open } : null, note: sol ? sol.note || null : null,
        local: !!(sol && sol.local), status: statusText, roots: sol && sol.roots ? sol.roots.length : 0,
        tdaRoots: sol && sol.tda ? sol.tda.length : 0, stage: sol ? (sol.roots ? 'full' : 'ground') : 'none',
        restartEvery: rt ? rt.restartEvery : null, restartPolicy: rt ? rt.restartPolicy : null, sinceRestart: rt ? rt.sinceRestart : null,
        fitted: fit ? fit.poles.map((p) => p.omega) : null, certified: fit ? fit.certified : null,
        fieldOwner: fieldHash !== null, kappa, speed, dt, integrator, axis, tda, core, valence, orbital, delta };
    },
    /** the RPA ladder; `omegaTDA` on an entry is the k-th TDA ROOT BY INDEX, never that root's partner */
    roots(n) { const r = bright(); return (Number.isFinite(n) ? r.slice(0, n) : r).map((k) => ({ omega: k.omega, omegaTDA: k.omegaTDA, f: k.f, mu: Array.from(k.mu || []), pol: polOf(k), dominant: dominantOf(k) })); },
    /** the TDA ladder as its own ascending list, with its own strengths and polarisations */
    tdaRoots(n) { const r = (sol && sol.tda) || []; return (Number.isFinite(n) ? r.slice(0, n) : r).map((k) => ({ omega: k.omega, f: k.f, mu: Array.from(k.mu || []), pol: polOf(k) })); },
    spectrum() { return spec ? { tau: spec.tau, peaks: spec.peaks, n: spec.omega.length } : null; },
    fit() { return fit; },
    save, load, record,
  };
}
