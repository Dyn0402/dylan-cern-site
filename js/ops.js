/* /ops/ — what our condor jobs on lxplus are doing.

   Data: ops/data/status.json and ops/data/history.json, written to EOS by the
   collector `lxops collect` (claude-skills/claude/lxplus/lxops), which runs from
   acrontab every 10 minutes. Nothing here talks to condor. The page re-reads
   the two files every 5 minutes while it is open.

   Colour follows the analysis, never its rank: the three analyses with most of
   our compute own the site's first three categorical slots, and everything
   else folds into one grey "Other". */

(() => {
  'use strict';
  const { css, fitCanvas, register, makeTip } = window.viz;
  const $ = id => document.getElementById(id);
  if (!$('ops-runs')) return;

  // Analyses fold into five fixed groups; each group owns one validated categorical slot (grey for Other).
  const GROUP = { ntof: 'ntof', lnl: 'lnl', bham: 'facility', ill: 'facility', nfs: 'facility',
    demokritos: 'facility', mx17: 'mx17' };
  const SLOTS = { ntof: '--det-a', lnl: '--det-b', facility: '--det-c', mx17: '--det-d' };
  const NAMES = { ntof: 'n_TOF X17 analysis', lnl: 'LNL X17 simulations',
    facility: 'Facility studies (Birmingham, ILL, NFS, Demokritos)', mx17: 'MX17 Geant4 simulations' };
  const ORDER = ['ntof', 'lnl', 'facility', 'mx17', 'other'];
  const group = a => GROUP[a] || 'other';
  const colour = a => css(SLOTS[group(a)] || '--muted');
  const gname = g => NAMES[g] || 'Other';

  const fmtInt = v => Math.round(v).toLocaleString('en-GB');
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const when = t => t ? new Date(t * 1000).toLocaleString('en-GB',
    { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
  const ago = t => {
    const m = (Date.now() / 1000 - t) / 60;
    if (m < 1) return 'just now';
    if (m < 90) return Math.round(m) + ' min ago';
    if (m < 48 * 60) return (m / 60).toFixed(1) + ' h ago';
    return Math.round(m / 1440) + ' days ago';
  };
  const dur = s => s >= 3600 ? (s / 3600).toFixed(1) + ' h' : Math.round(s / 60) + ' min';

  // ?days=7|30|90|0 picks the range on load (0 = all), so a link can open the long view
  const q = new URLSearchParams(location.search).get('days');
  let status = null, history = null, days = q !== null && !isNaN(+q) ? +q : 30;
  for (const x of $('ops-range').children) x.classList.toggle('on', +x.dataset.days === days);

  async function load() {
    const get = f => fetch('data/' + f + '?t=' + Date.now(), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [s, h] = await Promise.all([get('status.json'), get('history.json')]);
    if (s) status = s;
    if (h) history = h;
    renderStatus();
    redrawCharts();
  }

  /* ---------------------------------------------------------------- status */
  function renderStatus() {
    if (!status) { $('ops-asof').textContent = 'No data yet: the collector has not published.'; return; }
    const age = (Date.now() / 1000 - status.generated) / 60;
    $('ops-asof').innerHTML = `As of ${esc(when(status.generated))} (${ago(status.generated)}), from ${esc(status.host)}`
      + (age > 30 ? ' · <span class="ops-stale">⚠ stale: the collector has not run for '
        + Math.round(age) + ' min</span>' : '');

    // alerts: icon + label, never colour alone
    const icon = { err: '✖', warn: '▲', info: '✓' };
    const label = { err: 'Problem', warn: 'Check', info: 'Done' };
    const al = status.alerts || [];
    $('ops-alerts').innerHTML = al.length ? al.map(a =>
      `<li class="ops-alert ${a.level}"><span class="ops-al-icon" aria-hidden="true">${icon[a.level]}</span>`
      + `<span class="ops-al-lab">${label[a.level]}</span><span class="ops-al-text">${esc(a.text)}</span>`
      + `<span class="ops-al-t">since ${esc(when(a.since))}</span></li>`).join('')
      : '<li class="ops-none">✓ Nothing needs you: no held, failed or stalled jobs.</li>';

    const b = status.budget, q = status.quota || {};
    const tiles = [
      [fmtInt(b.cores_running), 'cores running', `of the ${fmtInt(b.cap_cores)} cap · ${fmtInt(b.cores_idle)} idle`],
      [fmtInt(b.jobs_running), 'jobs running', `${fmtInt(b.jobs_idle)} idle · ${fmtInt(b.jobs_held)} held`],
      [b.month_core_hours != null ? fmtInt(b.month_core_hours / 1000) + 'k' : '–', 'core-hours, 30 days',
        `budget ${fmtInt(b.month_core_hours_cap / 1000)}k`],
    ];
    if (q.home) tiles.push([q.home.pct.toFixed(0) + ' %', 'AFS home',
      `${q.home.used_gb.toFixed(1)} of ${q.home.quota_gb.toFixed(0)} GB`]);
    if (q.work) tiles.push([q.work.pct.toFixed(0) + ' %', 'AFS work',
      `${q.work.used_gb.toFixed(1)} of ${q.work.quota_gb.toFixed(0)} GB`]);
    $('ops-tiles').innerHTML = tiles.map(([n, k, s]) =>
      `<li><span class="n">${n}</span><span class="k">${k}</span><span class="s">${s}</span></li>`).join('');
    $('ops-cap').textContent = fmtInt(b.cap_cores);

    $('ops-runs').innerHTML = (status.analyses || []).map(renderAnalysis).join('')
      || '<p class="ops-none">No runs tracked.</p>';
  }

  function bar(t) {
    const tot = Math.max(1, t.total);
    const seg = (n, cls, title) => n > 0
      ? `<i class="${cls}" style="width:${(100 * n / tot).toFixed(2)}%" title="${title}: ${fmtInt(n)}"></i>` : '';
    return `<div class="ops-bar" role="img" aria-label="${fmtInt(t.done)} of ${fmtInt(t.total)} done">`
      + seg(t.done, 'd', 'done') + seg(t.failed + t.aborted, 'f', 'failed or removed')
      + seg(t.running, 'r', 'running') + seg(t.held, 'h', 'held') + '</div>';
  }

  function renderAnalysis(an) {
    const g = group(an.id);
    return `<div class="card ops-an"><div class="ops-an-head">`
      + `<i class="ops-sw" style="background:${colour(an.id)}"></i><h3>${esc(an.label)}</h3>`
      + `<span class="ops-repo">${esc(an.repo)}</span>`
      + `<span class="ops-an-cores">${fmtInt(an.cores_running)} cores now</span></div>`
      + an.runs.map(renderRun).join('') + '</div>';
  }

  function renderRun(r) {
    const t = r.totals;
    const chip = { active: 'live', finished: '', archived: '' }[r.state] ?? '';
    const pct = t.total ? (100 * t.done / t.total) : 0;
    const line = [];
    line.push(`${fmtInt(t.done)} of ${fmtInt(t.total)} jobs done (${Math.floor(pct)} %)`);
    if (t.failed + t.aborted) line.push(`<b class="ops-bad">✖ ${fmtInt(t.failed + t.aborted)} failed</b>`);
    if (t.held) line.push(`<b class="ops-bad">✖ ${fmtInt(t.held)} held</b>`);
    if (r.state === 'active') {
      line.push(`${fmtInt(t.running)} running, ${fmtInt(t.idle)} idle` + (t.unmaterialized ? `, ${fmtInt(t.unmaterialized)} not yet queued` : ''));
      if (t.rate_per_h) line.push(`${fmtInt(t.rate_per_h)} jobs/h`);
      if (t.eta) line.push(`ends ~${esc(when(t.eta))}`);
    } else if (r.finished) line.push(`finished ${esc(when(r.finished))}`);
    if (t.evicted) line.push(`${fmtInt(t.evicted)} evictions`);

    const tasks = (r.tasks || []).map(x => {
      const ic = { done: '✓', doing: '▶', blocked: '✖', skip: '–', todo: '○' }[x.status] || '○';
      return `<li class="ops-task ops-t-${x.status}"><span aria-hidden="true">${ic}</span> `
        + `<span class="ops-task-st">${esc(x.status)}</span> ${esc(x.name)}`
        + (x.note ? ` <span class="ops-note">— ${esc(x.note)}</span>` : '') + '</li>';
    }).join('');
    const watch = (r.watch || []).map(w =>
      `<li class="${w.stale ? 'ops-bad' : ''}">${w.stale ? '▲ ' : ''}<b>${esc(w.name)}</b> updated `
      + `${w.age_min == null ? '?' : esc(dur(w.age_min * 60))} ago`
      + (w.last_line ? ` · <code>${esc(w.last_line)}</code>` : '') + '</li>').join('');
    const notes = (r.notes || []).slice(-4).reverse().map(n =>
      `<li><span class="ops-note">${esc(when(n.t))}</span> ${esc(n.text)}</li>`).join('');
    const rows = (r.clusters || []).map(c =>
      `<tr><td>${esc(c.sample || '–')}</td><td>${c.cluster}</td><td>${fmtInt(c.done)}/${fmtInt(c.total)}</td>`
      + `<td>${fmtInt(c.running)}</td><td>${fmtInt(c.idle + (c.unmaterialized || 0))}</td>`
      + `<td>${c.held ? '<b class="ops-bad">' + c.held + '</b>' : 0}</td>`
      + `<td>${c.failed + c.aborted ? '<b class="ops-bad">' + (c.failed + c.aborted) + '</b>' : 0}</td>`
      + `<td>${c.evicted || 0}</td><td>${c.median_run_s ? dur(c.median_run_s) : '–'}</td>`
      + `<td>${c.eta ? esc(when(c.eta)) : (c.in_queue ? '–' : 'done')}</td></tr>`).join('');

    return `<div class="ops-run ${r.state}">`
      + `<div class="ops-run-head"><b>${esc(r.run)}</b>`
      + (chip ? `<span class="chip ${chip}">${esc(r.state)}</span>` : `<span class="chip">${esc(r.state)}</span>`)
      + (r.title ? ` <span class="ops-title">${esc(r.title)}</span>` : '') + '</div>'
      + (r.purpose ? `<p class="ops-purpose">${esc(r.purpose)}</p>` : '')
      + bar(t) + `<p class="ops-line">${line.join(' · ')}</p>`
      + (tasks ? `<ul class="ops-tasks">${tasks}</ul>` : (r.registered ? '' :
        '<p class="ops-note">Not registered yet: no purpose or subtasks (lxops register / lxops task).</p>'))
      + (watch ? `<ul class="ops-watch">${watch}</ul>` : '')
      + (notes ? `<ul class="ops-notes">${notes}</ul>` : '')
      + `<details class="table-toggle"><summary>${r.clusters.length} cluster${r.clusters.length === 1 ? '' : 's'}</summary>`
      + `<div class="table-wrap"><table class="data-table"><tr><th>Sample</th><th>Cluster</th><th>Done</th>`
      + `<th>Running</th><th>Waiting</th><th>Held</th><th>Failed</th><th>Evicted</th><th>Median job</th><th>Ends</th></tr>`
      + rows + '</table></div></details></div>';
  }

  /* ---------------------------------------------------------------- charts */
  const PAD = { l: 52, r: 14, t: 26, b: 26 };

  function ticks(max) {
    const raw = max / 4;
    const mag = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].find(m => m * mag >= raw) * mag;
    const out = [];
    for (let v = 0; v <= max * 1.0001; v += step) out.push(v);
    return out;
  }

  function frame(ctx, w, h, yMax, unit) {
    const x0 = PAD.l, x1 = w - PAD.r, y0 = h - PAD.b, y1 = PAD.t;
    ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const tk = ticks(yMax);
    const top = tk[tk.length - 1];
    for (const v of tk) {
      const y = y0 - (y0 - y1) * v / top;
      ctx.strokeStyle = css('--grid'); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(x1, Math.round(y) + 0.5); ctx.stroke();
      ctx.fillStyle = css('--muted'); ctx.textAlign = 'right';
      ctx.fillText(v >= 1000 ? (v / 1000) + 'k' : String(v), x0 - 6, y);
    }
    ctx.textAlign = 'left'; ctx.fillText(unit, x0, y1 - 9);
    return { x0, x1, y0, y1, top };
  }

  function timeAxis(ctx, f, t0, t1) {
    ctx.fillStyle = css('--muted'); ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const span = t1 - t0, dayS = 86400;
    const at = (t, txt) => ctx.fillText(txt, f.x0 + (f.x1 - f.x0) * (t - t0) / span, f.y0 + 6);
    const d = new Date(t0 * 1000); d.setHours(0, 0, 0, 0);
    if (span > 120 * dayS) {            // long range: one label per month
      d.setDate(1);
      for (d.setMonth(d.getMonth() + 1); d.getTime() / 1000 < t1; d.setMonth(d.getMonth() + 1))
        at(d.getTime() / 1000, d.toLocaleDateString('en-GB', { month: 'short' }));
      return;
    }
    const every = span > 40 * dayS ? 7 : span > 12 * dayS ? 3 : 1;
    let k = 0;
    for (let t = d.getTime() / 1000 + dayS; t < t1; t += dayS, k++) {
      if (k % every) continue;
      at(t, new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
    }
  }

  function groupsOf(h) {
    // hourly series folded into ORDER groups
    const n = h.hourly[h.analyses[0]]?.length || 0;
    const g = {};
    for (const a of h.analyses) {
      const k = group(a);
      g[k] = g[k] || new Array(n).fill(0);
      h.hourly[a].forEach((v, i) => { g[k][i] += v; });
    }
    return { n, g, keys: ORDER.filter(k => g[k]) };
  }

  function legend(keys) {
    $('ops-legend').innerHTML = keys.map(k =>
      `<span><i style="background:${css(SLOTS[k] || '--muted')};height:8px;width:12px"></i>${esc(gname(k))}</span>`).join('');
  }

  let coresTip, dailyTip;
  function drawCores() {
    const cv = $('ops-cores');
    const { ctx, w, h } = fitCanvas(cv, 0.36);
    ctx.clearRect(0, 0, w, h);
    if (!history || !history.analyses.length) return;
    const since = $('ops-since');
    if (since) since.textContent = new Date(history.start * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const { n, g, keys } = groupsOf(history);
    legend(keys);
    const i0 = days ? Math.max(0, n - days * 24) : 0;
    // past 60 days the hourly points are finer than the pixels: average them per day
    const bin = (n - i0) > 60 * 24 ? 24 : 1;
    const t0 = history.start + i0 * 3600, t1 = history.start + n * 3600;
    const nb = Math.ceil((n - i0) / bin);
    const gb = {};
    for (const k of keys) {
      gb[k] = new Array(nb).fill(0);
      for (let i = i0; i < n; i++) gb[k][Math.floor((i - i0) / bin)] += g[k][i];
      for (let b = 0; b < nb; b++) gb[k][b] /= Math.min(bin, n - i0 - b * bin);
    }
    let ymax = status ? status.budget.cap_cores : 0;
    const stack = [];
    for (let b = 0; b < nb; b++) {
      let s = 0; const row = {};
      for (const k of keys) { row[k] = s; s += gb[k][b]; }
      row.total = s; stack.push(row); ymax = Math.max(ymax, s);
    }
    const f = frame(ctx, w, h, ymax * 1.05, bin > 1 ? 'cores (daily average)' : 'cores');
    const X = b => f.x0 + (f.x1 - f.x0) * (b + 0.5) / nb;
    const Y = v => f.y0 - (f.y0 - f.y1) * v / f.top;
    // stacked areas, bottom up; a 1px surface line on top of each layer separates it from the next
    keys.forEach(k => {
      ctx.beginPath();
      stack.forEach((r, b) => { const y = Y(r[k] + gb[k][b]); b ? ctx.lineTo(X(b), y) : ctx.moveTo(X(b), y); });
      for (let b = nb - 1; b >= 0; b--) ctx.lineTo(X(b), Y(stack[b][k]));
      ctx.closePath();
      ctx.fillStyle = css(SLOTS[k] || '--muted'); ctx.fill();
    });
    keys.slice(0, -1).forEach(k => {
      ctx.beginPath();
      stack.forEach((r, b) => { const y = Y(r[k] + gb[k][b]); b ? ctx.lineTo(X(b), y) : ctx.moveTo(X(b), y); });
      ctx.strokeStyle = css('--surface'); ctx.lineWidth = 1; ctx.stroke();
    });
    if (status) {
      const y = Y(status.budget.cap_cores);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = css('--ink-2'); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(f.x0, y); ctx.lineTo(f.x1, y); ctx.stroke(); ctx.setLineDash([]);
    }
    timeAxis(ctx, f, t0, t1);
    cv._hit = { X, nb, bin, f, stack, keys, gb, t0 };
  }

  function drawDaily() {
    const cv = $('ops-daily');
    const { ctx, w, h } = fitCanvas(cv, 0.3);
    ctx.clearRect(0, 0, w, h);
    if (!history) return;
    const byDay = {};
    for (const d of history.daily) {
      const k = group(d.analysis);
      const e = byDay[d.day] = byDay[d.day] || { day: d.day, ch: {}, cpu: 0, tot: 0, ok: 0, failed: 0 };
      e.ch[k] = (e.ch[k] || 0) + d.core_hours; e.cpu += d.cpu_hours; e.tot += d.core_hours;
      e.ok += d.ok; e.failed += d.failed;
    }
    let list = Object.values(byDay).sort((a, b) => a.day.localeCompare(b.day));
    if (days) {
      const cut = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
      list = list.filter(d => d.day > cut);
    }
    const ymax = Math.max(1, ...list.map(d => d.tot));
    const f = frame(ctx, w, h, ymax * 1.05, 'core-hours');
    const bw = (f.x1 - f.x0) / Math.max(1, list.length);
    const keys = ORDER;
    list.forEach((d, i) => {
      let base = 0;
      const x = f.x0 + i * bw + Math.min(2, bw * 0.15), ww = Math.max(1, bw - 2 * Math.min(2, bw * 0.15));
      keys.forEach(k => {
        const v = d.ch[k] || 0;
        if (!v) return;
        const y1 = f.y0 - (f.y0 - f.y1) * (base + v) / f.top, y0 = f.y0 - (f.y0 - f.y1) * base / f.top;
        ctx.fillStyle = css(SLOTS[k] || '--muted');
        ctx.fillRect(x, y1, ww, Math.max(0, y0 - y1 - (base ? 0 : 0)));
        ctx.fillStyle = css('--surface'); ctx.fillRect(x, y1, ww, 1);   // gap between segments
        base += v;
      });
    });
    ctx.fillStyle = css('--muted'); ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const every = Math.ceil(list.length / 10);
    list.forEach((d, i) => {
      if (i % every) return;
      const [y, m, dd] = d.day.split('-');
      ctx.fillText(new Date(+y, +m - 1, +dd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        f.x0 + (i + 0.5) * bw, f.y0 + 6);
    });
    cv._hit = { f, bw, list };
    // table view
    $('ops-daily-table').innerHTML = '<tr><th>Day</th>' + keys.map(k => `<th>${esc(gname(k))}</th>`).join('')
      + '<th>Total</th><th>CPU eff.</th><th>Jobs ok</th><th>Failed</th></tr>'
      + list.slice().reverse().map(d => `<tr><td>${d.day}</td>` + keys.map(k => `<td>${fmtInt(d.ch[k] || 0)}</td>`).join('')
        + `<td>${fmtInt(d.tot)}</td><td>${d.tot ? (100 * d.cpu / d.tot).toFixed(0) + ' %' : '–'}</td>`
        + `<td>${fmtInt(d.ok)}</td><td>${fmtInt(d.failed)}</td></tr>`).join('');
  }

  function histRuns() {
    if (!history) return;
    $('ops-hist-runs').innerHTML = '<tr><th>Run</th><th>Analysis</th><th>Core-hours</th><th>Jobs ok</th>'
      + '<th>Failed</th><th>First</th><th>Last</th></tr>'
      + history.runs.map(r => `<tr><td>${esc(r.run)}</td><td>${esc(r.analysis)}</td><td>${fmtInt(r.core_hours)}</td>`
        + `<td>${fmtInt(r.ok)}</td><td>${fmtInt(r.failed)}</td><td>${esc(when(r.first))}</td><td>${esc(when(r.last))}</td></tr>`).join('');
  }

  function redrawCharts() { drawCores(); drawDaily(); histRuns(); }

  function hover() {
    const cv = $('ops-cores'), box = cv.parentElement;
    coresTip = makeTip(box);
    cv.addEventListener('mousemove', e => {
      const H = cv._hit; if (!H) return;
      const rect = cv.getBoundingClientRect(), mx = e.clientX - rect.left;
      const b = Math.floor((mx - H.f.x0) / ((H.f.x1 - H.f.x0) / H.nb));
      if (b < 0 || b >= H.nb) { coresTip.hide(); return; }
      const t = H.t0 + b * H.bin * 3600;
      const head = H.bin > 1 ? new Date(t * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ', daily average' : when(t);
      const rows = H.keys.slice().reverse().map(k => `<div class="row"><i style="background:${css(SLOTS[k] || '--muted')}"></i>`
        + `${esc(gname(k))} <b>${fmtInt(H.gb[k][b])}</b></div>`).join('');
      coresTip.show(`<div class="tt-title">${esc(head)}</div>${rows}<div class="row">Total <b>${fmtInt(H.stack[b].total)}</b></div>`,
        H.X(b), e.clientY - rect.top);
    });
    cv.addEventListener('mouseleave', () => coresTip.hide());

    const dv = $('ops-daily'), dbox = dv.parentElement;
    dailyTip = makeTip(dbox);
    dv.addEventListener('mousemove', e => {
      const H = dv._hit; if (!H) return;
      const rect = dv.getBoundingClientRect(), mx = e.clientX - rect.left;
      const i = Math.floor((mx - H.f.x0) / H.bw);
      const d = H.list[i];
      if (!d) { dailyTip.hide(); return; }
      const rows = ORDER.filter(k => d.ch[k]).reverse().map(k => `<div class="row"><i style="background:${css(SLOTS[k] || '--muted')}"></i>`
        + `${esc(gname(k))} <b>${fmtInt(d.ch[k])}</b></div>`).join('');
      dailyTip.show(`<div class="tt-title">${d.day}</div>${rows}<div class="row">Total <b>${fmtInt(d.tot)}</b> core-h</div>`
        + `<div class="row">CPU efficiency <b>${d.tot ? (100 * d.cpu / d.tot).toFixed(0) : '–'} %</b></div>`
        + `<div class="row">Jobs ok <b>${fmtInt(d.ok)}</b>, failed <b>${fmtInt(d.failed)}</b></div>`,
        H.f.x0 + (i + 0.5) * H.bw, e.clientY - rect.top);
    });
    dv.addEventListener('mouseleave', () => dailyTip.hide());
  }

  $('ops-range').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    days = +b.dataset.days;
    for (const x of $('ops-range').children) x.classList.toggle('on', x === b);
    redrawCharts();
  });

  hover();
  register(redrawCharts);
  load();
  setInterval(load, 5 * 60 * 1000);
})();
