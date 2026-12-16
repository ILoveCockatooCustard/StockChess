# How bot strength works

| Setting | What chooses the move |
| --- | --- |
| Unrestricted | Full-strength Stockfish within the thinking time, thread and memory limits |
| 1320 to 3190 | Stockfish's own limiter (`UCI_LimitStrength` and `UCI_Elo`) |
| 100 to 1319 | **Simulated Elo**, marked as such in the game |

Stockfish 17.1 does not support ratings below 1320.

## Simulated Elo

1. Stockfish evaluates **every** legal move at depth 1, or depth 2 from 710 Elo.
2. Each move's loss is its evaluation compared with the best move, in centipawns.
3. One move is drawn at random with weight `exp(-loss / T)`. `T` falls from about 220 centipawns at 100 Elo to 40 at 1320, so weak bots often choose poor moves and stronger ones rarely do.

### Calibration

`npm run calibrate -- 60` plays 60 games per pairing. Result from 16 December 2026:

| Pairing | Score of the first bot | Expected |
| --- | --- | --- |
| 1319 vs native 1320 | 49% | 50% |
| 1200 vs native 1320 | 42% | 33% |
| 1200 vs 1000 | 63% | 76% |
| 1000 vs 800 | 80% | 76% |
| 800 vs 600 | 91% | 76% |
| 600 vs 400 | 64% | 76% |
| 400 vs 200 | 76% | 76% |
| 200 vs 100 | 62% | 64% |

The order is right and the scale meets Stockfish's native range evenly. With 60 games, each
result still has a margin of roughly 100 Elo. These are engine ratings; they do not match the
ratings of any website or federation.

## Deliberate mistakes

Before each move a rated bot may roll a blunder (loses 2.5 pawns or more), a mistake (1 to 2.5)
or an inaccuracy (0.5 to 1). It then picks a move whose **real** evaluation loss is in that range
and below the bot's worst-mistake limit. If no such move exists it tries the milder range, and
otherwise plays normally.

Turning blunders off removes deliberate blunders, also from simulated Elo. It does not make a bot
perfect: a limited engine can still misjudge a position.

## Style

Aggressiveness and sacrifices give a bonus to checks, captures, advances, moves towards the enemy
king and material offers. Above 1320 a styled move replaces the engine's choice only if its
evaluation is within 12 to 72 centipawns, depending on risk tolerance. Style can shift real
strength a little.

## Abilities

Ability effects are applied to these settings before each move, so they change the commands sent to
Stockfish. Low-priority effects apply first and high-priority effects last; the Elo stays between
the bot's minimum and maximum at each step. A rule can fire at most once per event, even when
abilities activate each other.
