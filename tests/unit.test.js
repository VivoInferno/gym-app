// Node unit tests for pure logic (logic.js) and service-worker/version invariants. Run: node tests/unit.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const L = require('../logic.js');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); } }
const sess = (S, sched, day, date, ex, sets, ts) => { const s = L.ensureSession(S, sched, day, date, ts || Date.parse(date)); s.entries[ex] = sets.map(([w, r, done]) => ({ w, r, done: done !== false })); return s; };

t('program matches the confirmed numbers', () => {
  const P = L.defaults().program;
  assert.strictEqual(P.A.sets, 3); assert.strictEqual(P.A.reps, 5); assert.strictEqual(P.B.sets, 2); assert.strictEqual(P.B.reps, 10);
  const w = (s, d) => P[s].days[d].map(e => e.weight);
  assert.deepStrictEqual(w('A', 'Legs'), [205, 185, 40, 95]); assert.deepStrictEqual(w('A', 'Torso'), [145, 150, 40, 140]); assert.deepStrictEqual(w('A', 'Arms'), [30, 50, 70, 40]);
  assert.deepStrictEqual(w('B', 'Legs'), [185, 165, 30, 65]); assert.deepStrictEqual(w('B', 'Torso'), [145, 135, 35, 125]); assert.deepStrictEqual(w('B', 'Arms'), [30, 40, 60, 30]);
  for (const s of ['A', 'B']) for (const d of L.DAY_NAMES) assert.strictEqual(P[s].days[d].length, 4);
  assert.ok(P.A.days.Legs[2].db && P.A.days.Legs[2].perLeg);
});
t('increments: +5 compounds, +2.5 dumbbell and arm/isolation', () => {
  const P = L.defaults().program;
  for (const s of ['A', 'B']) {
    for (const e of P[s].days.Arms) assert.strictEqual(e.inc, 2.5, e.id);
    for (const e of [].concat(...Object.values(P[s].days))) if (e.db) assert.strictEqual(e.inc, 2.5, e.id);
    for (const id of ['back-squat', 'romanian-deadlift', 'bench-press', 'cable-row', 'lat-pulldown']) assert.strictEqual(L.findExercise(L.defaults(), s, id).inc, 5, id);
  }
});
t('baselines seeded from starting weights, per schedule', () => {
  const S = L.defaults();
  assert.deepStrictEqual(S.baselines['A:back-squat'], { w: 205, r: 5 }); assert.deepStrictEqual(S.baselines['B:back-squat'], { w: 185, r: 10 });
  const all = L.prFor(S, 'back-squat', null).best, b = L.prFor(S, 'back-squat', 'B').best;
  assert.strictEqual(all.weight, 205); assert.strictEqual(b.weight, 185); assert.strictEqual(b.reps, 10);
});
t('PR updates from logged sessions; ties go to more reps; undone sets ignored', () => {
  const S = L.defaults();
  sess(S, 'A', 'Legs', '2026-12-05', 'back-squat', [[210, 5], [210, 5], [210, 4]]);
  assert.strictEqual(L.prFor(S, 'back-squat', null).best.weight, 210);
  assert.strictEqual(L.prFor(S, 'back-squat', 'B').best.weight, 185);
  sess(S, 'B', 'Legs', '2026-12-06', 'back-squat', [[210, 6], [230, 3, false]]);
  const p = L.prFor(S, 'back-squat', null).best; assert.strictEqual(p.weight, 210); assert.strictEqual(p.reps, 6);
  assert.strictEqual(L.prFor(S, 'back-squat', null, S.sessions[1].id).best.reps, 5, 'excludeId works');
});
t('session PR: seed from program, grouped line, DBs and per-leg', () => {
  const S = L.defaults();
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').line, '3 x 5 @ 145 lb');
  assert.strictEqual(L.prSession(S, 'bench-press', 'B').line, '2 x 10 @ 145 lb');
  assert.strictEqual(L.prSession(S, 'back-squat', 'A').line, '3 x 5 @ 205 lb');
  assert.strictEqual(L.prSession(S, 'bulgarian-split-squat', 'A').line, '3 x 5 per leg @ 40 lb DBs');
  assert.strictEqual(L.prSession(S, 'incline-db-curl', 'B').line, '2 x 10 @ 30 lb DBs');
  assert.ok(L.prSession(S, 'bench-press', 'A').seeded);
});
t('session PR: mixed weights group heaviest first as "1 x 5 @ 150 lb & 2 x 5 @ 145 lb"', () => {
  const S = L.defaults();
  sess(S, 'A', 'Torso', '2026-12-04', 'bench-press', [[150, 5], [145, 5], [145, 5]]);
  const p = L.prSession(S, 'bench-press', 'A');
  assert.strictEqual(p.line, '1 x 5 @ 150 lb & 2 x 5 @ 145 lb');
  assert.strictEqual(p.seeded, false);
  assert.strictEqual(p.top, 150);
  assert.strictEqual(p.volume, 150*5 + 145*5 + 145*5);
  // B is unchanged (still the starting program)
  assert.strictEqual(L.prSession(S, 'bench-press', 'B').line, '2 x 10 @ 145 lb');
  assert.ok(L.prSession(S, 'bench-press', 'B').seeded);
  // overall uses the best session across schedules
  assert.strictEqual(L.prSession(S, 'bench-press', null).line, '1 x 5 @ 150 lb & 2 x 5 @ 145 lb');
  // undone sets are ignored
  const S2 = L.defaults();
  sess(S2, 'A', 'Torso', '2026-12-04', 'bench-press', [[160, 5, false], [145, 5], [145, 5], [145, 5]]);
  assert.strictEqual(L.prSession(S2, 'bench-press', 'A').line, '3 x 5 @ 145 lb');
  assert.strictEqual(L.prSession(S2, 'bench-press', 'A').seeded, false);
});
t('session PR: best session is heaviest top set, then volume, then most recent', () => {
  const S = L.defaults();
  sess(S, 'A', 'Torso', '2026-12-01', 'bench-press', [[145, 5], [145, 5], [145, 5]], 1);
  sess(S, 'A', 'Torso', '2026-12-08', 'bench-press', [[150, 5], [145, 5], [145, 5]], 2);
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').line, '1 x 5 @ 150 lb & 2 x 5 @ 145 lb');
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').date, '2026-12-08');
  // same top, higher volume wins
  sess(S, 'A', 'Torso', '2026-12-12', 'bench-press', [[150, 5], [150, 5], [145, 5]], 3);
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').line, '2 x 5 @ 150 lb & 1 x 5 @ 145 lb');
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').date, '2026-12-12');
  // same top and volume: most recent wins
  sess(S, 'A', 'Torso', '2026-12-15', 'bench-press', [[150, 5], [150, 5], [145, 5]], 4);
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').date, '2026-12-15');
  // a later lighter session does not replace it
  sess(S, 'A', 'Torso', '2026-12-20', 'bench-press', [[145, 5], [145, 5], [145, 5]], 5);
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').date, '2026-12-15');
  // groups of different reps at the same weight stay separate, more reps first when weight ties
  const S2 = L.defaults();
  sess(S2, 'A', 'Legs', '2026-12-04', 'back-squat', [[205, 6], [205, 5], [205, 5]]);
  assert.strictEqual(L.prSession(S2, 'back-squat', 'A').line, '1 x 6 @ 205 lb & 2 x 5 @ 205 lb');
});
t('isNewSessionPR: equal to seed is not a PR; heavier top or more volume is', () => {
  const S = L.defaults();
  const seed = [[145, 5], [145, 5], [145, 5]];
  assert.ok(!L.isNewSessionPR(S, 'bench-press', 'A', seed.map(([w, r]) => ({ w, r, done: true }))));
  assert.ok(L.isNewSessionPR(S, 'bench-press', 'A', [[150, 5], [145, 5], [145, 5]].map(([w, r]) => ({ w, r, done: true }))));
  assert.ok(L.isNewSessionPR(S, 'bench-press', 'A', [[145, 5], [145, 5], [145, 6]].map(([w, r]) => ({ w, r, done: true }))));
  sess(S, 'A', 'Torso', '2026-12-04', 'bench-press', [[150, 5], [145, 5], [145, 5]]);
  const first = S.sessions[0].id;
  const same = [[150, 5], [145, 5], [145, 5]].map(([w, r]) => ({ w, r, done: true }));
  assert.ok(L.isNewSessionPR(S, 'bench-press', 'A', same, first), 'first session above seed is a PR');
  sess(S, 'A', 'Torso', '2026-12-08', 'bench-press', [[150, 5], [145, 5], [145, 5]]);
  const second = S.sessions[1].id;
  assert.ok(!L.isNewSessionPR(S, 'bench-press', 'A', same, second), 'matching the existing PR is not new');
  assert.ok(L.isNewSessionPR(S, 'bench-press', 'A', [[150, 5], [150, 5], [145, 5]].map(([w, r]) => ({ w, r, done: true })), second));
});
t('epley e1RM', () => { assert.strictEqual(L.epley(200, 1), 200); assert.ok(Math.abs(L.epley(200, 5) - 233.33) < 0.01); assert.strictEqual(L.epley(100, 0), 0); });
t('progression: all sets hit -> +5 (barbell) / +2.5 (DB, arms)', () => {
  const S = L.defaults();
  assert.strictEqual(L.suggest(S, 'A', 'back-squat').type, 'start');
  sess(S, 'A', 'Legs', '2026-12-05', 'back-squat', [[205, 5], [205, 5], [205, 5]]);
  const g = L.suggest(S, 'A', 'back-squat'); assert.strictEqual(g.type, 'up'); assert.strictEqual(g.weight, 210);
  sess(S, 'A', 'Arms', '2026-12-06', 'barbell-curl', [[70, 5], [70, 6], [70, 5]]);
  assert.strictEqual(L.suggest(S, 'A', 'barbell-curl').weight, 72.5);
  sess(S, 'A', 'Legs', '2026-12-06', 'bulgarian-split-squat', [[40, 5], [40, 5], [40, 5]]);
  assert.strictEqual(L.suggest(S, 'A', 'bulgarian-split-squat').weight, 42.5);
  // schedules are independent
  assert.strictEqual(L.suggest(S, 'B', 'back-squat').type, 'start');
});
t('progression: missed reps repeats; lighter than target goes back to target; chains upward', () => {
  const S = L.defaults();
  sess(S, 'A', 'Torso', '2026-12-05', 'bench-press', [[145, 5], [145, 5], [145, 4]]);
  let g = L.suggest(S, 'A', 'bench-press'); assert.strictEqual(g.type, 'repeat'); assert.strictEqual(g.weight, 145);
  sess(S, 'A', 'Torso', '2026-12-08', 'bench-press', [[145, 5], [145, 5], [145, 5]]);
  g = L.suggest(S, 'A', 'bench-press'); assert.strictEqual(g.weight, 150);
  sess(S, 'A', 'Torso', '2026-12-12', 'bench-press', [[150, 5], [150, 5], [150, 5]]);
  assert.strictEqual(L.suggest(S, 'A', 'bench-press').weight, 155);
  sess(S, 'A', 'Torso', '2026-12-15', 'bench-press', [[135, 5], [135, 5], [135, 5]]);
  g = L.suggest(S, 'A', 'bench-press'); assert.strictEqual(g.type, 'start'); assert.strictEqual(g.weight, 145);
  // too few sets logged is not a hit
  const S2 = L.defaults(); sess(S2, 'A', 'Torso', '2026-12-05', 'bench-press', [[145, 5], [145, 5]]);
  assert.notStrictEqual(L.suggest(S2, 'A', 'bench-press').type, 'up');
  // B: 2x10
  const S3 = L.defaults(); sess(S3, 'B', 'Torso', '2026-12-05', 'bench-press', [[145, 10], [145, 10]]);
  assert.strictEqual(L.suggest(S3, 'B', 'bench-press').weight, 150);
});
t('prefill uses suggestion and target sets/reps; ensureEntry', () => {
  const S = L.defaults(); sess(S, 'A', 'Legs', '2026-12-05', 'back-squat', [[205, 5], [205, 5], [205, 5]]);
  const cur = L.ensureSession(S, 'A', 'Legs', '2026-12-10', Date.parse('2026-12-10')), e = L.ensureEntry(S, cur, 'back-squat');
  assert.strictEqual(e.length, 3); assert.deepStrictEqual(e[0], { w: 210, r: 5, done: false });
  const cur2 = L.ensureSession(S, 'B', 'Legs', '2026-12-10', 1); assert.strictEqual(L.ensureEntry(S, cur2, 'back-squat').length, 2);
});
t('series: metrics, range filter, per schedule', () => {
  const S = L.defaults(), now = Date.parse('2026-12-20T12:00:00');
  sess(S, 'A', 'Legs', '2026-10-01', 'back-squat', [[195, 5]]);
  sess(S, 'A', 'Legs', '2026-12-05', 'back-squat', [[205, 5], [205, 5], [205, 5]]);
  sess(S, 'A', 'Legs', '2026-12-12', 'back-squat', [[210, 5], [210, 5], [205, 5]]);
  sess(S, 'B', 'Legs', '2026-12-07', 'back-squat', [[185, 10], [185, 10]]);
  assert.deepStrictEqual(L.series(S, 'A', 'back-squat', 'top', 'month', now).map(p => p.value), [205, 210]);
  assert.strictEqual(L.series(S, 'A', 'back-squat', 'top', '3m', now).length, 3);
  assert.strictEqual(L.series(S, 'A', 'back-squat', 'top', 'all', now).length, 3);
  assert.strictEqual(L.series(S, 'A', 'back-squat', 'top', '3m', Date.parse('2027-02-01')).length, 2);
  assert.strictEqual(L.series(S, 'A', 'back-squat', 'top', '3m', Date.parse('2027-04-01')).length, 0);
  assert.deepStrictEqual(L.series(S, 'A', 'back-squat', 'volume', 'month', now).map(p => p.value), [3075, 3125]);
  assert.ok(Math.abs(L.series(S, 'A', 'back-squat', 'e1rm', 'month', now)[1].value - 245) < 0.1);
  assert.strictEqual(L.series(S, 'B', 'back-squat', 'top', 'all', now).length, 1);
  assert.strictEqual(L.trend(L.series(S, 'A', 'back-squat', 'top', 'month', now)).delta, 5);
  assert.strictEqual(L.trend([]).dir, 'none');
});
t('rangeStart / addDays', () => { assert.strictEqual(L.rangeStart('month', Date.parse('2026-12-20T12:00:00')), '2026-12-01'); assert.strictEqual(L.addDays('2026-12-31', 1), '2027-01-01'); assert.strictEqual(L.rangeStart('all'), null); });
t('normalize is lossless for old exports and tolerant of junk', () => {
  const S = L.defaults(); sess(S, 'A', 'Legs', '2026-12-05', 'back-squat', [[205, 5]]); S.program.A.days.Legs[0].weight = 215; S.baselines['A:back-squat'] = { w: 225, r: 3 }; S.settings.metric = 'e1rm';
  const old = JSON.parse(JSON.stringify(S)); delete old.settings; delete old.schema; old.futureField = { keep: 1 };
  const n = L.normalize(old);
  assert.strictEqual(n.program.A.days.Legs[0].weight, 215); assert.deepStrictEqual(n.baselines['A:back-squat'], { w: 225, r: 3 });
  assert.strictEqual(n.sessions.length, 1); assert.deepStrictEqual(n.sessions[0].entries['back-squat'], [{ w: 205, r: 5, done: true }]);
  assert.deepStrictEqual(n.futureField, { keep: 1 }); assert.strictEqual(n.settings.range, 'month');
  for (const junk of [null, undefined, 5, 'x', [], {}, { program: 3, sessions: 'no', baselines: [] }, { sessions: [null, { date: 'bad' }, { date: '2026-01-01', schedule: 'Z' }] }]) {
    const j = L.normalize(junk); assert.strictEqual(j.program.A.days.Legs.length, 4); assert.strictEqual(j.sessions.length, 0);
  }
  const m = L.normalize({ program: { A: { days: { Legs: [{ id: 'back-squat', weight: 'abc', sets: 99, reps: -4 }] } } } });
  assert.strictEqual(m.program.A.days.Legs[0].weight, 205); assert.strictEqual(m.program.A.days.Legs[0].sets, 10); assert.strictEqual(m.program.A.days.Legs[0].reps, 1);
});
t('export -> import round trip', () => {
  const S = L.defaults(); sess(S, 'B', 'Arms', '2026-12-05', 'barbell-curl', [[60, 10], [60, 9]]);
  const txt = L.exportData(S, 'v1.0', 0), r = L.parseImport(txt);
  assert.ok(!r.error); assert.deepStrictEqual(r.state.sessions, L.normalize(S).sessions); assert.strictEqual(JSON.parse(txt).appVersion, 'v1.0');
  assert.ok(L.parseImport('nope').error); assert.ok(L.parseImport('{"a":1}').error);
});
t('storage key is the fixed one', () => assert.strictEqual(L.STORAGE_KEY, 'gym-app-state-v1'));
t('sw.js CACHE matches APP_VERSION and ASSETS exist', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const v = app.match(/APP_VERSION = '(v[\d.]+)'/)[1], c = sw.match(/CACHE = '([^']+)'/)[1];
  assert.strictEqual(c, 'gym-' + v.replace(/\./g, '-'));
  const assets = eval(sw.match(/ASSETS = (\[[^\]]*\])/)[1]);
  for (const a of assets) if (a !== './') assert.ok(fs.existsSync(path.join(root, a)), 'missing ' + a);
  for (const needed of ['index.html', 'styles.css', 'logic.js', 'app.js', 'manifest.json']) assert.ok(assets.includes(needed), needed + ' not precached');
  for (const f of fs.readdirSync(root).filter(f => /\.(js|css|html|json)$/.test(f) && f !== 'sw.js' && f !== 'package.json')) assert.ok(assets.includes(f), f + ' missing from sw ASSETS');
});
t('sw.js invariants: skipWaiting, clients.claim, reload precache, network-first, delete old caches', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  for (const s of ['skipWaiting()', 'clients.claim()', "cache: 'reload'", 'networkFirst', "cache: 'no-cache'", 'caches.delete']) assert.ok(sw.includes(s), s);
});
t('app.js has update plumbing and no tracking/network calls', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const s of ["updateViaCache: 'none'", 'visibilitychange', 'pageshow', 'controllerchange', 'gym-reload-ts', '15000', 'window.__app']) assert.ok(app.includes(s), s);
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|analytics|gtag/.test(app + html), 'no network calls or analytics');
  assert.ok(html.includes('apple-mobile-web-app-capable') && html.includes('apple-touch-icon'));
});
t('manifest is standalone with relative scope', () => { const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')); assert.strictEqual(m.display, 'standalone'); assert.strictEqual(m.start_url, './'); assert.strictEqual(m.scope, './'); });
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
