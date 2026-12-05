# Everything Is Fine: Surviving TU/e

A ~10-minute, mobile-first, classroom game. On the surface it's about getting a group project in before 17:00. Underneath, every player meets all seven of Cialdini's persuasion principles, revealed at the end.

It is played in a classroom (phone + projector). `npm start` runs `server.js` (Node, no dependencies). Phones play; the projector at `/host` shows a live overview. When a phone finishes the day it shows its outcome and waits. The host puts the group's outcomes on the projector, then runs the reveal on the projector while each phone shows that player's own choice for the step on screen.

The reveal only exists on the projector. Without the server (the `dist/` file, `file://`, a plain static host) a phone plays the day and then waits on "Eyes on the big screen".

State is saved to `localStorage` after every scene, so a reload offers **Continue day**.

## Screenshots

From a test session with 20 phones.

**Phone: the day**

<p>
  <img src="docs/screenshots/phone-opening.png" width="190" alt="Opening screen: the project is due at 17:00, phone at 42%, €12">
  <img src="docs/screenshots/phone-priority.png" width="190" alt="Choosing a priority for the day">
  <img src="docs/screenshots/phone-scene.png" width="190" alt="09:48 scene: where do you start? Three option cards under the stat bar">
  <img src="docs/screenshots/phone-ending.png" width="190" alt="End of the day: outcome, final stats and badges">
</p>

**Phone: after the day**, waiting, then following the projector's reveal, then the final card

<p>
  <img src="docs/screenshots/phone-wait.png" width="190" alt="Waiting screen: eyes on the big screen">
  <img src="docs/screenshots/phone-reveal-name.png" width="190" alt="Reveal step on the phone: what you saw, the principle, what you chose">
  <img src="docs/screenshots/phone-results.png" width="190" alt="Final card: outcome, stats, cues followed against chance, badges">
</p>

**Projector**

| | |
|---|---|
| ![Briefing: the objective and what each stat bar means](docs/screenshots/projector-briefing.png) Briefing | ![Live: one dot per player along the timeline, with a QR code to join](docs/screenshots/projector-live.png) 1 · Live |
| ![Outcomes: the 3 × 2 grid of project tier by stress with counts](docs/screenshots/projector-outcomes.png) 2 · Show outcomes | ![Reveal, cue step: the moment as it was played, nothing marked](docs/screenshots/projector-reveal-cue.png) 3 · Reveal: the moment |
| ![Reveal, name step: the cue marked, the principle named, class picks against random](docs/screenshots/projector-reveal-name.png) 3 · Reveal: the principle | ![Results: how often the cue won, per principle and overall](docs/screenshots/projector-results.png) 3 · Reveal: results |

Regenerate them after visual changes; the address shown is a placeholder (`PUBLIC_URL=http://192.168.1.10:8123/`).

## How the day branches

Everyone plays the same moments in the same order. Two things branch: the **priority** picked at the start decides which version of the 13:30 scene you get, and your **stats at 14:10** decide which of three routes you're on. Where you start (09:48) decides which small gift the app gives you. The four micro-events each have two variants, drawn at random. After either 11:16 or 13:30 (random), a groupmate asks why you chose what you did. Your project and stress at 17:00 decide the outcome.

```mermaid
flowchart TD
  open(["09:40 · Start the day"]) --> prio["What are you prioritising?<br/>Keep it responsible · Move fast · Protect the budget · Don't do it alone"]
  prio --> space["09:48 · Where do you start?<br/>Atlas · MetaForum · Hubble Café<br/><i>scarcity</i>"]
  space -->|"gift: charging spot · checklist · free coffee"| liking["10:37 · Over your shoulder<br/><i>liking</i>"]
  liking --> W1(["11:02 · Group chat / Coffee machine"])
  W1 --> auth["11:16 · Course update<br/><i>authority</i>"]
  auth --> lunch["12:24 · Lunch<br/><i>social proof</i>"]
  lunch --> rain["12:58 · It starts raining<br/>Bike · Walk with classmate · Wait inside"]
  rain --> W2(["13:16 · Forgotten charger / Corridor"])
  W2 --> commit{"13:30 · <i>commitment</i><br/>version follows your priority"}
  commit -->|"Keep it responsible"| c1["Final material<br/>Standard · Recycled component"]
  commit -->|"Move fast"| c2["Testing<br/>Full test · Quick test"]
  commit -->|"Protect the budget"| c3["Getting the part made<br/>Fabrication service · DIY"]
  commit -->|"Don't do it alone"| c4["Next step<br/>Work alone now · Wait for the group"]
  c1 & c2 & c3 & c4 --> route{"14:10 · Route<br/>from your stats"}
  route -->|"battery ≤ 18%"| rA["A · Your phone is dying<br/>Find an outlet · Battery saver · Keep going"]
  route -->|"else project < 62%"| rB["B · You're behind<br/>Ask for help · Push through · Reduce scope"]
  route -->|"else"| rC["C · You're actually ahead<br/>Add a feature · Help a teammate · Take a break"]
  rA & rB & rC --> W3(["14:25 · Sun / Wi-Fi"])
  W3 --> unity["14:40 · Afternoon work session<br/><i>unity</i>"]
  unity --> W4(["15:04 · Printer / Fire alarm"])
  W4 --> recip["15:53 · One quick thing<br/><i>reciprocity</i>"]
  recip --> out{"17:00 · Project × stress"}

  out -->|"≥ 87%, stress < 47%"| hero["🏆 Deadline Hero"]
  out -->|"≥ 87%, stress ≥ 47%"| legend["🔥 Last-Minute Legend"]
  out -->|"82–86%, stress < 47%"| balanced["🧘 Balanced Survivor"]
  out -->|"82–86%, stress ≥ 47%"| disaster["😵 Beautiful Disaster"]
  out -->|"< 82%, stress < 47%"| chilled["😎 Chilled but Unfinished"]
  out -->|"< 82%, stress ≥ 47%"| survival["🫠 Survival Mode"]

  hero & legend & balanced & disaster & chilled & survival --> wait(["Phone waits: eyes on the big screen"])
  wait --> reveal["Projector reveal: hold on · intro ·<br/>7 × (the moment → the principle) · results"]
```

Rounded boxes are micro-events (flavour, sometimes a small stat change). Italic names are the principle hidden in that moment; the reveal goes through them in the order they were played.

## Run it

```sh
npm start                 # classroom server on 0.0.0.0:8123 (PORT=9000 / HOST=127.0.0.1 to change)
npm run start:static      # plain static server: plays the day only, no reveal
npm run build             # writes dist/survive-tue.html, a single self-contained file
npm run sim               # balance simulation + the 6 required checks (exits 1 on failure)
npm run check             # sim + build; run after every content change
```

A classroom needs `npm start`: the reveal and the projector need the server.

### Running a session

1. `npm start`. The host password is set through `HOST_PASSWORD`.
2. On the projector laptop, open `http://localhost:8123/host` and log in. A **briefing** comes first: the objective and what each stat bar means (built from `opening` and `hud` in `data.json`). Click *Show the join code* (or press → / a clicker) to go on; the *Briefing* button brings it back, and *New session* shows it again. The overview then shows a QR code and the address phones should open (the laptop's LAN address; set `PUBLIC_URL` if phones reach it some other way, e.g. through a tunnel or reverse proxy). Phones must be on a network that can reach the laptop.
3. **1 · Live**: one column per moment of the day, one dot per player. A red dot with an icon means that player's lowest stat (battery, hunger, stress or wallet, measured as distance to its danger line) is in the danger zone. Finished players stack under *17:00 Done*. Below the timeline is a count per stat.
4. **2 · Show outcomes**: the game's 3 × 2 outcome grid (project tier × stress) with a count in each cell. The most common outcome is highlighted. Phones that have finished keep showing their own outcome with "Eyes on the big screen".
5. **3 · Reveal**: the projector steps through the reveal with ← / → (arrow keys, Page Up/Down or a clicker also work). The steps are *Hold on* and the intro, then for each of the seven principles:
   - **cue**: the moment as it was played: the situation and every option with its lines, nothing marked. The layout is already that of the next step, with the reveal space left empty;
   - **name**: the same screen with the cue line highlighted, a red outline on the option that carried it, the principle and its explanation, and how many players picked that option against how many you'd expect if everyone had picked at random. Nothing moves; the click only adds;
   - and at the end **How often did the cue win?**: total cue options picked vs the random expectation, per principle and overall.

   The board is built so nobody needs their phone: the text shrinks to fit the screen, so nothing is ever cut off. Each phone follows the projector's step and shows only what is personal: that player's own choice, whether it carried the cue, and their self-report answer if it was about this moment. The last phone screen shows the player's own count against the random expectation. Anyone still playing joins at the current step when they finish. The steps are defined once in `engine.revealSteps()`.

   "Random" means picking any *available* option with equal chance: 1/3 in three-option scenes, 1/2 in two-option scenes, and 0 when the cue option was greyed out (for example Reciprocity on a dead phone).
6. **New session** clears the overview and holds the reveal again. Server state is in memory only, so restarting the server also starts a new session.

The controls fade out after 4 s without mouse movement. The login is a plain-HTTP password, which is fine on a classroom network but shouldn't be reused for anything important. Put the server behind HTTPS if it's reachable from the internet.

Debug: `?seed=N` fixes all randomness (option order, line order, micro-events, self-report scene). `&skip=<flowId>` auto-plays up to that step, e.g. `?seed=3&skip=unity`, `?skip=ending`, `?skip=p-socialProof`. Flow ids are listed in `data.json → flow`.

## Files

| File | Role |
|---|---|
| `data.json` | **Single source of truth.** Scenes, options, card lines, effects, tags, `isCue`, cue lines (`"cue": true`), micro-events, outcomes, badges, all reveal copy. |
| `engine.js` | Pure game logic (no DOM). Shared by the browser and the simulation. |
| `app.js` | Renderer: HUD, screens, animations, persistence, debug params. |
| `styles.css` | Visuals, in TU/e house style (Scarlet `#C81919`, black, white; Gilroy Bold + Lato). Brand colours and fonts are tokens at the top. There is no cue-specific class or component. |
| `fonts/` | Self-hosted Lato (SIL OFL), inlined by `build.js`. Drop a licensed `Gilroy-Bold.woff2` here to use Gilroy everywhere; without it, Gilroy is used only if installed on the device, otherwise headings fall back to Lato Black. |
| `sim/simulate.js` | 4 strategies × N playthroughs + checks [1]–[6] from brief §27. |
| `build.js` | Inlines everything into `dist/survive-tue.html`. |
| `server.js` | Classroom server: static files (whitelisted), anonymous progress API, class cue totals, reveal step, server-sent events, host login. |
| `host.html`, `host.js`, `host.css` | Projector page at `/host`. |
| `vendor/qrcode.min.js` | QR code for the join address (qrcodejs 1.0.0, MIT), vendored so the projector works offline. |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Offline / add-to-home-screen. Never caches `/api/` or `/host`. |

### Editing content

- Every option card must have exactly 4 `lines`. Lines marked `"fixed": true` (price/time) stay first; all others are shuffled per playthrough, so the cue line's position varies.
- The cue text quoted in the reveal is captured from the same rendered string the player saw, so the two cannot drift.
- Templates: `{space}`, `{programme}`, `{ProgrammeStudents}`, `{giftPhrase}`, `{AppName}`.
- Set `"needsBattery": true` on an option that can't be done on a dead phone. At 0% battery the card is greyed out with "No battery", the same way an option you can't afford shows "€ short".
- Option icons: set `"icon": "<name>"` on an option (names are the keys of `ICONS` in `app.js`). An icon shows the thing itself (place, food, transport), never its value. Give every option in a scene an icon or none, so no option looks special. The principle scenes (liking, authority, commitment, unity, reciprocity) deliberately have none.
- Write UI strings in normal case; the stylesheet sets capitals where the TU/e house style wants them.
- Rename the app with `appName`. `{programme}` always renders as `programmes.genericName`.

## Simulation (20,000 runs per strategy, current numbers)

| | Random players | Target |
|---|---|---|
| Routes A/B/C | 41 / 31 / 28 % | 41 / 29 / 30 |
| Legend / Chilled / Balanced / Disaster / Survival / Hero | 26 / 23 / 18 / 14 / 11 / 7 % | 25 / 24 / 19 / 14 / 11 / 7 (rebalanced; brief v2 had Balanced at 54) |
| Submit (≥82) | 65.4 % | 55–75 |
| Always-cue vs never-cue Project | 85.5 vs 84.3 | within 2 |

The "random-plus-heuristic" player used for check [3] picks options by softmax over a simple score (Project, Stress, Hunger, Wallet, with Battery weighted low because it only matters through the 0% penalty). A 50/50 random/greedy mix always yields 75% in two-option scenes, which would make the 70% check meaningless.

## Privacy note

`localStorage` holds the save, including cue bookkeeping (`cueHistory`). A student who opens DevTools mid-game could read it.

In a classroom session, each phone sends a random device id, its position in the day, the clock time, the five stats and the final outcome. Once the day is done it also sends, for each of the seven principles, whether the cue option was picked and the chance a random pick would have been the cue. It never sends which other option was picked or self-report answers. The projector shows cue data only as class totals and never sees device ids, only numbered dots. The server keeps everything in memory and writes nothing to disk.
