// 0.5.1 D2 · THE MOLECULE'S HEAD, in the real page: a HAND pick of a molecule (the MOLECULE dropdown's own change) shows its head —
// latex-state.js moleculeHead, every number the live solve's — in THE FADE's seat once that solve lands, at most 500 ms after it;
// it holds through a press on the picture before 2.5 s and leaves on one after; Escape takes it at once; the next pick takes it
// before its own solve lands.  A `?preset=` boot, an undo back to the molecule, a link open and a demo open show nothing
// (`__LW.head.shown`, the witness); STAGE TEXT off shows nothing; STATUS TAGS off (the first run's) hides nothing.  0.5.4 P4: water's head ends
// with its fifth line, the molecule-level STATUS (NUMERICAL · its agreement with PySCF's energy; a live molecule has no geometry class).
// Start tools/gate/server.py first; LW_PORT and GD_PORT must be unused/owned ports.
import assert from 'node:assert/strict';
import { open, ASK } from '../tools/gate/gatekit.mjs';
import { readFileSync } from 'node:fs';
/* iteration 009: the WATER demo left lab/demos/ — its file as it shipped is the fixture a demo open is read from */
const WATER = readFileSync(new URL('./fixtures/retired-demos/water.lambdawaves.json', import.meta.url), 'utf8');

const g = await open(`https://127.0.0.1:${process.env.LW_PORT || 8701}/lab/?preset=1s%2B2pz`, { width: 1500, height: 1000, script: 120000 });
let failed = false;
const pass = (m) => console.log('PASS ' + m);
const ev = async (body) => { const r = await g.ev(body); assert.ok(r !== undefined && r !== null && !r.E, 'page threw: ' + JSON.stringify(r)); return r; };
try {
  assert.equal((await g.waitFor('window.__LW&&__LW.ready', 200, 100)).ok, 1);
  /* iteration 007 I: THE HEAD on the stage is INFORMATIONAL › ANNOUNCE › MOLECULE HEAD, off on a first run; switched on in the record first */
  await g.ev(`__LW.stageText.prefs.set({ sayHead: true }); window.__w = (n) => new Promise((r) => setTimeout(r, n));
    window.__fades = () => __LW.stageText.layer.root.querySelectorAll('.mir-info-block[data-fade]').length;
    /* the hand's road: the page turner to the molecule's section (the dropdown holds one), then the dropdown's own change */
    window.__molRows = () => { const b = document.querySelector('#transport .mol-pick .mir-sel-b'); b.click(); const p = document.querySelector('.mir-pick'); const rows = p ? [...p.querySelectorAll('.mir-pick-i')].map((r) => ({ value: r.dataset.id, textContent: r.textContent, head: r.dataset.id[0] === '#', disabled: r.classList.contains('coming'), title: r.title, dataset: { help: r.title }, on: r.classList.contains('on') })) : []; if (p) b.click(); return rows; }; window.__molPick = (id) => { const b = document.querySelector('#transport .mol-pick .mir-sel-b'); b.click(); const r = document.querySelector('.mir-pick .mir-pick-i[data-id="' + id + '"]'); if (r) r.click(); else b.click(); return !!r; }; 
    window.__pick = (id) => {   // 022 P3: the kit's select — open it and press the row, as a hand does
      for (const sec of ['DIATOMICS', 'HYDRIDES', 'ORGANIC', 'BIO', 'LATTICE', 'HEAVY']) { if (__molRows().some((o) => o.value === id)) break; __LW.chem.section(sec); }
      __molPick(id); };
    window.__until = async (f, ms = 20000) => { const t0 = performance.now(); while (!f()) { if (performance.now() - t0 > ms) return false; await __w(10); } return true; };
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    return 1;`);

  /* ── 1 · a hand pick of WATER (LIVE, no record): the head lands with the solve, holds through an early press, leaves on a late one ── */
  const t1 = await ev(`const S = __LW.stageText, Hd = __LW.head, c = __LW.chem;
    const boot = { shown: Hd.shown, fades: __fades(), tags: __LW.look.get('badges') };
    const t0 = performance.now(); __pick('H2O');
    await __until(() => { const s = c.solution(); return s && s.key === 'H2O|sto-3g|0'; }); const tSolve = performance.now() - t0;
    await __until(() => __fades() === 1 && /water/.test(__LW.stageText.layer.root.querySelector('.mir-info-block[data-fade]').textContent)); const tHead = performance.now() - t0;
    window.__shownAt = performance.now();
    const blk = S.layer.root.querySelector('.mir-info-block[data-fade]');
    return { boot, tSolve, tHead, shown: Hd.shown, md: Hd.md, banner: S.banner === Hd.md, katex: blk.querySelectorAll('.katex').length, err: blk.querySelectorAll('.katex-error').length,
      text: blk.textContent.replace(/\\s+/g, ' ').slice(0, 400), recordOnly: !!(c.solution().stem), errs: __e.slice() };`);
  assert.deepEqual(t1.boot, { shown: 0, fades: 0, tags: false }, 'a ?preset= boot showed a head, or STATUS TAGS is not off: ' + JSON.stringify(t1.boot));
  assert.equal(t1.shown, 1, 'the hand pick did not show the head once: ' + JSON.stringify(t1));
  assert.ok(t1.tHead - t1.tSolve <= 500, `the head came ${(t1.tHead - t1.tSolve).toFixed(0)} ms after the solve: ` + JSON.stringify(t1));
  assert.ok(t1.banner && t1.katex >= 5 && t1.err === 0, 'the head is not the fade block, set in KaTeX: ' + JSON.stringify(t1));
  assert.ok(/^\*\*\$\\mathrm\{H_\{2\}O\}\$ · water\*\*\nRHF\/STO-3G · \$E = -74\.\d{6}\\,E_h\$\n5 occupied of 7 AO · \$C_\{2v\}\$\nHOMO \$1b_\{1\}\$ · gap \$\d\.\d{4}\\,E_h\$ = \d+\.\d{2} eV\nNUMERICAL · energy agrees with PySCF to \de\\-\d+ Eh$/.test(t1.md), 'the head: ' + t1.md);
  assert.equal(t1.recordOnly, false, 'WATER opened from a record: it has none');
  assert.deepEqual(t1.errs, []);
  await ev(`while (performance.now() - __shownAt < 1000) await __w(20); return 1;`);
  assert.deepEqual(await g.tap('#field'), { ok: 1 });
  const early = await ev(`await __w(120); return { banner: __LW.stageText.banner === __LW.head.md, fades: __fades(), at: performance.now() - __shownAt };`);
  assert.ok(early.banner && early.fades === 1, 'a press on the picture before 2.5 s took the head: ' + JSON.stringify(early));
  await ev(`while (performance.now() - __shownAt < 2650) await __w(20); return 1;`);
  assert.deepEqual(await g.tap('#field'), { ok: 1 });
  const late = await ev(`await __w(600); return { banner: __LW.stageText.banner, fades: __fades(), md: __LW.stageText.md, at: performance.now() - __shownAt };`);
  assert.ok(late.banner === null && late.fades === 0 && /^\$/.test(late.md), 'a press on the picture after 2.5 s did not take the head (or the formula did not come back): ' + JSON.stringify(late));
  pass(`a hand pick of WATER: solved in ${t1.tSolve.toFixed(0)} ms, its head on the stage ${(t1.tHead - t1.tSolve).toFixed(0)} ms later (≤ 500) — "${t1.text.slice(0, 120)}…"; a press on the picture at ${early.at.toFixed(0)} ms kept it, one at ≈ 2.65 s took it and the formula came back; STATUS TAGS off`);

  /* ── 2 · Escape takes the head at once; the next pick takes it before its own solve lands ── */
  const t2 = await ev(`const S = __LW.stageText, Hd = __LW.head, H = __LW.history, n0 = Hd.shown; H.flush(); await __w(450); H.flush(); const c0 = H.cursor;
    __pick('N2'); await __until(() => Hd.shown === n0 + 1); await __w(500); H.flush(); const n2 = { banner: S.banner === Hd.md, md: Hd.md, rows: H.cursor - c0, label: H.entries()[H.cursor].label };
    return { n0, n2, shown: Hd.shown };`);
  assert.ok(t2.n2.rows === 1 && t2.n2.banner && /nitrogen/.test(t2.n2.md) && /\$D_\{\\infty h\}\$/.test(t2.n2.md) && /HOMO \$3\\sigma_\{g\}\$/.test(t2.n2.md), 'N₂\'s head: ' + JSON.stringify(t2));
  await g.press('\uE00C');
  const esc = await ev(`await __w(500); return { banner: __LW.stageText.banner, fades: __fades() };`);
  assert.deepEqual(esc, { banner: null, fades: 0 }, 'Escape did not take the head: ' + JSON.stringify(esc));
  const t2b = await ev(`const S = __LW.stageText, Hd = __LW.head, n0 = Hd.shown;
    __pick('H2O'); await __until(() => Hd.shown === n0 + 1); await __w(300); const water = S.banner === Hd.md;
    __pick('NH3'); const gone = S.banner;   /* synchronous: the next pick takes the head before NH₃'s solve lands */
    await __until(() => Hd.shown === n0 + 2); await __w(300);
    return { water, gone, nh3: S.banner === Hd.md && /ammonia/.test(Hd.md), shown: Hd.shown - n0 };`);
  assert.ok(t2b.water && t2b.gone === null && t2b.nh3 && t2b.shown === 2, 'the next pick: ' + JSON.stringify(t2b));
  pass(`N₂'s head (D∞h, HOMO 3σg) left on Escape; WATER's head left the moment NH₃ was picked, and NH₃'s came with its solve`);

  /* ── 3 · NEVER on a handless road: an undo back to WATER, a link open, a demo open, STAGE TEXT off ── */
  const t3 = await ev(`const S = __LW.stageText, Hd = __LW.head, H = __LW.history, P = __LW.layout.projects, c = __LW.chem; ${ASK} __discard.yes = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); await __w(400); H.flush(); await __w(450); H.flush();
    const n0 = Hd.shown, a0 = S.stats.announced;
    let undos = 0; while (c.preset() !== 'H2O' && undos < 12 && H.undo()) { undos++; await __w(200); }
    await __until(() => { const s = c.solution(); return s && s.key === 'H2O|sto-3g|0'; }); await __w(900);
    const undo = { preset: c.preset(), undos, shown: Hd.shown - n0, fades: __fades() };
    const link = __LW.link.open(__LW.link.mint().href); await __w(900);
    const path = P.importText(${JSON.stringify(WATER)}); P.open(path);
    await __until(() => c.solution() && c.preset() === 'H2O' && c.on); await __w(1500);
    const demo = { on: c.on, shown: Hd.shown - n0, fades: __fades() };
    const sw = [...document.querySelectorAll('.sw')].find((e) => (e.querySelector('.sw-lbl') || {}).textContent === 'FORMULA');   // 0.5.3 M9: the INFORMATIONAL window's
    sw.click(); await __w(100); __pick('HF'); await __until(() => { const s = c.solution(); return s && s.key === 'HF|sto-3g|0'; }); await __w(600);
    const off = { stage: S.on, shown: Hd.shown - n0 }; sw.click(); await __w(300);

    return { undo, link: link.opened && link.ok, demo, off, announced: S.stats.announced - a0, after: { shown: Hd.shown - n0, fades: __fades() }, errs: __e.slice() };`);
  assert.ok(t3.undo.preset === 'H2O' && t3.undo.undos > 0, 'the undo did not walk back to WATER: ' + JSON.stringify(t3));
  assert.deepEqual([t3.undo.shown, t3.undo.fades], [0, 0], 'an undo back to WATER showed its head: ' + JSON.stringify(t3));
  assert.equal(t3.link, true);
  assert.deepEqual([t3.demo.shown, t3.demo.fades], [0, 0], 'a link or a demo open showed a head: ' + JSON.stringify(t3));
  assert.deepEqual(t3.off, { stage: false, shown: 0 }, 'STAGE TEXT off still showed a head: ' + JSON.stringify(t3));
  assert.deepEqual(t3.after, { shown: 0, fades: 0 }); assert.equal(t3.announced, 0, 'a handless road announced: ' + JSON.stringify(t3));
  assert.deepEqual(t3.errs, []);
  pass(`no head on a handless road: ${t3.undo.undos} undos back to WATER, a link open, the water demo's open (MOLECULES on: ${t3.demo.on}) and a hand pick under STAGE TEXT off — 0 heads, 0 fades, 0 announcements`);
  /* ── 4 · THE HEAD LEAVES WITH ITS MOLECULE (046 R2): another molecule's landing (a demo open) takes it, HYDROGEN takes it and NEW does
         not bring it back; a lane's ORBITAL step speaks under MOLECULES and says nothing on the hydrogen stage ── */
  const t4 = await ev(`const S = __LW.stageText, Hd = __LW.head, P = __LW.layout.projects, c = __LW.chem; ${ASK} __discard.yes = true;
    if (!c.on) { __LW.actions.run('mode'); await __until(() => c.on, 8000); }
    let n0 = Hd.shown; __pick('H2O'); await __until(() => Hd.shown === n0 + 1); await __w(300); const water = S.banner === Hd.md;
    await P.demo('benzene-pi'); await __until(() => { const s = c.solution(); return s && /^C6H6\\|/.test(s.key); }); await __w(600);
    const demo = { banner: S.banner, fades: __fades() };
    n0 = Hd.shown; __pick('NH3'); await __until(() => Hd.shown === n0 + 1); await __w(300); const nh3 = S.banner === Hd.md && c.on;
    const steps = async () => { const p0 = S.stats.pops, [lo, hi] = c.span(); c.stepOrbital(lo, true); await __w(120); c.stepOrbital(hi, true); await __w(120); return S.stats.pops - p0; };
    const molPops = await steps();
    __LW.actions.run('mode'); await __w(500); const hydrogen = { on: c.on, banner: S.banner, fades: __fades(), pops: await steps() };
    await __LW.actions.run('new'); await __w(1500); const fresh = { on: c.on, banner: S.banner, fades: __fades() };
    return { water, demo, nh3, molPops, hydrogen, fresh, errs: __e.slice() };`);
  assert.ok(t4.water && t4.nh3, 'the hand picks did not show their heads: ' + JSON.stringify(t4));
  assert.deepEqual(t4.demo, { banner: null, fades: 0 }, 'a demo of another molecule left WATER\'s head on the stage: ' + JSON.stringify(t4));
  assert.ok(t4.molPops >= 1, 'a lane step under MOLECULES did not speak: ' + JSON.stringify(t4));
  assert.deepEqual(t4.hydrogen, { on: false, banner: null, fades: 0, pops: 0 }, 'HYDROGEN kept a molecule\'s words on the stage: ' + JSON.stringify(t4));
  assert.deepEqual(t4.fresh, { on: false, banner: null, fades: 0 }, 'NEW brought a molecule\'s head back: ' + JSON.stringify(t4));
  assert.deepEqual(t4.errs, []);
  pass('the head leaves with its molecule: a demo of BENZENE took WATER\'s head, HYDROGEN took NH₃\'s and NEW kept the stage clear; a lane\'s ORBITAL step spoke ' + t4.molPops + '× under MOLECULES and 0× on the hydrogen stage');
} catch (e) {
  failed = true; console.error(e);
} finally {
  await g.close();
}
console.log(failed ? 'RED molecule-head' : 'GREEN molecule-head');
process.exit(failed ? 1 : 0);
