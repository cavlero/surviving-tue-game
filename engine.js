/* Everything Is Fine: Surviving TU/e: game engine.
 * Pure logic, no DOM. Used by the browser renderer (app.js) and the Node simulation (sim/simulate.js).
 * Everything content-related comes from data.json.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SurviveEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PCT = ['project', 'battery', 'hunger', 'stress'];
  const PRINCIPLES = ['scarcity', 'liking', 'authority', 'socialProof', 'commitment', 'unity', 'reciprocity'];

  // ---------- seeded randomness ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function rngFor(seed, key) { return mulberry32((Number(seed) ^ hashStr(String(key))) >>> 0); }
  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const money2 = (v) => Math.max(0, Math.round(v * 100) / 100);

  function fill(str, ctx) {
    return String(str).replace(/\{(\w+)\}/g, (m, k) => (ctx[k] !== undefined ? ctx[k] : m));
  }

  function createEngine(data) {
    const flowIndex = {};
    data.flow.forEach((f, i) => { flowIndex[f.id] = i; });

    // ---------- state ----------
    function emptyCue(principle) {
      return {
        principle, presented: false, scene: null, time: null, exactCueText: null,
        cueContainingOption: null, playerChoice: null, followed: null, cueBlocked: null, alternativeOptions: [],
        revealText: data.principles[principle].explain
      };
    }

    function drawMicro(seed) {
      const rng = rngFor(seed, 'micro');
      const slots = Object.keys(data.micro).filter((k) => data.micro[k].variants);
      const pick = {};
      slots.forEach((s) => { const keys = Object.keys(data.micro[s].variants); pick[s] = keys[Math.floor(rng() * keys.length)]; });
      const hasFx = (s, v) => Object.keys(data.micro[s].variants[v].effects || {}).length > 0;
      const all = slots.map((s) => hasFx(s, pick[s]));
      if (all.every(Boolean) || all.every((x) => !x)) {
        // Redraw one slot so the day has a mix of eventful and harmless events.
        const target = !all[0];
        const fixable = slots.filter((s) => Object.keys(data.micro[s].variants).some((v) => hasFx(s, v) === target));
        const s = fixable[Math.floor(rng() * fixable.length)];
        pick[s] = Object.keys(data.micro[s].variants).find((v) => hasFx(s, v) === target);
      }
      return slots.map((s) => ({ slot: s, variant: pick[s] }));
    }

    function newState(seed) {
      if (seed === undefined || seed === null || isNaN(seed)) seed = Math.floor(Math.random() * 2 ** 31);
      seed = Number(seed) >>> 0;
      const rng = rngFor(seed, 'setup');
      const srScenes = data.selfReport.scenes;
      const cueHistory = {};
      PRINCIPLES.forEach((p) => { cueHistory[p] = emptyCue(p); });
      return {
        version: data.version,
        seed,
        step: 0,
        currentTime: data.start.time,
        priority: null,
        priorityTime: null,
        ...data.start.stats,
        choices: [],
        microEvents: drawMicro(seed),
        receivedBenefit: null,
        selfReport: null,
        selfReportScene: srScenes[Math.floor(rng() * srScenes.length)],
        pendingSelfReport: false,
        pendingGift: false,
        flags: {},
        route: null,
        lowPowerScenes: [],
        collaborativeChoices: 0,
        independentChoices: 0,
        cueAlignedChoices: 0,
        cueAlternativeChoices: 0,
        completed: false,
        primaryOutcome: null,
        badges: [],
        revealBadges: [],
        cueHistory
      };
    }

    function stats(s) {
      return { project: s.project, battery: s.battery, money: s.money, hunger: s.hunger, stress: s.stress, time: s.currentTime };
    }

    function applyEffects(s, eff) {
      eff = eff || {};
      PCT.forEach((k) => { if (eff[k]) s[k] = clamp(s[k] + eff[k]); });
      if (eff.money) s.money = money2(s.money + eff.money);
    }

    function applyTick(s) {
      const t = data.tick;
      applyEffects(s, { battery: t.battery, hunger: t.hunger, stress: t.stress });
      if (s.hunger >= t.hangryAt) applyEffects(s, { stress: t.hangryStress });
    }

    // ---------- templating ----------
    function ctx(s) {
      const pname = data.programmes.genericName;
      const space = s.choices.find((c) => c.sceneId === 'space');
      const spaceOpt = space ? data.scenes.space.options.find((o) => o.id === space.optionId) : null;
      return {
        programme: pname,
        Programme: pname.charAt(0).toUpperCase() + pname.slice(1),
        ProgrammeStudents: 'Students from ' + pname,
        space: spaceOpt ? spaceOpt.placeName : 'the same place',
        giftPhrase: spaceOpt && spaceOpt.gift ? spaceOpt.gift.phrase : 'helped you earlier',
        AppName: data.appName
      };
    }

    function renderText(t, c) {
      // t: string, or array of segments [{text, cue}]
      if (typeof t === 'string') return { text: fill(t, c), cue: null };
      const parts = t.map((seg) => ({ text: fill(seg.text, c), cue: !!seg.cue }));
      const cuePart = parts.find((p) => p.cue);
      return { text: parts.map((p) => p.text).join(''), cue: cuePart ? cuePart.text.replace(/^[“"]|[”"]$/g, '').trim() : null };
    }

    // ---------- routing ----------
    function routeFor(s) {
      const r = data.routing;
      if (s.battery <= r.lowBatteryMax) return 'A';
      if (s.project < r.behindBelow) return 'B';
      return 'C';
    }

    function variantOf(s, sceneId) {
      const scene = data.scenes[sceneId];
      if (!scene.variantBy) return scene;
      if (scene.variantBy === 'priority') return scene.variants[s.priority || 'responsible'];
      if (scene.variantBy === 'route') return scene.variants[s.route || routeFor(s)];
      throw new Error('Unknown variantBy ' + scene.variantBy);
    }

    // Resolve a scene into exactly what the player sees. Cue information is kept out of the
    // returned view (no flags on options or lines) so the renderer cannot style it differently.
    function resolveScene(s, sceneId) {
      const scene = data.scenes[sceneId];
      const v = variantOf(s, sceneId);
      const c = ctx(s);
      let cueText = null;
      const prompt = (v.prompt || []).map((p) => { const r = renderText(p, c); if (r.cue) cueText = r.cue; return r.text; });
      const order = shuffle(v.options.map((o) => o.id), rngFor(s.seed, 'order:' + sceneId));
      const options = order.map((id) => {
        const o = v.options.find((x) => x.id === id);
        const fixed = o.lines.filter((l) => l.fixed);
        const free = shuffle(o.lines.filter((l) => !l.fixed), rngFor(s.seed, 'lines:' + sceneId + ':' + id));
        const lines = fixed.concat(free).map((l) => {
          const txt = fill(l.text, c);
          if (l.cue) cueText = txt;
          return txt;
        });
        const blocked = blockedBy(s, o);
        return { id, title: fill(o.title, c), icon: o.icon || null, lines, available: !blocked, blocked };
      });
      return { sceneId, time: scene.time, title: fill(v.title, c), prompt, options, cueText, principle: scene.principle || null };
    }

    // Why an option can't be picked right now: 'money' (costs more than the wallet holds),
    // 'battery' (marked needsBattery and the phone is at 0%), or null when it's available.
    function blockedBy(s, o) {
      if ((o.cost || 0) > s.money + 1e-9) return 'money';
      if (o.needsBattery && s.battery === 0) return 'battery';
      return null;
    }

    function rawOption(s, sceneId, optionId) {
      return variantOf(s, sceneId).options.find((o) => o.id === optionId);
    }

    function markPresented(s, sceneId) {
      const scene = data.scenes[sceneId];
      if (scene.variantBy === 'route' && !s.route) s.route = routeFor(s);
      s.currentTime = scene.time;
      if (!scene.principle) return;
      const view = resolveScene(s, sceneId);
      const v = variantOf(s, sceneId);
      const cueOpt = v.options.find((o) => o.isCue);
      const h = s.cueHistory[scene.principle];
      if (!h.presented) {
        h.presented = true;
        h.scene = sceneId;
        h.time = scene.time;
        h.exactCueText = view.cueText;
        h.cueContainingOption = cueOpt ? fill(cueOpt.title, ctx(s)) : null;
        h.cueOptionId = cueOpt ? cueOpt.id : null;
        h.variantTitle = view.title;
        h.alternativeOptions = v.options.filter((o) => !o.isCue).map((o) => fill(o.title, ctx(s)));
      }
    }

    // ---------- flow ----------
    function current(s) {
      if (s.pendingSelfReport) return { id: 'selfreport', type: 'selfreport' };
      return data.flow[s.step] || data.flow[data.flow.length - 1];
    }

    function advance(s) { if (s.step < data.flow.length - 1) s.step++; }

    function snapshot(s) { return stats(s); }

    // Apply a choice. Returns HUD phases to animate: [{label, stats}].
    function choose(s, sceneId, optionId) {
      const step = current(s);
      if (step.type !== 'scene' || step.id !== sceneId) throw new Error('Not at scene ' + sceneId);
      markPresented(s, sceneId);
      const scene = data.scenes[sceneId];
      const o = rawOption(s, sceneId, optionId);
      if (!o) throw new Error('Unknown option ' + optionId + ' in ' + sceneId);
      const blocked = blockedBy(s, o);
      if (blocked) throw new Error('Unavailable option ' + optionId + ' (' + blocked + ')');
      // If the cue option was greyed out (dead phone, empty wallet), not following it wasn't a choice.
      const cueOpt = variantOf(s, sceneId).options.find((x) => x.isCue);
      const cueBlocked = cueOpt && !o.isCue ? blockedBy(s, cueOpt) : null;
      // Chance a random picker would have taken the cue here: 1 / available options, or 0 if the cue was greyed out.
      const available = variantOf(s, sceneId).options.filter((x) => !blockedBy(s, x)).length;
      const randomChance = cueOpt && !blockedBy(s, cueOpt) ? 1 / available : 0;
      const phases = [];
      const lowPower = s.battery === 0;
      const eff = Object.assign({}, o.effects);
      if (lowPower) {
        if ((eff.project || 0) > 0) eff.project = Math.max(0, eff.project - data.lowPower.projectPenalty);
        eff.stress = (eff.stress || 0) + data.lowPower.stress;
        s.lowPowerScenes.push(sceneId);
      }
      applyEffects(s, eff);
      phases.push({ label: 'choice', stats: snapshot(s) });

      if (o.gift) {
        applyEffects(s, o.gift.effects);
        s.flags[o.gift.flag] = true;
        s.receivedBenefit = { type: o.gift.type, source: data.appName, toast: o.gift.toast, phrase: o.gift.phrase };
        s.pendingGift = true; // shown as its own pop-up screen before the next step
        phases.push({ label: 'gift', stats: snapshot(s) });
      }

      const tags = o.tags || [];
      if (tags.includes('collaborative')) s.collaborativeChoices++;
      if (tags.includes('independent')) s.independentChoices++;
      if (scene.principle) {
        const h = s.cueHistory[scene.principle];
        h.playerChoice = fill(o.title, ctx(s));
        h.playerChoiceId = o.id;
        h.followed = !!o.isCue;
        h.cueBlocked = cueBlocked;
        h.randomChance = randomChance;
        if (o.isCue) s.cueAlignedChoices++; else s.cueAlternativeChoices++;
      }
      s.choices.push({ sceneId, optionId: o.id, tags, isCue: !!o.isCue, time: scene.time, variant: scene.variantBy ? (scene.variantBy === 'route' ? s.route : s.priority) : null });

      if (scene.tick) { applyTick(s); phases.push({ label: 'tick', stats: snapshot(s) }); }
      if (s.selfReportScene === sceneId && !s.selfReport) s.pendingSelfReport = true;
      advance(s);
      return phases;
    }

    function answerSelfReport(s, answerId) {
      s.selfReport = { scene: s.selfReportScene, answer: answerId };
      s.pendingSelfReport = false;
    }

    function setPriority(s, id) { s.priority = id; s.priorityTime = '09:41'; advance(s); }

    function microView(s, slot) {
      const m = s.microEvents.find((e) => e.slot === slot);
      const def = data.micro[slot];
      const v = def.variants[m.variant];
      return { slot, time: def.time, title: v.title, text: v.text, effects: v.effects || {} };
    }

    function continueMicro(s, slot) {
      const view = microView(s, slot);
      s.currentTime = view.time;
      applyEffects(s, view.effects);
      const ph = [{ label: 'micro', stats: snapshot(s) }];
      advance(s);
      return ph;
    }

    // ---------- outcome ----------
    function outcomeFor(s) {
      const t = data.thresholds;
      const hi = s.stress >= t.stressHigh;
      if (s.project >= t.strong) return hi ? 'legend' : 'hero';
      if (s.project >= t.submit) return hi ? 'disaster' : 'balanced';
      return hi ? 'survival' : 'chilled';
    }

    function badgesFor(s) {
      const has = (scene, opt) => s.choices.some((c) => c.sceneId === scene && c.optionId === opt);
      const q = {
        detox: s.battery === 0,
        onePercent: s.battery >= 1 && s.battery <= 8,
        batteryWhisperer: s.battery >= 25,
        budgetBoss: s.money >= 8,
        treat: s.money < 3,
        functioning: s.hunger < 55,
        forgotLunch: s.hunger >= 85,
        teamPlayer: s.collaborativeChoices >= 3,
        loneWolf: s.independentChoices >= 3,
        green: s.priority === 'responsible' && has('commitment', 'recycled') && (has('rain', 'bike') || has('rain', 'walk')),
        productivity: s.project >= 85 && s.battery <= 15
      };
      const all = data.badgeOrder.filter((b) => q[b]);
      return { all, shown: all.slice(0, data.maxBadges) };
    }

    function finish(s) {
      const fp = data.finalPassage;
      applyEffects(s, fp.effects);
      s.currentTime = fp.time;
      s.primaryOutcome = outcomeFor(s);
      const b = badgesFor(s);
      s.badges = b.shown;
      s.allBadges = b.all;
      s.revealBadges = [];
      if (s.cueAlignedChoices >= 5) s.revealBadges.push('signals');
      if (s.cueAlternativeChoices >= 5) s.revealBadges.push('streak');
      s.completed = true;
      const ph = [{ label: 'final', stats: snapshot(s) }];
      advance(s);
      return ph;
    }

    // ---------- reveal ----------
    function cueGuaranteeOk(s) { return PRINCIPLES.every((p) => s.cueHistory[p].presented); }

    // Classroom reveal, driven from the projector. Same list on the projector (host.js) and phones (app.js):
    // hold, intro, then per principle "cue" (what was shown + guess) and "name" (the principle + class counts), results.
    function revealSteps() {
      const order = data.flow.filter((f) => f.type === 'principle').map((f) => f.principle);
      return [{ kind: 'hold' }, { kind: 'intro' }]
        .concat(...order.map((p, i) => [{ kind: 'cue', principle: p, index: i }, { kind: 'name', principle: p, index: i }]))
        .concat({ kind: 'results' });
    }

    return {
      data, PRINCIPLES, flowIndex, revealSteps,
      newState, current, advance, resolveScene, markPresented, choose, answerSelfReport,
      setPriority, microView, continueMicro, finish, outcomeFor, badgesFor,
      cueGuaranteeOk, ctx, fill, routeFor, applyTick, rngFor, shuffle
    };
  }

  return { create: createEngine, PRINCIPLES };
});
