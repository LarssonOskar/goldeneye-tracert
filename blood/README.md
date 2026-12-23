# GoldenEye Tracert — Blood proof of concept

A native Blood 0.0.19 port of the `--demo --once` frame renderer, built to
answer two questions with measurements instead of guesses:

1. Can the terminal renderer be rewritten in Blood?
2. Can it be benchmarked fairly against the existing TypeScript CLI?

The answer to both is yes. This proof of concept renders the deterministic
demo mission idempotently from the same inputs as the TypeScript renderer and
is byte-for-byte identical to it across golden frames and a randomized sweep.

## Scope

Implemented:

- Demo mission (`demo_mission`) with the same nodes, logs, alternates and
  geodata as `src/demo.ts`.
- Great-circle math, camera fitting, projection, terrain sampling from the
  embedded Natural Earth mask (base64 + gzip decoded in 6–8 ms), braille
  canvas, route/branch drawing, labels and reticle, header, dashboard, event
  log, footer, themes (`gold`, `green`, `ice`) and ANSI truecolor output.
- CLI flags used by the demo frame path: `--demo`, `--once`, `--width`,
  `--height`, `--theme`, `--no-color`, plus `--no-geo`, `--no-update-check`,
  `--beep`, `--max-hops`, `--protocol` accepted for compatibility.
  `--help` and `--version` are supported.
- Color rules match the Node CLI: `--no-color`, `NO_COLOR` (even when empty),
  `FORCE_COLOR=1` and TTY detection.
- Default `120x40` frame when stdout is not a TTY and no size flags are given.
- `--now <ms>` hidden flag: fixes the clock for deterministic golden tests
  (the TypeScript `renderFrame` takes `now` directly; the Node CLI does not
  expose it).

Not implemented in this proof of concept (next steps):

- Interactive TUI loop (raw mode keys, boot sequence, camera smoothing,
  pause/retrace/new-target, spike overlay, update prompt).
- Real trace runner (`traceroute`/`tracert` parsing, ping), geolocation
  lookups, update check, `--json`, `--update` / Homebrew flow.
- Windows packaging; only macOS 15+ arm64 was built and measured here.

## Layout

| File | Mirrors |
| --- | --- |
| `types.blood` | `src/types.ts`, `src/demo.ts` |
| `geo.blood` | `src/geo.ts` |
| `map.blood` | `src/map.ts` |
| `camera.blood` | `src/camera.ts` |
| `theme.blood` | `src/theme.ts` |
| `screen.blood` | `src/render/screen.ts` |
| `braille.blood` | `src/render/braille.ts` |
| `frame.blood` | `src/render/frame.ts` |
| `land.blood` + `land_data.blood` | `src/land.ts` + `src/data/land.ts` |
| `util.blood` | JS-compatible rounding, padding and formatting helpers |
| `main.blood` | `--demo --once` CLI path |
| `poc_tests.blood` | Blood unit/render smoke tests |
| `verify.mjs` | Golden-frame comparison + randomized parity sweep |
| `bench.mjs` | Wall-time / RSS / binary-size benchmark |

`land_data.blood` is generated from `src/data/land.ts` (base64 string copied
verbatim); regenerate it if the land mask changes.

## Run it

```sh
export PATH="$HOME/.blood/bin:$PATH"
cd blood

blood check .
blood test .
blood build . -o .build/goldeneye --release

./.build/goldeneye --demo --once --width 132 --height 44 --no-color
```

Developer tools (Node 22.18+ needed for the reference renderer):

```sh
node verify.mjs              # 17 golden checks
node verify.mjs --sweep      # + 500 randomized frames across sizes/themes/clocks/colors
node verify.mjs --update     # regenerate testdata/*.golden from the TypeScript renderer
node bench.mjs --runs 15     # median wall time and peak RSS, Node CLI vs Blood binary
```

The binary can also be built with `--opt z` (smaller, slightly slower):

```sh
blood build . -o .build/goldeneye-z --release --opt z
BLOOD_BIN=.build/goldeneye-z node bench.mjs
```

## Verification

`node verify.mjs` checks 13 golden frames (fixed `--now`, both compact and
full layouts, all three themes, color and no-color), the default pipe size,
the `--width=N` argument form, and `NO_COLOR` / `FORCE_COLOR` precedence.
`--sweep` additionally compares 500 pseudo-random combinations of 18 widths
(40–200), 10 heights (16–50), 3 themes, 6 clock values and color on/off
against the TypeScript `renderFrame` in the same Node process.

Result on this machine (Blood 0.0.19, macOS arm64):

```text
golden: 17/17 checks identical
sweep: 500/500 frames identical (3 themes, 18 widths, 10 heights)
```

## Measurements

Apple M2 Pro, macOS arm64, Node 26.13.0, Blood 0.0.19, release build.
Median of 15 runs (`bench.mjs`); wall time includes spawning the process.

| Case | Node wall ms | Node RSS MB | Blood wall ms | Blood RSS MB | Speedup | RSS ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `--version` | 657.7 | 84.7 | 10.1 | 1.6 | 65.2x | 52.1x |
| `--demo --once 120x40` | 827.0 | 118.3 | 14.0 | 11.0 | 59.1x | 10.7x |
| `--demo --once 132x44` | 859.8 | 118.2 | 21.5 | 11.1 | 40.0x | 10.7x |
| `--demo --once 132x44 color` | 790.4 | 118.1 | 21.3 | 11.1 | 37.1x | 10.7x |

Sizes:

| Artifact | Size |
| --- | ---: |
| Blood release binary (embedded land mask, links only `libSystem`) | 532,918 B (520.4 KiB) |
| Blood `--opt z` binary | 450,280 B |
| Blood dev binary | 1,235,882 B |
| Node app npm tarball / unpacked source | 109 KB / 240 KB |
| Node runtime install required by the app (Node 26.13.0 Homebrew) | ~77 MB |
| Blood developer toolchain (`~/.blood/toolchains/v0.0.19`) | 212 MB |

Notes:

- The Blood binary embeds the compressed land mask (~82 KB base64) and
  decompresses the 9.3 MB mask at startup in ~6–8 ms; that dominates its
  process RSS (~11 MB, of which ~9.3 MB is the mask). Bit-packing the mask
  would drop RSS to a few MB.
- `--opt z` saves ~80 KB but is slower; the default release build is the
  recommended default.
- The Node figure is the full current CLI; the Blood figure is the POC that
  only implements `--demo --once`. Both execute the same frame-rendering work
  and produce byte-identical frames.
- This is still a pre-alpha language/toolchain (`0.0.19`). The remaining
  runtime features (process streaming, raw TTY input, HTTP/TLS geolocation)
  map to `std.sys.Process`, `std.sys.Tty` + `std.os.poll_batch`, and
  `pkg/http` + `pkg/http.tls`, but TLS/crypto is unaudited in Blood and needs
  an explicit decision before porting the HTTPS lookups.

## Compatibility details worth knowing

To get byte-for-byte parity the port mirrors several JavaScript-specific
behaviors rather than "improving" them:

- `Math.round` (ties toward +∞) is implemented explicitly.
- Terrain sampling keeps the JS `Float32Array` rounding for lons/lats.
- `noise()` reproduces 32-bit `Math.imul` wrapping exactly.
- `Screen` stores code points and emits UTF-8 itself; truncation works on
  code points like `Array.from(text)` and uses `…`.
- Float formatting uses half-away rounding (`std.text.push_f64`); demo
  coordinates/rtts match `toFixed(1|2)` byte-for-byte.
- Escapes are emitted in the same order as `Screen.lines`: background first,
  then foreground, reset at end of line only when needed.
