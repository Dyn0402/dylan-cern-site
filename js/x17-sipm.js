/* /x17/sipm.html -- the SiPM walls after the beam time.

   Draws everything from data/x17-sipm.json, written by nTof_x17/ntof_sipm_aging/export_site.py.
   One page, six tabs (#overview, #sipm[/C2], #response, #noise, #efficiency, #method). Charts are canvas,
   drawn only when their tab is visible, and redrawn on resize and theme change. Colours come from the
   site's CSS variables at draw time: walls A-D use --det-a..d and always carry a marker shape as well
   (A circle, B square, C triangle, D diamond), so wall identity is never colour alone. */
(() => {
  'use strict';
  const V = window.viz;
  document.documentElement.classList.add('sipm-js');

  const WALLS = ['A', 'B', 'C', 'D'];
  const SHAPE = { A: 'o', B: 's', C: '^', D: 'd' };
  const DRIFT = new Set(['C2', 'D7']);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const col = n => V.css(n);
  const wc = w => col('--det-' + w.toLowerCase());
  const $ = id => document.getElementById(id);
  const fmt = (v, d = 1) => (v == null || !isFinite(v)) ? '–' : (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d).replace('-', '−');
  const sgn = (v, d = 1) => (v == null) ? '–' : (v > 0 ? '+' : '') + fmt(v, d);
  const day = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +(s.slice(11, 13) || 0), +(s.slice(14, 16) || 0));
  const dstr = t => { const d = new Date(t); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; };
  const median = a => { const b = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); const n = b.length;
    return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };

  let J = null, CH = {}, current = 'overview', sel = 'C2', mapQ = 'tf';

  /* ---------------------------------------------------------------- tabs */
  const tabBtns = [...document.querySelectorAll('.sipm-tabs [role=tab]')];
  const charts = [];
  function setHash() {
    history.replaceState(null, '', '#' + current + (current === 'sipm' ? '/' + sel : ''));
  }
  function show(tab, scroll) {
    if (!document.getElementById('tab-' + tab)) tab = 'overview';
    current = tab;
    tabBtns.forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    document.querySelectorAll('.sipm-panel').forEach(p => p.classList.toggle('on', p.id === 'tab-' + tab));
    setHash();
    redraw();
    if (scroll) document.querySelector('.sipm-tabs').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  tabBtns.forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
  function fromHash() {
    const h = location.hash.slice(1).split('/');
    if (h[1] && CH[h[1]]) sel = h[1];
    show(h[0] || 'overview');
    if (J) select(sel);
  }
  function redraw() { if (J) charts.filter(c => c.tab === current).forEach(c => c.render()); }
  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(redraw, 120); });
  window.addEventListener('themechange', redraw);
  window.addEventListener('hashchange', fromHash);

  /* ---------------------------------------------------------------- drawing kit */
  function niceTicks(lo, hi, n = 5) {
    const span = hi - lo, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9 * step; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function dayTicks(lo, hi, w) {
    const DAY = 864e5, span = (hi - lo) / DAY, every = span / (w / 70) <= 3 ? 3 : span / (w / 70) <= 7 ? 7 : 14;
    const out = [];
    // anchor on 1 Jul so the ticks are the same days on every chart
    const a = Date.UTC(2026, 6, 1);
    for (let t = a; t <= hi; t += every * DAY) if (t >= lo) out.push(t);
    return out;
  }
  function frame(ctx, r, x, y) {
    const sx = v => r.x + (v - x.min) / (x.max - x.min) * r.w;
    const sy = v => r.y + r.h - (v - y.min) / (y.max - y.min) * r.h;
    ctx.save();
    ctx.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.lineWidth = 1;
    const yt = y.ticks || niceTicks(y.min, y.max, y.n || 5);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of yt) {
      const py = Math.round(sy(v)) + 0.5;
      ctx.strokeStyle = (v === 0 && y.zero !== false) ? col('--axis') : col('--grid');
      ctx.beginPath(); ctx.moveTo(r.x, py); ctx.lineTo(r.x + r.w, py); ctx.stroke();
      ctx.fillStyle = col('--muted');
      ctx.fillText((y.fmt || (q => fmt(q, Math.abs(q) < 1 && q !== 0 ? 2 : 0)))(v), r.x - 6, py);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const xt = x.ticks || (x.time ? dayTicks(x.min, x.max, r.w) : niceTicks(x.min, x.max, x.n || 6));
    for (const v of xt) {
      const px = sx(v);
      if (px < r.x - 1 || px > r.x + r.w + 1) continue;
      ctx.strokeStyle = col('--axis');
      ctx.beginPath(); ctx.moveTo(px, r.y + r.h); ctx.lineTo(px, r.y + r.h + 4); ctx.stroke();
      ctx.fillStyle = col('--muted');
      ctx.fillText(x.time ? dstr(v) : (x.fmt || (q => fmt(q, q % 1 ? 1 : 0)))(v), px, r.y + r.h + 6);
    }
    ctx.strokeStyle = col('--axis');
    ctx.beginPath(); ctx.moveTo(r.x, r.y + r.h + 0.5); ctx.lineTo(r.x + r.w, r.y + r.h + 0.5); ctx.stroke();
    ctx.fillStyle = col('--ink-2');
    if (x.label) { ctx.textBaseline = 'bottom'; ctx.fillText(x.label, r.x + r.w / 2, r.y + r.h + 36); }
    if (y.label) {
      ctx.translate(r.x - (y.lpad || 40), r.y + r.h / 2); ctx.rotate(-Math.PI / 2);
      ctx.textBaseline = 'top'; ctx.fillText(y.label, 0, 0);
    }
    ctx.restore();
    return { sx, sy };
  }
  function mark(ctx, shape, x, y, r, color, open) {
    ctx.beginPath();
    if (shape === 's') ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
    else if (shape === '^') { ctx.moveTo(x, y - r * 1.15); ctx.lineTo(x + r, y + r * 0.7); ctx.lineTo(x - r, y + r * 0.7); ctx.closePath(); }
    else if (shape === 'd') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.2); ctx.lineTo(x - r, y); ctx.closePath(); }
    else ctx.arc(x, y, r, 0, 2 * Math.PI);
    if (open) { ctx.fillStyle = col('--surface'); ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = color; ctx.stroke(); }
    else { ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = col('--surface'); ctx.stroke(); }
  }
  function line(ctx, pts, color, width = 2, dash = null) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); let pen = false;
    for (const [x, y] of pts) {
      if (x == null || y == null || !isFinite(y)) { pen = false; continue; }
      if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
    }
    ctx.stroke(); ctx.restore();
  }
  function errbar(ctx, x, y0, y1, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); ctx.restore();
  }
  function text(ctx, s, x, y, o = {}) {
    ctx.save(); ctx.font = (o.weight || '') + ' ' + (o.size || 11) + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = o.color || col('--ink-2'); ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'middle';
    ctx.fillText(s, x, y); ctx.restore();
  }
  function legend(id, items) {
    const el = $(id); if (!el) return;
    el.innerHTML = items.map(it => {
      if (it.type === 'mark') return `<span class="sw-dot"><svg width="12" height="12" viewBox="-6 -6 12 12">${svgMark(it.shape, it.color, it.open)}</svg>${it.label}</span>`;
      const bg = it.dash ? `background:repeating-linear-gradient(90deg,${it.color} 0 4px,transparent 4px 7px)` : `background:${it.color}`;
      return `<span><i style="${bg}"></i>${it.label}</span>`;
    }).join('');
  }
  function svgMark(shape, c, open) {
    const st = open ? `fill="none" stroke="${c}" stroke-width="1.6"` : `fill="${c}"`;
    if (shape === 's') return `<rect x="-4" y="-4" width="8" height="8" ${st}/>`;
    if (shape === '^') return `<path d="M0 -5 L4.5 3.2 L-4.5 3.2 Z" ${st}/>`;
    if (shape === 'd') return `<path d="M0 -5.2 L4.4 0 L0 5.2 L-4.4 0 Z" ${st}/>`;
    return `<circle r="4.2" ${st}/>`;
  }

  /* A chart: draws into its canvas when its tab is showing, keeps a list of hover targets
     {x, y, html, key} in CSS px, and an optional highlighted key that hover sets. */
  function chart(id, tab, aspect, draw) {
    const canvas = $(id); if (!canvas) return null;
    const st = { hits: [], hi: null, canvas };
    const c = {
      tab,
      render() {
        if (!canvas.clientWidth) return;
        const asp = typeof aspect === 'function' ? aspect(canvas.clientWidth) : aspect;
        const { ctx, w, h } = V.fitCanvas(canvas, asp);
        ctx.clearRect(0, 0, w, h);
        st.hits = [];
        draw(ctx, w, h, st);
      },
    };
    const tip = V.makeTip(canvas.parentElement);
    const pick = e => {
      const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      let best = null, bd = 20 * 20;
      for (const p of st.hits) { const d = (p.x - mx) ** 2 + (p.y - my) ** 2; if (d < bd) { bd = d; best = p; } }
      if (best) tip.show(best.html, best.x, best.y); else tip.hide();
      const k = best ? (best.key ?? null) : null;
      if (k !== st.hi) { st.hi = k; c.render(); }
    };
    canvas.addEventListener('pointermove', pick);
    canvas.addEventListener('pointerdown', pick);
    canvas.addEventListener('pointerleave', () => { tip.hide(); if (st.hi !== null) { st.hi = null; c.render(); } });
    charts.push(c);
    return c;
  }
  const tt = (title, rows) => `<div class="tt-title">${title}</div>` + rows.map(r => `<div>${r}</div>`).join('');

  /* ---------------------------------------------------------------- overview */
  function fillStats() {
    const h = J.headline, set = (k, v) => document.querySelectorAll(`[data-s="${k}"]`).forEach(e => { e.textContent = v; });
    set("others_range", `${fmt(h.others_min)}…${sgn(h.others_max)} %`);
    set('others_median', `${fmt(h.others_median)} %`);
    set('drift', `${fmt(h.drift.C2, 0)} / ${fmt(h.drift.D7, 0)} %`);
    set('slope2', `${h.slope2_range[0].toFixed(2)}–${h.slope2_range[1].toFixed(2)}`);
    const re = J.walls.map(w => w.rms_end);
    set('rms_end', `${Math.min(...re).toFixed(2)}–${Math.max(...re).toFixed(2)} mV`);
    const bcd = J.walls.filter(w => w.wall !== 'A').map(w => w.rms_proj), A = J.walls[0];
    set('proj_bcd', `${Math.min(...bcd).toFixed(1)}–${Math.max(...bcd).toFixed(1)} mV`);
    set('proj_a', `${A.rms_proj.toFixed(1)}–${A.rms_proj_max.toFixed(1)} mV`);
    set('common', `${Math.abs(h.common_change).toFixed(1)} %`);
    set('diurnal', `±${h.diurnal.toFixed(1)} %`);
    set('peak', `${String(Math.round(h.diurnal_peak_h)).padStart(2, '0')}:00`);
    set('generated', J.generated);
  }

  // mean MIP signal per end of wall A over the mean of the other three walls
  const wallMean = w => { const v = J.channels.filter(c => c.wall === w).map(c => c.mip); return v.reduce((a, b) => a + b, 0) / v.length; };
  const wallRatio = () => wallMean('A') / (['B', 'C', 'D'].map(wallMean).reduce((a, b) => a + b, 0) / 3);
  const NOTES = {
    A: () => `Lowest signal, ${wallRatio().toFixed(2)} of the other walls, and the most dark noise from the first day. Irradiated before July.`,
    B: () => 'No track angle in pass 1, so its MM-tagged numbers use cos θ = 1. B8 started noisy and quietened in the first week.',
    C: () => `C2 lost ${fmt(-J.headline.drift.C2, 0)} % of its response. The other seven SiPMs moved by a few per cent at most.`,
    D: w => `D7 lost ${fmt(-J.headline.drift.D7, 0)} % of its response. Group 4 (D7, D8) sums to ${w.group_sum_end[3].toFixed(0)} mV per MIP against the ${w.thr} mV threshold.`,
  };
  function wallCards() {
    $('wall-cards').innerHTML = J.walls.map(w => {
      const e0 = w.eff[0], e1 = w.eff[w.eff.length - 1];
      const ar = '<span class="ar">→</span>';
      return `<div class="wall-card" style="--c:${wc(w.wall)}">
        <h3><span>Wall ${w.wall}</span><small>threshold ${w.thr} mV</small></h3>
        <dl>
          <dt>MIP signal, one end</dt><dd>${fmt(wallMean(w.wall))} mV</dd>
          <dt>Response, 24 days</dt><dd>${fmt(w.tf_median)} %</dd>
          <dt>Baseline rms</dt><dd>${w.rms_start.toFixed(2)}${ar}${w.rms_end.toFixed(2)} mV</dd>
          <dt>Excess noise</dt><dd>${w.excess_start.toFixed(2)}${ar}${w.excess_end.toFixed(2)} mV²</dd>
          <dt>Efficiency</dt><dd>${(100 * e0.eff).toFixed(1)}${ar}${(100 * e1.eff).toFixed(1)} %</dd>
        </dl>
        <p class="note">${NOTES[w.wall](w)}</p></div>`;
    }).join('');
  }

  const MAPQ = {
    tf: {
      note: 'Trigger-free change of the response from 17 July to 10 August. Red: lost signal. Blue: gained.',
      val: c => c.tf_change, txt: c => sgn(c.tf_change), sub: c => `±${fmt(c.tf_err)}`,
      bg: c => { const v = Math.max(-6, Math.min(6, c.tf_change)), p = Math.round(Math.abs(v) / 6 * 62);
        return `color-mix(in srgb, ${v < 0 ? 'var(--sipm-neg)' : 'var(--sipm-pos)'} ${p}%, var(--surface))`; },
      key: () => `<span>−6 % or less</span><span class="bar" style="background:linear-gradient(90deg,color-mix(in srgb,var(--sipm-neg) 62%,var(--surface)),var(--surface),color-mix(in srgb,var(--sipm-pos) 62%,var(--surface)))"></span><span>+6 %</span><span>· outlined: the two that drifted</span>`,
    },
    mip: {
      note: 'Median MIP signal at one end, 7–10 August, for a particle crossing the middle of the bar.',
      val: c => c.mip_end, txt: c => fmt(c.mip_end, 0), sub: () => 'mV',
      bg: c => `color-mix(in srgb, var(--ink) ${Math.round(Math.max(0, Math.min(1, (c.mip_end - 14) / 26)) * 38)}%, var(--surface))`,
      key: () => `<span>14 mV</span><span class="bar" style="background:linear-gradient(90deg,var(--surface),color-mix(in srgb,var(--ink) 38%,var(--surface)))"></span><span>40 mV</span>`,
    },
    noise: {
      note: 'Growth of the excess noise variance from 9–10 July to 10 August, in mV².',
      val: c => c.excess_end - c.excess_start, txt: c => sgn(c.excess_end - c.excess_start, 2), sub: () => 'mV²',
      bg: c => `color-mix(in srgb, var(--ink) ${Math.round(Math.max(0, Math.min(1, (c.excess_end - c.excess_start) / 0.35)) * 38)}%, var(--surface))`,
      key: () => `<span>0</span><span class="bar" style="background:linear-gradient(90deg,var(--surface),color-mix(in srgb,var(--ink) 38%,var(--surface)))"></span><span>0.35 mV²</span>`,
    },
  };
  function renderMap() {
    const q = MAPQ[mapQ], el = $('sipm-map');
    let h = '<div></div>';
    for (let ch = 1; ch <= 8; ch++) h += `<div class="cl"><b>${ch}</b>${ch % 2 ? 'g' + ((ch + 1) / 2) + ' end 1' : 'end 2'}</div>`;
    for (const w of WALLS) {
      h += `<div class="rl"><i style="background:${wc(w)}"></i><span>Wall </span>${w}</div>`;
      for (let ch = 1; ch <= 8; ch++) {
        const c = CH[w + ch];
        h += `<button type="button" data-id="${c.id}" class="${DRIFT.has(c.id) ? 'flag' : ''}" style="background:${q.bg(c)}"
          title="${c.id}: response ${sgn(c.tf_change)} %, MIP ${fmt(c.mip_end)} mV, noise ${fmt(c.excess_start, 2)} → ${fmt(c.excess_end, 2)} mV²"
          aria-label="${c.id}"><span class="v">${q.txt(c)}</span><span class="s">${q.sub(c)}</span></button>`;
      }
    }
    el.innerHTML = h;
    $('map-note').textContent = q.note;
    $('map-key').innerHTML = q.key();
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { select(b.dataset.id); show('sipm', true); }));
  }
  document.querySelectorAll('#map-switch button').forEach(b => b.addEventListener('click', () => {
    mapQ = b.dataset.q;
    document.querySelectorAll('#map-switch button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderMap();
  }));

  /* ---------------------------------------------------------------- every SiPM */
  function partner(id) { const w = id[0], ch = +id.slice(1); return w + (ch % 2 ? ch + 1 : ch - 1); }
  function select(id) {
    sel = id;
    const c = CH[id];
    $('pick-wall').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.w === c.wall)));
    $('pick-ch').querySelectorAll('button').forEach(b => {
      b.textContent = c.wall + b.dataset.ch;
      b.setAttribute('aria-pressed', String(+b.dataset.ch === c.ch));
    });
    $('d-title').textContent = `SiPM ${id}`;
    const badge = { drift: ['drift', 'Drifted'], threshold: ['', 'Group at threshold'], lowgain: ['', 'Low-gain wall'], ok: ['', 'Normal'] }[c.status];
    $('d-badge').className = 'badge ' + badge[0]; $('d-badge').textContent = badge[1];
    $('d-sub').textContent = `Wall ${c.wall}, group ${c.group}, end ${c.end}. Partner at the other end: ${partner(id)}.`;
    const ar = '<span class="ar">→</span>';
    $('d-kv').innerHTML = [
      ['MIP signal', `${fmt(c.mip_start)}${ar}${fmt(c.mip_end)}`, 'mV, 27–29 Jul → 7–10 Aug'],
      ['Response, trigger-free', `${sgn(c.tf_change)} %`, `± ${fmt(c.tf_err)} %, 17 Jul → 10 Aug`],
      ['Response, MM-tagged', c.mm_threshold_limited ? 'follows threshold' : `${sgn(c.mm_change)} %`, `± ${fmt(c.mm_err)} %, 27 Jul → 10 Aug`],
      ['Baseline rms', `${fmt(c.rms_start, 2)}${ar}${fmt(c.rms_end, 2)}`, 'mV, 9 Jul → 10 Aug'],
      ['Excess noise', `${fmt(c.excess_start, 2)}${ar}${fmt(c.excess_end, 2)}`, `mV², growing ${fmt(c.slope2, 3)} per 10¹⁸ p`],
      ['After one more campaign', `${fmt(c.rms_proj, 2)} mV`, `rms, ${(c.mip_end / c.rms_proj).toFixed(0)}× below its MIP`],
    ].map(([k, n, s]) => `<div><span class="k">${k}</span><span class="n">${n}</span><span class="s">${s}</span></div>`).join('');
    $('d-text').innerHTML = detailText(c);
    document.querySelectorAll('#sipm-table tbody tr').forEach(tr => tr.classList.toggle('hl', tr.dataset.id === id));
    if (current === 'sipm') setHash();
    redraw();
  }
  function detailText(c) {
    const p = CH[partner(c.id)], others = J.headline;
    const growth = `Its excess noise went from ${fmt(c.excess_start, 2)} to ${fmt(c.excess_end, 2)} mV².`;
    if (c.status === 'drift')
      return `${c.id} lost ${fmt(-c.tf_change, 0)} % of its response in 24 days. Its partner ${p.id}, at the other end of the same bars, moved by ${sgn(p.tf_change)} %. So the loss is at this end, not in the bars. `
        + `Its dark noise barely grew (${fmt(c.slope2, 3)} mV² per 10¹⁸ protons, against ${others.slope2_range[0].toFixed(2)}–${others.slope2_range[1].toFixed(2)} for the walls). Radiation damage would add dark noise, so this is not radiation damage. `
        + `A falling bias voltage or a worsening optical contact would do this. It was already the weakest SiPM of its wall on the first day.`;
    if (c.status === 'threshold')
      return `${c.id} shares group 4 with D7. That group gives about ${J.walls[3].group_sum_end[3].toFixed(0)} mV per MIP for the two ends together, against the ${J.walls[3].thr} mV threshold of wall D. `
        + `So the MM-tagged sample of this group follows the threshold, and its MM-tagged change (${sgn(c.mm_change)} %) is not a change of the SiPM. The trigger-free change, which has no threshold, is ${sgn(c.tf_change)} %. ${growth}`;
    let s = `${c.id} moved by ${sgn(c.tf_change)} % in 24 days (trigger-free) and by ${sgn(c.mm_change)} % in 14 days (MM-tagged), like most SiPMs. ${growth}`;
    if (c.status === 'lowgain') s = `Wall A gives about 0.68 of the signal of the other walls, and it started with more dark noise. ` + s;
    if (c.noisy_start) s += ' It started noisy and quietened during the first week.';
    return s;
  }
  function buildPicker() {
    $('pick-wall').innerHTML = WALLS.map(w => `<button type="button" data-w="${w}" aria-pressed="false">Wall ${w}</button>`).join('');
    $('pick-ch').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8].map(ch => `<button type="button" data-ch="${ch}" aria-pressed="false">${ch}</button>`).join('');
    $('pick-wall').querySelectorAll('button').forEach(b => b.addEventListener('click', () => select(b.dataset.w + CH[sel].ch)));
    $('pick-ch').querySelectorAll('button').forEach(b => b.addEventListener('click', () => select(CH[sel].wall + b.dataset.ch)));
  }
  function buildTable() {
    const cols = [
      ['SiPM', c => `<b>${c.id}</b>`], ['group · end', c => `${c.group} · ${c.end}`],
      ['MIP start (mV)', c => fmt(c.mip_start)], ['MIP end (mV)', c => fmt(c.mip_end)],
      ['Δ trigger-free 24 d (%)', c => `${sgn(c.tf_change)} ± ${fmt(c.tf_err)}`],
      ['Δ MM-tagged 14 d (%)', c => c.mm_threshold_limited ? '–' : `${sgn(c.mm_change)} ± ${fmt(c.mm_err)}`],
      ['rms start (mV)', c => fmt(c.rms_start, 2)], ['rms end (mV)', c => fmt(c.rms_end, 2)],
      ['excess start (mV²)', c => fmt(c.excess_start, 2)], ['excess end (mV²)', c => fmt(c.excess_end, 2)],
      ['growth (mV² / 10¹⁸ p)', c => fmt(c.slope2, 3)], ['rms + 1 campaign (mV)', c => fmt(c.rms_proj, 2)],
      ['status', c => ({ drift: '! drifted', threshold: 'group at threshold', lowgain: 'low-gain wall', ok: 'normal' })[c.status] + (c.noisy_start ? ', noisy start' : '')],
    ];
    $('sipm-table').innerHTML = `<thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>`
      + J.channels.map(c => `<tr data-id="${c.id}">${cols.map((k, i) => `<td${i === cols.length - 1 ? ' class="st"' : ''}>${k[1](c)}</td>`).join('')}</tr>`).join('')
      + '</tbody>';
    $('sipm-table').querySelectorAll('tbody tr').forEach(tr => tr.addEventListener('click', () => {
      select(tr.dataset.id); $('d-title').scrollIntoView({ block: 'center', behavior: 'smooth' });
    }));
  }

  /* ---------------------------------------------------------------- shared series helpers */
  const tfPts = id => J.tf.days.map((d, i) => [day(d) + 432e5, J.tf.series[id][i]]).filter(p => p[1] != null);
  const mmPts = id => J.mm.days.map((d, i) => [day(d) + 432e5, J.mm.series[id] ? J.mm.series[id][i] : null]).filter(p => p[1] != null);
  const PAD = { l: 50, r: 14, t: 10, b: 44 };
  const rect = (w, h, pad = PAD) => ({ x: pad.l, y: pad.t, w: w - pad.l - pad.r, h: h - pad.t - pad.b });
  function yRange(vals, pad = 0.12, incl0 = true) {
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (incl0) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    const s = (hi - lo) || 1; return { min: lo - s * pad, max: hi + s * pad };
  }

  /* --- every SiPM: spectrum */
  chart('c-spec', 'sipm', 0.62, (ctx, w, h, st) => {
    const c = CH[sel], s = J.spectra.data[sel], E = J.spectra.edges, color = wc(c.wall);
    const norm = a => { const t = a.reduce((x, y) => x + y, 0) || 1; return a.map(v => v / t / (E[1] - E[0]) * 100); };
    const a = norm(s.start), b = norm(s.end);
    const r = rect(w, h);
    const ymax = Math.max(...a, ...b) * 1.12;
    const { sx, sy } = frame(ctx, r, { min: 0, max: 90, label: 'signal × cos θ (mV)' }, { min: 0, max: ymax, label: '% per mV', fmt: v => v.toFixed(1) });
    const steps = arr => { const p = []; arr.forEach((v, i) => { p.push([sx(E[i]), sy(v)], [sx(E[i + 1]), sy(v)]); }); return p; };
    line(ctx, steps(a), col('--muted'), 2, [5, 4]);
    line(ctx, steps(b), color, 2);
    for (const [v, cc, lab] of [[c.mip_start, col('--muted'), 'start'], [c.mip_end, color, 'end']]) {
      ctx.save(); ctx.strokeStyle = cc; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(sx(v), r.y); ctx.lineTo(sx(v), r.y + r.h); ctx.stroke(); ctx.restore();
    }
    text(ctx, `median ${fmt(c.mip_start)} → ${fmt(c.mip_end)} mV`, r.x + r.w - 4, r.y + 10, { align: 'right', color: col('--ink-2') });
    a.forEach((v, i) => st.hits.push({ x: sx(E[i] + 1), y: sy(Math.max(v, b[i])), html: tt(`${sel} · ${E[i]}–${E[i + 1]} mV`, [`start <b>${v.toFixed(2)}</b> %/mV`, `end <b>${b[i].toFixed(2)}</b> %/mV`]) }));
    legend('leg-spec', [{ label: 'start, 27–29 Jul', color: col('--muted'), dash: true }, { label: 'end, 7–10 Aug', color }]);
  });

  /* --- every SiPM: day by day */
  chart('c-day', 'sipm', 0.62, (ctx, w, h, st) => {
    const c = CH[sel], color = wc(c.wall), a = tfPts(sel), b = c.mm_threshold_limited ? [] : mmPts(sel);
    const xs = J.tf.days.map(day);
    const r = rect(w, h);
    const yr = yRange([...a, ...b].map(p => p[1]).concat([-3, 2]));
    const { sx, sy } = frame(ctx, r, { min: xs[0], max: xs[xs.length - 1] + 864e5, time: true }, { min: yr.min, max: yr.max, label: 'change (%)' });
    line(ctx, a.map(([x, y]) => [sx(x), sy(y)]), color, 2);
    a.forEach(([x, y]) => { mark(ctx, SHAPE[c.wall], sx(x), sy(y), 3.6, color); st.hits.push({ x: sx(x), y: sy(y), html: tt(`${sel} · ${dstr(x)}`, [`trigger-free <b>${sgn(y)} %</b>`]) }); });
    line(ctx, b.map(([x, y]) => [sx(x), sy(y)]), col('--ink-2'), 1.6, [5, 4]);
    b.forEach(([x, y]) => { mark(ctx, SHAPE[c.wall], sx(x), sy(y), 3.4, col('--ink-2'), true); st.hits.push({ x: sx(x), y: sy(y), html: tt(`${sel} · ${dstr(x)}`, [`MM-tagged <b>${sgn(y)} %</b>`]) }); });
    if (c.mm_threshold_limited) text(ctx, 'MM-tagged left out: group at threshold', r.x + 6, r.y + r.h - 10, { color: col('--muted') });
    legend('leg-day', [{ type: 'mark', shape: SHAPE[c.wall], color, label: 'trigger-free' }, { type: 'mark', shape: SHAPE[c.wall], color: col('--ink-2'), open: true, label: 'MM-tagged' }]);
  });

  /* --- every SiPM: noise vs dose */
  chart('c-dnoise', 'sipm', 0.62, (ctx, w, h, st) => {
    const c = CH[sel], color = wc(c.wall), N = J.noise, y = N.rms[sel];
    const r = rect(w, h);
    const vals = y.concat(N.floor).filter(v => v != null);
    const { sx, sy } = frame(ctx, r, { min: 0.8, max: 4.5, label: 'protons on target since 1 July (10¹⁸)' },
      { min: Math.min(...vals) * 0.95, max: Math.max(...vals) * 1.04, label: 'baseline rms (mV)', fmt: v => v.toFixed(2) });
    N.phi.forEach((p, i) => {
      if (N.floor[i] != null) mark(ctx, 'o', sx(p), sy(N.floor[i]), 2.4, col('--muted'));
    });
    N.phi.forEach((p, i) => {
      if (y[i] == null) return;
      mark(ctx, SHAPE[c.wall], sx(p), sy(y[i]), 3.2, color);
      st.hits.push({ x: sx(p), y: sy(y[i]), html: tt(`run ${N.run[i]} · ${dstr(day(N.t[i]))}`, [`${sel} <b>${y[i].toFixed(3)} mV</b>`, `PMT floor <b>${N.floor[i].toFixed(3)} mV</b>`, `${p.toFixed(2)} × 10¹⁸ p`]) });
    });
    legend('leg-noise', [{ type: 'mark', shape: SHAPE[c.wall], color, label: sel }, { type: 'mark', shape: 'o', color: col('--muted'), label: 'plastic PMTs (median of 8)' }]);
  });

  /* --- every SiPM: both ends of the group */
  chart('c-pair', 'sipm', 0.62, (ctx, w, h, st) => {
    const c = CH[sel], p = partner(sel), color = wc(c.wall), a = tfPts(sel), b = tfPts(p);
    const xs = J.tf.days.map(day), r = rect(w, h);
    const yr = yRange([...a, ...b].map(q => q[1]).concat([-3, 2]));
    const { sx, sy } = frame(ctx, r, { min: xs[0], max: xs[xs.length - 1] + 864e5, time: true }, { min: yr.min, max: yr.max, label: 'change (%)' });
    line(ctx, b.map(([x, y]) => [sx(x), sy(y)]), col('--ink-2'), 1.6, [5, 4]);
    line(ctx, a.map(([x, y]) => [sx(x), sy(y)]), color, 2);
    a.forEach(([x, y], i) => st.hits.push({ x: sx(x), y: sy(y), html: tt(dstr(x), [`${sel} <b>${sgn(y)} %</b>`, `${p} <b>${b[i] ? sgn(b[i][1]) : '–'} %</b>`]) }));
    b.forEach(([x, y]) => st.hits.push({ x: sx(x), y: sy(y), html: tt(dstr(x), [`${p} <b>${sgn(y)} %</b>`]) }));
    const la = a[a.length - 1], lb = b[b.length - 1];
    if (la) text(ctx, sel, sx(la[0]) - 4, sy(la[1]) + (la[1] < lb[1] ? 10 : -10), { align: 'right', color: col('--ink'), weight: 600 });
    if (lb) text(ctx, p, sx(lb[0]) - 4, sy(lb[1]) + (la[1] < lb[1] ? -10 : 10), { align: 'right', color: col('--ink-2') });
    legend('leg-pair', [{ label: `${sel} (this SiPM)`, color }, { label: `${p} (other end)`, color: col('--ink-2'), dash: true }]);
  });

  /* ---------------------------------------------------------------- response tab */
  chart('c-walls', 'response', w => (w > 620 ? 0.66 : 2.1), (ctx, w, h, st) => {
    const two = w > 620, xs = J.tf.days.map(day);
    const cw = two ? w / 2 : w, chh = two ? h / 2 : h / 4;
    const all = Object.values(J.tf.series).flat().filter(v => v != null);
    const ymin = Math.max(-19, Math.min(...all)) - 1, ymax = Math.max(...all) + 1;
    WALLS.forEach((wall, k) => {
      const ox = two ? (k % 2) * cw : 0, oy = two ? Math.floor(k / 2) * chh : k * chh;
      const r = { x: ox + 46, y: oy + 22, w: cw - 46 - 12, h: chh - 22 - 30 };
      const { sx, sy } = frame(ctx, r, { min: xs[0], max: xs[xs.length - 1] + 864e5, time: true },
        { min: ymin, max: ymax, ticks: niceTicks(ymin, ymax, 4), fmt: v => fmt(v, 0) + '%' });
      text(ctx, `Wall ${wall}`, r.x, oy + 10, { color: col('--ink'), weight: 650, size: 13 });
      mark(ctx, SHAPE[wall], r.x + 56, oy + 10, 4, wc(wall));
      const ids = [1, 2, 3, 4, 5, 6, 7, 8].map(c => wall + c);
      const order = ids.filter(id => !DRIFT.has(id) && id !== st.hi).concat(ids.filter(id => DRIFT.has(id) && id !== st.hi), ids.filter(id => id === st.hi));
      for (const id of order) {
        const pts = tfPts(id).map(([x, y]) => [sx(x), sy(y)]);
        const hi = id === st.hi, dr = DRIFT.has(id);
        line(ctx, pts, hi ? col('--ink') : dr ? wc(wall) : col('--axis'), hi || dr ? 2.2 : 1.4);
        if (dr || hi) { const l = pts[pts.length - 1]; text(ctx, id, l[0] + 3, l[1], { color: col('--ink'), weight: 600, size: 10.5 }); }
        tfPts(id).forEach(([x, y]) => st.hits.push({ x: sx(x), y: sy(y), key: id, html: tt(`${id} · ${dstr(x)}`, [`<b>${sgn(y)} %</b> since 17–18 Jul`]) }));
      }
    });
  });

  chart('c-change', 'response', w => (w > 620 ? 0.42 : 0.9), (ctx, w, h, st) => {
    const r = rect(w, h, { l: 50, r: 10, t: 10, b: 40 });
    const slot = r.w / (32 + 3 * 1.2);
    const xpos = (k, ch) => r.x + (k * 8 + k * 1.2 + (ch - 0.5)) * slot;
    const { sy } = frame(ctx, r, { min: 0, max: 1, ticks: [] }, { min: -17, max: 8, ticks: [-15, -10, -5, 0, 5], label: 'change over the period (%)' });
    WALLS.forEach((wall, k) => {
      text(ctx, `Wall ${wall}`, xpos(k, 4.5), r.y + r.h + 26, { align: 'center', color: col('--ink'), weight: 600 });
      for (let ch = 1; ch <= 8; ch++) {
        const c = CH[wall + ch], x = xpos(k, ch), color = wc(wall);
        text(ctx, String(ch), x, r.y + r.h + 10, { align: 'center', color: col('--muted'), size: 10 });
        errbar(ctx, x - slot * 0.18, sy(c.tf_change - c.tf_err), sy(c.tf_change + c.tf_err), color);
        mark(ctx, SHAPE[wall], x - slot * 0.18, sy(c.tf_change), 5, color);
        st.hits.push({ x: x - slot * 0.18, y: sy(c.tf_change), html: tt(`${c.id} · trigger-free, 24 days`, [`<b>${sgn(c.tf_change)} ± ${fmt(c.tf_err)} %</b>`]) });
        if (!c.mm_threshold_limited) {
          errbar(ctx, x + slot * 0.18, sy(c.mm_change - c.mm_err), sy(c.mm_change + c.mm_err), color);
          mark(ctx, SHAPE[wall], x + slot * 0.18, sy(c.mm_change), 3.6, color, true);
          st.hits.push({ x: x + slot * 0.18, y: sy(c.mm_change), html: tt(`${c.id} · MM-tagged, 14 days`, [`<b>${sgn(c.mm_change)} ± ${fmt(c.mm_err)} %</b>`, `relative to the common mode <b>${sgn(c.mm_rel)} %</b>`]) });
        }
        if (DRIFT.has(c.id)) text(ctx, c.id, x + slot * 0.5, sy(c.tf_change), { color: col('--ink'), weight: 600 });
      }
    });
    legend('leg-change', [{ type: 'mark', shape: 'o', color: col('--ink-2'), label: 'trigger-free, 17 Jul – 10 Aug' }, { type: 'mark', shape: 'o', color: col('--ink-2'), open: true, label: 'MM-tagged, 27 Jul – 10 Aug' }, ...WALLS.map(x => ({ type: 'mark', shape: SHAPE[x], color: wc(x), label: 'wall ' + x }))]);
  });

  chart('c-common', 'response', 0.62, (ctx, w, h, st) => {
    const t = J.common.t.map(day), y = J.common.pct, r = rect(w, h);
    const yr = yRange(y, 0.15);
    const { sx, sy } = frame(ctx, r, { min: t[0] - 432e5, max: t[t.length - 1] + 432e5, time: true }, { min: yr.min, max: yr.max, label: 'common response (%)', fmt: v => v.toFixed(1) });
    line(ctx, t.map((x, i) => [sx(x), sy(y[i])]), col('--ink-2'), 1.6);
    t.forEach((x, i) => { mark(ctx, 'o', sx(x), sy(y[i]), 3, col('--ink')); st.hits.push({ x: sx(x), y: sy(y[i]), html: tt(new Date(x).toISOString().slice(0, 16).replace('T', ' '), [`<b>${sgn(y[i], 2)} %</b>`]) }); });
  });

  chart('c-hour', 'response', 0.62, (ctx, w, h, st) => {
    const y = J.common.hour, e = J.common.hour_err, r = rect(w, h);
    const yr = yRange(y.map((v, i) => v + e[i]).concat(y.map((v, i) => v - e[i])), 0.12);
    const { sx, sy } = frame(ctx, r, { min: -0.5, max: 23.5, ticks: [0, 3, 6, 9, 12, 15, 18, 21], fmt: v => String(v).padStart(2, '0') + 'h', label: 'hour of the day (local)' },
      { min: yr.min, max: yr.max, label: 'common response (%)', fmt: v => v.toFixed(1) });
    line(ctx, y.slice(0, 24).map((v, i) => [sx(i), sy(v)]), col('--ink-2'), 1.6);
    y.slice(0, 24).forEach((v, i) => {
      errbar(ctx, sx(i), sy(v - e[i]), sy(v + e[i]), col('--ink-2'));
      mark(ctx, 'o', sx(i), sy(v), 3.4, col('--ink'));
      st.hits.push({ x: sx(i), y: sy(v), html: tt(`${String(i).padStart(2, '0')}:00–${String(i + 1).padStart(2, '0')}:00`, [`<b>${sgn(v, 2)} ± ${e[i].toFixed(2)} %</b>`]) });
    });
  });

  /* ---------------------------------------------------------------- noise tab */
  function wallExcess() {
    // per run and wall: median over the wall's SiPMs (C2, D7 left out) of rms^2 - floor^2
    const N = J.noise, out = {};
    for (const wall of WALLS) {
      out[wall] = N.phi.map((p, i) => {
        const v = [1, 2, 3, 4, 5, 6, 7, 8].map(c => wall + c).filter(id => !DRIFT.has(id))
          .map(id => N.rms[id][i]).filter(x => x != null).map(x => x * x - N.floor[i] * N.floor[i]);
        return [p, median(v), N.epoch[i], i];
      }).filter(q => q[1] != null);
    }
    return out;
  }
  function fit(pts) {
    const n = pts.length; if (n < 3) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n;
    return { a, b, lo: Math.min(...pts.map(p => p[0])), hi: Math.max(...pts.map(p => p[0])) };
  }
  chart('c-dose', 'noise', w => (w > 620 ? 0.46 : 0.8), (ctx, w, h, st) => {
    const W = wallExcess(), r = rect(w, h, { l: 54, r: 14, t: 10, b: 44 });
    const all = Object.values(W).flat().map(q => q[1]);
    const { sx, sy } = frame(ctx, r, { min: 0, max: 4.6, label: 'protons on target since 1 July (10¹⁸)' },
      { min: Math.min(-0.05, ...all), max: Math.max(...all) * 1.08, label: 'excess variance (mV²)', lpad: 44, fmt: v => v.toFixed(1) });
    for (const wall of WALLS) {
      const color = wc(wall);
      for (const ep of [1, 2]) {
        const f = fit(W[wall].filter(q => q[2] === ep)); if (!f) continue;
        const lo = (ep === 1 && 'CD'.includes(wall)) ? -f.a / f.b : f.lo;
        line(ctx, [[sx(lo), sy(f.a + f.b * lo)], [sx(f.lo), sy(f.a + f.b * f.lo)]], color, 1.2, [3, 3]);
        line(ctx, [[sx(f.lo), sy(f.a + f.b * f.lo)], [sx(f.hi), sy(f.a + f.b * f.hi)]], color, 1.6);
      }
      W[wall].forEach(([p, v, , i]) => {
        mark(ctx, SHAPE[wall], sx(p), sy(v), 2.8, color);
        st.hits.push({ x: sx(p), y: sy(v), html: tt(`wall ${wall} · run ${J.noise.run[i]} · ${dstr(day(J.noise.t[i]))}`, [`excess <b>${v.toFixed(3)} mV²</b>`, `${p.toFixed(2)} × 10¹⁸ protons`]) });
      });
      const last = W[wall][W[wall].length - 1];
      text(ctx, wall, sx(last[0]) + 6, sy(last[1]), { color: col('--ink'), weight: 650 });
    }
    // the 22 July step of the electronics floor
    const ph = J.noise.phi[J.noise.epoch.indexOf(2)];
    ctx.save(); ctx.strokeStyle = col('--axis'); ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(sx(ph), r.y); ctx.lineTo(sx(ph), r.y + r.h); ctx.stroke(); ctx.restore();
    text(ctx, '22 Jul: floor steps', sx(ph) + 4, r.y + 8, { color: col('--muted'), size: 10.5 });
    legend('leg-dose', WALLS.map(x => ({ type: 'mark', shape: SHAPE[x], color: wc(x), label: 'wall ' + x }))
      .concat([{ label: 'fit', color: col('--ink-2') }, { label: 'C and D extrapolated to zero', color: col('--ink-2'), dash: true }]));
  });

  chart('c-abs', 'noise', 0.62, (ctx, w, h, st) => {
    const N = J.noise, t = N.t.map(day), r = rect(w, h);
    const ids = Object.keys(N.rms), sip = N.phi.map((_, i) => median(ids.map(id => N.rms[id][i])));
    const vals = sip.concat(N.floor, N.liq).filter(v => v != null);
    const { sx, sy } = frame(ctx, r, { min: t[0] - 864e5, max: t[t.length - 1] + 864e5, time: true },
      { min: Math.min(...vals) * 0.92, max: Math.max(...vals) * 1.05, label: 'baseline rms (mV)', fmt: v => v.toFixed(2) });
    const sets = [[sip, col('--ink'), 'o', 'wall SiPMs, median of 32'], [N.floor, col('--muted'), 's', 'plastic PMTs, median of 8'], [N.liq, col('--axis'), 'd', 'liquid PMTs, median of 4']];
    for (const [y, color, sh, lab] of sets) t.forEach((x, i) => {
      if (y[i] == null) return;
      mark(ctx, sh, sx(x), sy(y[i]), 2.6, color);
      st.hits.push({ x: sx(x), y: sy(y[i]), html: tt(`run ${N.run[i]} · ${dstr(x)}`, [`${lab} <b>${y[i].toFixed(3)} mV</b>`]) });
    });
    legend('leg-abs', sets.map(([, color, sh, lab]) => ({ type: 'mark', shape: sh, color, label: lab })));
  });

  chart('c-scatter', 'noise', 0.62, (ctx, w, h, st) => {
    const r = rect(w, h), C = J.channels;
    const { sx, sy } = frame(ctx, r, { min: -0.05, max: 0.85, label: 'excess on 9–10 July (mV²)' },
      { min: -0.03, max: 0.13, label: 'growth (mV² per 10¹⁸ p)', fmt: v => v.toFixed(2) });
    for (const c of C) {
      const x = sx(c.excess_start), y = sy(c.slope2), color = wc(c.wall);
      errbar(ctx, x, sy(c.slope2 - c.slope2_err), sy(c.slope2 + c.slope2_err), color);
      mark(ctx, SHAPE[c.wall], x, y, c.id === st.hi ? 5.5 : 4.2, color);
      st.hits.push({ x, y, key: c.id, html: tt(c.id, [`excess on 9–10 Jul <b>${c.excess_start.toFixed(3)} mV²</b>`, `growth <b>${c.slope2.toFixed(3)} ± ${c.slope2_err.toFixed(3)}</b> mV²/10¹⁸ p`]) });
      if (DRIFT.has(c.id) || c.noisy_start) text(ctx, c.id, x + 7, y + (c.id === 'C2' ? -8 : c.id === 'D7' ? 8 : 0), { color: col('--ink'), weight: 600 });
    }
    legend('leg-scatter', WALLS.map(x => ({ type: 'mark', shape: SHAPE[x], color: wc(x), label: 'wall ' + x })));
  });

  function projTable() {
    const rows = J.walls.map(w => {
      const ids = J.channels.filter(c => c.wall === w.wall);
      const minMip = Math.min(...ids.map(c => c.mip_end)), maxProj = w.rms_proj_max;
      return `<tr><td><b>Wall ${w.wall}</b></td><td>${w.excess_start.toFixed(2)}</td><td>${w.excess_end.toFixed(2)}</td>
        <td>${w.slope1.toFixed(3)} ± ${w.slope1_err.toFixed(3)}</td><td>${w.slope2.toFixed(3)} ± ${w.slope2_err.toFixed(3)}</td>
        <td>${w.rms_start.toFixed(2)}</td><td>${w.rms_end.toFixed(2)}</td><td>${w.rms_proj.toFixed(2)} (max ${maxProj.toFixed(2)})</td>
        <td>${fmt(minMip)}</td><td>${(minMip / maxProj).toFixed(0)}×</td></tr>`;
    }).join('');
    $('proj-table').innerHTML = `<thead><tr><th>Wall</th><th>excess 9 Jul (mV²)</th><th>excess 10 Aug (mV²)</th>
      <th>growth to 21 Jul</th><th>growth from 22 Jul</th><th>rms 9 Jul (mV)</th><th>rms 10 Aug (mV)</th>
      <th>rms + 1 campaign (mV)</th><th>smallest MIP, one end (mV)</th><th>MIP / noise, worst case</th></tr></thead><tbody>${rows}</tbody>`;
  }

  /* ---------------------------------------------------------------- efficiency tab */
  chart('c-eff', 'efficiency', 0.7, (ctx, w, h, st) => {
    const r = rect(w, h);
    const labels = J.walls[0].eff.map(e => `${dstr(day(e.frm))} – ${dstr(day(e.to))}`);
    const { sx, sy } = frame(ctx, r, { min: -0.5, max: labels.length - 0.5, ticks: labels.map((_, i) => i), fmt: i => labels[i] },
      { min: 75, max: 100, label: 'tracks with both ends fired (%)', ticks: [75, 80, 85, 90, 95, 100] });
    J.walls.forEach((wall, k) => {
      const off = (k - 1.5) * 0.09, color = wc(wall.wall);
      line(ctx, wall.eff.map((e, i) => [sx(i + off), sy(100 * e.eff)]), color, 1.6);
      wall.eff.forEach((e, i) => {
        errbar(ctx, sx(i + off), sy(100 * (e.eff - e.err)), sy(100 * (e.eff + e.err)), color);
        mark(ctx, SHAPE[wall.wall], sx(i + off), sy(100 * e.eff), 4.2, color);
        st.hits.push({ x: sx(i + off), y: sy(100 * e.eff), html: tt(`wall ${wall.wall} · ${labels[i]}`, [`<b>${(100 * e.eff).toFixed(1)} ± ${(100 * e.err).toFixed(1)} %</b>`, `${e.n.toLocaleString()} tracks`, `group sum above threshold ${(100 * e.eff_pass).toFixed(1)} %`]) });
      });
      const l = wall.eff[wall.eff.length - 1];
      text(ctx, wall.wall, sx(wall.eff.length - 1 + off) + 10, sy(100 * l.eff), { color: col('--ink'), weight: 650 });
    });
    legend('leg-eff', WALLS.map(x => ({ type: 'mark', shape: SHAPE[x], color: wc(x), label: 'wall ' + x })));
  });

  chart('c-gsum', 'efficiency', 0.7, (ctx, w, h, st) => {
    const r = rect(w, h), slot = r.w / (16 + 3 * 0.8);
    const xpos = (k, g) => r.x + (k * 4 + k * 0.8 + g + 0.5) * slot;
    const { sy } = frame(ctx, r, { min: 0, max: 1, ticks: [] }, { min: 0, max: 80, label: 'MIP, both ends summed (mV)', ticks: [0, 20, 40, 60, 80] });
    J.walls.forEach((wall, k) => {
      const color = wc(wall.wall);
      ctx.save(); ctx.strokeStyle = col('--ink-2'); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(xpos(k, 0) - slot * 0.45, sy(wall.thr)); ctx.lineTo(xpos(k, 3) + slot * 0.45, sy(wall.thr)); ctx.stroke(); ctx.restore();
      text(ctx, `Wall ${wall.wall}`, xpos(k, 1.5), r.y + r.h + 24, { align: 'center', color: col('--ink'), weight: 600 });
      for (let g = 0; g < 4; g++) {
        const x = xpos(k, g), a = wall.group_sum_start[g], b = wall.group_sum_end[g];
        text(ctx, 'g' + (g + 1), x, r.y + r.h + 9, { align: 'center', color: col('--muted'), size: 10 });
        mark(ctx, SHAPE[wall.wall], x - slot * 0.16, sy(a), 4, color, true);
        mark(ctx, SHAPE[wall.wall], x + slot * 0.16, sy(b), 4, color);
        st.hits.push({ x, y: sy(b), html: tt(`wall ${wall.wall} group ${g + 1}`, [`start <b>${a.toFixed(1)} mV</b>`, `end <b>${b.toFixed(1)} mV</b>`, `threshold <b>${wall.thr} mV</b>`]) });
      }
    });
    legend('leg-gsum', [{ type: 'mark', shape: 'o', color: col('--ink-2'), open: true, label: 'start, 27–29 Jul' }, { type: 'mark', shape: 'o', color: col('--ink-2'), label: 'end, 7–10 Aug' }, { label: 'trigger threshold', color: col('--ink-2'), dash: true }]);
  });

  /* ---------------------------------------------------------------- boot */
  fetch(document.querySelector('link[rel=stylesheet]').href.replace(/style\.css.*$/, 'data/x17-sipm.json'))
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(data => {
      J = data;
      J.channels.forEach(c => { CH[c.id] = c; });
      fillStats(); wallCards(); renderMap(); buildPicker(); buildTable(); projTable();
      fromHash();
    })
    .catch(err => {
      const p = document.createElement('p');
      p.className = 'chart-fallback';
      p.textContent = `The data of this page (data/x17-sipm.json) did not load: ${err.message}. The text above still holds.`;
      document.getElementById('body').prepend(p);
    });
})();
