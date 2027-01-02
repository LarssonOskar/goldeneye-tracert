# GoldenEye Tracert — native Blood build

This is the official GoldenEye Tracert implementation: a native Blood 0.0.30
build shipped in releases for macOS, Linux and Windows and installed by
Homebrew on macOS and Linux. The TypeScript CLI stays in `../src` as the
rendering oracle, parity test target and fallback for platforms without a
native build.

The Blood build is feature-complete for the CLI described in the main README:

- Real system traces (`traceroute` / `tracert`) with streaming hop parsing,
  multi-line ECMP blocks, protocol selection (`icmp`/`udp`), IPv6, timeouts
  and abort handling.
- Geolocation through `ip-api.com` (batched HTTP, with `ipwho.is` fallback),
  origin lookup via `ifconfig.co` / `api.ipify.org`, seven-day disk cache,
  RFC1918/loopback filtering, and all `GEO LOCK` / `ORIGIN` event logs.
- Full interactive TUI: boot sequence, demo feed, adaptive camera with
  exponential smoothing, braille terrain/route/reticle rendering, themes,
  event log, retrying, pausing, theme cycling, resize polling, prompts for a
  new target, the Severnaya spike compose/sent overlay with a non-blocking
  ping check, update banner and the Homebrew update flow, plus SIGINT/SIGTERM
  restoration of the terminal.
- Background network worker on `std.tasks` (`PoolTasks`): geolocation,
  origin lookup and the release check run as queued jobs in a `fork`ed worker
  with linear `Channel<NetJob>` / `Channel<NetResult>` wrapped in a shared
  handle. Results are drained with `try_recv` each frame, stale results are
  discarded by trace generation, and the worker is cancelled on quit or
  retarget.
- `--json` output (byte-identical field order/format to the Node CLI for the
  demo mission), `--once`, `--width`, `--height`, `--theme`, `--no-color`,
  `--no-geo`, `--beep`, `--max-hops`, `--protocol`, `--no-update-check`,
  `--update`, `--help`, `--version`.
- Daily GitHub release check with `~/.cache/goldeneye-tracert/update.json`.
- Test hooks: hidden `--now <ms>` fixes the frame clock; hidden
  `--snapshot <name>` renders deterministic interactive-overlay frames for the
  golden checks.

## Layout

| File | Mirrors / role |
| --- | --- |
| `types.blood` | `src/types.ts`, `src/demo.ts` |
| `mission.blood` | mission state helpers (`addHop`, `applyGeo`, logs, reachability) |
| `geo.blood`, `map.blood`, `camera.blood` | `src/geo.ts`, `src/map.ts`, `src/camera.ts` |
| `theme.blood`, `screen.blood`, `braille.blood` | theme, screen and braille canvas |
| `frame.blood` | `src/render/frame.ts` (including prompt, spike and update overlays) |
| `boot.blood` | `src/render/boot.ts` |
| `traceroute.blood`, `runner.blood` | `src/traceroute.ts`, `src/runner.ts`, `src/ping.ts` |
| `geo_lookup.blood`, `net.blood`, `json.blood` | `src/geo-lookup.ts` + HTTP/TLS via `pkg/http` and `tls.awslc` |
| `update.blood` | `src/update.ts` + `src/runner` brew steps |
| `target.blood`, `keys.blood` | `src/target.ts`, `src/keys.ts` |
| `json_output.blood` | `formatJson`-compatible mission output |
| `interactive.blood` | interactive loop (keys, timers, trace streaming, camera, resize) |
| `net_worker.blood` | `std.tasks` background worker for geo/origin/update jobs |
| `cli.blood`, `main.blood` | CLI options, non-interactive paths, dispatch |
| `land.blood` + `land_data.blood` | `src/land.ts` + `src/data/land.ts` |
| `util.blood` | JS-compatible rounding, padding and formatting helpers |
| `poc_tests.blood`, `parsing_tests.blood`, `runner_tests.blood`, `update_tests.blood` | Blood unit/integration tests |
| `verify.mjs` | Golden-frame comparison, CLI parity checks and randomized sweep |
| `bench.mjs` | Wall-time / RSS / binary-size benchmark against the Node CLI |
| `pty-smoke.py` | PTY-driven interactive smoke test (boot, keys, spike, prompts, SIGTERM) |
| `sync-land.mjs` | Regenerates `land_data.blood` from `src/data/land.ts` |
| `snapshot.blood` | Render fixtures used by `--snapshot` golden checks |

`land_data.blood` is generated from `src/data/land.ts`; run `node sync-land.mjs`
if the mask changes.

## Local launcher

`run.sh` builds the release binary on demand (whenever a `.blood` file is
newer) and runs it. For development it is linked as
`goldeneye-tracert-blood` on this machine, while `goldeneye-tracert` is the
Homebrew-installed official binary:

```sh
goldeneye-tracert-blood --demo
goldeneye-tracert-blood --demo --once --width 120 --height 40 --no-color
goldeneye-tracert-blood 1.1.1.1 --no-color
goldeneye-tracert-blood --help
```

If the symlink is missing, recreate it with:

```sh
ln -s "$(pwd)/run.sh" ~/.local/bin/goldeneye-tracert-blood
```

`~/.local/bin/blood` is linked to `~/.blood/bin/blood` as well, so the
developer checks below run without exporting `PATH` first.

## Run it

Blood 0.0.30 requires Clang 18+ (or Apple Clang 17+) for arm64 targets; the
Linux CI builds use `clang-19` from `apt.llvm.org`.

```sh
cd blood

blood check .
blood test .                          # 20 tests
blood build . -o .build/goldeneye --release

./.build/goldeneye --demo --once --width 132 --height 44 --no-color
./.build/goldeneye --demo
./.build/goldeneye example.com --json --no-geo
./.build/goldeneye --version
```

Developer checks (Node 22.18+ is needed for the TypeScript reference):

```sh
node verify.mjs              # 25 golden frames + default size, --width=, NO_COLOR, JSON checks (30 total)
node verify.mjs --sweep      # + 500 randomized frames across sizes/themes/clocks/colors
node verify.mjs --update     # regenerate testdata/*.golden from the TypeScript renderer
node bench.mjs --runs 15     # median wall time and peak RSS, Node CLI vs Blood binary
python3 pty-smoke.py         # 4 PTY scenarios (boot/pause/quit, spike/ping, prompt/real trace, SIGTERM)
```

The binary can also be built with `--opt z` (smaller, slightly slower):
`blood build . -o .build/goldeneye-z --release --opt z`.

## Verification

`node verify.mjs` checks:

- 13 base golden frames: compact and full layouts, 3 themes, color and
  no-color, several fixed clocks (reticle pulse / cursor blink).
- 12 interactive-overlay golden frames: three boot-sequence stages, new-target
  prompt at full and compact widths, spike compose (early, mid-wave, complete),
  sent-waiting / sent-ACK / sent-NO-ACK, and the update notice.
- Default 120×40 pipe frame, `--width=132` argument form, `NO_COLOR` (empty
  and `1`) precedence, and `--demo --json` deep-equality with the Node CLI
  (with `generatedAt` masked).

`--sweep` adds 500 randomized combinations of 18 widths (40–200), 10 heights
(16–50), 3 themes, 6 clock values and color on/off against the TypeScript
`renderFrame` in the same Node process.

`pty-smoke.py` drives the built binary through a real pseudo-terminal and
checks boot skip, frame rendering, pause, demo lock, spike compose/sent/ping,
Esc dismissal, new-target prompt editing/cancel, a real trace using a fake
`traceroute` on `PATH`, clean terminal restore and SIGTERM restoration.

Results on this machine (Blood 0.0.30, macOS arm64):

```text
blood test .   : 20/20 passed
verify.mjs     : golden: 30/30 checks identical
verify --sweep : sweep: 500/500 frames identical (3 themes, 18 widths, 10 heights)
pty-smoke.py   : pty-smoke: 4/4 passed
npm test       : existing TypeScript suite 65/65 passed (unchanged)
```

Live network and worker checks were also exercised manually:

- `example.com --once --json` against the fake traceroute with geo enabled:
  origin resolved through `ifconfig.co`, hop `62.119.252.49` resolved through
  `ip-api.com`, `GEO LOCK` / `ORIGIN` log entries written, cache populated.
- Interactive launch against the fake traceroute refreshed
  `~/.cache/goldeneye-tracert/update.json` through the GitHub Releases API.
- Interactive real trace with geo enabled against the fake traceroute kept a
  steady 15 frames/second while origin + geo jobs ran in the worker,
  applied `GEO LOCK` / `ORIGIN`, and exited in ~0.17 s when asked to quit while
  a network job was in flight (worker cancelled and joined during scope exit).

## Measurements

Apple M2 Pro, macOS arm64, Node 24.14.1, Blood 0.0.30, release build.
Median of 15 runs from `bench.mjs` (wall time includes spawning the process).

| Case | Node wall ms | Node RSS MB | Blood wall ms | Blood RSS MB | Speedup | RSS ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `--version` | 446.3 | 88.1 | 11.4 | 2.0 | 39.0× | 44.4× |
| `--demo --once 120x40` | 516.5 | 127.3 | 21.6 | 11.8 | 23.9× | 10.8× |
| `--demo --once 132x44` | 537.1 | 127.5 | 23.9 | 11.8 | 22.5× | 10.8× |
| `--demo --once 132x44 color` | 556.1 | 128.0 | 15.0 | 11.8 | 37.1× | 10.9× |

Sizes:

| Artifact | Size |
| --- | ---: |
| Official Blood release binary (full app, embedded mask, HTTP + AWS-LC TLS, links `libSystem`) | 3,740,182 B (3.57 MiB) |
| Blood `--opt z` binary | 3,210,836 B (3.06 MiB) |
| Node app npm tarball / unpacked source | 109 KB / 240 KB |
| Node runtime install required by the reference build (Node 24.14.1) | ~77 MB |
| Blood developer toolchain (`~/.blood/toolchains/v0.0.30`) | 222 MB |

The demo-only Blood POC was 520 KiB; adding `pkg/http`, the statically linked
AWS-LC TLS backend (`tls.awslc`) and the denser map stipple brings the full
binary to 3.57 MiB while staying ~21× smaller than the installed Node runtime.
The 9.3 MB land mask makes up most of the ~12 MB RSS; bit-packing it would drop
RSS to a few MB.

## Known differences / caveats

- **Single network worker:** geo lookup, origin lookup and update check share
  one background `std.tasks` worker (one job at a time). The daily update
  check is dispatched only when no geo/origin job is pending so it cannot
  delay route lookups; multi-host concurrency is still sequential like
  `ClientFetch`. A slow network never blocks rendering or input.
- **TLS/crypto:** HTTPS requests use `pkg/http` with the explicit `tls.Tls`
  capability from Blood 0.0.30, backed by `tls.awslc` (statically linked
  AWS-LC 5.19.0, TLS 1.3) opted in with `allow_ffi: true`. Blood's TLS bindings
  are still early pre-alpha and unaudited; the Node reference uses Node's TLS
  stack. Plain `ip-api.com` batch lookups use HTTP in both.
- **Spike ping:** the ping child is polled non-blockingly so the overlay
  animates; it is spawned with a 2000 ms budget and resolves to `NO ACK` on
  timeout, matching the Node overlay's behaviour.
- **Resize:** the Node CLI listens for terminal resize events; the Blood port
  polls `Tty.winsize` each frame and updates dimensions on change.
- **Platforms:** native binaries are built and smoke-tested for macOS 15+
  arm64/x64, Linux x86-64-v3 and arm64 (glibc 2.35+), and Windows 10/11 x86-64
  (experimental, via `tracert` and Win32 console input). Other architectures
  can still use the TypeScript reference build.
- **Test hooks:** `--now` and `--snapshot` are extra hidden flags for
  deterministic golden checks; they do not affect normal CLI behaviour.
- **Help text:** updated to say "Native Blood build (0.0.30)" instead of the
  Node runtime requirement.
- **Packaging:** the Homebrew formula installs the prebuilt native binary on
  macOS arm64/x64 and Linux x64/arm64, with no Node.js dependency. The curl
  installer covers the same platforms, and `install.ps1` installs the native
  Windows x64 zip. `--update` still drives Homebrew (`brew update && brew
  upgrade goldeneye-tracert`).
- **Cross-platform builds:** `.github/workflows/blood.yml` builds and
  smoke-tests macOS arm64/x64, Linux x64/arm64 (inside Ubuntu 22.04 for glibc
  compatibility) and Windows x64.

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
- JSON field order, 2-space indentation, number formatting and enum strings
  match the Node `formatJson` output for the demo mission.
