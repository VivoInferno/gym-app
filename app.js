/* Gym tracker UI. Static, client-only. State lives in localStorage under a fixed key (logic.js: STORAGE_KEY). */
(function () {
  'use strict';
  const APP_VERSION = 'v1.1';
  const L = window.GymLogic;
  const $view = document.getElementById('view'), $title = document.getElementById('title'), $back = document.getElementById('back'), $toast = document.getElementById('toast');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const COLORS = { A: '#ff9f43', B: '#4cc9f0' };
  const METRICS = { top: 'Top weight', e1rm: 'Est. 1RM', volume: 'Volume' };
  const RANGES = { month: 'This month', '3m': '3 months', all: 'All time' };
  let S, workDate = L.today(), toastTimer;

  // ---- storage -------------------------------------------------------------------------------------
  function load() {
    let raw = null, txt = null;
    try { txt = localStorage.getItem(L.STORAGE_KEY); raw = txt ? JSON.parse(txt) : null; } catch (e) {
      try { localStorage.setItem('gym-app-corrupt-backup', txt || ''); } catch (e2) { /* ignore */ }
    }
    S = L.normalize(raw);
    const t = L.today(); // drop old empty drafts (prefilled but nothing ticked)
    S.sessions = S.sessions.filter(s => s.date >= t || Object.keys(s.entries).some(id => L.doneSets(s.entries[id]).length));
  }
  function save() {
    S.mod = Date.now();
    try { localStorage.setItem(L.STORAGE_KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: storage is full or blocked'); }
  }
  function toast(msg) { $toast.textContent = msg; $toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600); }

  // ---- helpers -------------------------------------------------------------------------------------
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = L.fmt;
  const niceDate = d => { const [y, m, dd] = d.split('-').map(Number); return MONTHS[m - 1] + ' ' + dd; };
  const schedName = s => S.program[s].name;
  const dayExercises = (s, d) => S.program[s].days[d];
  const prText = p => p ? fmt(p.weight) + ' × ' + p.reps : '—';
  const prWhere = p => !p ? '' : p.source === 'baseline' ? 'starting baseline' : niceDate(p.date) + ' · ' + p.schedule;
  const metricUnit = m => m === 'e1rm' || m === 'top' ? ' lb' : ' lb·reps';

  // current entry sets for display (not persisted until he interacts)
  function viewSets(sched, day, exId) {
    const sess = L.findSession(S, sched, day, workDate);
    if (sess && sess.entries[exId] && sess.entries[exId].length) return sess.entries[exId];
    return L.prefillSets(S, sched, exId, sess && sess.id);
  }
  function mutSets(sched, day, exId) {
    const sess = L.ensureSession(S, sched, day, workDate);
    return L.ensureEntry(S, sess, exId);
  }
  function sessionDoneCount(sched, day, exId) {
    const sess = L.findSession(S, sched, day, workDate);
    return sess ? L.doneSets(sess.entries[exId]).length : 0;
  }

  // ---- routing -------------------------------------------------------------------------------------
  function route() {
    const p = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
    return p;
  }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }

  function render(keepScroll) {
    const p = route(), y = window.scrollY;
    let v;
    if (!p.length) { workDate = workDate || L.today(); v = viewHome(); }
    else if (p[0] === 's') v = viewSchedule(p[1]);
    else if (p[0] === 'd') v = viewDay(p[1], p[2]);
    else if (p[0] === 'e') v = viewExercise(p[1], p[2], p[3]);
    else if (p[0] === 'done') v = viewSummary(p[1], p[2]);
    else if (p[0] === 'progress') v = viewProgress();
    else if (p[0] === 'p') v = viewChart(p[1], p[2] || 'both');
    else if (p[0] === 'history') v = viewHistory();
    else if (p[0] === 'settings') v = viewSettings();
    else v = viewHome();
    $title.textContent = v.title; $view.innerHTML = v.html;
    $back.hidden = !v.back; $back.setAttribute('href', v.back || '#/');
    document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === v.tab));
    document.body.dataset.view = p[0] || 'home';
    if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  }

  // ---- views ---------------------------------------------------------------------------------------
  function lastSessionLine(sched, day) {
    const l = L.sortedSessions(S).filter(s => s.schedule === sched && (!day || s.day === day) && Object.keys(s.entries).some(id => L.doneSets(s.entries[id]).length));
    return l.length ? 'Last: ' + niceDate(l[l.length - 1].date) : 'Not done yet';
  }
  function viewHome() {
    const t = L.today(), month = t.slice(0, 7);
    const n = new Set(S.sessions.filter(s => s.date.startsWith(month) && Object.keys(s.entries).some(id => L.doneSets(s.entries[id]).length)).map(s => s.id)).size;
    const tiles = L.SCHEDULE_KEYS.map(s => `<a class="tile big sch-${s}" href="#/s/${s}" data-a="sched" data-sched="${s}">
        <span class="letter">${s}</span><span class="tt">${esc(schedName(s))}</span><span class="sub">${S.program[s].sets} sets × ${S.program[s].reps} reps</span><span class="sub dim">${lastSessionLine(s)}</span></a>`).join('');
    return { title: 'Gym', tab: 'train', html: `<p class="lead">What are we training today?</p><div class="tiles">${tiles}</div>
      <div class="card"><div class="row"><span>Workouts this month</span><b id="monthCount">${n}</b></div></div>
      <p class="ver">Gym app <span class="version" id="version">${APP_VERSION}</span></p>` };
  }
  function viewSchedule(s) {
    if (!S.program[s]) return viewHome();
    const tiles = Object.keys(S.program[s].days).map(d => {
      const ex = S.program[s].days[d];
      return `<a class="tile day" href="#/d/${s}/${d}" data-a="day"><span class="tt">${d}</span><span class="sub">${ex.length} exercises</span><span class="sub dim">${lastSessionLine(s, d)}</span></a>`;
    }).join('');
    return { title: 'Schedule ' + s + ' · ' + schedName(s), back: '#/', tab: 'train', html: `<p class="lead">Pick the day.</p><div class="tiles one">${tiles}</div>` };
  }
  function viewDay(s, d) {
    if (!S.program[s] || !S.program[s].days[d]) return viewHome();
    const rows = dayExercises(s, d).map(e => {
      const done = sessionDoneCount(s, d, e.id), pr = L.prSession(S, e.id, s);
      const st = done >= e.sets ? '<span class="pill ok">✓ ' + done + '/' + e.sets + '</span>' : done ? '<span class="pill">' + done + '/' + e.sets + '</span>' : '';
      return `<a class="ex" href="#/e/${s}/${d}/${e.id}" data-ex="${e.id}"><div><div class="exn">${esc(e.name)}</div>
        <div class="sub prline">${esc(pr ? pr.line : '')}</div></div>${st}<span class="chev">›</span></a>`;
    }).join('');
    return { title: d + ' · ' + schedName(s), back: '#/s/' + s, tab: 'train', html: `
      <div class="datebar"><label>Date <input type="date" id="workDate" value="${workDate}" max="${L.today()}"></label></div>
      <div class="list">${rows}</div>
      <a class="btn primary" href="#/done/${s}/${d}" data-a="finish">Finish workout</a>` };
  }

  function setRow(i, st, e) {
    return `<div class="set${st.done ? ' done' : ''}" data-i="${i}">
      <div class="sh"><span class="sn">Set ${i + 1}</span><button class="check" data-a="done" aria-label="Set ${i + 1} done" aria-pressed="${st.done}">${st.done ? '✓ Done' : 'Mark done'}</button></div>
      <div class="steps">
        <div class="step"><label>Weight (lb${e.db ? ', each' : ''})</label><div class="sc"><button data-a="w-" aria-label="less weight">−</button><input class="inp w" inputmode="decimal" autocomplete="off" value="${fmt(st.w)}"><button data-a="w+" aria-label="more weight">+</button></div></div>
        <div class="step"><label>Reps${e.perLeg ? ' (per leg)' : ''}</label><div class="sc"><button data-a="r-" aria-label="fewer reps">−</button><input class="inp r" inputmode="numeric" autocomplete="off" value="${st.r}"><button data-a="r+" aria-label="more reps">+</button></div></div>
      </div></div>`;
  }
  function viewExercise(s, d, exId) {
    const e = S.program[s] && S.program[s].days[d] && S.program[s].days[d].find(x => x.id === exId);
    if (!e) return viewHome();
    const sess = L.findSession(S, s, d, workDate), exclude = sess && sess.id;
    const prS = L.prSession(S, e.id, s), prAll = L.prSession(S, e.id, null);
    const sets = viewSets(s, d, e.id);
    const newPR = L.isNewSessionPR(S, e.id, s, sess && sess.entries[e.id], exclude);
    const sg = L.suggest(S, s, e.id, exclude), sgNext = L.suggest(S, s, e.id);
    const showNext = sess && L.doneSets(sess.entries[e.id]).length && sgNext;
    const other = s === 'A' ? 'B' : 'A', prOther = L.prSession(S, e.id, other);
    const prWhereLine = pr => !pr ? '' : pr.seeded ? 'starting program' : niceDate(pr.date) + ' · ' + pr.schedule;
    const showOverall = prAll && (!prS || prAll.line !== prS.line || (prAll.schedule && prAll.schedule !== s && !prAll.seeded));
    return { title: e.name, back: `#/d/${s}/${d}`, tab: 'train', html: `
      <div class="chips"><span class="chip">${s} · ${esc(schedName(s))}</span><span class="chip">${d}</span><span class="chip">${niceDate(workDate)}</span></div>
      <div class="card pr hero"><div class="k">PR · ${s} ${esc(schedName(s))}</div><div class="big" id="prLine">${esc(prS ? prS.line : '—')}</div><div class="sub" id="prWhere">${prS ? prWhereLine(prS) : ''}</div></div>
      ${showOverall ? `<div class="sub pad" id="prAll">Overall: ${esc(prAll.line)}${prAll.seeded ? '' : ' · ' + prWhereLine(prAll)}</div>` : '<div id="prAll" hidden></div>'}
      <div class="card target"><div class="k">Target today</div><div class="big" id="target">${e.sets} sets × ${L.repsLabel(e)} reps @ ${L.loadLabel(e)}</div>${e.perLeg ? '<div class="sub">reps are per leg</div>' : ''}</div>
      <div class="sub pad">Best est. 1RM ${(() => { const p = L.prFor(S, e.id, s); return p ? fmt(Math.round(p.bestE1rm.e1rm)) : '—'; })()} lb${prOther && prOther.line !== (prS && prS.line) ? ' · ' + other + ': ' + esc(prOther.line) : ''}</div>
      ${newPR ? '<div class="banner pr" id="newpr">🏆 New PR today</div>' : ''}
      <div class="banner sg ${sg.type}" id="suggest"><b>Suggested today: ${fmt(sg.weight)} lb${e.db ? ' each' : ''}</b><div class="sub">${esc(sg.text)}</div></div>
      ${showNext ? `<div class="banner nx" id="nexttime"><b>Next time: ${fmt(sgNext.weight)} lb${e.db ? ' each' : ''}</b><div class="sub">${esc(sgNext.text)}</div></div>` : ''}
      <h3>Today's sets</h3>
      <div id="sets">${sets.map((x, i) => setRow(i, x, e)).join('')}</div>
      <div class="btns"><button class="btn primary" data-a="all">Log all sets as shown</button>
        <button class="btn" data-a="addset">+ Add set</button><button class="btn ghost" data-a="rmset">− Remove last set</button></div>
      <div class="btns two"><a class="btn" href="#/p/${e.id}/${s}">📈 Progress graph</a><button class="btn" data-a="edit">✎ Edit targets</button></div>
      <div id="editor"></div>` };
  }
  function editorHtml(s, e) {
    const b = S.baselines[L.bkey(s, e.id)] || { w: e.weight, r: e.reps };
    return `<div class="card editor" id="editcard"><h3>Edit ${s} ${esc(schedName(s))} target</h3>
      <div class="grid">
        <label>Weight (lb)<input id="ed-w" inputmode="decimal" value="${fmt(e.weight)}"></label>
        <label>Sets<input id="ed-s" inputmode="numeric" value="${e.sets}"></label>
        <label>Reps<input id="ed-r" inputmode="numeric" value="${e.reps}"></label>
        <label>Add when hit (lb)<input id="ed-i" inputmode="decimal" value="${fmt(e.inc)}"></label>
        <label>PR baseline weight<input id="ed-bw" inputmode="decimal" value="${fmt(b.w)}"></label>
        <label>PR baseline reps<input id="ed-br" inputmode="numeric" value="${b.r}"></label>
      </div>
      <div class="btns two"><button class="btn primary" data-a="saveedit">Save</button><button class="btn" data-a="canceledit">Cancel</button></div></div>`;
  }
  function viewSummary(s, d) {
    if (!S.program[s] || !S.program[s].days[d]) return viewHome();
    const sess = L.findSession(S, s, d, workDate);
    const rows = dayExercises(s, d).map(e => {
      const ds = sess ? L.doneSets(sess.entries[e.id]) : [];
      if (!ds.length) return `<div class="card sumrow skip"><b>${esc(e.name)}</b><div class="sub">not logged</div></div>`;
      const pr = L.prFor(S, e.id, null, sess.id), isPR = ds.some(x => !pr || x.w > pr.best.weight || (x.w === pr.best.weight && x.r > pr.best.reps));
      const nx = L.suggest(S, s, e.id);
      return `<div class="card sumrow"><b>${esc(e.name)}</b>${isPR ? ' <span class="pill pr">🏆 PR</span>' : ''}<div class="sub">${ds.map(x => fmt(x.w) + '×' + x.r).join(' · ')}</div><div class="sub dim">Next time: ${fmt(nx.weight)} lb</div></div>`;
    }).join('');
    const total = sess ? Object.keys(sess.entries).reduce((a, id) => a + L.doneSets(sess.entries[id]).length, 0) : 0;
    return { title: 'Workout saved', back: `#/d/${s}/${d}`, tab: 'train', html: `<div class="card"><div class="big" id="sumTotal">${total} sets logged</div><div class="sub">${s} ${esc(schedName(s))} · ${d} · ${niceDate(workDate)}. Everything is saved on this device.</div></div>${rows}
      <a class="btn primary" href="#/">Done</a><a class="btn" href="#/progress">See progress</a>` };
  }

  // ---- charts --------------------------------------------------------------------------------------
  function sparkline(pts, color) {
    if (pts.length < 2) return '<svg class="spark" viewBox="0 0 80 28"></svg>';
    const vs = pts.map(p => p.value), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs), span = hi - lo || 1;
    const d = pts.map((p, i) => (i / (pts.length - 1) * 76 + 2).toFixed(1) + ',' + (24 - (p.value - lo) / span * 20).toFixed(1)).join(' ');
    return `<svg class="spark" viewBox="0 0 80 28"><polyline points="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function chartSvg(lines, metric) {
    const W = 340, H = 210, pl = 44, pr = 12, pt = 14, pb = 28, all = [].concat.apply([], lines.map(l => l.pts));
    if (!all.length) return '<div class="empty" id="chartEmpty">No sessions logged in this range yet.</div>';
    const times = all.map(p => L.parseDate(p.date).getTime()), t0 = Math.min.apply(null, times), t1 = Math.max.apply(null, times);
    const vs = all.map(p => p.value); let lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if (hi === lo) { lo -= 5; hi += 5; } const padv = (hi - lo) * 0.12; lo = Math.max(0, lo - padv); hi += padv;
    const X = t => t1 === t0 ? (pl + (W - pl - pr) / 2) : pl + (t - t0) / (t1 - t0) * (W - pl - pr);
    const Y = v => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
    let g = '';
    for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3, y = Y(v); g += `<line x1="${pl}" x2="${W - pr}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="grid"/><text x="${pl - 6}" y="${(y + 4).toFixed(1)}" class="ax" text-anchor="end">${fmt(Math.round(v))}</text>`; }
    const dMin = all.reduce((a, p) => p.date < a ? p.date : a, all[0].date), dMax = all.reduce((a, p) => p.date > a ? p.date : a, all[0].date);
    g += `<text x="${pl}" y="${H - 8}" class="ax">${niceDate(dMin)}</text>` + (dMax !== dMin ? `<text x="${W - pr}" y="${H - 8}" class="ax" text-anchor="end">${niceDate(dMax)}</text>` : '');
    for (const l of lines) {
      if (!l.pts.length) continue;
      const pts = l.pts.map(p => [X(L.parseDate(p.date).getTime()), Y(p.value), p]);
      g += `<polyline class="line" data-line="${l.key}" points="${pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ')}" fill="none" stroke="${l.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      g += pts.map(q => `<circle class="dot" data-line="${l.key}" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="4" fill="${l.color}"/>`).join('');
      const last = pts[pts.length - 1];
      g += `<text x="${Math.min(last[0], W - pr - 4).toFixed(1)}" y="${(last[1] - 9).toFixed(1)}" class="lastv" text-anchor="end" fill="${l.color}">${fmt(last[2].value)}</text>`;
    }
    return `<svg id="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${METRICS[metric]} over time">${g}</svg>`;
  }
  const chipRow = (map, cur, act) => '<div class="seg">' + Object.keys(map).map(k => `<button class="${k === cur ? 'on' : ''}" data-a="${act}" data-v="${k}">${map[k]}</button>`).join('') + '</div>';

  function viewProgress() {
    const { metric, range } = S.settings;
    let html = chipRow(METRICS, metric, 'metric') + chipRow(RANGES, range, 'range') + '<p class="sub pad">Overload check: first vs latest session in the range. ▲ means it went up.</p>';
    for (const s of L.SCHEDULE_KEYS) {
      html += `<h3>${s} · ${esc(schedName(s))}</h3><div class="list">`;
      for (const d of Object.keys(S.program[s].days)) for (const e of S.program[s].days[d]) {
        const pts = L.series(S, s, e.id, metric, range), tr = L.trend(pts);
        const tag = tr.dir === 'none' ? (pts.length ? '1 session' : 'no data') : tr.dir === 'up' ? '▲ +' + fmt(tr.delta) : tr.dir === 'down' ? '▼ ' + fmt(tr.delta) : '= flat';
        html += `<a class="ex prow" href="#/p/${e.id}/${s}" data-ex="${e.id}" data-s="${s}"><div><div class="exn">${esc(e.name)}</div><div class="sub">${d} · ${pts.length ? fmt(pts[pts.length - 1].value) + metricUnit(metric) : '—'}</div></div>${sparkline(pts, COLORS[s])}<span class="trend ${tr.dir}">${tag}</span></a>`;
      }
      html += '</div>';
    }
    return { title: 'Progress', tab: 'progress', html };
  }
  function viewChart(exId, which) {
    let ex = null; for (const s of L.SCHEDULE_KEYS) ex = ex || L.findExercise(S, s, exId);
    if (!ex) return viewProgress();
    const { metric, range } = S.settings;
    const keys = which === 'both' ? L.SCHEDULE_KEYS : [which];
    const lines = keys.map(k => ({ key: k, color: COLORS[k], pts: L.series(S, k, exId, metric, range) }));
    const legend = lines.map(l => `<span class="lg"><i style="background:${l.color}"></i>${l.key} ${esc(schedName(l.key))}</span>`).join('');
    const tbl = [].concat.apply([], lines.map(l => l.pts)).sort((a, b) => a.date < b.date ? 1 : -1).map(p => `<tr><td>${niceDate(p.date)}</td><td>${p.schedule}</td><td>${fmt(p.top)}</td><td>${fmt(Math.round(p.e1rm))}</td><td>${fmt(p.volume)}</td></tr>`).join('');
    const prAll = L.prFor(S, exId, null), tr = lines.map(l => ({ k: l.key, t: L.trend(l.pts) }));
    const trTxt = tr.filter(x => x.t.dir !== 'none').map(x => x.k + ': ' + (x.t.delta > 0 ? '+' : '') + fmt(x.t.delta) + ' ' + metricUnit(metric).trim()).join(' · ');
    return { title: ex.name, back: '#/progress', tab: 'progress', html: `
      ${chipRow({ A: 'A Strength', B: 'B Hypertrophy', both: 'Both' }, which, 'which')}${chipRow(METRICS, metric, 'metric')}${chipRow(RANGES, range, 'range')}
      <div class="card chartcard">${chartSvg(lines, metric)}<div class="legend">${legend}</div></div>
      <div class="sub pad" id="trendTxt">${trTxt ? 'Change in range → ' + trTxt : 'Log at least two sessions to see a trend.'}</div>
      <div class="sub pad" id="chartPR">PR: ${esc((L.prSession(S, exId, which === 'both' ? null : which) || {}).line || '—')} · est. 1RM ${prAll ? fmt(Math.round(prAll.bestE1rm.e1rm)) : '—'} lb</div>
      ${tbl ? `<table class="tbl" id="chartTable"><thead><tr><th>Date</th><th></th><th>Top</th><th>1RM</th><th>Volume</th></tr></thead><tbody>${tbl}</tbody></table>` : ''}` };
  }

  function viewHistory() {
    const sess = L.sortedSessions(S).filter(s => Object.keys(s.entries).some(id => L.doneSets(s.entries[id]).length)).reverse();
    const nameOf = (s, id) => { const e = L.findExercise(S, s, id); return e ? e.name : id; };
    const html = sess.length ? sess.map(s => `<div class="card hist" data-sid="${s.id}"><div class="row"><b>${niceDate(s.date)} · ${s.schedule} ${esc(schedName(s.schedule))} · ${esc(s.day)}</b><button class="mini" data-a="delsess" data-sid="${s.id}">Delete</button></div>
      ${Object.keys(s.entries).filter(id => L.doneSets(s.entries[id]).length).map(id => `<div class="sub"><b>${esc(nameOf(s.schedule, id))}</b> ${L.doneSets(s.entries[id]).map(x => fmt(x.w) + '×' + x.r).join(', ')}</div>`).join('')}</div>`).join('')
      : '<div class="empty">No workouts logged yet. Pick a schedule on the Train tab.</div>';
    return { title: 'History', tab: 'history', html };
  }

  function viewSettings() {
    return { title: 'Settings', tab: 'settings', html: `
      <div class="card"><div class="row"><span>App version</span><b class="version" id="settingsVersion">${APP_VERSION}</b></div><div class="row"><span>Units</span><b>lbs</b></div>
        <div class="sub pad">All data stays on this device. Nothing is sent anywhere.</div></div>
      <h3>Back up</h3>
      <div class="btns"><button class="btn" data-a="export" id="exportBtn">Export my data (JSON)</button>
      <label class="btn" for="importFile">Import data…</label><input type="file" id="importFile" accept="application/json,.json" hidden></div>
      <h3>Program</h3>
      <div class="btns"><button class="btn" data-a="resetprogram">Restore default targets (keeps your log)</button></div>
      <div class="sub pad">Tap any exercise and choose Edit targets to change its weight, sets, reps or step size.</div>
      <h3>Update</h3>
      <div class="btns"><button class="btn" data-a="update">Check for update</button></div>
      <div class="sub pad">If you don't see a new version, close and reopen the app from the Home Screen once.</div>
      <h3>Danger zone</h3>
      <div class="btns"><button class="btn danger" data-a="reset">Reset everything</button></div>
      <div class="sub pad">iPhone: open this page in Safari, tap Share, then Add to Home Screen.</div>` };
  }

  // ---- events --------------------------------------------------------------------------------------
  function rc() { const p = route(); return { s: p[1], d: p[2], ex: p[3] }; }
  $view.addEventListener('click', ev => {
    const b = ev.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, p = route();
    if (['done', 'w-', 'w+', 'r-', 'r+', 'all', 'addset', 'rmset'].includes(a) && p[0] === 'e') {
      const { s, d, ex } = rc(), e = S.program[s].days[d].find(x => x.id === ex);
      const sets = mutSets(s, d, ex);
      const row = b.closest('.set'), i = row ? +row.dataset.i : -1;
      if (a === 'done') { sets[i].done = !sets[i].done; syncRow(row, sets[i]); }
      else if (a === 'w-' || a === 'w+') { sets[i].w = Math.max(0, L.round(sets[i].w + (a === 'w+' ? 1 : -1) * e.inc, 0.5)); row.querySelector('.w').value = fmt(sets[i].w); }
      else if (a === 'r-' || a === 'r+') { sets[i].r = Math.max(0, sets[i].r + (a === 'r+' ? 1 : -1)); row.querySelector('.r').value = sets[i].r; }
      else if (a === 'all') { sets.forEach(x => { x.done = true; }); }
      else if (a === 'addset') { const lastS = sets[sets.length - 1] || { w: e.weight, r: e.reps }; sets.push({ w: lastS.w, r: lastS.r, done: false }); }
      else if (a === 'rmset') { if (sets.length > 1) sets.pop(); }
      save();
      if (a === 'done' || a === 'all' || a === 'addset' || a === 'rmset') render(true);
      return;
    }
    if (a === 'edit') { const { s, d, ex } = rc(); document.getElementById('editor').innerHTML = editorHtml(s, S.program[s].days[d].find(x => x.id === ex)); document.getElementById('editcard').scrollIntoView({ block: 'center' }); return; }
    if (a === 'canceledit') { document.getElementById('editor').innerHTML = ''; return; }
    if (a === 'saveedit') {
      const { s, d, ex } = rc(), e = S.program[s].days[d].find(x => x.id === ex), g = id => document.getElementById(id).value;
      e.weight = Math.max(0, L.num(g('ed-w'), e.weight)); e.sets = Math.max(1, Math.min(10, Math.round(L.num(g('ed-s'), e.sets)))); e.reps = Math.max(1, Math.min(50, Math.round(L.num(g('ed-r'), e.reps))));
      e.inc = Math.max(0.5, L.num(g('ed-i'), e.inc));
      S.baselines[L.bkey(s, ex)] = { w: Math.max(0, L.num(g('ed-bw'), 0)), r: Math.max(0, Math.round(L.num(g('ed-br'), 0))) };
      // an untouched (nothing ticked) draft for today follows the new target
      const sess = L.findSession(S, s, d, workDate); if (sess && sess.entries[ex] && !L.doneSets(sess.entries[ex]).length) delete sess.entries[ex];
      save(); toast('Target saved'); render(true); return;
    }
    if (a === 'metric' || a === 'range') { S.settings[a] = b.dataset.v; save(); render(true); return; }
    if (a === 'which') { const q = route(); go('#/p/' + q[1] + '/' + b.dataset.v); return; }
    if (a === 'delsess') { if (confirm('Delete this workout from your history?')) { S.sessions = S.sessions.filter(x => x.id !== b.dataset.sid); save(); render(true); } return; }
    if (a === 'export') { doExport(); return; }
    if (a === 'resetprogram') { if (confirm('Put every exercise back to the default weights, sets and reps? Your logged workouts and PRs stay.')) { const d = L.defaults(); S.program = d.program; save(); toast('Default targets restored'); } return; }
    if (a === 'reset') { if (confirm('Erase ALL logged workouts and targets on this device? Export first if you want a backup.')) { try { localStorage.setItem('gym-app-pre-reset-backup', JSON.stringify(S)); } catch (e) { /* ignore */ } S = L.defaults(); save(); toast('Reset done'); go('#/'); } return; }
    if (a === 'update') { checkUpdate(true); return; }
  });
  function syncRow(row, st) {
    row.classList.toggle('done', st.done);
    const c = row.querySelector('.check'); c.textContent = st.done ? '✓ Done' : 'Mark done'; c.setAttribute('aria-pressed', st.done);
  }
  $view.addEventListener('input', ev => {
    const t = ev.target;
    if (t.classList.contains('inp')) {
      const { s, d, ex } = rc(), row = t.closest('.set'), i = +row.dataset.i, sets = mutSets(s, d, ex);
      if (t.classList.contains('w')) sets[i].w = Math.max(0, L.num(t.value, 0)); else sets[i].r = Math.max(0, Math.round(L.num(t.value, 0)));
      save();
    }
  });
  $view.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'workDate') { if (/^\d{4}-\d{2}-\d{2}$/.test(t.value)) { workDate = t.value; render(true); } }
    if (t.id === 'importFile' && t.files[0]) { const f = t.files[0], r = new FileReader(); r.onload = () => doImport(String(r.result)); r.readAsText(f); t.value = ''; }
  });
  $view.addEventListener('focusin', ev => { if (ev.target.classList && ev.target.classList.contains('inp')) setTimeout(() => ev.target.select && ev.target.select(), 0); });
  document.querySelectorAll('#tabs a').forEach(a => a.addEventListener('click', () => { if (a.dataset.tab === 'train') workDate = L.today(); }));
  $view.addEventListener('click', ev => { const a = ev.target.closest('a[data-a="sched"]'); if (a) workDate = L.today(); });

  function doExport() {
    const txt = L.exportData(S, APP_VERSION), name = 'gym-app-export-' + L.today() + '.json';
    window.__lastExport = txt;
    const blob = new Blob([txt], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Exported ' + S.sessions.length + ' workouts');
  }
  function doImport(text) {
    const r = L.parseImport(text);
    if (r.error) { toast(r.error); return; }
    try { localStorage.setItem('gym-app-pre-import-backup', JSON.stringify(S)); } catch (e) { /* ignore */ }
    if (!confirm('Replace the data on this device with this file (' + r.state.sessions.length + ' workouts)? A safety copy of the current data is kept.')) return;
    S = r.state; save(); toast('Imported ' + S.sessions.length + ' workouts'); go('#/');
  }

  // ---- service worker + updates --------------------------------------------------------------------
  let swReg = null;
  function checkUpdate(manual) { if (swReg) swReg.update().then(() => manual && toast('Checked: ' + APP_VERSION)).catch(() => manual && toast('Offline: cannot check')); else if (manual) toast('Checked: ' + APP_VERSION); }
  function reloadForUpdate() {
    const last = +(sessionStorage.getItem('gym-reload-ts') || 0);
    if (Date.now() - last < 15000) return; // loop guard
    const f = document.activeElement;
    if (f && f.classList && f.classList.contains('inp')) { f.addEventListener('blur', () => reloadForUpdate(), { once: true }); return; }
    sessionStorage.setItem('gym-reload-ts', String(Date.now())); location.reload();
  }
  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    let hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController) { hadController = true; return; } reloadForUpdate(); });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
        swReg = reg; checkUpdate();
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
        window.addEventListener('pageshow', e => { if (e.persisted) checkUpdate(); });
      }).catch(() => {});
    });
  }

  // ---- boot ----------------------------------------------------------------------------------------
  load();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
  window.addEventListener('hashchange', () => render());
  window.addEventListener('storage', e => { if (e.key === L.STORAGE_KEY) { load(); render(true); } });
  window.__app = { version: APP_VERSION, get state() { return S; }, logic: L, save, render, go, reload: () => { load(); render(); },
    setWorkDate: d => { workDate = d; }, get workDate() { return workDate; }, reset: () => { S = L.defaults(); save(); render(); } };
  render(); initSW();
})();
