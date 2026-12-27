# The Second Wheel: rules and sources

A bonus rule for the single-zero table, added on 2026-12-26. **It is our own design.** We found no published rules for a machine called "power wheel" roulette, so no number here is claimed to be a real game's.

## Rules

- Single-zero wheel, no La Partage.
- A single number pays 21 to 1 (usually 35) and a split 10 to 1 (usually 17). All other bets pay as usual.
- When a single number or a split wins, a second wheel turns and multiplies what it pays. Your stake comes back once, as always.
- The second wheel has 24 equal wedges: 18 × 1, 3 × 2, and one each of 3, 5 and 8. They add up to 40, an average of 1⅔.
- Both wheels are drawn when bets close, from the same cryptographically seeded stream, and saved before anything moves.
- If neither kind of bet wins, the second wheel doesn't turn, and the app doesn't show what it "would have been".

## House edge

| Bet | Average pay | Edge |
|---|---|---|
| Single number | 21 × 40/24 = 35 to 1 | 1/37 = 2.70% |
| Split | 10 × 40/24 = 16⅔ to 1 | 4.50% |
| Everything else | unchanged | 2.70% |

`app/engine/secondWheel.test.ts` checks these against the paying function and against a million simulated spins each.

## Published games it is modeled on

| Game | What the filed rules say |
|---|---|
| [Lightning Roulette Double Zero](https://www.gaming.nv.gov/uploadedFiles/gamingnvgov/content/divisions/enforcement/Rules-of-Play/Lightning%20Roulette%20Double%20Zero.pdf) | Single numbers pay 29:1 or 30:1. One to five lucky numbers pay 49:1 to 499:1. |
| [Mega Fire Blaze Roulette](https://www.gaming.nv.gov/uploadedFiles/gamingnvgov/content/divisions/enforcement/Rules-of-Play/Mega%20Fire%20Blaze%20Roulette%20Rules%20of%20Play.pdf) | Inside bets are cut (29, 14, 9, 6.5 and 4 to 1) and can win a bonus round. Outside bets are unchanged and don't qualify. |
| [Bonus Spin Xtreme for Roulette](https://www.gaming.nv.gov/uploadedFiles/gamingnvgov/content/divisions/enforcement/Rules-of-Play/Bonus%20Spin%20Xtreme%20for%20Roulette.pdf) | A $1 or $5 side bet; if the ball lands on a target number, prize wheels are spun. |

These filings are rules of play. They don't state a house edge.
