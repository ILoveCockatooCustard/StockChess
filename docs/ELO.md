# How bot strength works

| Setting | What chooses the move |
| --- | --- |
| Unrestricted | Full-strength Stockfish within the thinking time, thread and memory limits |
| 1320 to 3190 | Stockfish's own limiter (`UCI_LimitStrength` and `UCI_Elo`) |
| 100 to 1319 | **Simulated Elo**, marked as such in the game |

Stockfish 17.1 does not support ratings below 1320.

## Simulated Elo

1. Stockfish evaluates **every** legal move at depth 1 or 2. The share of depth 2 grows evenly from none at 100 Elo to all at 1320.
2. Each move's loss is its evaluation compared with the best move, in centipawns.
3. One move is drawn at random with weight `exp(-loss / T)`. `T` falls from about 177 centipawns at 100 Elo to 38 at 1320, so weak bots often choose poor moves and stronger ones rarely do.

Because the search depth is fixed, thinking time changes only how long these bots wait, not how well they play.

## Measurements

Bots without style settings or deliberate mistakes played each other with the real engine on
16 and 17 December 2026 (`npm run calibrate`). The measured gap is calculated from the score. The last
column is its 95% confidence interval: the true value is probably inside it.

| Pairing | Games | Gap by label | Measured gap | 95% interval |
| --- | --- | --- | --- | --- |
| 1319 (simulated) vs 1320 (Stockfish) | 300 | -1 | 7 | -32 to 46 |
| 1200 vs 1320 (Stockfish) | 300 | -120 | -66 | -106 to -27 |
| 1000 vs 1320 (Stockfish) | 300 | -320 | -254 | -309 to -208 |
| 1200 vs 1000 | 300 | 200 | 213 | 171 to 262 |
| 1000 vs 800 | 300 | 200 | 258 | 213 to 311 |
| 800 vs 600 | 300 | 200 | 212 | 170 to 260 |
| 600 vs 400 | 300 | 200 | 174 | 135 to 219 |
| 400 vs 200 | 300 | 200 | 167 | 128 to 211 |
| 200 vs 100 | 300 | 100 | 94 | 57 to 133 |
| 1500 vs 1320 (both Stockfish) | 200 | 180 | 156 | 106 to 212 |
| 1800 vs 1500 (both Stockfish) | 200 | 300 | 173 | 122 to 232 |

What this shows:

- Simulated ratings are in the right order, and each step is within about 60 points of its label.
- They join Stockfish's own range without a jump.
- Bots from 1000 to 1200 play about 50 to 70 points stronger than labelled when they meet Stockfish at 1320.
- Stockfish's own limiter gives smaller gaps than its labels at the short thinking time used here, 60 ms per move. Ratings above 1800 were not measured.

What it does not show: how these ratings compare with people. **They do not match the ratings of any
website or federation.** Nobody has tested the bots against rated human players.

### Settings that move a bot away from its label

| Change | Games | Effect on strength | 95% interval |
| --- | --- | --- | --- |
| Aggressive style (90), sacrifices 85, risk 85, at 1000 | 200 | -12 | -59 to 35 |
| The same at 1600 | 200 | 9 | -39 to 57 |
| 10% blunders and 20% mistakes, at 1000 | 200 | -521 | -668 to -439 |
| The same at 1600 | 200 | -676 | -920 to -555 |
| Ten times the thinking time, at 1320 | 100 | 17 | -51 to 87 |

Style has no measurable cost. Deliberate mistakes cost a great deal, and the rating shown for a bot does
not include them.

### History

The first version switched from depth 1 to depth 2 at 710 Elo. A run with 300 games per pairing
measured a gap of 388 between 800 and 600 instead of 200. Mixing the depths removed the jump.

## Deliberate mistakes

Before each move a rated bot may roll a blunder (loses 2.5 pawns or more), a mistake (1 to 2.5)
or an inaccuracy (0.5 to 1). It then picks a move whose **real** evaluation loss is in that range
and below the bot's worst-mistake limit. If no such move exists it tries the milder range, and
otherwise plays normally.

Turning blunders off removes deliberate blunders, also from simulated Elo. It does not make a bot
perfect: a limited engine can still misjudge a position.

## Style

Aggressiveness and sacrifices give a bonus to checks, captures, advances, moves towards the enemy
king and material offers. Risk tolerance limits that bonus to between 12 and 72 centipawns. From 1320 up, a
styled move replaces the engine's choice only if its evaluation is within that limit. Below 1320, the
bonus makes fitting moves more likely.

## Abilities

Ability effects are applied to these settings before each move, so they change the commands sent to
Stockfish. Low-priority effects apply first and high-priority effects last; the Elo stays between
the bot's minimum and maximum at each step. A rule can fire at most once per event, even when
abilities activate each other.
