# diff-speed

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/remukgank/diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/remukgank/diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

diff-speed is a faster drop-in for make.fun's own makefun-diff 1.0.0: for every
case it returns exactly makefun-diff's patch of two texts, as one JSON string,
but in about a third of the CPU time. It implements the same rule — common
prefix, then common suffix, then Myers's greedy search with the deletion
tie-break, then the same patch format — with lines interned once per case to
integer ids, the search run on typed arrays with no allocation per path, and
the edit script recovered by backtracking the stored furthest-reach arrays.
Node standard library only, no dependencies.

## Run it

```sh
node main.ts
```

`main.ts` reads the cases from `/input/cases.json` (or
`$MAKEFUN_INPUT_DIR/cases.json`) and writes the answers to
`/output/answers.json` (or `$MAKEFUN_OUTPUT_DIR/answers.json`), one answer
per case in order. `solve.js` is the entry itself: its `run(input)` returns
makefun-diff's patch of `{ old, new }`.

---

<sub>Entered on [make.fun](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
