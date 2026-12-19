# How analysis works

A separate, full-strength Stockfish evaluates every position to depth 16. It looks at its two
best moves, so the review knows how much worse the second choice was.

The review is repeatable: analysing the same game again gives the same grades, also after
restarting the game. The engine uses one thread and 64 MB of memory of its own, stops at a depth
and a number of positions rather than after a time, and clears its memory when a review starts.
A time limit or several threads let the result depend on how busy the computer was. The CPU
threads and memory settings only affect play, never the review.
1.5 million positions is the cap for unusually complex positions; most stop at depth 16 well before it.

## Expected score

Evaluations become an expected score for the player to move, using the curve published by Lichess:

`win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * centipawns)) - 1)`

A forced mate counts as 100% or 0%. A move's **loss** is how much win% it gives away.

Each move gets one class. The first rule that applies wins, from the top of the table down.
The review shows the class's icon on the moved piece, in the move list and on the evaluation graph. Icons are hexagons like the StockChess logo: outlined for routine moves, filled for the moves worth stopping at. Each has its own symbol, so colour is never the only cue. !!, !, ?!, ? and ?? are standard chess notation.

| Class | Icon | Rule |
| --- | --- | --- |
| Book | three lines of theory | The position reached is in the opening book, within the first 40 half-moves, and the move loses less than 10% |
| Brilliant | !! on solid emerald | A sacrifice of at least 2 pawns' worth of material that loses less than 2%, and leaves the mover at 45% or better. Not given when the mover was winning anyway (97% or more) and the second choice also won |
| Great | ! on solid violet | Loses less than 2%, and the engine's second choice was at least 10% worse. Not given for the only legal move or for taking back a piece that was just captured |
| Miss | broken ring, solid pink | Loses 10% or more right after the opponent's mistake, miss or blunder, but leaves the mover no more than 5% worse off than before that error: the chance is given back |
| Best | the rising line from the logo | The engine's first choice |
| Excellent | two chevrons | Loses less than 2% |
| Good | one chevron | 2% to 5% |
| Inaccuracy | ?! | 5% to 10% |
| Mistake | ? on solid orange | 10% to 15% |
| Blunder | ?? on solid red | 15% or more |

A **sacrifice** is worked out with the rules of chess only. It is material the opponent could then
win straight away: the moved piece, if it can be taken and is worth more than the cheapest piece
that takes it (or is not defended), less anything the move captured; or another piece the move left
undefended or attacked by something cheaper. It does not look further ahead, so some deep
sacrifices are missed and some offers that cannot really be taken are counted.

The **opening book** is a hand-written list of main lines in `src/shared/book.ts`, about 160 lines
from the common openings. Positions are compared, so move orders that transpose count too. It is
much smaller than an online database, so rarer but sound opening moves are graded by the engine
instead.

Other sites use their own, unpublished rules. StockChess's classes are similar in spirit but will
not always agree with them.

Reviews made before 0.2.1 keep their old classes. The review screen says so and offers to analyse
the game again.

## Accuracy

Per move: `103.1668 * exp(-0.04354 * loss) - 3.1669`, limited to 0 to 100.
For a player: the average of the mean and the harmonic mean of their moves, so a few bad moves count for more.

This is an estimate. It will differ from other sites, which use other depths and formulas. In lopsided
positions most moves keep nearly all of the win%, so the losing side can still have high accuracy.

During a match the same classes drive abilities and coaches, with about 0.3 seconds per position
(less in bot battles). The later review can therefore disagree with a live judgement.

Unrestricted bots appear as MAX at the top of the Elo graph (3190). That is the end of the rated scale,
not a measurement.

## Move calculator

The calculator asks the same analysis engine for its best moves in a position set up by hand. Like the
review it is repeatable: one thread, 128 MB of its own memory, cleared before each calculation, and a
depth limit instead of a time limit. The same position always gives the same answer, whatever the
engine settings.

| Depth | Search depth | Cap in positions | Three lines in a middlegame |
| --- | --- | --- | --- |
| Quick | 18 | 3 million | about 0.6 s |
| Normal | 22 | 12 million | about 2 s |
| Deep | 26 | 40 million | about 6 s |

Times are from a desktop PC. The caps only stop unusually complex positions.

Evaluations are from White's view, as everywhere in StockChess. The percentage is the expected score
for the side to move, from the same formula as the review.

Stockfish may crash or answer nonsense on a position that cannot occur in a game, so the calculator
refuses one, and so does the main process for every search:

- each side has exactly one king;
- no pawns on the first or last rank;
- at most 16 pieces and 8 pawns a side, and no more extra queens, rooks, bishops and knights than
  missing pawns could have promoted to;
- the side not to move is not in check;
- the side to move is not attacked by more than two pieces.

Castling rights are offered only when the king and rook stand on their starting squares, and an en
passant square only when a pawn could really take on it.
