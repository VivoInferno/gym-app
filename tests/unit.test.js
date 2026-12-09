// Node unit tests for pure logic (logic.js) and service-worker/version invariants. Run: node tests/unit.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const L = require('../logic.js');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); } }
const log = (S, sched, date, ex, sets, ts) => { const s = L.ensureSession(S, sched, date, '', ts || Date.parse(date)); s.entries[ex] = sets.map(([w, r, done]) => ({ w, r, done: done !== false })); return s; };
const nb = s => s.replace(/\u00a0/g, ' ');
const line = (S, ex, sched) => { const p = L.prSession(S, ex, sched); return p ? nb(p.line) : 'No PR yet'; };

t('structure: schedules A/B kept, days are Chest & Tris / Legs / Back & Bis, his exercise order', () => {
  const S = L.defaults();
  assert.deepStrictEqual(L.SCHEDULE_KEYS, ['A', 'B']);
  assert.deepStrictEqual(L.DAYS.map(d => d.name), ['Chest & Tris', 'Legs', 'Back & Bis']);
  const names = d => S.days[d].filter(e => !e.hidden).map(e => e.name);
  assert.deepStrictEqual(names('back-bis'), ['Hammer DB Curls', 'Chin Ups', 'Deadlift', 'Lat Pull Downs', 'Barbell Curls', 'Barbell 24 Repper', 'Dumbbell Curls', 'Pull Ups', 'Lawn Mowers', 'Dynamic Cable Rows', 'Easy Bar', 'Deltoid Fly', 'Back Negatives']);
  assert.deepStrictEqual(names('chest-tris'), ['Bench', 'Dumbbell Press', 'Incline Dumbbell Press', 'Flies', 'Cable Flies', 'Pull Downs (triceps)', 'Triangle Pull Downs', 'Triangle Pull Downs (2)', 'Assisted Dips']);
  assert.deepStrictEqual(names('legs'), ['Squat', 'Leg Press', 'Hip Thrusters', 'Hamstring Curls', 'Quad Extensions', 'Calves', 'Body Weight Calves']);
  const hidden = d => S.days[d].filter(e => e.hidden).map(e => e.id).sort();
  assert.deepStrictEqual(hidden('legs'), ['bulgarian-split-squat', 'romanian-deadlift']);
  assert.deepStrictEqual(hidden('back-bis'), ['incline-db-curl']);
  assert.deepStrictEqual(hidden('chest-tris'), ['overhead-triceps-extension']);
});
t('old exercises map onto his names by unchanged ids', () => {
  const S = L.defaults();
  const n = id => L.findExercise(S, id).name;
  assert.strictEqual(n('bench-press'), 'Bench'); assert.strictEqual(n('back-squat'), 'Squat'); assert.strictEqual(n('lat-pulldown'), 'Lat Pull Downs');
  assert.strictEqual(n('cable-row'), 'Dynamic Cable Rows'); assert.strictEqual(n('barbell-curl'), 'Barbell Curls'); assert.strictEqual(n('standing-calf-raise'), 'Calves');
  assert.strictEqual(n('incline-db-press'), 'Incline Dumbbell Press'); assert.strictEqual(n('triceps-pushdown'), 'Pull Downs (triceps)');
});
t('old A/B target weights kept as hints', () => {
  const S = L.defaults();
  assert.deepStrictEqual(L.findExercise(S, 'back-squat').target, { A: 205, B: 185 });
  assert.deepStrictEqual(L.findExercise(S, 'bench-press').target, { A: 145, B: 145 });
  assert.deepStrictEqual(L.findExercise(S, 'cable-row').target, { A: 150, B: 135 });
});

// ---- notes parser, exact strings from Colby's notes ----
const parsed = txt => L.notesWorkingSets(txt).map(s => [s.w, s.r, s.unit, s.partial, !!s.unknownReps]);
t('parser: x1/x2/x3 = that many sets of 10; other N = one set of N reps', () => {
  assert.deepStrictEqual(parsed('145x1 145x8 135x10'), [[145, 10, 'lb', '', false], [145, 8, 'lb', '', false], [135, 10, 'lb', '', false]]);
  assert.deepStrictEqual(parsed('40x1 35x9 30x1'), [[40, 10, 'lb', '', false], [35, 9, 'lb', '', false], [30, 10, 'lb', '', false]]);
  assert.deepStrictEqual(parsed('185x1 205x2'), [[185, 10, 'lb', '', false], [205, 10, 'lb', '', false], [205, 10, 'lb', '', false]]);
  assert.deepStrictEqual(parsed('40x3'), [[40, 10, 'lb', '', false], [40, 10, 'lb', '', false], [40, 10, 'lb', '', false]]);
  assert.deepStrictEqual(parsed('50x2 50x7.5'), [[50, 10, 'lb', '', false], [50, 10, 'lb', '', false], [50, 7.5, 'lb', '', false]]);
  assert.deepStrictEqual(parsed('70x12 80x10 70x12'), [[70, 12, 'lb', '', false], [80, 10, 'lb', '', false], [70, 12, 'lb', '', false]]);
});
t('parser: bare numbers = bodyweight sets', () => {
  assert.deepStrictEqual(parsed('13 11 6.5'), [[0, 13, 'bw', '', false], [0, 11, 'bw', '', false], [0, 6.5, 'bw', '', false]]);
});
t('parser: WU warm-up excluded', () => {
  assert.deepStrictEqual(parsed('135x1WU 225x1 205x2'), [[225, 10, 'lb', '', false], [205, 10, 'lb', '', false], [205, 10, 'lb', '', false]]);
  assert.strictEqual(L.parseNotes('135x1WU 225x1 205x2')[0].warmup, true);
});
t('parser: plates per side', () => {
  assert.deepStrictEqual(parsed('1Pl 2Pl 3Pl 4Pl'), [[1, 10, 'plates', '', false], [2, 10, 'plates', '', false], [3, 10, 'plates', '', false], [4, 10, 'plates', '', false]]);
  assert.deepStrictEqual(parsed('3Plx3'), [[3, 10, 'plates', '', false], [3, 10, 'plates', '', false], [3, 10, 'plates', '', false]]);
});
t('parser: +N partial note; trailing x unknown reps', () => {
  assert.deepStrictEqual(parsed('145x8+2 130x8+2 110+3'), [[145, 8, 'lb', '+2', false], [130, 8, 'lb', '+2', false], [110, null, 'lb', '+3', true]]);
  assert.deepStrictEqual(parsed('44x8 38.5x10 33x'), [[44, 8, 'lb', '', false], [38.5, 10, 'lb', '', false], [33, null, 'lb', '', true]]);
});
t('notes PR lines (grouped, heaviest first)', () => {
  const S = L.defaults();
  assert.strictEqual(line(S, 'bench-press', 'A'), '1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb');
  assert.strictEqual(line(S, 'bench-press', 'B'), '1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb', 'notes shared by A and B');
  assert.strictEqual(line(S, 'back-squat', 'A'), '1 x 10 @ 225 lb & 2 x 10 @ 205 lb');
  assert.strictEqual(line(S, 'chin-ups', 'A'), '1 x 13 BW & 1 x 11 BW & 1 x 6.5 BW');
  assert.strictEqual(line(S, 'leg-press', 'B'), '1 x 10 @ 4 plates & 1 x 10 @ 3 plates & 1 x 10 @ 2 plates & 1 x 10 @ 1 plate');
  assert.strictEqual(line(S, 'hip-thrust', 'A'), '3 x 10 @ 3 plates');
  assert.strictEqual(line(S, 'triangle-pulldown', 'A'), '1 x 8 @ 145 lb +2 & 1 x 8 @ 130 lb +2');
  assert.strictEqual(line(S, 'hammer-db-curl', 'A'), '1 x 10 @ 40 lb DBs & 1 x 9 @ 35 lb DBs & 1 x 10 @ 30 lb DBs');
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').notes, true);
  assert.strictEqual(L.prSession(S, 'bench-press', 'A').date, '2026-12-08');
});
t('no notes and nothing logged -> No PR yet (no invented seeds, old baselines ignored)', () => {
  const S = L.defaults();
  assert.strictEqual(line(S, 'back-negatives', 'A'), 'No PR yet');
  assert.strictEqual(line(S, 'romanian-deadlift', 'A'), 'No PR yet');
  const old = L.normalize({ baselines: { 'A:romanian-deadlift': { w: 185, r: 5 } } });
  assert.strictEqual(line(old, 'romanian-deadlift', 'A'), 'No PR yet');
});
t('real logs per schedule beat/lose to notes; schedules separate', () => {
  const S = L.defaults();
  log(S, 'A', '2026-12-10', 'bench-press', [[150, 5], [145, 5], [145, 5]]);
  assert.strictEqual(line(S, 'bench-press', 'A'), '1 x 5 @ 150 lb & 2 x 5 @ 145 lb');
  assert.strictEqual(line(S, 'bench-press', 'B'), '1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb', 'B still notes');
  const S2 = L.defaults();
  log(S2, 'A', '2026-12-10', 'bench-press', [[135, 5], [135, 5]]);
  assert.strictEqual(line(S2, 'bench-press', 'A'), '1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb', 'weaker log does not replace notes');
});
t('migration: v1.x export keeps sessions, program, baselines; old logs count for the mapped exercise', () => {
  const oldExport = { schema: 1, appVersion: 'v1.1', program: { A: { name: 'Strength' } }, baselines: { 'A:bench-press': { w: 145, r: 5 } },
    sessions: [
      { id: 's1', date: '2026-12-04', ts: 1, schedule: 'A', day: 'Torso', entries: { 'bench-press': [{ w: 215, r: 6, done: true }, { w: 205, r: 5, done: true }] } },
      { id: 's2', date: '2026-12-05', ts: 2, schedule: 'B', day: 'Legs', entries: { 'romanian-deadlift': [{ w: 165, r: 10, done: true }] } } ] };
  const n = L.normalize(JSON.parse(JSON.stringify(oldExport)));
  assert.strictEqual(n.sessions.length, 2);
  assert.deepStrictEqual(n.program, oldExport.program); assert.deepStrictEqual(n.baselines, oldExport.baselines);
  assert.strictEqual(n.sessions[0].schedule, 'A'); assert.strictEqual(n.sessions[0].day, 'Torso');
  assert.strictEqual(line(n, 'bench-press', 'A'), '1 x 6 @ 215 lb & 1 x 5 @ 205 lb');
  assert.strictEqual(line(n, 'romanian-deadlift', 'B'), '1 x 10 @ 165 lb', 'hidden old exercise keeps its logs');
  assert.strictEqual(L.findExercise(n, 'romanian-deadlift').hidden, true);
  // idempotent
  assert.deepStrictEqual(L.normalize(n).sessions, n.sessions);
});
t('normalize tolerant of junk and adds library items missing from stored days', () => {
  for (const junk of [null, undefined, 5, 'x', [], {}, { days: 3, sessions: 'no' }, { sessions: [null, { date: 'bad' }] }]) {
    const j = L.normalize(junk); assert.ok(j.days['legs'].length >= 9); assert.strictEqual(j.sessions.length, 0);
  }
  const S = L.defaults(); S.days.legs = S.days.legs.filter(e => e.id !== 'hip-thrust');
  assert.ok(L.normalize(S).days.legs.some(e => e.id === 'hip-thrust'));
});
t('prefill: stored > last real log in that schedule > notes baseline > blank; always >= 3 rows', () => {
  const S = L.defaults();
  let v = L.viewRows(S, 'A', 'bench-press', '2026-12-09');
  assert.strictEqual(v.source, 'notes'); assert.strictEqual(v.rows.length, 3); assert.deepStrictEqual(v.rows.map(r => [r.w, r.r]), [[145, 10], [145, 8], [135, 10]]);
  assert.ok(v.rows.every(r => !r.done));
  v = L.viewRows(S, 'A', 'leg-press', '2026-12-09'); assert.strictEqual(v.rows.length, 4, 'parsed count kept when > 3');
  v = L.viewRows(S, 'A', 'quad-extension', '2026-12-09'); assert.strictEqual(v.rows.length, 3, 'padded to 3');
  v = L.viewRows(S, 'A', 'back-negatives', '2026-12-09'); assert.strictEqual(v.source, 'blank'); assert.strictEqual(v.rows.length, 3); assert.deepStrictEqual(v.rows[0], { w: '', r: '', done: false });
  log(S, 'A', '2026-12-09', 'bench-press', [[155, 5], [155, 5], [155, 4]]);
  v = L.viewRows(S, 'A', 'bench-press', '2026-12-12'); assert.strictEqual(v.source, 'last'); assert.strictEqual(v.rows[0].w, 155);
  v = L.viewRows(S, 'B', 'bench-press', '2026-12-12'); assert.strictEqual(v.source, 'notes', 'B does not use A logs');
  v = L.viewRows(S, 'A', 'bench-press', '2026-12-09'); assert.strictEqual(v.source, 'stored');
});
t('custom exercise and hide/unhide', () => {
  const S = L.defaults();
  const e = L.addCustomExercise(S, 'legs', 'Sissy Squat'); assert.ok(e && e.custom); assert.strictEqual(S.days.legs[S.days.legs.length - 1].name, 'Sissy Squat');
  assert.strictEqual(L.addCustomExercise(S, 'legs', '  '), null);
  L.setHidden(S, 'back-squat', true); assert.strictEqual(L.findExercise(S, 'back-squat').hidden, true);
  L.setHidden(S, 'back-squat', false); assert.strictEqual(L.findExercise(S, 'back-squat').hidden, false);
  assert.ok(L.normalize(S).days.legs.some(x => x.id === e.id));
});
t('series groups by date and includes notes baseline only when asked; trend', () => {
  const S = L.defaults();
  log(S, 'A', '2026-12-10', 'bench-press', [[150, 5]]);
  log(S, 'B', '2026-12-10', 'bench-press', [[140, 10]]);
  assert.strictEqual(L.series(S, 'A', 'bench-press', 'top', 'all').length, 1);
  assert.strictEqual(L.series(S, null, 'bench-press', 'top', 'all').length, 1, 'same date combined');
  const withNotes = L.series(S, 'A', 'bench-press', 'top', 'all', undefined, true);
  assert.strictEqual(withNotes.length, 2); assert.strictEqual(withNotes[0].notes, true);
  assert.strictEqual(L.trend([]).dir, 'none');
});
t('stepFor: 5 lb compounds, 2.5 db/isolation, 1 plate', () => {
  const S = L.defaults();
  assert.strictEqual(L.stepFor(L.findExercise(S, 'bench-press')), 5);
  assert.strictEqual(L.stepFor(L.findExercise(S, 'incline-db-press')), 2.5);
  assert.strictEqual(L.stepFor(L.findExercise(S, 'barbell-curl')), 2.5);
  assert.strictEqual(L.stepFor(L.findExercise(S, 'leg-press')), 1);
});
t('export -> import round trip', () => {
  const S = L.defaults(); log(S, 'B', '2026-12-05', 'barbell-curl', [[60, 10], [60, 9]]);
  const txt = L.exportData(S, 'v1.2', 0), r = L.parseImport(txt);
  assert.ok(!r.error); assert.deepStrictEqual(r.state.sessions, L.normalize(S).sessions); assert.strictEqual(JSON.parse(txt).appVersion, 'v1.2');
  assert.ok(L.parseImport('nope').error); assert.ok(L.parseImport('{"a":1}').error);
});
t('storage key is the fixed one', () => assert.strictEqual(L.STORAGE_KEY, 'gym-app-state-v1'));
t('sw.js CACHE matches APP_VERSION and ASSETS exist', () => {
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const v = app.match(/APP_VERSION = '(v[\d.]+)'/)[1], c = sw.match(/CACHE = '([^']+)'/)[1];
  assert.strictEqual(c, 'gym-' + v.replace(/\./g, '-'));
  const assets = eval(sw.match(/ASSETS = (\[[^\]]*\])/)[1]);
  for (const a of assets) if (a !== './') assert.ok(fs.existsSync(path.join(root, a)), 'missing ' + a);
  for (const f of fs.readdirSync(root).filter(f => /\.(js|css|html|json)$/.test(f) && f !== 'sw.js' && f !== 'package.json')) assert.ok(assets.includes(f), f + ' missing from sw ASSETS');
});
t('sw.js invariants and no tracking', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), app = fs.readFileSync(path.join(root, 'app.js'), 'utf8'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const s of ['skipWaiting()', 'clients.claim()', "cache: 'reload'", 'networkFirst', "cache: 'no-cache'", 'caches.delete']) assert.ok(sw.includes(s), s);
  for (const s of ["updateViaCache: 'none'", 'visibilitychange', 'pageshow', 'controllerchange', 'gym-reload-ts', '15000', 'window.__app']) assert.ok(app.includes(s), s);
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|analytics|gtag/.test(app + html));
});
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
