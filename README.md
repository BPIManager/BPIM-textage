# @bpim/textage

Read beatmania IIDX charts from [textage.cc](https://textage.cc/) pages: notes (with lanes and
timestamps), measure lengths, BPM changes, the song list, chart levels, and fuzzy title search.

The chart script embedded in each page is **read, not executed**: the parser follows the
`if` / `else` branches for the requested difficulty and collects only the assignments
(`sp[1]="..."`, `ln[...]`, charge notes, BPM changes), so no `eval` and no DOM are needed.

Zero runtime dependencies. No textage data is bundled. You fetch the pages yourself (or
through the small client below), and the parser turns them into plain objects.

> beatmania IIDX is a trademark of KONAMI. textage.cc is an independent site run by its own
> author. This package is not affiliated with either. Please be gentle with textage: cache what you
> fetch, and do not crawl it.

## Install

```sh
pnpm add @bpim/textage
# npm i @bpim/textage   /   yarn add @bpim/textage
```

## Quick start

```ts
import { createTextageClient, parseChart, posToMs } from "@bpim/textage";

// textage does not send CORS headers. In a browser, proxy it through your own origin
// (e.g. a Next.js rewrite from /textage/:path* to https://textage.cc/:path*).
const textage = createTextageClient({ base: "/textage/" });

const songs = await textage.titles();
const song = songs.find((s) => s.title === "ICARUS")!;
const chart = parseChart(await textage.chartPage(song), "ANOTHER");

chart.notes.length;          // number of notes (CN start/end both count, as in the game)
chart.notes[0];              // { index, measure, pos, lane, abs, ms } — lane 0 = scratch, 1–7 = keys
chart.holds[0];              // { lane, kind: "cn" | "bss" | "mss", hell, start, end, head, tail } — CN/BSS/MSS from start to release
posToMs(chart.tempo, 128);   // chart position → ms, following BPM changes
```

## API

| Export | What it does |
| --- | --- |
| `parseChart(html, difficulty)` | A song page's HTML → `Chart` (notes, charge notes as `holds`, `measureLens`, `measureMs`, `tempo`, declared note count) |
| `buildTempo`, `posToMs`, `msToPos` | Chart position (1 beat = 32) ↔ time (ms) across BPM changes |
| `parseTitleTable(js)`, `parseLevelTable(js)` | `score/titletbl.js` → song list, `score/actbl.js` → levels per difficulty |
| `songPath(song)`, `chartUrl(ref, perm)` | Paths and viewer URLs (optionally with a RANDOM lane order) |
| `indexSongs`, `searchSongs` | Title / artist search that ignores width, case, symbols, with typo fallback |
| `normalizeTitle`, `normalizedSimilarity`, `titleSimilarity`, `editDistance` | The normalisation used by search (handy for matching OCR'd titles) |
| `createTextageClient({ base, fetch? })` | Fetches and decodes (Shift_JIS) titles, levels and chart pages, caching the tables |
| `TextageError` | Thrown with `code`: `fetch` · `chartScriptMissing` · `chartSymbol` |

Supported page formats: hex measures, `x`-prefixed measures with `@` skips, the compressed `#`
format, array-style `sp=[...]`, charge notes (`c1`, including references, resets and chains),
`for` loops that set measure lengths (also up to a variable such as `i<=measure`), `LNDEF`,
BPM changes (`tc`), one-statement branches without braces (`if(a)hcn=1;`, `else measure=82;`),
flag-selected values (`measure=(a)?81:82`) and conditions joined with `!`, `&&`, `||` and
parentheses. The page's layout option `s.charAt(5)` is read as non-zero, so a long measure keeps
its real length (`if(a&&s.charAt(5)!="0")ln[11]=2880;`).

## License

[AGPL-3.0-only](./LICENSE). If you use it in a network service, you must offer that service's
source to its users. This is on purpose: tools built on community resources like textage should
stay open.
