/* Everything Is Fine: Surviving TU/e: projector page (/host). Live overview of an anonymous classroom session. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let D = null, E = null, snap = null, es = null;

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const SVGNS = 'http://www.w3.org/2000/svg';
  // Same line-icon language as the game (24px grid, square-cut stroke).
  const ICONS = {
    battery: 'M3 7h16v10H3zM21 10v4M6 10v4',
    hunger: 'M3 11h18a9 8 0 0 1-18 0zM9 4v3M13 4v3',
    stress: 'M2 13h4l2-6 4 12 3-9 2 3h5',
    money: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15 8.8a4 4 0 1 0 0 6.4M7 11h6M7 13.5h6'
  };
  function icon(name, cls) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', cls || 'ico'); svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', ICONS[name]); svg.append(p);
    return svg;
  }

  // ---------- stats: which one is lowest, and is it in the danger zone? ----------
  // Danger lines are the game's own: the HUD's battery zone, hangry, the stress line that changes the
  // outcome, and a wallet too thin for most paid options. "Headroom" is the distance to that line as a
  // share of the healthy range, so stats on different scales compare fairly. <= 0 means critical.
  let STATS = [];
  function buildStats() {
    const startMoney = D.start.stats.money;
    STATS = [
      { k: 'battery', label: 'Battery', head: (s) => (s.battery - 20) / 80, say: (s) => s.battery + '%' },
      { k: 'hunger', label: 'Hunger', head: (s) => (D.tick.hangryAt - s.hunger) / D.tick.hangryAt, say: (s) => s.hunger + '%' },
      { k: 'stress', label: 'Stress', head: (s) => (D.thresholds.stressHigh - s.stress) / D.thresholds.stressHigh, say: (s) => s.stress + '%' },
      { k: 'money', label: 'Wallet', head: (s) => (s.money - 2.5) / (startMoney - 2.5), say: (s) => '€' + Number(s.money).toFixed(2) }
    ];
  }
  function lowest(stats) {
    if (!stats || stats.battery === null || stats.battery === undefined) return null;
    let best = null;
    for (const st of STATS) {
      const v = st.head(stats);
      if (best === null || v < best.v) best = { st, v };
    }
    return { k: best.st.k, label: best.st.label, critical: best.v <= 0 };
  }

  // ---------- timeline stops: one column per moment of the day, in play order ----------
  let STOPS = [];
  function buildStops() {
    STOPS = [{ time: D.start.time, label: D.start.time, sub: 'Start' }];
    for (const f of D.flow) {
      const sc = (f.type === 'scene' && D.scenes[f.id]) || (f.type === 'micro' && D.micro[f.id]);
      if (sc && sc.time && !STOPS.some((s) => s.time === sc.time)) STOPS.push({ time: sc.time, label: sc.time });
    }
    STOPS.push({ time: 'done', label: D.start.deadline, sub: 'Done', done: true });
  }
  const toMin = (t) => { const [a, b] = String(t).split(':').map(Number); return a * 60 + b; };
  function stopIndex(p) {
    if (p.outcome) return STOPS.length - 1;
    const exact = STOPS.findIndex((s) => s.time === p.time);
    if (exact >= 0) return exact;
    // Between stops (e.g. 16:45, the walk to submit): the last stop already reached.
    let idx = 0;
    STOPS.forEach((s, i) => { if (!s.done && toMin(s.time) <= toMin(p.time)) idx = i; });
    return idx;
  }

  // ---------- render ----------
  const PHASE_LABEL = { live: 'Live · playing', outcomes: 'Outcomes on screen · phones waiting', reveal: 'Reveal · phones follow along' };

  function render() {
    if (!snap || !D) return;
    const ps = snap.players;
    const done = ps.filter((p) => p.outcome);
    const playing = ps.filter((p) => !p.outcome && !p.away);
    $('n-joined').textContent = ps.length;
    $('n-playing').textContent = playing.length;
    $('n-done').textContent = done.length;
    $('phase-label').textContent = PHASE_LABEL[snap.phase] || '';
    document.querySelectorAll('[data-phase]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.phase === snap.phase ? 'true' : 'false'));
    document.body.dataset.phase = snap.phase;
    $('view-live').hidden = snap.phase !== 'live';
    $('view-outcomes').hidden = snap.phase !== 'outcomes';
    $('view-reveal').hidden = snap.phase !== 'reveal';
    $('reveal-nav').hidden = snap.phase !== 'reveal';
    if (snap.phase === 'live') renderLive(ps);
    else if (snap.phase === 'outcomes') renderOutcomes(ps);
    else renderReveal();
  }

  // ---------- reveal: hold, intro, then per principle the moment, then the same moment with the cue, name and class counts revealed, results ----------
  let STEPS = [];
  const curStep = () => Math.max(0, Math.min(STEPS.length - 1, snap ? snap.step | 0 : 0));
  // Templates differ per player (where they started, the gift they got); the projector shows a neutral version.
  function hostCtx() {
    const g = D.programmes.genericName;
    return { AppName: D.appName, programme: g, Programme: g.charAt(0).toUpperCase() + g.slice(1), ProgrammeStudents: 'Students from ' + g,
      space: '[where you started]', giftPhrase: 'helped you earlier' };
  }
  const unquote = (t) => t.replace(/^[“"]|[”"]$/g, '').trim();
  function sceneFor(p) { const id = Object.keys(D.scenes).find((k) => D.scenes[k].principle === p); return { id, sc: D.scenes[id] }; }
  // The cue line and the option it came with, for one scene variant.
  function cueOf(v) {
    const c = hostCtx();
    const cueOpt = v.options.find((o) => o.isCue);
    let text = null;
    (v.prompt || []).forEach((pr) => { if (Array.isArray(pr)) pr.forEach((seg) => { if (seg.cue) text = seg.text; }); });
    if (!text && cueOpt) { const l = cueOpt.lines.find((x) => x.cue); if (l) text = l.text; }
    return { text: text ? unquote(E.fill(text, c)) : '', option: cueOpt ? E.fill(cueOpt.title, c) : '' };
  }
  const pct = (a, n) => (n ? Math.round((a / n) * 100) : 0);
  const one = (x) => (Math.round(x * 10) / 10).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // Two bars on one scale (0..n): picked the cue (solid) vs what random picking would give (outline).
  // compact: no row labels (the results legend names the two bars).
  function compareBars(t, big, compact) {
    const X = D.session.projector;
    const n = t.n;
    const row = (cls, label, val, w) => h('div', { class: 'cmp-row ' + cls },
      compact ? null : h('span', { class: 'cmp-l' }, label),
      h('div', { class: 'cmp-track' }, h('i', { style: `width:${n ? Math.min(100, (w / n) * 100) : 0}%` })),
      h('b', { class: 'cmp-v' }, val));
    return h('div', { class: 'cmp' + (big ? ' big' : '') + (compact ? ' compact' : '') },
      row('real', X.chose, E.fill(X.of, { chosen: t.chosen, n }) + ` (${pct(t.chosen, n)}%)`, t.chosen),
      row('rand', X.random, `≈ ${one(t.expected)} (${pct(t.expected, n)}%)`, t.expected));
  }

  function renderReveal() {
    const view = $('view-reveal');
    const i = curStep();
    const st = STEPS[i];
    $('step-label').textContent = `${i + 1} / ${STEPS.length}`;
    $('btn-prev').disabled = i === 0;
    $('btn-next').disabled = i === STEPS.length - 1;
    $('phase-label').textContent = PHASE_LABEL.reveal + ` · ${i + 1} of ${STEPS.length}`;
    const key = i + ':' + JSON.stringify(snap.cues);
    if (view.dataset.key === key) return; // no change: keep the hold animation from restarting
    const fresh = view.dataset.step !== String(i);
    view.dataset.key = key; view.dataset.step = String(i);
    view.className = 'view reveal-view rvs-' + st.kind + (st.kind === 'cue' ? ' rv-pending' : '') + (fresh ? ' fresh' : '');
    view.replaceChildren(...revealContent(st));
    fitReveal();
  }

  function revealContent(st) {
    const R = D.reveal;
    const X = D.session.projector;
    if (st.kind === 'hold') {
      const H = R.hold;
      return [h('p', { class: 'rv-huge l1' }, H.title), h('p', { class: 'rv-line l2' }, H.managing),
        h('ul', { class: 'rv-items l3' }, H.items.map((x) => h('li', null, x))),
        h('p', { class: 'rv-line l4' }, H.another)];
    }
    if (st.kind === 'intro') {
      return [h('p', { class: 'kicker' }, 'What just happened'),
        h('div', { class: 'rv-intro' }, R.intro.map((t, k) => h('p', { class: k === 1 ? 'rv-strong' : null }, t)))];
    }
    if (st.kind === 'results') return resultsContent();

    const p = st.principle;
    const P = D.principles[p];
    const { sc } = sceneFor(p);
    // The cue and name steps share one layout: the cue step is the name step with the cue outline, the marked cue
    // line, the principle and the picks hidden (.rv-pending), so the click only reveals and nothing moves.
    const c = hostCtx();
    const progress = h('div', { class: 'rv-progress', 'aria-label': `Principle ${st.index + 1} of 7` },
      STEPS.filter((x) => x.kind === 'cue').map((_, k) => h('i', { class: k <= st.index ? 'on' : null })));
    const out = [];

    // The whole moment as the players met it: the situation, the cue marked, every option with its lines.
    // The option that carried the cue is outlined (once revealed), so nobody needs their phone to follow.
    let where;
    let scene;
    if (sc.variantBy === 'priority') {
      where = `${sc.time} · ${X.commitmentLead}`;
      scene = h('div', { class: 'rv-variants' }, D.priority.options.map((o) => {
        const v = sc.variants[o.id];
        return h('div', { class: 'rv-variant' },
          h('p', { class: 'kicker' }, '09:41 · ' + o.title + ' → ' + v.title),
          h('div', { class: 'rv-opts compact' }, v.options.map((opt) => optionCard(opt, true))));
      }));
    } else {
      const cue = cueOf(sc);
      where = E.fill(P.where, Object.assign({}, c, { time: sc.time, cueOption: cue.option, variantTitle: sc.title }));
      const parts = [];
      if (p === 'reciprocity') {
        // What the app gave each player at 09:48 depended on where they started.
        const gifts = D.scenes.space.options.filter((o) => o.gift);
        parts.push(h('div', { class: 'rv-gifts' }, h('p', { class: 'kicker' }, X.giftLead || '09:48 · Where you started, the app gave you'),
          h('ul', null, gifts.map((o) => h('li', null, h('b', null, E.fill(o.title, c) + ': '), o.gift.toast)))));
      }
      parts.push(h('div', { class: 'rv-prompt' }, (sc.prompt || []).map((pr) => h('p', null, promptLine(pr)))));
      parts.push(h('div', { class: 'rv-opts' }, sc.options.map((opt) => optionCard(opt, false))));
      scene = h('div', { class: 'rv-scene' }, parts);
    }
    out.push(h('div', { class: 'rv-head' }, progress, h('p', { class: 'kicker' }, where, sc.title && !sc.variantBy ? ' · ' + E.fill(sc.title, c) : null)), scene);

    const t = (snap.cues || {})[p] || { n: 0, chosen: 0, expected: 0 };
    out.push(h('div', { class: 'rv-answer rv-reveal' },
      h('div', { class: 'rv-name' }, h('p', { class: 'rv-pname' }, P.name), h('p', null, P.explain),
        P.taxonomy ? h('p', { class: 'rv-small' }, P.taxonomy) : null),
      h('div', { class: 'rv-class' },
        h('p', { class: 'kicker' }, E.fill(X.players, { n: t.n })),
        t.n ? compareBars(t, true) : h('p', { class: 'note' }, X.noneYet),
        P.context ? h('p', { class: 'rv-small' }, P.context) : null)));
    return out;
  }

  // A prompt paragraph: plain text, or segments where the cue segment is marked.
  function promptLine(pr) {
    const c = hostCtx();
    if (!Array.isArray(pr)) return E.fill(pr, c);
    return pr.map((seg) => (seg.cue ? h('mark', { class: 'rv-cue' }, E.fill(seg.text, c)) : E.fill(seg.text, c)));
  }
  // One option as the players saw it (fixed price/time line first), cue line marked. Compact (commitment's four
  // variants) drops the plain lines to make room for the class counts.
  function optionCard(opt, compact) {
    const c = hostCtx();
    const lines = opt.lines.filter((l) => l.fixed).concat(opt.lines.filter((l) => !l.fixed));
    return h('div', { class: 'rv-opt' + (opt.isCue ? ' is-cue' : '') },
      h('p', { class: 'rv-opt-t' }, E.fill(opt.title, c)),
      h('ul', null, lines.map((l) => (compact && !l.cue && !l.fixed ? null : h('li', { class: l.fixed ? 'fixed' : null }, l.cue ? h('mark', { class: 'rv-cue' }, E.fill(l.text, c)) : E.fill(l.text, c))))));
  }

  // Shrink the reveal's type until everything fits on the screen (nothing is ever cut off or scrolled).
  function fitReveal() {
    const view = $('view-reveal');
    if (view.hidden) return;
    let s = 1;
    view.style.setProperty('--fit', s);
    while (s > 0.5 && view.scrollHeight > view.clientHeight + 1) {
      s -= 0.05;
      view.style.setProperty('--fit', s);
    }
  }

  function resultsContent() {
    const X = D.session.projector;
    const cues = snap.cues || {};
    const order = STEPS.filter((x) => x.kind === 'cue').map((x) => x.principle);
    const tot = order.reduce((a, p) => { const t = cues[p] || { n: 0, chosen: 0, expected: 0 };
      return { n: a.n + t.n, chosen: a.chosen + t.chosen, expected: a.expected + t.expected }; }, { n: 0, chosen: 0, expected: 0 });
    const players = (cues[order[0]] || { n: 0 }).n;
    const ratio = tot.expected ? tot.chosen / tot.expected : 0;
    const head = h('div', { class: 'rv-totals' },
      h('div', null, h('p', { class: 'kicker' }, X.resultsTotal), h('p', { class: 'rv-big' }, tot.chosen), h('p', { class: 'note' }, `of ${tot.n} choices · ` + E.fill(X.players, { n: players }))),
      h('div', null, h('p', { class: 'kicker' }, X.resultsRandom), h('p', { class: 'rv-big rand' }, '≈ ' + one(tot.expected)), h('p', { class: 'note' }, X.random)),
      tot.expected ? h('div', { class: 'rv-ratio' }, h('p', null, ratio >= 1.05 ? E.fill(X.resultsRatio, { r: one(ratio) }) : ratio <= 0.95 ? X.resultsBelow : 'About what chance would give')) : null);
    const legend = h('div', { class: 'cmp-legend' }, h('span', { class: 'real' }, h('i'), X.chose), h('span', { class: 'rand' }, h('i'), X.random));
    const rows = h('div', { class: 'rv-rows' }, order.map((p) => {
      const t = cues[p] || { n: 0, chosen: 0, expected: 0 };
      return h('div', { class: 'rv-prow' }, h('p', { class: 'rv-prow-name' }, D.principles[p].name), compareBars(t, false, true));
    }));
    return [h('div', { class: 'view-head' }, h('h2', null, X.resultsTitle), legend), head,
      players ? rows : h('p', { class: 'note' }, X.noneYet), h('p', { class: 'note rv-foot' }, X.resultsNote)];
  }

  async function setStep(n) {
    if (!snap || snap.phase !== 'reveal') return;
    const step = Math.max(0, Math.min(STEPS.length - 1, n));
    if (step === curStep()) return;
    snap.step = step; render(); // feels instant on the projector; the stream confirms
    try { await api('api/host/step', { step }); } catch (e) { /* shown by stream */ }
  }

  function renderLive(ps) {
    const cols = STOPS.map(() => []);
    for (const p of ps) cols[stopIndex(p)].push(p);
    // Critical players first so they sit at the bottom of each column, where the eye lands.
    const rank = (p) => (p.outcome ? 2 : p._low && p._low.critical ? 0 : 1) + (p.away ? 3 : 0);
    ps.forEach((p) => { p._low = p.outcome ? null : lowest(p.stats); });
    cols.forEach((c) => c.sort((a, b) => rank(a) - rank(b) || a.n - b.n));

    const tl = $('timeline');
    const max = Math.max(1, ...cols.map((c) => c.length));
    // Size dots so the busiest column still fits.
    const colW = Math.max(40, (tl.clientWidth || 1200) / STOPS.length - 6);
    const plotH = Math.max(120, (tl.clientHeight || 500) - 70);
    let d = 34;
    for (; d > 8; d -= 2) {
      const per = Math.max(1, Math.floor((colW + 4) / (d + 4)));
      if (Math.ceil(max / per) * (d + 4) <= plotH) break;
    }
    tl.style.setProperty('--dot', d + 'px');

    tl.innerHTML = '';
    const playingNow = ps.filter((p) => !p.outcome && !p.away).length;
    tl.setAttribute('aria-label', `${ps.length} players. ` + STOPS.map((s, i) => cols[i].length ? `${cols[i].length} at ${s.sub || s.label}` : null).filter(Boolean).join(', '));
    STOPS.forEach((s, i) => {
      const c = cols[i];
      const dots = c.map((p) => {
        const low = p._low;
        const crit = low && low.critical;
        return h('span', {
          class: 'dot' + (crit ? ' crit' : '') + (p.outcome ? ' done' : '') + (p.away ? ' away' : ''),
          title: p.outcome ? 'Done' : low ? `Lowest: ${low.label}` : ''
        }, crit && d >= 16 ? icon(low.k) : null);
      });
      tl.append(h('div', { class: 'col' + (s.done ? ' col-done' : '') + (c.length ? '' : ' empty') },
        h('span', { class: 'col-n' }, c.length ? c.length : ''),
        h('div', { class: 'col-dots' }, dots),
        h('span', { class: 'col-t' }, s.label),
        s.sub ? h('span', { class: 'col-sub' }, s.sub) : null));
    });

    // Critically low: one count per stat, counting each player once (their lowest stat).
    const counts = {};
    ps.forEach((p) => { if (!p.outcome && !p.away && p._low && p._low.critical) counts[p._low.k] = (counts[p._low.k] || 0) + 1; });
    $('low-list').innerHTML = '';
    STATS.forEach((st) => {
      const n = counts[st.k] || 0;
      $('low-list').append(h('li', { class: n ? 'hot' : null },
        h('span', { class: 'chip' }, icon(st.k)), h('span', { class: 'low-l' }, st.label), h('b', null, n)));
    });
    const away = ps.filter((p) => p.away && !p.outcome).length;
    $('live-note').textContent = ps.length
      ? `${playingNow} playing` + (away ? ` · ${away} inactive for a few minutes` : '')
      : 'Waiting for the first phone to join…';
  }

  const GRID = [
    { label: `Project ${'{strong}'}%+`, sub: 'submitted, strong', cells: ['hero', 'legend'] },
    { label: `Project ${'{submit}'}–${'{strongMinus}'}%`, sub: 'submitted', cells: ['balanced', 'disaster'] },
    { label: `Project under ${'{submit}'}%`, sub: 'not submitted', cells: ['chilled', 'survival'] }
  ];
  function renderOutcomes(ps) {
    const T = D.thresholds;
    const vars = { strong: T.strong, submit: T.submit, strongMinus: T.strong - 1 };
    const fillV = (s) => s.replace(/\{(\w+)\}/g, (m, k) => vars[k]);
    const done = ps.filter((p) => p.outcome);
    const by = {};
    done.forEach((p) => { by[p.outcome] = (by[p.outcome] || 0) + 1; });
    const top = Math.max(0, ...Object.values(by));
    const grid = $('outcome-grid');
    grid.innerHTML = '';
    grid.append(h('span'), h('p', { class: 'kicker gh' }, `Stress under ${T.stressHigh}%`), h('p', { class: 'kicker gh' }, `Stress ${T.stressHigh}%+`));
    for (const row of GRID) {
      grid.append(h('div', { class: 'rh' }, h('p', { class: 'kicker' }, fillV(row.label)), h('p', { class: 'note' }, row.sub)));
      for (const id of row.cells) {
        const oc = D.outcomes[id];
        const n = by[id] || 0;
        grid.append(h('div', { class: 'cell' + (n && n === top ? ' top' : '') + (n ? '' : ' zero') },
          h('p', { class: 'oc-title' }, h('span', { class: 'emoji', 'aria-hidden': 'true' }, oc.emoji), oc.title),
          h('p', { class: 'oc-n' }, n),
          h('div', { class: 'oc-dots', 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('i')))));
      }
    }
    const submitted = done.filter((p) => p.stats && p.stats.project >= T.submit).length;
    const still = ps.filter((p) => !p.outcome && !p.away).length;
    $('out-note').textContent = done.length
      ? `${submitted} of ${done.length} submitted` + (still ? ` · ${still} still playing` : '')
      : `Nobody has finished yet` + (still ? ` · ${still} still playing` : '');
  }

  // ---------- briefing: objective + how to read the stat bars ----------
  // Same bars as the phone HUD (app.js HUD_CELLS), drawn big at the starting values, with the HUD legend copy.
  const fillT = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  function buildBrief() {
    const o = D.opening, L = D.hud, T = D.thresholds, S = D.start.stats;
    const vars = { submit: T.submit, hangry: D.tick.hangryAt, stressHigh: T.stressHigh };
    $('brief-sub').textContent = o.sub;
    $('brief-lines').replaceChildren(...o.lines.map((l) => h('p', null, l)));
    $('brief-obj-label').textContent = o.objectiveLabel;
    $('brief-obj').textContent = o.objective;
    const rows = [
      { k: 'time', label: 'Time', val: D.start.time, pct: 0, more: `Ends at ${D.start.deadline}` },
      { k: 'project', label: 'Project', val: S.project + '%', pct: S.project, goalAt: T.submit, more: 'Higher is better' },
      { k: 'battery', label: 'Battery', val: S.battery + '%', pct: S.battery, lowAt: 20, more: 'Higher is better' },
      { k: 'money', label: 'Wallet', val: '€' + S.money, pct: null, more: '' },
      { k: 'hunger', label: 'Hunger', val: S.hunger + '%', pct: S.hunger, highAt: D.tick.hangryAt, more: 'Lower is better' },
      { k: 'stress', label: 'Stress', val: S.stress + '%', pct: S.stress, highAt: T.stressHigh, more: 'Lower is better' }
    ];
    $('brief-rows').replaceChildren(...rows.map((r) => {
      let bar = h('div', { class: 'bbar nobar' }, h('span', { class: 'bbar-note' }, r.more));
      if (r.pct !== null) {
        bar = h('div', { class: 'bbar', 'aria-hidden': 'true' }, h('i', { style: `width:${r.pct}%` }));
        if (r.lowAt !== undefined) bar.append(h('span', { class: 'zone', style: `left:0;width:${r.lowAt}%` }));
        if (r.highAt !== undefined) bar.append(h('span', { class: 'zone', style: `left:${r.highAt}%;width:${100 - r.highAt}%` }));
        if (r.goalAt !== undefined) bar.append(h('span', { class: 'goal', style: `left:${r.goalAt}%` }));
      }
      return h('div', { class: 'brow' },
        h('div', { class: 'brow-head' }, h('span', { class: 'brow-l' }, r.label), h('span', { class: 'brow-v' }, r.val)),
        bar,
        h('p', { class: 'brow-x' }, fillT(L.legend[r.k] || '', vars)));
    }));
    $('brief-key').textContent = L.key;
  }
  // The briefing opens first once per session (per tab); "Briefing" brings it back.
  const BRIEF_KEY = 'host-brief-done';
  const briefDone = () => { try { return sessionStorage.getItem(BRIEF_KEY) === '1'; } catch (e) { return false; } };
  const setBriefDone = (v) => { try { if (v) sessionStorage.setItem(BRIEF_KEY, '1'); else sessionStorage.removeItem(BRIEF_KEY); } catch (e) { /* ignore */ } };
  function showBrief(on) {
    $('brief').hidden = !on;
    $('host').hidden = on;
    if (on) $('btn-join').focus(); else render();
  }

  // ---------- join QR ----------
  function showJoin(urls) {
    const url = urls && urls[0];
    $('join-url').textContent = url ? url.replace(/^https?:\/\//, '').replace(/\/$/, '') : 'No network address found';
    const box = $('qr');
    box.innerHTML = '';
    if (!url) return;
    if (window.QRCode) {
      // eslint-disable-next-line no-new
      new QRCode(box, { text: url, width: 512, height: 512, colorDark: '#000000', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
      box.title = url;
    }
  }

  // ---------- connection ----------
  async function api(path, body) {
    const r = await fetch(path, body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store'
    });
    if (r.status === 401) { showLogin(); throw new Error('login'); }
    return r.json();
  }
  function connect() {
    if (es) es.close();
    es = new EventSource('api/host/stream');
    es.onmessage = (ev) => { $('conn').hidden = true; snap = JSON.parse(ev.data); render(); };
    es.onerror = async () => {
      $('conn').hidden = false;
      // A 401 closes the stream for good; check whether the login expired.
      if (es.readyState === EventSource.CLOSED) { try { await api('api/host/info'); setTimeout(connect, 2000); } catch (e) { /* login shown */ } }
    };
  }
  async function start() {
    const info = await api('api/host/info');
    $('login').hidden = true;
    showBrief(!briefDone());
    showJoin(info.joinUrls);
    connect();
  }
  function showLogin() {
    if (es) { es.close(); es = null; }
    $('host').hidden = true;
    $('brief').hidden = true;
    $('login').hidden = false;
    $('pw').focus();
  }

  $('login-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('login-error').textContent = '';
    const btn = ev.target.querySelector('button');
    btn.disabled = true;
    try {
      const r = await fetch('api/host/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('pw').value }) });
      if (!r.ok) { $('login-error').textContent = 'That password is not right.'; $('pw').select(); return; }
      $('pw').value = '';
      await start();
    } catch (e) { $('login-error').textContent = 'Could not reach the server.'; }
    finally { btn.disabled = false; }
  });

  document.querySelectorAll('[data-phase]').forEach((b) => b.addEventListener('click', async () => {
    const phase = b.dataset.phase;
    if (phase === 'reveal' && snap && snap.phase !== 'reveal') {
      const waiting = snap.players.filter((p) => p.outcome).length;
      const still = snap.players.filter((p) => !p.outcome && !p.away).length;
      if (!confirm(`Start the reveal on this screen? ${waiting} finished phone${waiting === 1 ? '' : 's'} will follow along.` + (still ? `\n${still} still playing will join when they finish.` : ''))) return;
    }
    try { await api('api/host/phase', { phase }); } catch (e) { /* shown by stream */ }
  }));
  $('btn-reset').addEventListener('click', async () => {
    if (!confirm('Start a new session? The overview is cleared and the reveal is held again.')) return;
    try { await api('api/host/reset', {}); } catch (e) { /* ignore */ }
    setBriefDone(false); showBrief(true);
  });
  $('btn-join').addEventListener('click', () => { setBriefDone(true); showBrief(false); });
  $('btn-brief').addEventListener('click', () => showBrief(true));
  $('btn-prev').addEventListener('click', () => setStep(curStep() - 1));
  $('btn-next').addEventListener('click', () => setStep(curStep() + 1));
  // Presenter clickers send arrow / page keys: next moves on from the briefing, and steps through the reveal.
  document.addEventListener('keydown', (ev) => {
    if (ev.target.tagName === 'INPUT' || (ev.key === ' ' && ev.target.tagName === 'BUTTON')) return; // a focused button handles Space itself
    const next = ['ArrowRight', 'PageDown', ' '].includes(ev.key);
    const prev = ['ArrowLeft', 'PageUp'].includes(ev.key);
    if (!$('brief').hidden) { if (next) { ev.preventDefault(); $('btn-join').click(); } return; }
    if (!$('host').hidden && snap && snap.phase === 'reveal' && (next || prev)) { ev.preventDefault(); setStep(curStep() + (next ? 1 : -1)); }
  });
  $('btn-logout').addEventListener('click', async () => { try { await api('api/host/logout', {}); } catch (e) { /* ignore */ } showLogin(); });
  $('btn-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });
  // Controls fade out when the mouse rests, so the projector shows only the overview.
  let idle;
  const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 4000); };
  ['mousemove', 'keydown', 'touchstart'].forEach((e) => document.addEventListener(e, wake, { passive: true }));
  wake();
  let rz;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { render(); fitReveal(); }, 100); });

  (async function boot() {
    D = await (await fetch('data.json', { cache: 'no-cache' })).json();
    E = SurviveEngine.create(D);
    STEPS = E.revealSteps();
    buildStats(); buildStops(); buildBrief();
    try { await start(); } catch (e) { if (e.message !== 'login') { showLogin(); $('login-error').textContent = 'Could not reach the server.'; } }
  })();
})();
