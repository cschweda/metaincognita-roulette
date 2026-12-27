<p align="center">
  <img src="public/og-image.png" alt="Roulette Trainer — a Metaincognita casino simulator" width="820">
</p>

# Roulette Trainer

![CI](https://github.com/cschweda/metaincognita-roulette/actions/workflows/ci.yml/badge.svg)
![version](https://img.shields.io/badge/version-0.1.0-d4a847)
![tests](https://img.shields.io/badge/tests-277%20passing-16a34a)
![typescript](https://img.shields.io/badge/typescript-strict-3178c6)
![license](https://img.shields.io/badge/license-MIT-1f6feb)

A single-player, money-free **roulette simulator that is fun to play and honest about why you can't beat it.** The wheel is a real **forward-physics simulation** — the ball's landing pocket emerges from a deterministic, seeded model, not a lookup table — and the engine **proves it is fair** with a million-spin χ² test before it ships. Because roulette has no winning strategy, the whole point is to *understand* the game: the house edge lives in the pay table, every bet is the same bad deal, no betting system changes it, and the only edge that ever beat roulette is physical (a biased wheel) — which modern casinos engineer away.

> **Single-player, for education only.** No real money, no wagering, no accounts, no network play, no analytics. Bankrolls are fictitious and the app says so. This is a trainer for understanding the mathematics of roulette — not a gambling product.

## Features

- **Two regulated wheels.** Single-zero (37 pockets, European, **2.70%** house edge) and double-zero (38 pockets, American, **5.26%**). Pocket orders and colors are pinned cell-for-cell to three jurisdictions.
- **A real forward-physics wheel as the source of truth.** Each spin is run forward from the croupier's launch: the ball slows on the rim, drops, may be knocked off a deflector, meets the counter-rotating rotor, and bounces over the frets until a pocket holds it — and *wherever it lands is the result*. The wheel you watch replays that exact trajectory. Deterministic and seeded, so every spin is reproducible.
- **Proven fair, not assumed.** A 1,000,000-spin **χ² uniformity** suite plus edge-convergence tests pin the empirical house edges to **2.70% / 5.26% / 7.89% / 1.35%**. Fairness is a release gate, the same way a casino inspects a wheel.
- **The full bet & pay model.** All 14 wagers at regulated odds (35:1 down to 1:1), including the American First Five basket, plus the **La Partage** and **Surrender** even-money edge-reducers.
- **The Second Wheel, a bonus table that shows its price.** Single numbers pay 21:1 and splits 10:1; when one wins, a second wheel multiplies it by up to 8. Single numbers still cost **2.70%**, splits cost **4.50%**, and everything else is as usual. It is our own design, modeled on published bonus games: [rules, math and sources](docs/second-wheel.md).
- **Framework-free engine.** Pure TypeScript (strict), money in integer cents, one injectable PRNG, 277 tests — re-skinnable and verifiable in Node.
- **A full playable trainer.** A canvas wheel that *replays* the engine's spin (Realistic or Quick), a clickable betting mat covering **every bet** — straight-ups, outside bets, and all the inside combinations (splits, streets, corners, six-lines, First Five, and the single-zero zero bets: 0-splits, trios, First Four) — with click- and drag-to-place chips that can never exceed your bankroll, a live **expected-value advisor** that explains in plain language what each bet pays and its odds, session stats with a bankroll sparkline, toast notifications, and downloadable session CSVs. Responsive down to 390px; axe-clean WCAG 2.1 AA on every route.
- **Sound, with two switches.** The ball, the chips and the result at the wheel, and the crowd of a casino floor around you. Both start on, each has its own switch at the top of every page, and your choice is remembered. (Browsers keep a page silent until your first click or key press.)
- **Lab · Analysis · Learn · Drills.** Detune the wheel and watch the χ² test fail in the **Lab**; compare every bet's edge and run **betting-system simulators** (Martingale · D'Alembert · Fibonacci · Paroli) with risk-of-ruin and bankroll-fan charts in **Analysis**; read how the game works, the psychology, and a long-form **history of roulette** in **Learn**; and practice in **Drills** — a quiz that teaches what every bet pays and why no bet beats the edge.

## Learn the Game

Roulette is unusual: there is no decision that improves your odds, so the most interesting thing about it is *why that is true*.

### The edge is in the pay table, not the wheel

A straight-up number pays **35 to 1**, but the true odds are **36 to 1** on a single-zero wheel and **37 to 1** on a double-zero wheel. That missing chip is the green zero (or zeros), and it is there on a *perfect* wheel. So even on a flawless wheel you lose, long-run, at a fixed rate: **2.70%** (European) or **5.26%** (American) of everything you wager.

Every bet carries that same edge — red, a corner, a dozen, a straight-up: identical expectation, differing only in *variance*. The one exception is the American **First Five** basket (0, 00, 1, 2, 3), which pays 6:1 when it should pay 6.6:1 — a **7.89%** edge, the single worst bet on the table. The biggest lever you actually control is the *table*: a single-zero wheel halves the edge, and the **La Partage / En Prison** rule (you recover half an even-money bet when zero hits) halves it again to **1.35%**.

### The drift in the wheel is the one real crack

If the math is rigged on a perfect wheel, the only place roulette has ever leaked is the *physics*. A wheel whose frets loosen, whose spindle tilts, or whose ball track wears unevenly will favor certain pockets — and that bias is the only thing that has ever beaten the game:

- **Joseph Jagger**, Monte Carlo, 1873 — hired clerks to record thousands of spins, found a biased wheel, and "broke the bank."
- **Albert Hibbs & Roy Walford**, Reno, 1947 — clocked a tilted wheel and bankrolled a sailboat.
- **Edward Thorp & Claude Shannon**, 1961 — built the first wearable computer to time the ball and rotor and predict the landing sector; the "Eudaemons" repeated the feat in the 1970s.

So the strange truth is that physical conditions move the win rate — which is exactly why casinos spend enormous effort sealing the crack: precision-balanced wheels, nightly rotation, fret swaps, and statistical surveillance (the Arizona and Colorado rulebooks in this repo *mandate* inspecting wheels for level and bias before play). The trainer's Lab makes this visceral: detune the wheel and watch a bias bloom in the histogram while the χ² test fails — the same signal an advantage player or a casino auditor hunts for.

### No betting system can work — and why we still play

Martingale, D'Alembert, Fibonacci, Labouchère: none change the expected value of a single bet, so none change the math. They only trade many small wins for rare catastrophic losses. That leaves the real question — why play a game you can't beat?

Because expected value isn't what people buy. They buy **entertainment** (the expected loss is the ticket price), **variance** (a small chance at a large win has value that EV can't see — the same reason lotteries thrive), and unfortunately a dose of **misperception** that casinos engineer. That misperception has a name: **prospect theory** (Kahneman & Tversky, 1979) — people overweight tiny probabilities (a 1-in-37 number *feels* reachable), turn risk-seeking when chasing losses, and feel a loss about twice as hard as an equivalent gain. Knowing the price, being able to afford it, and valuing the night makes roulette a fine entertainment purchase. Believing you can *win* makes it something else. The trainer exists to move you from the second to the first.

### Tidbits

- The single-zero pockets sum to 666 — roulette's "Devil's wheel" nickname.
- The ball is spun **opposite** the rotor by regulation, and must complete at least **four** revolutions for the spin to count; fewer is a "no spin."
- The winning number is marked with a **dolly** (a "crown") so no one can place a late bet on the result.

## Rules Reference

Primary sources are committed to [`docs/`](docs/) and cited inline in the engine.

| Source | Jurisdiction | Anchors |
|---|---|---|
| Appendix F(5), Tribal-State Gaming Compact | Arizona | Both wheel orders (§L), the pay table, placement geometry, ≥4-revolution rule, wheel-bias inspection |
| Crown Melbourne Roulette Rules v10.0 (VCGLR) | Victoria, AU | Wheel & mat diagrams, single/double/French variants, racetrack call bets, the dolly |
| Limited Gaming Rule 22 | Colorado | Confirms wheels & pay table, the "In Prison" edge-reducer, crown/dolly |

## Physics & Fairness

The authoritative physics lives in [`app/engine/physics.ts`](app/engine/physics.ts) as deterministic, framework-free TypeScript, so the *engine* — not a renderer — decides the pocket, and the same model runs headless in the proof. The model runs one spin forward in time:

1. **Launch** — the croupier's choices are drawn: where the ball is released, how hard (1.9–2.5 rev/s), and the rotor's angle and speed.
2. **Track** — the ball's speed decays exponentially; it makes 7–11 revolutions before it can no longer hold the rim.
3. **Drop** — it descends toward the ring of eight deflectors. If its path crosses one it is knocked off course; otherwise it spirals on down.
4. **Landing** — the pocket under the ball when it reaches the rotor is where it first lands.
5. **Bounce** — each pocket either holds it or throws it on to the next, until one holds (or, after eight hops, it has no energy left and stays where it is).

The kick off a deflector and the bounce over the frets are chaotic on a real wheel and are drawn rather than resolved. Everything else follows from the launch.

On a true wheel the landing pocket is uniform because the rotor's angle at release is independent of everything the ball does. That claim is not assumed — it is verified in [`app/engine/sim.ts`](app/engine/sim.ts):

- **χ² uniformity** over 1,000,000 spins per wheel, comfortably under the critical value (df = 36 / 37).
- **Edge convergence** to the published theory (2.70% / 5.26% / 7.89% / 1.35%) across multiple seeds.

The canvas wheel *replays* the engine's trajectory frame by frame (`trajectoryAt`); it never steers the ball or re-derives the outcome, and Quick mode is the same spin played fast-forward. Tests pin the replay to rest in the engine's pocket and to move continuously from release to rest.

The Lab's biased wheel is a physical defect in the same model: a run of **worn frets** that swallow the ball instead of throwing it on. Balls pile up at the leading edge of the worn arc and the pockets just past it are starved — which is how real biased wheels behaved. (A tilted wheel is a different flaw: it biases where the ball *drops*, not which pocket it lands in, and is not modelled.)

## Security

The trainer is a static site with no server, no accounts, no cookies and no real money: everything a visitor does stays in their own browser's `localStorage`. That makes the attack surface small, but not empty — the pages, the build toolchain, the hosting headers and anything read back from storage are all in scope.

Each audit below is a **red team / blue team** pass: red attacks the live site, the built output, the stored data, the dependencies and the repository; blue fixes what was found and adds a test that fails if it comes back. Audits are listed newest first; the newest is open and older ones are collapsed.

<details open>
<summary><strong>2026-12-12 — full red/blue audit</strong> · 13 findings, all fixed · dependencies: 0 known advisories</summary>

**Scope.** The live site (`roulette.metaincognita.com`) and its response headers, the generated build, every route in a real browser, stored-data handling, the random number generator, the CSV export, the dependency tree, the CI workflow, the repository and its history.

**Findings and mitigations**

| # | Severity | Finding (red) | Mitigation (blue) | Status |
|---|----------|---------------|-------------------|--------|
| 1 | Critical — developer's machine, not visitors | The installed Nuxt DevTools had a published flaw: an unauthenticated RPC channel that lets anyone who can reach the dev server run commands on the host. DevTools was switched on, and the dev server is deliberately reachable from the local network. | Toolchain upgraded past the affected versions. DevTools is now off by default and opt-in per run (`NUXT_DEVTOOLS=1 pnpm dev`). | Fixed |
| 2 | High | `pnpm audit` reported **140 advisories** (7 critical, 70 high) across the dependency tree — all in build and development tooling, none in the code sent to browsers. | Nuxt 4.4 → 4.7 and Nuxt UI 4.8 → 4.13, plus pinned minimum versions for the vulnerable transitive packages the upgrade did not reach (`tar`, `minimatch`, `glob`). **`pnpm audit` now reports 0 advisories** across every dependency, test tools included. | Fixed |
| 3 | Medium | The Content-Security-Policy allowed **any inline script** (`script-src 'unsafe-inline'`), so it would not have stopped an injected script. It also had no `object-src`, `base-uri`, `form-action` or `frame-ancestors`. | The build now computes a hash for each inline script and import map and writes the policy itself (`scripts/security-headers.mjs`). `script-src` is `'self'` plus those hashes — no `unsafe-inline`, no `unsafe-eval`, no outside host. Added `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests`. The build fails rather than publish without a policy. | Fixed |
| 4 | Medium | Every visit fetched icon data from a **third party** (`api.iconify.design`): a privacy leak (visitor IP and referrer), an outside dependency for the page to render, and third-party content drawn into the page. The policy also still allowed `fonts.gstatic.com`, which nothing used. | Icons are bundled into the site; runtime fetching is disabled. `connect-src` and `font-src` are now `'self'` only. A browser test fails if any page makes a request to another server. | Fixed |
| 5 | Low | A hand-edited session, or a hand-edited `data-zone` on the mat, could hold an impossible bet — a "straight" naming all 36 numbers is paid 35:1 on every spin. | A bet must be a real position on the layout in play — checked against the same geometry the mat is drawn from — both when read from storage and when placed; a "split" of 1 and 3 is refused as firmly as a 36-number straight, and a forged session is discarded. | Fixed |
| 6 | Low | **CSV injection:** the `event` field of a stored log row was exported unchecked, so a planted row such as `=HYPERLINK(...)` would reach a spreadsheet. | Log rows are rebuilt from known fields on load: a fixed event name, a valid pocket for a spin and none for a re-buy, whole cents within bounds (only the net may be negative); unknown fields are dropped. The export can only contain numbers and fixed words. | Fixed |
| 7 | Low | Stored numbers were trusted too far: a bankroll of `1e300`, an out-of-range wheel setting, a megabyte-long name or a 5,000-row history were all accepted. | Every stored amount must be whole cents within a ceiling that keeps a 35:1 payout exact; wheel settings are clamped to their ranges; names and histories are cut to the sizes the app itself writes; drill scores must be consistent counts. | Fixed |
| 8 | Low | Bet keys were looked up with `in`, so inherited names such as `constructor:17` passed as bet types and produced a `NaN` payout. | Only the pay table's own keys are bet types. | Fixed |
| 9 | Low | The live table's random stream had a 32-bit seed — small enough to recover from a few observed spins — and would have fallen back to `Math.random` without a crypto source. | Live play uses a 128-bit seed from `crypto.getRandomValues` and refuses to seat a table without it. The seed is never written to storage. | Fixed |
| 10 | Low | `nitro.json` (framework and server versions) was published at the site root. | Removed from the published output at build time. | Fixed |
| 11 | Low | The CI workflow ran with the default token permissions and left credentials in the checkout. | The workflow token is read-only and credentials are not persisted. | Fixed |
| 12 | Info | No `Permissions-Policy` or `Cross-Origin-Opener-Policy`; HSTS was one year without `includeSubDomains`. | Added both headers (camera, microphone, geolocation, payment, USB and sensors all denied); HSTS is two years with `includeSubDomains`. | Fixed |
| 13 | Info | `main` is not a protected branch, and Dependabot alerts are off for the repository. | `main` is now protected: changes arrive by pull request only, the CI check must pass, and force-pushes and deletion are blocked. The repository's administrator can bypass the pull-request rule, kept deliberately for emergency fixes. Dependabot alerts are on. Secret scanning and push protection were already on. | Fixed |

**Checked and found clean.** No `v-html`, `innerHTML`, `eval` or other markup sinks anywhere in the app; no input is read from the URL; no cookies, no service worker, no analytics; no secrets in the repository or its history; no source maps published; no CORS headers; HTTP redirects to HTTPS; framing is denied; dotfiles and unknown paths return 404.

**Accepted, by design.**

- *The player owns their own session.* With no server there is nothing to stop someone editing their own practice bankroll in `localStorage`, or reading the decided pocket from storage while the wheel is still turning. It is play money on their own device; validation exists to keep the game's arithmetic honest and the page from breaking, not to police the player.
- *`style-src` still allows inline styles.* The component library positions elements with `style` attributes, which cannot be hashed. Scripts are the part that matters, and they are locked down.
- *The framework's built-in "page not found" screen* carries a small inline script for its Back link, which the policy blocks. The link still works as a normal link.
- *GitHub Actions are pinned to major-version tags*, not commit hashes. The workflow holds no secrets and a read-only token.

**How it stays fixed.** `test/unit/security.test.ts` (forged bets, hostile numbers, junk input, CSV injection, seed source) and `e2e/security.spec.ts`, which runs the generated site under its published policy and fails on any policy violation, any request to another server, any cookie, any missing icon, or a forged session being loaded.

</details>

## Project status

The trainer is **fully playable and responsive** — it works down to 390px and is axe-clean WCAG 2.1 AA on every route. The verified engine, the canvas wheel and the full betting mat (inside + outside bets), the place → spin → settle → bankroll loop, the live EV advisor, session history with CSV export, and the **Lab / Analysis / Learn / Drills** surfaces are all built and shipping. Design docs and plans live in [`docs/superpowers/`](docs/superpowers/); the per-release history is in [`CHANGELOG.md`](CHANGELOG.md).

## Setup

```bash
pnpm install
pnpm dev          # Nuxt 4 dev server (client-only SPA); NUXT_DEVTOOLS=1 pnpm dev turns DevTools on
pnpm test         # 255 Vitest unit tests, including the 1M-spin fairness proof
pnpm test:e2e     # 15 Playwright tests against the generated site, served with its published headers
pnpm generate     # static build + Content-Security-Policy written into its _headers file
pnpm preview      # serve that build the way the host does
pnpm typecheck    # strict TypeScript, no errors
pnpm lint         # ESLint (family config)
```

---

*Part of **Metaincognita** — a family of single-player casino simulators (Blackjack · Craps · Video Poker · Hold'em · Flameout · Pachinko · Slots · Roulette) built so that learning the real mathematics of a gambling game is more fun than gambling. One visual language, one teaching methodology, many games — built to the [Metaincognita Guidelines](docs/METAINCOGNITA-GUIDELINES-v1.1.md).*
