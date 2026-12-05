#!/usr/bin/env node
/* Balance simulation + required automated checks (brief section 27).
 * Usage: node sim/simulate.js [runsPerStrategy=20000]
 * Exits non-zero if any check fails.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Engine = require('../engine.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data.json'), 'utf8'));
const E = Engine.create(data);
const N = Number(process.argv[2]) || 20000;

// Targets for random players (rebalanced 2026-11-25 for a more even spread; brief v2 had balanced at 54%). Tolerance in percentage points.
const OUTCOME_TARGETS = { legend: 25, chilled: 24, balanced: 19, disaster: 14, survival: 11, hero: 7 };
const OUTCOME_TOL = 8;
const SUBMIT_RANGE = [55, 75];
const ROUTE_TARGETS = { A: 41, B: 29, C: 30 };
const ROUTE_TOL = 10;

function pick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }

function isCueOpt(s, sceneId, id) {
  const sc = data.scenes[sceneId];
  const v = sc.variantBy === 'priority' ? sc.variants[s.priority] : sc.variantBy === 'route' ? sc.variants[s.route] : sc;
  return !!v.options.find((o) => o.id === id).isCue;
}
function rawOpt(s, sceneId, id) {
  const sc = data.scenes[sceneId];
  const v = sc.variantBy === 'priority' ? sc.variants[s.priority] : sc.variantBy === 'route' ? sc.variants[s.route] : sc;
  return v.options.find((o) => o.id === id);
}

// Heuristic: values project, dislikes stress, cares about battery/hunger when they are low/high.
function heuristicScore(s, o) {
  const e = Object.assign({}, o.effects);
  if (o.gift) for (const k in o.gift.effects) e[k] = (e[k] || 0) + o.gift.effects[k];
  let sc = (e.project || 0) - 0.5 * (e.stress || 0) - 0.4 * (e.hunger || 0) * (s.hunger > 50 ? 1.5 : 0.5);
  // Battery only matters through the 0% penalty (-2 Project/+2 Stress per scene) and two scenes remain after 14:10.
  sc += (e.battery || 0) * (s.battery < 25 ? 0.25 : 0.1);
  sc += (e.money || 0) * 0.8;
  return sc;
}

const strategies = {
  random: (s, sceneId, ids, rng) => pick(ids, rng),
  alwaysCue: (s, sceneId, ids, rng) => {
    const c = ids.filter((id) => isCueOpt(s, sceneId, id));
    return c.length ? c[0] : pick(ids, rng);
  },
  neverCue: (s, sceneId, ids, rng) => {
    const c = ids.filter((id) => !isCueOpt(s, sceneId, id));
    return pick(c.length ? c : ids, rng);
  },
  // "Random-plus-heuristic": softmax over a sensible score, so an option's share reflects how much
  // better it looks rather than a fixed greedy rate (a 50/50 random/greedy mix always gives 75% in 2-option scenes).
  heuristic: (s, sceneId, ids, rng) => {
    const T = 4;
    const w = ids.map((id) => Math.exp(heuristicScore(s, rawOpt(s, sceneId, id)) / T));
    let r = rng() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < ids.length; i++) { r -= w[i]; if (r <= 0) return ids[i]; }
    return ids[ids.length - 1];
  }
};

const failures = [];
function fail(msg) { failures.push(msg); }

function playOne(seed, strategy) {
  const s = E.newState(seed);
  const rng = E.rngFor(seed, 'player');
  const violations = [];
  const checkBounds = (where) => {
    for (const k of ['project', 'battery', 'hunger', 'stress']) if (s[k] < 0 || s[k] > 100 || !Number.isFinite(s[k])) violations.push(`${k}=${s[k]} @${where}`);
    if (s.money < 0 || !Number.isFinite(s.money)) violations.push(`money=${s.money} @${where}`);
  };
  let guard = 0;
  while (!s.completed && guard++ < 100) {
    const step = E.current(s);
    switch (step.type) {
      case 'opening': E.advance(s); break;
      case 'priority': E.setPriority(s, pick(data.priority.options, rng).id); break;
      case 'micro': E.continueMicro(s, step.id); break;
      case 'selfreport': E.answerSelfReport(s, pick(data.selfReport.answers, rng).id); break;
      case 'scene': {
        E.markPresented(s, step.id);
        const view = E.resolveScene(s, step.id);
        const ids = view.options.filter((o) => o.available).map((o) => o.id);
        if (!ids.length) violations.push('no available option @' + step.id);
        const choice = strategies[strategy](s, step.id, ids, rng);
        E.choose(s, step.id, choice);
        break;
      }
      case 'final': E.finish(s); break;
      default: throw new Error('Unexpected step ' + step.type);
    }
    checkBounds(step.id);
  }
  return { s, violations };
}

const report = {};
const optionCounts = {}; // heuristic players: scene|variant -> option -> count

for (const strat of Object.keys(strategies)) {
  const agg = { outcomes: {}, routes: {}, project: 0, stress: 0, hunger: 0, money: 0, battery: 0, submit: 0, cueMissing: 0, violations: 0, micro: {}, selfReport: {} };
  for (let i = 0; i < N; i++) {
    const seed = (i * 2654435761 + strat.length * 97) >>> 0;
    const { s, violations } = playOne(seed, strat);
    if (!E.cueGuaranteeOk(s)) agg.cueMissing++;
    if (violations.length) { agg.violations++; if (agg.violations < 4) console.error(strat, seed, violations); }
    agg.outcomes[s.primaryOutcome] = (agg.outcomes[s.primaryOutcome] || 0) + 1;
    agg.routes[s.route] = (agg.routes[s.route] || 0) + 1;
    for (const k of ['project', 'stress', 'hunger', 'money', 'battery']) agg[k] += s[k];
    if (s.project >= data.thresholds.submit) agg.submit++;
    const microKey = s.microEvents.map((m) => m.slot + m.variant).join(' ');
    agg.micro[microKey] = (agg.micro[microKey] || 0) + 1;
    agg.selfReport[s.selfReportScene] = (agg.selfReport[s.selfReportScene] || 0) + 1;
    if (strat === 'heuristic') {
      for (const c of s.choices) {
        const key = c.sceneId + (c.variant ? ':' + c.variant : '');
        optionCounts[key] = optionCounts[key] || {};
        optionCounts[key][c.optionId] = (optionCounts[key][c.optionId] || 0) + 1;
      }
    }
  }
  const pct = (n) => Math.round((1000 * n) / N) / 10;
  report[strat] = {
    routes: Object.fromEntries(Object.entries(agg.routes).sort().map(([k, v]) => [k, pct(v)])),
    outcomes: Object.fromEntries(Object.entries(agg.outcomes).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, pct(v)])),
    submitPct: pct(agg.submit),
    avg: { project: +(agg.project / N).toFixed(1), stress: +(agg.stress / N).toFixed(1), hunger: +(agg.hunger / N).toFixed(1), money: +(agg.money / N).toFixed(2), battery: +(agg.battery / N).toFixed(1) },
    cueMissing: agg.cueMissing,
    boundViolations: agg.violations,
    microCombos: Object.keys(agg.micro).length,
    selfReport: Object.fromEntries(Object.entries(agg.selfReport).map(([k, v]) => [k, pct(v)]))
  };
}

// ---------- checks ----------
const r = report.random;
for (const strat of Object.keys(report)) {
  if (report[strat].cueMissing) fail(`[1] cue guarantee: ${report[strat].cueMissing} ${strat} playthroughs missed a principle`);
  if (report[strat].boundViolations) fail(`[5] bounds: ${report[strat].boundViolations} ${strat} playthroughs left 0-100 / went below €0, or had no available option`);
}
for (const [k, target] of Object.entries(OUTCOME_TARGETS)) {
  const got = r.outcomes[k] || 0;
  if (Math.abs(got - target) > OUTCOME_TOL) fail(`[2] outcome ${k}: ${got}% vs target ${target}% (±${OUTCOME_TOL})`);
}
if (r.submitPct < SUBMIT_RANGE[0] || r.submitPct > SUBMIT_RANGE[1]) fail(`[2] submit rate ${r.submitPct}% outside ${SUBMIT_RANGE.join('-')}%`);
for (const [k, target] of Object.entries(ROUTE_TARGETS)) {
  const got = r.routes[k] || 0;
  if (Math.abs(got - target) > ROUTE_TOL) fail(`[2] route ${k}: ${got}% vs target ~${target}% (±${ROUTE_TOL})`);
}
const dominance = [];
for (const [scene, counts] of Object.entries(optionCounts)) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  for (const [opt, n] of Object.entries(counts)) {
    const share = n / total;
    dominance.push([scene, opt, Math.round(share * 1000) / 10]);
    if (share > 0.7 && total > 200) fail(`[3] ${scene}/${opt} chosen ${(share * 100).toFixed(1)}% by random+heuristic players (> 70%)`);
  }
}
const gap = Math.abs(report.alwaysCue.avg.project - report.neverCue.avg.project);
if (gap > 2) fail(`[4] always-cue vs never-cue Project gap ${gap.toFixed(1)} > 2`);

// Static check [6]: every scene variant has an option costing €0... or affordable at worst-case wallet.
// Worst-case wallet before each paid scene: start - max spend in all earlier paid scenes - printer.
(function staticAffordability() {
  const sc = data.scenes;
  const maxCost = (opts) => Math.max(0, ...opts.map((o) => o.cost || 0));
  const minCost = (opts) => Math.min(...opts.map((o) => o.cost || 0));
  let worst = data.start.stats.money;
  for (const f of data.flow) {
    if (f.type === 'micro') worst -= Math.max(0, ...Object.values(data.micro[f.id].variants).map((v) => -(v.effects.money || 0)));
    if (f.type !== 'scene') continue;
    const variants = sc[f.id].variants ? Object.values(sc[f.id].variants) : [sc[f.id]];
    for (const v of variants) if (minCost(v.options) > worst + 1e-9) fail(`[6] ${f.id}: cheapest option €${minCost(v.options)} > worst-case wallet €${worst.toFixed(2)}`);
    worst -= Math.max(...variants.map((v) => maxCost(v.options)));
  }
})();

// ---------- output ----------
console.log(`\nEverything Is Fine: Surviving TU/e balance simulation: ${N} playthroughs per strategy\n`);
for (const [k, v] of Object.entries(report)) {
  console.log(`■ ${k}`);
  console.log(`  routes A/B/C: ${v.routes.A || 0}% / ${v.routes.B || 0}% / ${v.routes.C || 0}%`);
  console.log(`  outcomes: ${Object.entries(v.outcomes).map(([o, p]) => `${o} ${p}%`).join(', ')}`);
  console.log(`  submit: ${v.submitPct}%   avg: Project ${v.avg.project}, Stress ${v.avg.stress}, Hunger ${v.avg.hunger}, Wallet €${v.avg.money.toFixed(2)}, Battery ${v.avg.battery}`);
  console.log(`  micro-event combos seen: ${v.microCombos}   self-report scene split: ${JSON.stringify(v.selfReport)}`);
}
console.log(`\n  always-cue vs never-cue Project: ${report.alwaysCue.avg.project} vs ${report.neverCue.avg.project} (gap ${gap.toFixed(1)})`);
const top = dominance.sort((a, b) => b[2] - a[2]).slice(0, 5);
console.log(`  most-chosen options (random+heuristic): ${top.map(([s, o, p]) => `${s}/${o} ${p}%`).join(', ')}`);

console.log('\nChecks:');
const labels = ['[1] cue guarantee', '[2] outcome distribution', '[3] no option > 70%', '[4] cue strategies within 2 Project', '[5] stats in bounds, wallet ≥ €0', '[6] always an affordable option'];
labels.forEach((l) => {
  const tag = l.slice(0, 3);
  const f = failures.filter((x) => x.startsWith(tag));
  console.log(`  ${f.length ? '✗' : '✓'} ${l}`);
  f.forEach((x) => console.log('      ' + x));
});
if (failures.length) { console.log(`\n${failures.length} check(s) failed.`); process.exit(1); }
console.log('\nAll checks passed.');
