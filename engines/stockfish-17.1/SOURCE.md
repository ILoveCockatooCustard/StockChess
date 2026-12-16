# Corresponding source for the Stockfish binaries

StockChess distributes these two programs. They are the official builds, unmodified.

| Program in `bin/win32-x64` | Official archive | SHA-256 of the archive |
| --- | --- | --- |
| `stockfish-windows-x86-64-avx2.exe` | [stockfish-windows-x86-64-avx2.zip](https://github.com/official-stockfish/Stockfish/releases/download/sf_17.1/stockfish-windows-x86-64-avx2.zip) | `92a77f8d8116b4331696eeb7b232bd03db30d6641a6ce1be1759478b8931d28b` |
| `stockfish-windows-x86-64-sse41-popcnt.exe` | [stockfish-windows-x86-64-sse41-popcnt.zip](https://github.com/official-stockfish/Stockfish/releases/download/sf_17.1/stockfish-windows-x86-64-sse41-popcnt.zip) | `f249cf71dcbc4de182bb1c55d12024f742718438e165456d2f39cd8d371b6885` |

## Where the source is

- **In this folder:** `source/src` and `source/scripts` came in the same official archives as the programs. They match the tag [`sf_17.1`](https://github.com/official-stockfish/Stockfish/tree/sf_17.1).
- **With each StockChess release:** `Stockfish-17.1-source.zip` holds the same source, the licence and the two neural networks, so nothing else has to be downloaded to rebuild the programs.

## Neural networks

Both programs contain these network files. The Stockfish `Makefile` places them in `src` before compiling.

| File | SHA-256 |
| --- | --- |
| [`nn-1c0000000000.nnue`](https://tests.stockfishchess.org/api/nn/nn-1c0000000000.nnue) | `1c0000000000a67d629999d932d0c373f7450ce43cd12d0562868f4eaf9ae2ad` |
| [`nn-37f18f62d772.nnue`](https://tests.stockfishchess.org/api/nn/nn-37f18f62d772.nnue) | `37f18f62d772f3107e1d6aaca3898c130c3c86f2ab63e6555fbbca20635a899d` |

You can also write them out of the program itself with the UCI command `export_net big.nnue small.nnue`.
They were trained on data from the Leela Chess Zero project, which is available under the
[Open Database License](https://opendatacommons.org/licenses/odbl/odbl-10.txt).

## Building

The official builds were compiled with g++ 14.2.0 on MinGW64. In an MSYS2 shell, in `source/src`:

```
make -j profile-build ARCH=x86-64-avx2 COMP=mingw
make -j profile-build ARCH=x86-64-sse41-popcnt COMP=mingw
```

## Licence

Stockfish is free software under the GNU General Public License, version 3. See `licence/Copying.txt`
and `licence/AUTHORS`. Stockfish comes with no warranty.
