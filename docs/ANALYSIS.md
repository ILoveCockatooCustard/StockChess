# How analysis works

A separate, full-strength Stockfish evaluates every position to depth 16 or for 0.4 seconds,
whichever comes first.

## Expected score

Evaluations become an expected score for the player to move, using the curve published by Lichess:

`win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * centipawns)) - 1)`

A forced mate counts as 100% or 0%. A move's **loss** is how much win% it gives away.

| Class | Rule |
| --- | --- |
| Best | The engine's first choice |
| Excellent | Loses less than 2% |
| Good | 2% to 5% |
| Inaccuracy | 5% to 10% |
| Mistake | 10% to 15% |
| Blunder | 15% or more |

A **missed opportunity** is a reply that loses 10% or more right after the opponent's mistake or blunder.

## Accuracy

Per move: `103.1668 * exp(-0.04354 * loss) - 3.1669`, limited to 0 to 100.
For a player: the average of the mean and the harmonic mean of their moves, so a few bad moves count for more.

This is an estimate. It will differ from other sites, which use other depths and formulas. In lopsided
positions most moves keep nearly all of the win%, so the losing side can still have high accuracy.

During a match the same classes drive abilities and coaches, with about 0.3 seconds per position
(less in bot battles). The later review can therefore disagree with a live judgement.

Unrestricted bots appear as MAX at the top of the Elo graph (3190). That is the end of the rated scale,
not a measurement.
