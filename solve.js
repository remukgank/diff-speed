// A faster drop-in for makefun-diff 1.0.0 (make.fun's own line diff), written from the rule its header
// states, not from its code: run(input) returns exactly makefun-diff's patch of { old, new }.
//
// The rule, restated: a text is cut after every "\n" (the only separator; "\r" is part of its line) and a
// last line with no "\n" is a line too; two lines are equal only when the same code units, newline or its
// absence included. The common prefix of lines is kept, then the common suffix of the lines left; between
// them Myers's greedy search from the first lines, keeping on each diagonal the path reaching furthest into
// the old text and, when a deletion and an insertion reach the same point, the deletion's, never moving past
// either text's end, pruning no edge diagonal, following every run of equal lines as far as it goes; the
// first path to reach both ends is the script. The patch is "makefun-diff/1 old=N new=M hunks=H
// deleted=D inserted=I", then per hunk "@ os ol ns nl" and one line per line it covers ("=" kept, "-"
// deleted, "+" inserted); each run of changes lists deletions before insertions, shows up to 3 kept lines
// before and after it, and two runs at most 6 kept lines apart share a hunk. A line that ends its text
// with no newline is written with one and followed by "%". Identical texts are the first line alone.
//
// How this is faster than the reference: lines are interned once per case to small integer ids (one Map
// lookup per line, comparisons then being integer compares), the search runs on Int32Arrays with no object
// allocation per path, and the edit script is recovered by backtracking the stored furthest-reach arrays
// instead of carrying a linked list of components on every path. The search itself is the same greedy
// search with the same tie-break, so the script — and therefore the patch — is identical.

/** The op of a kept, a deleted and an inserted line, as the patch writes them. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

/** A diagonal with no path at some depth. It is huge on purpose: the validity checks below (an old
 *  line left, a new line left) fail for it on their own, so no separate "is it set" test is needed. */
const NONE = 1e9;

/**
 * The runs of the edit script of the trimmed slices a into b: [kind, count] pairs in order, kinds KEEP /
 * DELETE / INSERT. a and b hold interned line ids, so equality is an integer compare.
 */
function editRuns(a, b) {
  const N = a.length;
  const M = b.length;
  if (N === 0 && M === 0) return [];

  // Vs[d] is the furthest reach after d edits, packed: index t = (k + d) / 2 for diagonal k, so entry t
  // holds the old lines consumed on diagonal k = 2t - d (only the parities a depth reaches are stored).
  const Vs = [];
  let x = 0;
  let y = 0;
  while (x < N && y < M && a[x] === b[y]) {
    x++;
    y++;
  }
  const v0 = new Int32Array(1);
  v0[0] = x;
  Vs.push(v0);
  if (x === N && y === M) return [];

  let D = -1;
  let Dk = 0;
  outer: for (let d = 1; d <= N + M; d++) {
    const vPrev = Vs[d - 1];
    const vCur = new Int32Array(d + 1);
    // The step a path of d edits takes on diagonal k = 2t - d: deletion from entry t - 1 of the previous
    // depth (valid while an old line is left: v < N) or insertion from entry t (valid while a new line is
    // left: v - k <= M); the deletion wins when both reach the same point into the old text. NONE fails
    // both validity checks on its own, and the edges (t = 0, t = d) have only one candidate each.
    for (let t = 0, k = -d; t <= d; t++, k += 2) {
      const del = t > 0 ? vPrev[t - 1] : NONE;
      const ins = t < d ? vPrev[t] : NONE;
      let xx;
      if (del < N && (ins - k > M || del + 1 >= ins)) xx = del + 1;
      else if (ins - k <= M) xx = ins;
      else {
        vCur[t] = NONE; // no candidate on this diagonal at this depth
        continue;
      }
      let yy = xx - k;
      while (xx < N && yy < M && a[xx] === b[yy]) {
        xx++;
        yy++;
      }
      vCur[t] = xx;
      if (xx === N && yy === M) {
        D = d;
        Dk = k;
        break outer;
      }
    }
    Vs.push(vCur);
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack from (N, M) at depth D: at each depth the move is the same one the forward search took
  // (the furthest reach, deletion on a tie), and the snake is the stretch from the move's end to here.
  const revKind = [];
  const revCount = [];
  x = N;
  y = M;
  for (let d = D; d >= 1; d--) {
    const k = x - y;
    const t = (k + d) / 2;
    const vPrev = Vs[d - 1];
    let delX = NONE;
    if (t > 0) {
      const v = vPrev[t - 1];
      if (v < N) delX = v;
    }
    let insX = NONE;
    if (t < d) {
      const v = vPrev[t];
      if (v - k <= M) insX = v;
    }
    let px;
    let py;
    let isDel;
    if (delX < N && (insX - k > M || delX + 1 >= insX)) {
      isDel = true;
      px = delX;
      py = delX - (k - 1);
      const snake = x - (delX + 1);
      if (snake > 0) {
        revKind.push(KEEP);
        revCount.push(snake);
      }
    } else if (insX - k <= M) {
      isDel = false;
      px = insX;
      py = insX - (k + 1);
      const snake = x - insX;
      if (snake > 0) {
        revKind.push(KEEP);
        revCount.push(snake);
      }
    } else {
      throw new Error('makefun-diff: the backtrack lost its path');
    }
    revKind.push(isDel ? DELETE : INSERT);
    revCount.push(1);
    x = px;
    y = py;
  }
  // What is left is the initial snake, from (0, 0) to (x, x) on diagonal 0.
  if (x > 0) {
    revKind.push(KEEP);
    revCount.push(x);
  }
  // Reverse and merge neighbouring runs of one kind.
  const runs = [];
  for (let i = revKind.length - 1; i >= 0; i--) {
    const kind = revKind[i];
    const count = revCount[i];
    const last = runs[runs.length - 1];
    if (last !== undefined && last[0] === kind) last[1] += count;
    else runs.push([kind, count]);
  }
  return runs;
}

/**
 * One line of the patch, pushed as separate pieces (no per-line concatenation; the final join does it):
 * its op, the line, a newline, and "%" on a line of its own when the line had none.
 */
function pushLine(out, op, parts, i) {
  if (i < parts.length - 1) out.push(op, parts[i], '\n');
  else out.push(op, parts[parts.length - 1], '\n%\n');
}

/** make.fun's own patch of input.old into input.new, as one string. */
function diffPatch(oldText, newText) {
  const oldParts = oldText.split('\n');
  const newParts = newText.split('\n');
  const n = oldParts.length - 1 + (oldParts[oldParts.length - 1] !== '' ? 1 : 0);
  const m = newParts.length - 1 + (newParts[newParts.length - 1] !== '' ? 1 : 0);

  // Intern each distinct line, once per case, to an integer id: lines with a "\n" and a bare last line
  // are different lines even when their characters match, so they intern in separate maps.
  const mapNL = new Map();
  const mapBare = new Map();
  let nextId = 0;
  const intern = (parts, count, ids) => {
    for (let i = 0; i < parts.length - 1; i++) {
      const s = parts[i];
      let id = mapNL.get(s);
      if (id === undefined) {
        id = nextId++;
        mapNL.set(s, id);
      }
      ids[i] = id;
    }
    if (parts[parts.length - 1] !== '') {
      const s = parts[parts.length - 1];
      let id = mapBare.get(s);
      if (id === undefined) {
        id = nextId++;
        mapBare.set(s, id);
      }
      ids[count - 1] = id;
    }
  };
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  intern(oldParts, n, a);
  intern(newParts, m, b);

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  runs.push(...editRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix)));
  if (suffix > 0) runs.push([KEEP, suffix]);

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o
  // and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const [kind, count] of runs) {
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) pushLine(out, '=', oldParts, at);
      for (let i = 0; i < c.dels; i++) pushLine(out, '-', oldParts, c.o + i);
      for (let i = 0; i < c.ins; i++) pushLine(out, '+', newParts, c.p + i);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) pushLine(out, '=', oldParts, at);
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  return diffPatch(input.old, input.new);
}
