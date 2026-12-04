/* Pure logic for the gym tracker: program defaults, state normalize, PRs, progression, progress series.
   UMD-style: attaches to window.GymLogic in the browser, module.exports in Node (unit-tested). */
(function (root) {
  'use strict';
  const STORAGE_KEY = 'gym-app-state-v1'; // never rename: it would silently drop his history
  const SCHEMA = 1;

  // ---- Program (plain data; every number can be edited in-app) -------------------------------------------
  // weight = lbs on the bar / stack, or per dumbbell (db: true). perLeg: reps are counted per leg.
  // inc = lbs added when every set hits the target reps at the target weight.
  const PROGRAM_DEFAULTS = {
    A: { name: 'Strength', sets: 3, reps: 5, days: {
      Legs: [
        { id: 'back-squat', name: 'Back squat', weight: 205, inc: 5 },
        { id: 'romanian-deadlift', name: 'Romanian deadlift', weight: 185, inc: 5 },
        { id: 'bulgarian-split-squat', name: 'Dumbbell Bulgarian split squat', weight: 40, inc: 2.5, db: true, perLeg: true },
        { id: 'standing-calf-raise', name: 'Standing calf raise', weight: 95, inc: 5 } ],
      Torso: [
        { id: 'bench-press', name: 'Bench press', weight: 145, inc: 5 },
        { id: 'cable-row', name: 'Cable row', weight: 150, inc: 5 },
        { id: 'incline-db-press', name: 'Incline dumbbell press', weight: 40, inc: 2.5, db: true },
        { id: 'lat-pulldown', name: 'Lat pulldown', weight: 140, inc: 5 } ],
      Arms: [
        { id: 'incline-db-curl', name: 'Incline dumbbell curl', weight: 30, inc: 2.5, db: true },
        { id: 'triceps-pushdown', name: 'Cable triceps pushdown', weight: 50, inc: 2.5 },
        { id: 'barbell-curl', name: 'Barbell curl', weight: 70, inc: 2.5 },
        { id: 'overhead-triceps-extension', name: 'Cable overhead triceps extension', weight: 40, inc: 2.5 } ] } },
    B: { name: 'Hypertrophy', sets: 2, reps: 10, days: {
      Legs: [
        { id: 'back-squat', name: 'Back squat', weight: 185, inc: 5 },
        { id: 'romanian-deadlift', name: 'Romanian deadlift', weight: 165, inc: 5 },
        { id: 'bulgarian-split-squat', name: 'Dumbbell Bulgarian split squat', weight: 30, inc: 2.5, db: true, perLeg: true },
        { id: 'standing-calf-raise', name: 'Standing calf raise', weight: 65, inc: 5 } ],
      Torso: [
        { id: 'bench-press', name: 'Bench press', weight: 145, inc: 5 },
        { id: 'cable-row', name: 'Cable row', weight: 135, inc: 5 },
        { id: 'incline-db-press', name: 'Incline dumbbell press', weight: 35, inc: 2.5, db: true },
        { id: 'lat-pulldown', name: 'Lat pulldown', weight: 125, inc: 5 } ],
      Arms: [
        { id: 'incline-db-curl', name: 'Incline dumbbell curl', weight: 30, inc: 2.5, db: true },
        { id: 'triceps-pushdown', name: 'Cable triceps pushdown', weight: 40, inc: 2.5 },
        { id: 'barbell-curl', name: 'Barbell curl', weight: 60, inc: 2.5 },
        { id: 'overhead-triceps-extension', name: 'Cable overhead triceps extension', weight: 30, inc: 2.5 } ] } }
  };
  const SCHEDULE_KEYS = ['A', 'B'];
  const DAY_NAMES = ['Legs', 'Torso', 'Arms'];

  const clone = o => JSON.parse(JSON.stringify(o));
  const num = (v, d) => { const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v; return typeof n === 'number' && isFinite(n) ? n : d; };
  const round = (n, step) => Math.round(n / step) * step;
  const fmt = n => (Math.round(n * 100) / 100).toString();

  function buildProgram() {
    const prog = {};
    for (const s of SCHEDULE_KEYS) {
      const src = PROGRAM_DEFAULTS[s];
      prog[s] = { name: src.name, sets: src.sets, reps: src.reps, days: {} };
      for (const d of Object.keys(src.days)) prog[s].days[d] = src.days[d].map(e => Object.assign({ sets: src.sets, reps: src.reps }, clone(e)));
    }
    return prog;
  }
  const bkey = (schedule, exId) => schedule + ':' + exId;

  function seedBaselines(program, baselines) {
    const out = Object.assign({}, baselines || {});
    for (const s of SCHEDULE_KEYS) for (const d of Object.keys(program[s].days)) for (const e of program[s].days[d]) {
      const k = bkey(s, e.id);
      if (!out[k]) out[k] = { w: e.weight, r: e.reps };
    }
    return out;
  }

  function defaults() {
    const program = buildProgram();
    return { schema: SCHEMA, program, baselines: seedBaselines(program), sessions: [], settings: { metric: 'top', range: 'month' }, mod: 0 };
  }

  function normExercise(raw, fallback, sched) {
    const e = Object.assign({}, fallback, raw && typeof raw === 'object' ? raw : {});
    e.id = String(e.id || fallback.id); e.name = String(e.name || fallback.name);
    e.weight = Math.max(0, num(e.weight, fallback.weight));
    e.sets = Math.max(1, Math.min(10, Math.round(num(e.sets, sched.sets))));
    e.reps = Math.max(1, Math.min(50, Math.round(num(e.reps, sched.reps))));
    e.inc = Math.max(0.5, num(e.inc, fallback.inc || 5));
    e.db = !!e.db; e.perLeg = !!e.perLeg;
    return e;
  }

  function normSet(s) {
    if (!s || typeof s !== 'object') return null;
    return { w: Math.max(0, num(s.w, 0)), r: Math.max(0, Math.round(num(s.r, 0))), done: !!s.done };
  }

  // Lossless: unknown/old data is kept, anything missing gets an optional default.
  function normalize(raw) {
    const base = defaults();
    if (!raw || typeof raw !== 'object') return base;
    const st = Object.assign({}, raw);
    st.schema = SCHEMA;
    // program: keep his edits; fill anything missing from defaults
    const prog = {};
    for (const s of SCHEDULE_KEYS) {
      const rs = raw.program && raw.program[s] && typeof raw.program[s] === 'object' ? raw.program[s] : {};
      const ds = base.program[s];
      const sched = { name: String(rs.name || ds.name), sets: Math.max(1, Math.round(num(rs.sets, ds.sets))), reps: Math.max(1, Math.round(num(rs.reps, ds.reps))), days: {} };
      for (const d of Object.keys(ds.days)) {
        const rawList = rs.days && Array.isArray(rs.days[d]) ? rs.days[d] : null;
        if (!rawList) { sched.days[d] = ds.days[d]; continue; }
        const seen = {};
        sched.days[d] = rawList.filter(x => x && x.id).map(x => {
          const fb = ds.days[d].find(y => y.id === x.id) || { id: x.id, name: x.name || x.id, weight: 0, inc: 5, sets: sched.sets, reps: sched.reps };
          seen[x.id] = 1; return normExercise(x, fb, sched);
        });
      }
      prog[s] = sched;
    }
    st.program = prog;
    st.baselines = seedBaselines(prog, raw.baselines && typeof raw.baselines === 'object' ? raw.baselines : {});
    for (const k of Object.keys(st.baselines)) { const b = st.baselines[k]; st.baselines[k] = { w: Math.max(0, num(b && b.w, 0)), r: Math.max(0, Math.round(num(b && b.r, 0))) }; }
    st.sessions = (Array.isArray(raw.sessions) ? raw.sessions : []).filter(s => s && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') && SCHEDULE_KEYS.includes(s.schedule)).map(s => {
      const entries = {};
      if (s.entries && typeof s.entries === 'object') for (const id of Object.keys(s.entries)) {
        const arr = Array.isArray(s.entries[id]) ? s.entries[id].map(normSet).filter(Boolean) : [];
        entries[id] = arr;
      }
      return Object.assign({}, s, { id: String(s.id || 's' + s.date + s.schedule + s.day), ts: num(s.ts, 0), day: String(s.day || ''), entries, note: s.note ? String(s.note) : '' });
    });
    st.settings = Object.assign({}, base.settings, raw.settings && typeof raw.settings === 'object' ? raw.settings : {});
    if (!['top', 'e1rm', 'volume'].includes(st.settings.metric)) st.settings.metric = 'top';
    if (!['month', '3m', 'all'].includes(st.settings.range)) st.settings.range = 'month';
    st.mod = num(raw.mod, 0);
    return st;
  }

  // ---- dates -----------------------------------------------------------------------------------------
  const pad = n => String(n).padStart(2, '0');
  const dateStr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = (now) => dateStr(now ? new Date(now) : new Date());
  const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); };
  function rangeStart(range, now) {
    const t = today(now);
    if (range === 'month') return t.slice(0, 8) + '01';
    if (range === '3m') return addDays(t, -90);
    return null;
  }

  // ---- lookups ---------------------------------------------------------------------------------------
  function findExercise(state, schedule, exId) {
    const s = state.program[schedule]; if (!s) return null;
    for (const d of Object.keys(s.days)) { const e = s.days[d].find(x => x.id === exId); if (e) return Object.assign({ day: d }, e); }
    return null;
  }
  const doneSets = (entry) => (entry || []).filter(s => s.done && s.r > 0 && s.w >= 0);
  const epley = (w, r) => r <= 0 ? 0 : r === 1 ? w : w * (1 + r / 30);
  const sortedSessions = (state) => state.sessions.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.ts - b.ts);

  function sessionsWith(state, exId, schedule, excludeId) {
    return sortedSessions(state).filter(s => (!schedule || s.schedule === schedule) && s.id !== excludeId && doneSets(s.entries[exId]).length > 0);
  }

  // Group identical working sets (same weight and reps). Heaviest first, then more reps.
  function groupSets(sets) {
    const map = {};
    for (const s of doneSets(sets)) {
      const k = s.w + '|' + s.r;
      if (!map[k]) map[k] = { n: 0, r: s.r, w: s.w };
      map[k].n++;
    }
    return Object.keys(map).map(k => map[k]).sort((a, b) => b.w - a.w || b.r - a.r || b.n - a.n);
  }
  // One group: "3 x 5 @ 145 lb". Dumbbell / per-leg notes stay on each group.
  function groupLabel(g, ex) {
    return g.n + ' x ' + g.r + (ex && ex.perLeg ? ' per leg' : '') + ' @ ' + fmt(g.w) + ' lb' + (ex && ex.db ? ' DBs' : '');
  }
  function sessionLine(groups, ex) { return (groups || []).map(g => groupLabel(g, ex)).join(' & '); }

  function sessionScore(entry) {
    const d = doneSets(entry);
    if (!d.length) return null;
    return { top: Math.max.apply(null, d.map(s => s.w)), volume: d.reduce((a, s) => a + s.w * s.r, 0), groups: groupSets(d) };
  }
  // Best session: heaviest top set, then highest volume (weight × reps, all working sets), then most recent.
  function betterSession(a, b) {
    if (!b) return true;
    if (a.top !== b.top) return a.top > b.top;
    if (a.volume !== b.volume) return a.volume > b.volume;
    if (a.date !== b.date) return a.date > b.date;
    return (a.ts || 0) >= (b.ts || 0);
  }

  // Session PR line for a schedule (or overall if schedule is null).
  // Until a session is logged for that scope, seed from the current program target (the starting plan until he edits it).
  function prSession(state, exId, schedule, excludeId) {
    const seedEx = schedule ? findExercise(state, schedule, exId) : (findExercise(state, 'A', exId) || findExercise(state, 'B', exId));
    let best = null;
    for (const sess of sessionsWith(state, exId, schedule, excludeId)) {
      const m = sessionScore(sess.entries[exId]); if (!m) continue;
      const cand = { top: m.top, volume: m.volume, groups: m.groups, date: sess.date, ts: sess.ts, schedule: sess.schedule, sessionId: sess.id, source: 'logged', seeded: false };
      if (betterSession(cand, best)) best = cand;
    }
    if (best) { best.line = sessionLine(best.groups, seedEx || findExercise(state, best.schedule, exId)); return best; }
    if (!seedEx) return null;
    const groups = [{ n: seedEx.sets, r: seedEx.reps, w: seedEx.weight }];
    return { top: seedEx.weight, volume: seedEx.weight * seedEx.reps * seedEx.sets, groups, date: null, ts: 0, schedule: schedule || seedEx.schedule || 'A', source: 'baseline', seeded: true, line: sessionLine(groups, seedEx) };
  }
  function isNewSessionPR(state, exId, schedule, entry, excludeId) {
    const now = sessionScore(entry); if (!now) return false;
    const prev = prSession(state, exId, schedule, excludeId);
    if (!prev) return true;
    return now.top > prev.top || (now.top === prev.top && now.volume > prev.volume);
  }

  // Single-set PR (heaviest weight completed, ties: more reps). Still used for est. 1RM.
  // Baseline = starting weights, then logged sets. schedule === null -> across both schedules.
  function prFor(state, exId, schedule, excludeId) {
    let best = null, bestE = null;
    const consider = (w, r, schedKey, date, src) => {
      if (!(w > 0) || !(r > 0)) return;
      const c = { weight: w, reps: r, e1rm: epley(w, r), schedule: schedKey, date, source: src };
      if (!best || w > best.weight || (w === best.weight && r > best.reps)) best = c;
      if (!bestE || c.e1rm > bestE.e1rm) bestE = c;
    };
    for (const s of SCHEDULE_KEYS) if (!schedule || schedule === s) { const b = state.baselines[bkey(s, exId)]; if (b) consider(b.w, b.r, s, null, 'baseline'); }
    for (const sess of state.sessions) {
      if (sess.id === excludeId || (schedule && sess.schedule !== schedule)) continue;
      for (const st of doneSets(sess.entries[exId])) consider(st.w, st.r, sess.schedule, sess.date, 'logged');
    }
    return best ? { best, bestE1rm: bestE } : null;
  }

  // ---- progression -----------------------------------------------------------------------------------
  // Hit = every set (at least the target number of sets) reached the target reps at >= target weight.
  function hitTarget(ex, entry) {
    const d = doneSets(entry);
    if (d.length < ex.sets) return false;
    return d.every(s => s.r >= ex.reps && s.w >= ex.weight);
  }
  function suggest(state, schedule, exId, excludeId) {
    const ex = findExercise(state, schedule, exId); if (!ex) return null;
    const list = sessionsWith(state, exId, schedule, excludeId);
    if (!list.length) return { weight: ex.weight, type: 'start', text: 'First time here: start at the target.' };
    const last = list[list.length - 1], entry = last.entries[exId], d = doneSets(entry);
    const minW = Math.min.apply(null, d.map(s => s.w));
    if (hitTarget(ex, entry)) {
      const w = minW + ex.inc;
      return { weight: w, type: 'up', from: last.date, text: 'Hit ' + ex.sets + '×' + ex.reps + ' at ' + fmt(minW) + ' lb on ' + last.date + ': add ' + fmt(ex.inc) + ' lb.' };
    }
    if (minW >= ex.weight) return { weight: minW, type: 'repeat', from: last.date, text: 'Missed some reps at ' + fmt(minW) + ' lb on ' + last.date + ': repeat it until every set hits ' + ex.reps + '.' };
    return { weight: ex.weight, type: 'start', from: last.date, text: 'Last time was lighter than the target: go back to the target.' };
  }

  // ---- sessions --------------------------------------------------------------------------------------
  function newId(now) { return 's' + (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 6); }
  function findSession(state, schedule, day, date) { return state.sessions.find(s => s.schedule === schedule && s.day === day && s.date === date) || null; }
  function ensureSession(state, schedule, day, date, now) {
    let s = findSession(state, schedule, day, date);
    if (!s) { s = { id: newId(now), date, ts: now || Date.now(), schedule, day, entries: {}, note: '' }; state.sessions.push(s); }
    return s;
  }
  function prefillSets(state, schedule, exId, excludeId) {
    const ex = findExercise(state, schedule, exId), sg = suggest(state, schedule, exId, excludeId);
    const w = sg ? sg.weight : ex.weight;
    return Array.from({ length: ex.sets }, () => ({ w, r: ex.reps, done: false }));
  }
  function ensureEntry(state, session, exId) {
    if (!session.entries[exId] || !session.entries[exId].length) session.entries[exId] = prefillSets(state, session.schedule, exId, session.id);
    return session.entries[exId];
  }

  // ---- progress --------------------------------------------------------------------------------------
  function sessionMetrics(entry) {
    const d = doneSets(entry);
    if (!d.length) return null;
    return { top: Math.max.apply(null, d.map(s => s.w)), e1rm: Math.max.apply(null, d.map(s => epley(s.w, s.r))), volume: d.reduce((a, s) => a + s.w * s.r, 0), sets: d.length };
  }
  function series(state, schedule, exId, metric, range, now) {
    const start = rangeStart(range, now), pts = [];
    for (const s of sortedSessions(state)) {
      if (schedule && s.schedule !== schedule) continue;
      if (start && s.date < start) continue;
      const m = sessionMetrics(s.entries[exId]); if (!m) continue;
      pts.push({ date: s.date, schedule: s.schedule, value: Math.round(m[metric] * 10) / 10, top: m.top, e1rm: Math.round(m.e1rm * 10) / 10, volume: m.volume, sets: m.sets, sessionId: s.id });
    }
    return pts;
  }
  // overload check over a range: compare first vs last point
  function trend(pts) {
    if (pts.length < 2) return { dir: 'none', delta: 0 };
    const delta = Math.round((pts[pts.length - 1].value - pts[0].value) * 10) / 10;
    return { dir: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat', delta };
  }

  const loadLabel = (ex, w) => fmt(w === undefined ? ex.weight : w) + ' lb' + (ex.db ? ' DBs' : '');
  const repsLabel = (ex) => ex.reps + (ex.perLeg ? ' per leg' : '');

  // ---- export / import -------------------------------------------------------------------------------
  function exportData(state, appVersion, now) { return JSON.stringify(Object.assign({}, state, { appVersion, exportedAt: new Date(now || Date.now()).toISOString() }), null, 1); }
  function parseImport(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return { error: 'That file is not valid JSON.' }; }
    if (!o || typeof o !== 'object' || !Array.isArray(o.sessions) && !o.program) return { error: 'That does not look like a gym app export.' };
    return { state: normalize(o) };
  }

  const api = { STORAGE_KEY, SCHEMA, PROGRAM_DEFAULTS, SCHEDULE_KEYS, DAY_NAMES, defaults, normalize, buildProgram, bkey, today, addDays, rangeStart, parseDate,
    findExercise, doneSets, epley, sortedSessions, sessionsWith, prFor, prSession, isNewSessionPR, groupSets, sessionLine, sessionScore, betterSession, hitTarget, suggest, findSession, ensureSession, ensureEntry, prefillSets,
    sessionMetrics, series, trend, loadLabel, repsLabel, exportData, parseImport, round, fmt, num };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GymLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
