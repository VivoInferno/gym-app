/* Pure logic for the gym tracker (v1.2): Schedule A/B -> day (Chest & Tris / Legs / Back & Bis) -> Colby's exercise list,
   notes-notation parser, "From notes" baseline sessions, PRs (best session, grouped sets), last-time prefill, progress series,
   state normalize + lossless migration from v1.x.
   UMD-style: attaches to window.GymLogic in the browser, module.exports in Node (unit-tested). */
(function (root) {
  'use strict';
  const STORAGE_KEY = 'gym-app-state-v1'; // never rename: it would silently drop his history
  const SCHEMA = 2;
  const NOTES_DATE = '2026-12-08';
  const DEFAULT_ROWS = 3; // "there should generally always be 3 sets per exercise"

  const SCHEDULES = [
    { id: 'A', name: 'Strength', sets: 3, reps: 5 },
    { id: 'B', name: 'Hypertrophy', sets: 2, reps: 10 }
  ];
  const SCHEDULE_KEYS = ['A', 'B'];
  const DAYS = [
    { id: 'chest-tris', name: 'Chest & Tris' },
    { id: 'legs', name: 'Legs' },
    { id: 'back-bis', name: 'Back & Bis' }
  ];
  const DAY_IDS = DAYS.map(d => d.id);
  const dayName = id => { const d = DAYS.find(x => x.id === id); return d ? d.name : id; };
  const schedName = id => { const s = SCHEDULES.find(x => x.id === id); return s ? s.name : id; };
  const schedAim = id => { const s = SCHEDULES.find(x => x.id === id); return s ? s.reps : 10; };

  // ---- Colby's exercise list (his order), with his phone-notes text kept verbatim ---------------------------
  // db: dumbbell (per dumbbell). iso: isolation/arm work. perLeg. unit: 'lb' | 'plates' (plates per side) | 'bw' (bodyweight).
  // target: old A/B starting weights, shown only as a hint. hidden: old-program exercises not in his list (kept, hidden by default).
  const LIBRARY = {
    'back-bis': [
      { id: 'hammer-db-curl', name: 'Hammer DB Curls', notes: '40x1 35x9 30x1', db: true, iso: true },
      { id: 'chin-ups', name: 'Chin Ups', notes: '13 11 6.5', unit: 'bw' },
      { id: 'deadlift', name: 'Deadlift', notes: '185x1 205x2' },
      { id: 'lat-pulldown', name: 'Lat Pull Downs', notes: '143x2 126x1', target: { A: 140, B: 125 } },
      { id: 'barbell-curl', name: 'Barbell Curls', notes: '80x2 70x1', iso: true, target: { A: 70, B: 60 } },
      { id: 'barbell-24-repper', name: 'Barbell 24 Repper', notes: '40x3' },
      { id: 'dumbbell-curl', name: 'Dumbbell Curls', notes: '30x6 22.5x6', db: true, iso: true },
      { id: 'pull-ups', name: 'Pull Ups', notes: '10x2 8x1' },
      { id: 'lawn-mowers', name: 'Lawn Mowers', notes: '70x8 60x8 60x9' },
      { id: 'cable-row', name: 'Dynamic Cable Rows', notes: '165x1 150x1 135x1', target: { A: 150, B: 135 } },
      { id: 'easy-bar', name: 'Easy Bar', notes: '20x1 15x2' },
      { id: 'deltoid-fly', name: 'Deltoid Fly', notes: '70x12 80x10 70x12', iso: true },
      { id: 'back-negatives', name: 'Back Negatives', notes: '' },
      { id: 'incline-db-curl', name: 'Incline dumbbell curl', db: true, iso: true, hidden: true, legacy: true, target: { A: 30, B: 30 } }
    ],
    'chest-tris': [
      { id: 'bench-press', name: 'Bench', notes: '145x1 145x8 135x10', target: { A: 145, B: 145 } },
      { id: 'dumbbell-press', name: 'Dumbbell Press', notes: '50x2 50x7.5', db: true },
      { id: 'incline-db-press', name: 'Incline Dumbbell Press', notes: '40x1 35x2', db: true, target: { A: 40, B: 35 } },
      { id: 'flies', name: 'Flies', notes: '140x1 140x8', iso: true },
      { id: 'cable-fly', name: 'Cable Flies', notes: '27.5x1 27.5x7 17.5x1', iso: true },
      { id: 'triceps-pushdown', name: 'Pull Downs (triceps)', notes: '44x8 38.5x10 33x', iso: true, target: { A: 50, B: 40 } },
      { id: 'triangle-pulldown', name: 'Triangle Pull Downs', notes: '145x8+2 130x8+2 110+3', iso: true },
      { id: 'triangle-pulldown-2', name: 'Triangle Pull Downs (2)', notes: '62.5x2 62.5x6', iso: true },
      { id: 'assisted-dips', name: 'Assisted Dips', notes: '80x9 100x1' },
      { id: 'overhead-triceps-extension', name: 'Cable overhead triceps extension', iso: true, hidden: true, legacy: true, target: { A: 40, B: 30 } }
    ],
    'legs': [
      { id: 'back-squat', name: 'Squat', notes: '135x1WU 225x1 205x2', target: { A: 205, B: 185 } },
      { id: 'leg-press', name: 'Leg Press', notes: '1Pl 2Pl 3Pl 4Pl', unit: 'plates' },
      { id: 'hip-thrust', name: 'Hip Thrusters', notes: '3Plx3', unit: 'plates' },
      { id: 'hamstring-curl', name: 'Hamstring Curls', notes: '150x1 160x1', iso: true },
      { id: 'quad-extension', name: 'Quad Extensions', notes: '170x2', iso: true },
      { id: 'standing-calf-raise', name: 'Calves', notes: '45x3', iso: true, target: { A: 95, B: 65 } },
      { id: 'bodyweight-calves', name: 'Body Weight Calves', notes: '35x3', iso: true },
      { id: 'romanian-deadlift', name: 'Romanian deadlift', hidden: true, legacy: true, target: { A: 185, B: 165 } },
      { id: 'bulgarian-split-squat', name: 'Dumbbell Bulgarian split squat', db: true, perLeg: true, hidden: true, legacy: true, target: { A: 40, B: 30 } }
    ]
  };

  const clone = o => JSON.parse(JSON.stringify(o));
  const num = (v, d) => { const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v; return typeof n === 'number' && isFinite(n) ? n : d; };
  const round = (n, step) => Math.round(n / step) * step;
  const fmt = n => (Math.round(n * 100) / 100).toString();
  const stepFor = ex => (ex && ex.unit === 'plates') ? 1 : (ex && (ex.db || ex.iso || ex.perLeg)) ? 2.5 : 5;

  // ---- notes notation parser -------------------------------------------------------------------------------
  // "W xN": N = 1, 2 or 3 -> N sets of 10 reps at W. Any other N -> ONE set of N reps at W.
  // bare number -> one bodyweight set of that many reps. "+2" -> partial/assisted reps (note on the set, main reps counted).
  // "WU" -> warm-up (excluded). "Pl" -> plates per side. trailing "x" with no number -> one set, reps unknown (skipped in PR math).
  function parseNotes(text) {
    const out = [];
    for (const tokRaw of String(text || '').trim().split(/\s+/)) {
      if (!tokRaw) continue;
      const tok = tokRaw;
      const wu = /wu$/i.test(tok);
      const body = tok.replace(/wu$/i, '');
      let m;
      if ((m = body.match(/^(\d+(?:\.\d+)?)pl(?:x(\d+(?:\.\d+)?))?$/i))) {
        const w = parseFloat(m[1]);
        if (m[2] !== undefined) expandXN(out, w, parseFloat(m[2]), 'plates', '', wu, tok);
        else out.push(mk(w, 10, 'plates', '', wu, tok));
        continue;
      }
      if ((m = body.match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(?:\+(\d+(?:\.\d+)?))?$/i))) {
        expandXN(out, parseFloat(m[1]), parseFloat(m[2]), 'lb', m[3] ? '+' + m[3] : '', wu, tok);
        continue;
      }
      if ((m = body.match(/^(\d+(?:\.\d+)?)x$/i))) { out.push(Object.assign(mk(parseFloat(m[1]), null, 'lb', '', wu, tok), { unknownReps: true })); continue; }
      if ((m = body.match(/^(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/))) { out.push(Object.assign(mk(parseFloat(m[1]), null, 'lb', '+' + m[2], wu, tok), { unknownReps: true })); continue; }
      if ((m = body.match(/^(\d+(?:\.\d+)?)$/))) { out.push(mk(null, parseFloat(m[1]), 'bw', '', wu, tok)); continue; }
      out.push({ token: tok, unparsed: true });
    }
    return out;
  }
  function mk(w, r, unit, partial, wu, tok) { return { w, r, unit, partial: partial || '', warmup: !!wu, unknownReps: false, token: tok }; }
  function expandXN(out, w, n, unit, partial, wu, tok) {
    if (n === 1 || n === 2 || n === 3) { for (let i = 0; i < n; i++) out.push(mk(w, 10, unit, partial, wu, tok)); }
    else out.push(mk(w, n, unit, partial, wu, tok));
  }
  // Working sets of a notes string: warm-ups and unparsed tokens dropped; unknown-reps sets kept but flagged.
  function notesWorkingSets(text) {
    return parseNotes(text).filter(s => !s.unparsed && !s.warmup).map(s => ({ w: s.w === null ? 0 : s.w, r: s.r, unit: s.unit, partial: s.partial, done: true, unknownReps: !!s.unknownReps, src: 'notes' }));
  }

  // ---- defaults / normalize --------------------------------------------------------------------------------
  function defaultDays() {
    const out = {};
    for (const d of DAY_IDS) out[d] = LIBRARY[d].map(e => Object.assign({ db: false, iso: false, perLeg: false, hidden: false, legacy: false, custom: false, unit: 'lb', notes: '' }, clone(e)));
    return out;
  }
  function defaults() {
    return { schema: SCHEMA, days: defaultDays(), sessions: [], settings: { metric: 'top', range: 'month' }, mod: 0 };
  }
  function normExercise(x) {
    const e = Object.assign({}, x);
    e.id = String(x.id); e.name = String(x.name || x.id);
    e.db = !!x.db; e.iso = !!x.iso; e.perLeg = !!x.perLeg; e.hidden = !!x.hidden; e.custom = !!x.custom;
    e.unit = ['lb', 'plates', 'bw'].includes(x.unit) ? x.unit : 'lb';
    e.notes = typeof x.notes === 'string' ? x.notes : '';
    return e;
  }
  const blankable = v => (v === '' || v === null || v === undefined) ? '' : Math.max(0, num(v, 0));
  function normSet(s) {
    if (!s || typeof s !== 'object') return null;
    const o = Object.assign({}, s);
    o.w = blankable(s.w);
    o.r = (s.r === '' || s.r === null || s.r === undefined) ? '' : Math.max(0, num(s.r, 0));
    o.done = !!s.done;
    return o;
  }
  // Lossless: keeps unknown/old fields (old `program`, `baselines`, session `schedule`), fills missing ones.
  // v1.x sessions carry schedule 'A'/'B' and exercise ids that are unchanged here, so old logs land on the matching exercise.
  function normalize(raw) {
    const base = defaults();
    if (!raw || typeof raw !== 'object') return base;
    const st = Object.assign({}, raw);
    st.schema = SCHEMA;
    const days = {};
    for (const d of DAY_IDS) {
      const def = base.days[d];
      const rawList = raw.days && Array.isArray(raw.days[d]) ? raw.days[d].filter(x => x && x.id) : null;
      if (!rawList) { days[d] = def; continue; }
      const list = rawList.map(normExercise), have = {};
      list.forEach(x => { have[x.id] = 1; });
      for (const x of def) if (!have[x.id]) list.push(clone(x));
      days[d] = list;
    }
    st.days = days;
    st.sessions = (Array.isArray(raw.sessions) ? raw.sessions : []).filter(s => s && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '')).map(s => {
      const entries = {};
      if (s.entries && typeof s.entries === 'object') for (const id of Object.keys(s.entries)) {
        entries[id] = Array.isArray(s.entries[id]) ? s.entries[id].map(normSet).filter(Boolean) : [];
      }
      return Object.assign({}, s, { id: String(s.id || 's' + s.date + (s.schedule || '') + (s.day || '')), ts: num(s.ts, 0), entries, note: s.note ? String(s.note) : '' });
    });
    st.settings = Object.assign({}, base.settings, raw.settings && typeof raw.settings === 'object' ? raw.settings : {});
    if (!['top', 'e1rm', 'volume'].includes(st.settings.metric)) st.settings.metric = 'top';
    if (!['month', '3m', 'all'].includes(st.settings.range)) st.settings.range = 'month';
    st.mod = num(raw.mod, 0);
    return st;
  }

  // ---- dates -----------------------------------------------------------------------------------------------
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

  // ---- exercises -------------------------------------------------------------------------------------------
  function findExercise(state, exId) {
    for (const d of DAY_IDS) { const e = (state.days[d] || []).find(x => x.id === exId); if (e) return Object.assign({ day: d }, e); }
    return null;
  }
  function slug(name) { return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'exercise'; }
  function addCustomExercise(state, dayId, name, opts) {
    name = String(name || '').trim(); if (!name || !state.days[dayId]) return null;
    let id = 'custom-' + slug(name), n = 2;
    while (findExercise(state, id)) id = 'custom-' + slug(name) + '-' + (n++);
    const e = { id, name, db: !!(opts && opts.db), iso: !!(opts && opts.iso), perLeg: !!(opts && opts.perLeg), hidden: false, custom: true, unit: (opts && opts.unit) || 'lb', notes: '' };
    state.days[dayId].push(e);
    return e;
  }
  function setHidden(state, exId, hidden) {
    let found = false;
    for (const d of DAY_IDS) for (const x of state.days[d]) if (x.id === exId) { x.hidden = !!hidden; found = true; }
    return found;
  }

  // ---- sets ------------------------------------------------------------------------------------------------
  const isNum = v => typeof v === 'number' && isFinite(v);
  // A working set: ticked, has reps > 0 (unknown-reps note sets are excluded), weight >= 0.
  const doneSets = (entry) => (entry || []).filter(s => s.done && !s.unknownReps && isNum(s.r) && s.r > 0);
  const epley = (w, r) => r <= 0 ? 0 : r === 1 ? w : w * (1 + r / 30);
  const sortedSessions = (state) => state.sessions.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.ts - b.ts);
  const newId = (now) => 's' + (now || Date.now()).toString(36) + Math.random().toString(36).slice(2, 6);

  // Real logged workouts for an exercise in a schedule (schedule null = both), one entry per calendar date.
  function realLogs(state, exId, schedule) {
    const byDate = {};
    for (const s of sortedSessions(state)) {
      if (schedule && s.schedule !== schedule) continue;
      const arr = s.entries[exId]; if (!arr || !arr.length) continue;
      const g = byDate[s.date] || (byDate[s.date] = { date: s.date, ts: s.ts, schedule: s.schedule || null, notes: false, sets: [], all: [] });
      for (const st of arr) g.all.push(st);
    }
    return Object.keys(byDate).sort().map(d => { const g = byDate[d]; g.sets = doneSets(g.all); return g; });
  }
  function notesLog(state, exId) {
    const ex = findExercise(state, exId);
    if (!ex || !ex.notes) return null;
    const sets = notesWorkingSets(ex.notes);
    if (!sets.length) return null;
    return { date: NOTES_DATE, ts: 0, schedule: null, notes: true, sets: doneSets(sets), all: sets };
  }
  // Logs that count for a schedule's PR: real logs of that schedule + the shared "From notes" baseline.
  function logsFor(state, exId, schedule) {
    const l = realLogs(state, exId, schedule), n = notesLog(state, exId);
    const all = n ? l.concat([n]) : l;
    return all.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.notes ? -1 : 1));
  }

  function groupSets(sets) {
    const map = {};
    for (const s of doneSets(sets)) {
      const k = s.w + '|' + s.r + '|' + (s.unit || '') + '|' + (s.partial || '');
      if (!map[k]) map[k] = { n: 0, r: s.r, w: s.w, unit: s.unit, partial: s.partial || '' };
      map[k].n++;
    }
    return Object.keys(map).map(k => map[k]).sort((a, b) => b.w - a.w || b.r - a.r || b.n - a.n);
  }
  function unitLabel(ex, setUnit, g_w) {
    const u = setUnit || (ex && ex.unit) || 'lb';
    if (u === 'plates') return '\u00a0plate' + (g_w === 1 ? '' : 's');
    if (u === 'bw') return '';
    return '\u00a0lb' + (ex && ex.db ? '\u00a0DBs' : '');
  }
  function groupLabel(g, ex) {
    const u = g.unit || (ex && ex.unit) || 'lb';
    const load = u === 'bw' ? ' BW' : ' @\u00a0' + fmt(g.w) + unitLabel(ex, u, g.w);
    return g.n + '\u00a0x\u00a0' + fmt(g.r) + (ex && ex.perLeg ? ' per leg' : '') + load + (g.partial ? ' ' + g.partial : '');
  }
  const sessionLine = (groups, ex) => (groups || []).map(g => groupLabel(g, ex)).join(' & ');

  function scoreOf(sets) {
    const d = doneSets(sets); if (!d.length) return null;
    return { top: Math.max.apply(null, d.map(s => s.w)), maxReps: Math.max.apply(null, d.map(s => s.r)), volume: d.reduce((a, s) => a + s.w * s.r, 0), groups: groupSets(d) };
  }
  // Best session: heaviest top set (for bodyweight: most reps), then highest volume, then most recent.
  function betterSession(a, b) {
    if (!b) return true;
    if (a.top !== b.top) return a.top > b.top;
    if (a.top === 0 && a.maxReps !== b.maxReps) return a.maxReps > b.maxReps;
    if (a.volume !== b.volume) return a.volume > b.volume;
    return a.date > b.date;
  }
  // PR for a schedule (null = overall). Includes the "From notes" baseline. null when nothing counts ("No PR yet").
  function prSession(state, exId, schedule, excludeDate) {
    const ex = findExercise(state, exId);
    let best = null;
    for (const g of logsFor(state, exId, schedule)) {
      if (excludeDate && g.date === excludeDate && !g.notes) continue;
      const m = scoreOf(g.sets); if (!m) continue;
      const cand = { top: m.top, maxReps: m.maxReps, volume: m.volume, groups: m.groups, date: g.date, notes: !!g.notes };
      if (betterSession(cand, best)) best = cand;
    }
    if (!best) return null;
    best.line = sessionLine(best.groups, ex);
    return best;
  }
  function isNewPR(state, exId, schedule, date) {
    const g = realLogs(state, exId, schedule).find(x => x.date === date); if (!g) return false;
    const now = scoreOf(g.sets); if (!now) return false;
    let prev = null;
    for (const x of logsFor(state, exId, schedule)) {
      if (!x.notes && x.date === date) continue;
      const m = scoreOf(x.sets); if (!m) continue;
      const c = { top: m.top, maxReps: m.maxReps, volume: m.volume, date: x.date };
      if (betterSession(c, prev)) prev = c;
    }
    if (!prev) return true;
    if (now.top !== prev.top) return now.top > prev.top;
    if (now.top === 0 && now.maxReps !== prev.maxReps) return now.maxReps > prev.maxReps;
    return now.volume > prev.volume;
  }
  function bestE1rm(state, exId, schedule) {
    let best = 0;
    for (const g of logsFor(state, exId, schedule)) for (const s of g.sets) if (!s.unknownReps) best = Math.max(best, epley(s.w, s.r));
    return best;
  }

  // ---- logging rows ----------------------------------------------------------------------------------------
  const sessionsOn = (state, date, schedule) => sortedSessions(state).filter(s => s.date === date && (!schedule || s.schedule === schedule));
  function ensureSession(state, schedule, date, dayId, now) {
    let s = sessionsOn(state, date, schedule)[0];
    if (!s) { s = { id: newId(now), date, ts: now || Date.now(), schedule, day: dayId || '', entries: {}, note: '' }; state.sessions.push(s); }
    return s;
  }
  function holderSession(state, schedule, exId, date) {
    return sessionsOn(state, date, schedule).find(s => s.entries[exId] && s.entries[exId].length) || null;
  }
  function lastRealLogged(state, schedule, exId, date) {
    const l = realLogs(state, exId, schedule).filter(g => g.date < date && g.sets.length);
    return l.length ? l[l.length - 1] : null;
  }
  const pad3 = rows => { const r = rows.slice(); while (r.length < DEFAULT_ROWS) r.push(r.length ? Object.assign({}, r[r.length - 1], { done: false }) : { w: '', r: '', done: false }); return r; };
  // Rows to show for (schedule, exercise, date):
  //  stored rows for that date+schedule -> else last real logged session in that schedule -> else the notes baseline -> else blank.
  //  Always at least 3 rows (padded by repeating the last row).
  function viewRows(state, schedule, exId, date) {
    const holder = holderSession(state, schedule, exId, date);
    if (holder) return { rows: holder.entries[exId], source: 'stored' };
    const last = lastRealLogged(state, schedule, exId, date);
    if (last) return { rows: pad3(last.sets.map(s => ({ w: s.w, r: s.r, done: false }))), source: 'last', lastDate: last.date };
    const n = notesLog(state, exId);
    if (n) {
      const rows = n.all.filter(s => !s.unknownReps).map(s => ({ w: s.unit === 'bw' ? 0 : s.w, r: s.r, done: false }));
      if (rows.length) return { rows: pad3(rows), source: 'notes' };
    }
    const ex = findExercise(state, exId);
    const hint = ex && ex.target && ex.target[schedule];
    return { rows: pad3([]).map(() => ({ w: hint !== undefined ? hint : '', r: '', done: false })), source: hint !== undefined ? 'hint' : 'blank' };
  }
  function mutRows(state, schedule, exId, date, dayId) {
    const holder = holderSession(state, schedule, exId, date);
    if (holder) return holder.entries[exId];
    const v = viewRows(state, schedule, exId, date);
    const s = ensureSession(state, schedule, date, dayId);
    s.entries[exId] = v.rows.map(r => ({ w: r.w, r: r.r, done: !!r.done }));
    return s.entries[exId];
  }

  // ---- progress --------------------------------------------------------------------------------------------
  function sessionMetrics(sets) {
    const d = doneSets(sets); if (!d.length) return null;
    return { top: Math.max.apply(null, d.map(s => s.w)), e1rm: Math.max.apply(null, d.map(s => epley(s.w, s.r))), volume: d.reduce((a, s) => a + s.w * s.r, 0), sets: d.length };
  }
  // series for schedule (null = both). includeNotes adds the "From notes" baseline point.
  function series(state, schedule, exId, metric, range, now, includeNotes) {
    const start = rangeStart(range, now), pts = [];
    const logs = includeNotes ? logsFor(state, exId, schedule) : realLogs(state, exId, schedule);
    for (const g of logs) {
      if (start && g.date < start) continue;
      const m = sessionMetrics(g.sets); if (!m) continue;
      pts.push({ date: g.date, notes: !!g.notes, value: Math.round(m[metric] * 10) / 10, top: m.top, e1rm: Math.round(m.e1rm * 10) / 10, volume: m.volume, sets: m.sets });
    }
    return pts;
  }
  function trend(pts) {
    if (pts.length < 2) return { dir: 'none', delta: 0 };
    const delta = Math.round((pts[pts.length - 1].value - pts[0].value) * 10) / 10;
    return { dir: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat', delta };
  }

  // ---- export / import -------------------------------------------------------------------------------------
  function exportData(state, appVersion, now) { return JSON.stringify(Object.assign({}, state, { appVersion, exportedAt: new Date(now || Date.now()).toISOString() }), null, 1); }
  function parseImport(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return { error: 'That file is not valid JSON.' }; }
    if (!o || typeof o !== 'object' || (!Array.isArray(o.sessions) && !o.program && !o.days)) return { error: 'That does not look like a gym app export.' };
    return { state: normalize(o) };
  }

  const api = { STORAGE_KEY, SCHEMA, NOTES_DATE, DEFAULT_ROWS, SCHEDULES, SCHEDULE_KEYS, DAYS, DAY_IDS, LIBRARY, dayName, schedName, schedAim,
    parseNotes, notesWorkingSets, defaults, defaultDays, normalize, today, addDays, rangeStart, parseDate,
    findExercise, addCustomExercise, setHidden, stepFor, doneSets, epley, sortedSessions, realLogs, notesLog, logsFor, groupSets, sessionLine, scoreOf, betterSession,
    prSession, isNewPR, bestE1rm, ensureSession, holderSession, lastRealLogged, viewRows, mutRows, sessionMetrics, series, trend, exportData, parseImport, round, fmt, num };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GymLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
