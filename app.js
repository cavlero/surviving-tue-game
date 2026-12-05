/* Everything Is Fine: Surviving TU/e: renderer. Reads everything from data.json via the engine. */
(function () {
  'use strict';
  const STORE_KEY = 'survive-tue-v2';
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $screen = document.getElementById('screen');
  const $hud = document.getElementById('hud');
  const $toast = document.getElementById('toast');
  let D, E, state, busy = false;
  const ui = {}; // per-screen transient UI state (not saved)

  // ---------- helpers ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? Math.min(ms, 60) : ms));
  const fill = (s, c) => E.fill(s, c || {});
  const euro = (v) => '€' + v.toFixed(2);
  // Option icons: 24px line drawings, 2px square-cut stroke, currentColor. Picked by the "icon" field in
  // data.json. They show the thing itself (place, food, transport) and never hint at value: give every
  // option in a scene an icon, or none, so no option looks special.
  const ICONS = {
    leaf: 'M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19l8-8',
    bolt: 'M13 3 5 14h6l-1 7 8-11h-6z',
    coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15 8.8a4 4 0 1 0 0 6.4M7 11h6M7 13.5h6',
    people: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 20v-1a6 6 0 0 1 12 0v1M17 6a2.5 2.5 0 1 1 0 5M18 14a4 4 0 0 1 3 4v2',
    tower: 'M3 21h18M7 21V3h10v18M10 7h4M10 11h4M10 15h4',
    building: 'M2 21h20M4 21V9h16v12M7 13h2M11 13h2M15 13h2M11 21v-4h2v4',
    cup: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 11h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3',
    sandwich: 'M4 10a8 5 0 0 1 16 0zM3 14l3-2 3 2 3-2 3 2 3-2 3 2M4 17h16v3H4z',
    bowl: 'M3 11h18a9 8 0 0 1-18 0zM9 4v3M13 4v3',
    plate: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    laptop: 'M5 5h14v10H5zM2 19h20M5 15l-2 4M19 15l2 4',
    bike: 'M6 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM18 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM6 16l4-8h6l2 8M10 8l2 8H6M12 16l4-8M8 6h4',
    walk: 'M13 2.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 8l-2 6 3 3v4M10 14l-3 7M12 8l3 4 3 1M12 8l-4 2-1 3',
    door: 'M3 21h18M6 21V3h12v18M14 12h1',
    plug: 'M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3',
    battery: 'M3 7h16v10H3zM21 10v4M6 10v4',
    arrow: 'M4 12h15M13 6l6 6-6 6',
    speech: 'M4 5h16v11H10l-5 4v-4H4zM8 10h8M8 13h5',
    scissors: 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8.5 7.5 20 18M8.5 16.5 20 6',
    plus: 'M12 5v14M5 12h14'
  };
  const SVGNS = 'http://www.w3.org/2000/svg';
  function icon(name) {
    if (!name || !ICONS[name]) return null;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'opt-icon'); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }
  // TU/e title bar: full-width Scarlet colour area, subtitle (bold caps) + title (bold), white, left aligned.
  const titleBar = (sub, title, cls) => h('header', { class: 'titlebar' + (cls ? ' ' + cls : '') },
    sub ? h('p', { class: 'sub' }, sub) : null, h('h1', null, title));

  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable: play on */ } }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      return s && s.version === D.version ? s : null;
    } catch (e) { return null; }
  }
  function clearSave() { try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ } }

  // ---------- classroom session (only when served by server.js) ----------
  // Sends anonymous progress (flow step, clock, the five stats, final outcome) to the projector at /host.
  // Once the day is done it also sends, per principle, whether the cue option was picked (the projector
  // only ever shows class totals). The reveal runs on the projector; this phone follows its step and shows
  // the player's own choice. Without a server (dist file, file://, plain static host) the game plays solo.
  const sess = { on: false, phase: 'live', step: 0, id: null, es: null, timer: null, inflight: false, again: false };
  function playerId() {
    const K = 'survive-tue-player';
    let id = null;
    try { id = localStorage.getItem(K); } catch (e) { /* ignore */ }
    if (!id || !/^[a-z0-9]{8,32}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
      try { localStorage.setItem(K, id); } catch (e) { /* ignore */ }
    }
    return id;
  }
  async function sessionConnect() {
    if (window.__GAME_DATA__ || !/^https?:$/.test(location.protocol)) return;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 2500);
      const r = await fetch('api/session', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) return;
      const j = await r.json();
      if (!j || !j.session) return;
      sess.on = true; sess.phase = j.phase; sess.step = j.step | 0; sess.id = playerId();
    } catch (e) { return; }
    const es = new EventSource('api/stream');
    es.onmessage = (ev) => { try { onPhase(JSON.parse(ev.data)); } catch (e) { /* ignore */ } };
    sess.es = es;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') report(); });
  }
  function onPhase(j) {
    if (!j || !j.phase) return;
    const was = sess.phase, wasStep = sess.step;
    sess.phase = j.phase;
    sess.step = j.step | 0;
    if (j.session !== sess.session) {
      // Host started a new session: re-announce this phone so it shows up on the projector again.
      const first = !sess.session;
      sess.session = j.session;
      if (!first) report();
    }
    if (ui.follow && (was !== sess.phase || wasStep !== sess.step)) follow();
  }
  function report() {
    if (!sess.on || !state) return;
    clearTimeout(sess.timer);
    sess.timer = setTimeout(sendReport, 150); // one post per screen, not per animation frame
  }
  async function sendReport() {
    if (sess.inflight) { sess.again = true; return; }
    sess.inflight = true;
    const step = E.current(state);
    try {
      const r = await fetch('api/progress', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({
          id: sess.id, step: state.step, flowId: step.id, time: state.currentTime,
          stats: { project: state.project, battery: state.battery, hunger: state.hunger, stress: state.stress, money: state.money },
          outcome: state.primaryOutcome || null,
          cues: state.completed ? cueReport() : null
        })
      });
      if (r.ok) onPhase(await r.json());
    } catch (e) { /* offline for a moment: the next screen reports again */ }
    sess.inflight = false;
    if (sess.again) { sess.again = false; sendReport(); }
  }
  // Per principle: f = picked the cue option, r = chance a random pick would have been the cue.
  function cueReport() {
    const out = {};
    E.PRINCIPLES.forEach((p) => {
      const ch = state.cueHistory[p];
      out[p] = { f: ch.followed ? 1 : 0, r: randomChance(p) };
    });
    return out;
  }
  function randomChance(p) {
    const ch = state.cueHistory[p];
    if (typeof ch.randomChance === 'number') return ch.randomChance;
    // Saves from before randomChance was recorded: assume every option was available.
    const sc = D.scenes[ch.scene];
    const v = !sc ? null : sc.variantBy === 'priority' ? sc.variants[state.priority] : sc.variantBy === 'route' ? sc.variants[state.route] : sc;
    return v ? 1 / v.options.length : 0;
  }

  // ---------- HUD ----------
  const HUD_CELLS = [
    { k: 'time', label: 'Time', bar: true },
    // up: higher is better. Warning thresholds are filled from data.json in buildHud, so the HUD warns
    // exactly where the engine starts to hurt (hangry at tick.hangryAt, outcome flips at thresholds.stressHigh).
    { k: 'project', label: 'Project', bar: true, up: true },
    { k: 'battery', label: 'Battery', bar: true, up: true, lowAt: 20 },
    { k: 'money', label: 'Wallet', up: true },
    { k: 'hunger', label: 'Hunger', bar: true, up: false },
    { k: 'stress', label: 'Stress', bar: true, up: false }
  ];
  let hudShown = null, $legend = null;
  function buildHud() {
    HUD_CELLS.find((c) => c.k === 'hunger').highAt = D.tick.hangryAt;
    HUD_CELLS.find((c) => c.k === 'stress').highAt = D.thresholds.stressHigh;
    HUD_CELLS.find((c) => c.k === 'project').goalAt = D.thresholds.submit;
    $hud.innerHTML = '';
    for (const c of HUD_CELLS) {
      let bar = null;
      if (c.bar) {
        bar = h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i'));
        if (c.lowAt !== undefined) bar.append(h('span', { class: 'zone', style: `left:0;width:${c.lowAt}%` }));
        if (c.highAt !== undefined) bar.append(h('span', { class: 'zone', style: `left:${c.highAt}%;width:${100 - c.highAt}%` }));
        if (c.goalAt !== undefined) bar.append(h('span', { class: 'goal', style: `left:${c.goalAt}%` }));
      }
      const cell = h('div', { class: 'cell', 'data-k': c.k },
        h('span', { class: 'lbl', 'aria-hidden': 'true' }, c.label),
        h('span', { class: 'val' }),
        bar,
        h('span', { class: 'delta', 'aria-hidden': 'true' }));
      $hud.append(cell);
    }
    // Legend: tap the HUD to open it. Starts closed.
    const L = D.hud;
    const vars = { submit: D.thresholds.submit, hangry: D.tick.hangryAt, stressHigh: D.thresholds.stressHigh };
    $legend = h('div', { class: 'legend', id: 'hud-legend', hidden: true },
      h('p', { class: 'legend-title' }, L.title),
      h('dl', null, HUD_CELLS.filter((c) => L.legend[c.k]).flatMap((c) => [h('dt', null, c.label), h('dd', null, fill(L.legend[c.k], vars))])),
      h('p', { class: 'legend-key' }, L.key),
      h('p', { class: 'legend-close' }, L.close));
    $hud.append($legend);
    $hud.setAttribute('role', 'button');
    $hud.setAttribute('tabindex', '0');
    $hud.setAttribute('aria-controls', 'hud-legend');
    $hud.setAttribute('aria-expanded', 'false');
    $hud.onclick = () => showLegend($legend.hidden);
    $hud.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); showLegend($legend.hidden); } };
  }
  function showLegend(on) {
    if (!$legend) return;
    $legend.hidden = !on;
    $hud.setAttribute('aria-expanded', on ? 'true' : 'false');
  }
  const toMin = (t) => { const [hh, mm] = String(t).split(':').map(Number); return hh * 60 + mm; };
  function dayPct(t) {
    const a = toMin(D.start.time), b = toMin(D.start.deadline);
    return ((toMin(t) - a) / (b - a)) * 100;
  }
  function fmt(k, v) { return k === 'time' ? v : k === 'money' ? euro(v) : Math.round(v) + '%'; }
  function paintHud(st) {
    for (const c of HUD_CELLS) {
      const cell = $hud.querySelector(`[data-k="${c.k}"]`);
      const v = st[c.k];
      cell.querySelector('.val').textContent = fmt(c.k, v);
      cell.dataset.say = `${c.label} ${fmt(c.k, v)}`;
      if (c.k === 'time') cell.querySelector('.val').textContent = ''; // shown as a bar: questions already carry the clock
      const bar = cell.querySelector('.bar i');
      if (bar) bar.style.width = Math.max(0, Math.min(100, c.k === 'time' ? dayPct(v) : v)) + '%';
      cell.classList.toggle('low', (c.lowAt !== undefined && v <= c.lowAt) || (c.highAt !== undefined && v >= c.highAt));
    }
    hudShown = Object.assign({}, st);
    $hud.setAttribute('aria-label', HUD_CELLS.map((c) => $hud.querySelector(`[data-k="${c.k}"]`).dataset.say).join(', ') + '. ' + D.hud.label);
  }
  function hudStats() { return { project: state.project, battery: state.battery, money: state.money, hunger: state.hunger, stress: state.stress, time: state.currentTime }; }
  function animateHud(to, ms = 380) {
    const from = hudShown || to;
    // delta chips
    for (const c of HUD_CELLS) {
      if (c.k === 'time') continue;
      const d = to[c.k] - from[c.k];
      if (Math.abs(d) < 0.005) continue;
      const chip = $hud.querySelector(`[data-k="${c.k}"] .delta`);
      chip.textContent = (d > 0 ? '+' : '−') + (c.k === 'money' ? Math.abs(d).toFixed(2) : Math.round(Math.abs(d)));
      const good = (d > 0) === c.up; // e.g. Hunger +6 is bad, Stress −2 is good
      chip.classList.toggle('good', good);
      chip.classList.toggle('bad', !good);
      chip.classList.add('show');
      clearTimeout(chip._t);
      chip._t = setTimeout(() => chip.classList.remove('show'), reduceMotion ? 1000 : 1400);
    }
    if (reduceMotion) { paintHud(to); return Promise.resolve(); }
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - t0) / ms);
        const e = 1 - Math.pow(1 - p, 3);
        const mid = { time: to.time };
        for (const k of ['project', 'battery', 'money', 'hunger', 'stress']) mid[k] = from[k] + (to[k] - from[k]) * e;
        if (p < 1) { paintHud(mid); hudShown = from; requestAnimationFrame(step); }
        else { paintHud(to); resolve(); }
      };
      requestAnimationFrame(step);
    });
  }
  function showHud(on) {
    $hud.hidden = !on;
    if (on) paintHud(hudStats());
  }

  // ---------- toast ----------
  function toast(text, ms = 2000) {
    $toast.innerHTML = '';
    $toast.append(h('span', { class: 'app-dot', 'aria-hidden': 'true' }), h('span', null, text));
    $toast.classList.add('show');
    clearTimeout($toast._t);
    $toast._t = setTimeout(() => $toast.classList.remove('show'), ms);
  }

  // ---------- screen swapping ----------
  async function swap(build) {
    const old = $screen.firstElementChild;
    if (old) { old.classList.add('out'); old.inert = true; if (!reduceMotion) await wait(140); }
    $screen.innerHTML = '';
    const el = build();
    el.classList.add('screen');
    $screen.append(el);
    $screen.scrollTop = 0; window.scrollTo(0, 0);
    try { $screen.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function restartLink() {
    return h('button', {
      class: 'restart', type: 'button', onclick: () => {
        if (confirm('Restart the whole day from 09:40?')) { clearSave(); state = E.newState(); document.body.classList.remove('reveal'); go(); }
      }
    }, 'Restart');
  }

  function go() {
    save();
    report();
    const step = E.current(state);
    ui.follow = ['hold', 'intro', 'principle'].includes(step.type);
    document.body.classList.remove('wrapped-on');
    if (ui.follow) {
      // The day is done: the reveal runs on the projector. This phone waits, then follows the host's step.
      showHud(false); showLegend(false);
      follow();
      return;
    }
    if (state.pendingGift && state.receivedBenefit) {
      document.body.classList.remove('reveal');
      $hud.hidden = false; showLegend(false);
      if (!ui.giftAfter) paintHud(hudStats()); // after a reload the gift is already applied: show it as-is
      swap(() => SCREENS.gift());
      return;
    }
    const inGame = ['priority', 'scene', 'micro', 'selfreport', 'final', 'ending'].includes(step.type);
    document.body.classList.remove('reveal');
    if (step.type === 'scene') { E.markPresented(state, step.id); save(); }
    if (step.type === 'final') { finishDay(); return; }
    showHud(inGame);
    showLegend(false);
    const builder = SCREENS[step.type];
    swap(() => builder(step));
  }

  async function finishDay() {
    const phases = E.finish(state);
    save();
    showHud(true);
    await animateHud(phases[0].stats, 500);
    await wait(250);
    go();
  }

  // ---------- screens ----------
  const SCREENS = {};

  SCREENS.opening = () => {
    const o = D.opening;
    const saved = ui.saved;
    return h('section', null,
      titleBar(o.sub, o.title, 'cover'),
      h('div', { class: 'opening-lines' }, o.lines.map((l) => h('p', null, l))),
      h('div', { class: 'objective' },
        h('p', { class: 'kicker' }, o.objectiveLabel),
        h('p', null, o.objective)),
      h('div', { class: 'spacer' }),
      saved
        ? [h('button', { class: 'btn', type: 'button', onclick: () => { state = saved; ui.saved = null; go(); } }, o.continue),
          h('button', { class: 'btn ghost', type: 'button', onclick: () => { clearSave(); ui.saved = null; E.advance(state); go(); } }, o.newDay)]
        : h('button', { class: 'btn', type: 'button', onclick: () => { E.advance(state); go(); } }, o.button)
    );
  };

  SCREENS.priority = () => {
    const P = D.priority;
    let selected = null;
    const lock = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => { if (!selected) return; E.setPriority(state, selected); go(); } }, P.button);
    const cards = P.options.map((o) => h('button', {
      class: 'card', type: 'button', 'aria-pressed': 'false',
      onclick: (ev) => {
        selected = o.id;
        cards.forEach((c) => { c.classList.remove('selected'); c.setAttribute('aria-pressed', 'false'); });
        ev.currentTarget.classList.add('selected'); ev.currentTarget.setAttribute('aria-pressed', 'true');
        lock.disabled = false;
      }
    }, icon(o.icon), h('span', { class: 'card-body' }, h('span', { class: 'card-title' }, o.title), h('span', { class: 'card-sub' }, o.sub))));
    return h('section', null,
      titleBar(P.kicker, P.question),
      h('div', { class: 'options' }, cards),
      h('div', { class: 'sticky-bottom' }, lock),
      restartLink()
    );
  };

  SCREENS.scene = (step) => {
    const v = E.resolveScene(state, step.id);
    paintHud(hudStats());
    const blockedLabel = { money: '€ short', battery: 'No battery' };
    const cards = v.options.map((o) => h('button', {
      class: 'card', type: 'button', disabled: !o.available,
      'aria-label': o.title + '. ' + o.lines.join('. ') + (o.available ? '' : '. ' + blockedLabel[o.blocked]),
      onclick: (ev) => choose(step.id, o.id, ev.currentTarget)
    },
      icon(o.icon),
      h('span', { class: 'card-body' },
        h('span', { class: 'card-title' }, o.title),
        h('ul', { class: 'card-lines', 'aria-hidden': 'true' }, o.lines.map((l) => h('li', null, l)), o.available ? null : h('li', { class: 'short' }, blockedLabel[o.blocked])))));
    return h('section', null,
      titleBar(v.time, v.title),
      v.prompt.length ? h('div', { class: 'prompt' }, v.prompt.map((p) => h('p', null, p))) : null,
      h('div', { class: 'options' }, cards),
      restartLink()
    );
  };

  async function choose(sceneId, optionId, card) {
    const step = E.current(state);
    if (busy || step.type !== 'scene' || step.id !== sceneId) return; // stale tap on an outgoing screen
    busy = true;
    try {
      card.classList.add('picked');
      const phases = E.choose(state, sceneId, optionId);
      save();
      await wait(160);
      // Phase stats are running totals, so animating straight to the last one shows a single summed
      // change per stat (choice + clock tick together) instead of two quick bursts.
      const giftAt = phases.findIndex((p) => p.label === 'gift');
      if (giftAt >= 0) {
        // The app's gift gets its own pop-up: the choice plays now, gift + tick play (summed) when it's dismissed.
        if (giftAt > 0) await animateHud(phases[giftAt - 1].stats, 380);
        ui.giftAfter = phases[phases.length - 1].stats;
        busy = false;
        go();
        return;
      }
      if (phases.length) await animateHud(phases[phases.length - 1].stats, 380);
    } finally {
      busy = false;
    }
    go();
  }

  // Canvas's gift after the first workspace choice: an interactive pop-up, like the micro-events.
  SCREENS.gift = () => {
    const G = D.giftPopup;
    const rb = state.receivedBenefit;
    const btn = h('button', {
      class: 'btn', type: 'button', onclick: async () => {
        if (busy) return; busy = true;
        const after = ui.giftAfter;
        ui.giftAfter = null;
        state.pendingGift = false;
        save();
        if (after) await animateHud(after, 380); // gift + clock tick as one summed change
        busy = false; go();
      }
    }, G.button);
    return h('section', null,
      h('div', { class: 'micro gift', role: 'dialog', 'aria-label': rb.source },
        h('div', { class: 'gift-head' },
          h('span', { class: 'app-dot', 'aria-hidden': 'true' }),
          h('span', { class: 'gift-app' }, h('b', null, rb.source), h('span', null, G.app)),
          h('span', { class: 'gift-now' }, G.now)),
        h('p', { class: 'micro-body gift-msg' }, rb.toast)),
      h('div', { class: 'spacer' }),
      btn,
      restartLink()
    );
  };

  SCREENS.micro = (step) => {
    const m = E.microView(state, step.id);
    state.currentTime = m.time; paintHud(hudStats());
    const btn = h('button', {
      class: 'btn', type: 'button', onclick: async () => {
        if (busy) return; busy = true;
        const ph = E.continueMicro(state, step.id);
        save();
        await animateHud(ph[0].stats);
        busy = false; go();
      }
    }, D.micro.continue);
    return h('section', null,
      h('div', { class: 'micro' },
        h('p', { class: 'micro-head' }, m.time + ' · ' + m.title),
        h('p', { class: 'micro-body' }, m.text)),
      h('div', { class: 'spacer' }),
      btn,
      restartLink()
    );
  };

  // The groupmate's echo of the option the player just picked in the self-report scene.
  const srEcho = () => {
    const p = D.scenes[state.selfReportScene].principle;
    return D.selfReport.echoes[state.cueHistory[p].playerChoiceId] || '';
  };

  SCREENS.selfreport = () => {
    const S = D.selfReport;
    return h('section', null,
      h('div', { class: 'chat' },
        h('p', { class: 'kicker' }, 'Project group'),
        h('span', { class: 'who' }, S.sender),
        h('div', { class: 'bubble' }, srEcho()),
        h('div', { class: 'bubble' }, S.message)),
      h('div', { class: 'spacer' }),
      h('div', { class: 'chips' }, S.answers.map((a) => h('button', {
        class: 'chip', type: 'button', onclick: () => { if (busy) return; E.answerSelfReport(state, a.id); go(); }
      }, a.label))),
      restartLink()
    );
  };

  SCREENS.ending = () => {
    const oc = D.outcomes[state.primaryOutcome];
    const submitted = state.project >= D.thresholds.submit;
    const badges = state.badges.map((b) => D.badges[b]);
    return h('section', null,
      titleBar(state.currentTime + ' · ' + (submitted ? D.ending.submitted : D.ending.notSubmitted), oc.title),
      h('p', null, oc.copy),
      h('div', { class: 'statlist' },
        h('div', null, h('span', null, 'Project'), h('b', null, state.project + '%')),
        h('div', null, h('span', null, 'Stress'), h('b', null, state.stress + '%')),
        h('div', null, h('span', null, 'Battery'), h('b', null, state.battery + '%')),
        h('div', null, h('span', null, 'Hunger'), h('b', null, state.hunger + '%')),
        h('div', null, h('span', null, 'Wallet'), h('b', null, euro(state.money)))),
      h('p', { class: 'kicker' }, D.ending.badgesLabel),
      badges.length
        ? h('div', { class: 'badges' }, badges.map((b) => h('div', { class: 'badge' }, h('b', null, b.title), h('span', null, b.copy))))
        : h('p', { class: 'muted' }, D.ending.noBadges),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn', type: 'button', onclick: () => { $hud.classList.add('fade'); setTimeout(() => { $hud.classList.remove('fade'); E.advance(state); go(); }, reduceMotion ? 0 : 400); } }, D.ending.button),
      restartLink()
    );
  };

  SCREENS.wait = () => {
    const S = D.session;
    const oc = D.outcomes[state.primaryOutcome];
    return h('section', { class: 'wait' },
      titleBar(S.waitKicker, S.waitTitle),
      oc ? h('p', { class: 'wait-outcome' }, h('span', { 'aria-hidden': 'true' }, oc.emoji + ' '), oc.title) : null,
      S.waitLines.map((l) => h('p', null, l)),
      h('div', { class: 'spacer' }),
      h('p', { class: 'kicker wait-status', role: 'status' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), S.waitStatus));
  };

  // ---------- reveal ----------
  function principleCtx(p) {
    const ch = state.cueHistory[p];
    const c = E.ctx(state);
    return Object.assign({}, c, { time: ch.time, cueOption: ch.cueContainingOption, variantTitle: ch.variantTitle, name: D.principles[p].name });
  }

  // What the player saw for principle p (their exact cue text).
  function seenBlock(p) {
    const P = D.principles[p];
    const ch = state.cueHistory[p];
    const c = principleCtx(p);
    const seen = [];
    if (p === 'commitment') {
      const pr = D.priority.options.find((o) => o.id === state.priority);
      seen.push(h('p', { class: 'kicker' }, (state.priorityTime || '09:41') + ' · You prioritised'),
        h('p', { class: 'saw' }, pr.title),
        h('p', { class: 'kicker' }, ch.time + ' · Later, one option fit that'),
        h('p', { class: 'saw' }, ch.cueContainingOption + ': “' + ch.exactCueText + '”'));
    } else if (p === 'reciprocity') {
      const rb = state.receivedBenefit;
      seen.push(h('p', { class: 'kicker' }, '09:48 · You received'),
        h('p', { class: 'saw' }, rb.source + ': ' + rb.toast),
        h('p', { class: 'kicker' }, ch.time + ' · Then you saw'),
        h('p', { class: 'saw' }, ch.exactCueText));
    } else {
      seen.push(h('p', { class: 'kicker' }, fill(P.where, c)),
        h('p', null, 'You saw:'),
        h('p', { class: 'saw' }, ch.exactCueText));
      if (P.context) seen.push(h('p', { class: 'muted' }, P.context));
    }
    return seen;
  }

  // What the player chose for principle p and whether it carried the cue (plus the self-report tie-in, if any).
  function choiceBlock(p) {
    const P = D.principles[p];
    const ch = state.cueHistory[p];
    const parts = [];
    // A greyed-out cue option gets its own line (where data.json has one) instead of "You didn't follow the cue".
    const blockedNote = ch.cueBlocked && (D.reveal.cueBlocked || {})[ch.cueBlocked];
    const choiceBits = [h('p', null, 'You chose: ', h('b', null, ch.playerChoice)), h('p', { class: 'muted' }, ch.followed ? D.reveal.followed : blockedNote || D.reveal.notFollowed)];
    parts.push(h('div', { class: 'panel' }, choiceBits));

    // Self-report tie-in
    const sr = state.selfReport;
    if (sr && sr.scene === ch.scene) {
      const a = D.selfReport.answers.find((x) => x.id === sr.answer);
      const S = D.reveal.selfReport;
      parts.push(h('div', { class: 'panel' },
        h('p', null, a && a.phrase ? fill(S.said, { phrase: a.phrase }) : S.saidOther),
        h('p', null, S.true),
        h('p', null, S.but),
        h('p', { class: 'saw' }, '“' + ch.exactCueText + '”'),
        h('p', null, fill(S.question, { name: P.name }))));
    }
    return parts;
  }

  // ---------- classroom reveal: the phone follows the projector ----------
  function follow() {
    const released = sess.phase === 'reveal';
    document.body.classList.toggle('reveal', released);
    const steps = E.revealSteps();
    document.body.classList.toggle('wrapped-on', released && steps[Math.min(sess.step, steps.length - 1)].kind === 'results');
    swap(() => (released ? SCREENS.follow() : SCREENS.wait()));
  }

  // Final phone screen: a "wrapped"-style card made to be screenshotted. Labels only, no explanations.
  SCREENS.wrapped = () => {
    const W = D.session.wrapped;
    const n = E.PRINCIPLES.filter((p) => state.cueHistory[p].followed).length;
    const exp = E.PRINCIPLES.reduce((a, p) => a + randomChance(p), 0);
    const oc = D.outcomes[state.primaryOutcome] || { emoji: '', title: '' };
    const badges = state.badges.map((b) => D.badges[b]).concat(state.revealBadges.map((b) => D.revealBadges[b]));
    const stat = (label, val) => h('div', { class: 'wr-stat' }, h('b', null, val), h('span', null, label));
    return h('section', { class: 'wrapped' },
      h('div', { class: 'wr-top' },
        h('p', { class: 'wr-kicker' }, W.kicker),
        h('p', { class: 'wr-emoji', 'aria-hidden': 'true' }, oc.emoji),
        h('p', { class: 'wr-outcome' }, oc.title)),
      h('div', { class: 'wr-stats' },
        stat('Project', state.project + '%'), stat('Stress', state.stress + '%'),
        stat('Battery', state.battery + '%'), stat('Wallet', euro(state.money))),
      h('div', { class: 'wr-cue' },
        h('div', null, h('span', null, W.cue), h('b', null, n, h('small', null, '/7'))),
        h('div', { class: 'wr-chance' }, h('span', null, W.chance), h('b', null, '≈' + exp.toFixed(1)))),
      h('div', { class: 'wr-badges' },
        h('p', { class: 'wr-label' }, W.badges),
        badges.length
          ? h('ul', null, badges.map((b) => h('li', null, h('span', { class: 'wr-bemoji', 'aria-hidden': 'true' }, b.emoji), h('span', null, b.title))))
          : h('p', { class: 'wr-none' }, W.noBadges)),
      h('p', { class: 'wr-foot' }, D.opening.title));
  };

  SCREENS.follow = () => {
    const S = D.session;
    const steps = E.revealSteps();
    const st = steps[Math.min(sess.step, steps.length - 1)];
    const status = h('p', { class: 'kicker wait-status', role: 'status' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), S.followStatus);

    if (st.kind === 'cue' || st.kind === 'name') {
      const p = st.principle;
      const P = D.principles[p];
      const ch = state.cueHistory[p];
      const progress = h('div', { class: 'progress', 'aria-label': `Principle ${st.index + 1} of 7` },
        E.PRINCIPLES.map((_, i) => h('i', { class: i <= st.index ? 'on' : null })));
      const parts = [progress, ...seenBlock(p)];
      if (st.kind === 'cue') {
        parts.push(h('div', { class: 'panel' }, h('p', null, 'You chose: ', h('b', null, ch.playerChoice))));
      } else {
        parts.push(h('p', { class: 'principle-name' }, P.name), ...choiceBlock(p));
      }
      return h('section', null, parts, h('div', { class: 'spacer' }), status);
    }

    if (st.kind === 'results') return SCREENS.wrapped();

    // hold / intro: eyes up
    return h('section', { class: 'wait' },
      titleBar(S.followKicker, S.waitTitle),
      S.followLines.map((l) => h('p', null, l)),
      h('div', { class: 'spacer' }),
      status);
  };

  // ---------- debug: ?seed=N&skip=sceneId ----------
  function autoplayTo(target) {
    if (E.flowIndex[target] === undefined) { console.warn('Unknown skip target', target); return; }
    const rng = E.rngFor(state.seed, 'auto');
    const pick = (a) => a[Math.floor(rng() * a.length)];
    let guard = 0;
    while (guard++ < 200) {
      state.pendingGift = false; // auto-play skips the app's gift pop-up
      const step = E.current(state);
      if (step.id === target) return;
      switch (step.type) {
        case 'opening': E.advance(state); break;
        case 'priority': E.setPriority(state, pick(D.priority.options).id); break;
        case 'scene': { E.markPresented(state, step.id); const v = E.resolveScene(state, step.id); E.choose(state, step.id, pick(v.options.filter((o) => o.available)).id); break; }
        case 'micro': E.continueMicro(state, step.id); break;
        case 'selfreport': E.answerSelfReport(state, pick(D.selfReport.answers).id); break;
        case 'final': E.finish(state); break;
        default: E.advance(state);
      }
    }
  }

  // ---------- boot ----------
  async function boot() {
    D = window.__GAME_DATA__ || await (await fetch('data.json', { cache: 'no-cache' })).json();
    E = SurviveEngine.create(D);
    buildHud();
    await sessionConnect();
    const params = new URLSearchParams(location.search);
    const seed = params.has('seed') ? Number(params.get('seed')) : undefined;
    const skip = params.get('skip');
    if (skip) {
      state = E.newState(seed);
      autoplayTo(skip);
    } else {
      const saved = load();
      state = E.newState(seed);
      if (saved && saved.step > 0) ui.saved = saved;
    }
    paintHud(hudStats());
    go();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.__GAME_DATA__) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is a bonus */ });
    }
  }
  boot().catch((err) => {
    console.error(err);
    $screen.innerHTML = '';
    $screen.append(h('p', null, 'Could not load the game data. If you opened index.html straight from disk, serve the folder instead (for example: python3 -m http.server) or use dist/survive-tue.html.'));
  });
})();
