# GOLDENEYE TRACERT

> A real traceroute that looks like the satellite-uplink terminal from *GoldenEye*.

[![CI](https://github.com/LarssonOskar/goldeneye-tracert/actions/workflows/ci.yml/badge.svg)](https://github.com/LarssonOskar/goldeneye-tracert/actions/workflows/ci.yml)

```text
╔═┤ GOLDENEYE // SATELLITE UPLINK ├══════════════════════════════════════════════════════╗
║ TARGET goldeneye.example  [203.0.113.7]                [ ● TARGET LOCKED ]             ║
╠════════════════════════════════════════════════════════════════════════════════════════╣
║ ORBITAL TRACK // SAT-06                                 35.68N 139.65E                 ║
║                                                                                        ║
║       ....  braille world map  ·  glowing great-circle route  ·  reticle ....          ║
║                                                                                        ║
╠════════════════════════════════════════════════════════════════════════════════════════╣
║ ORIGIN Stockholm, SE   →   ACTIVE Tokyo, JP   268.2ms   ROUTE LOCK 100%                ║
╠════════════════════════════════════════════════════════════════════════════════════════╣
║ › TARGET LOCKED // ORBITAL SOLUTION CONVERGED                                          ║
╚═┤ GOLDENEYE TRACE v0.8.2 ├═════════════════════════════════════════════════════════════╝
```

![GoldenEye Tracert running a locked demo mission](docs/preview.png)

The route is real. The satellite theater is not.

The official build is a native [Blood](https://github.com/anomalyco/blood) binary
with no Node.js runtime dependency. The TypeScript implementation in `src/`
stays alongside it as the rendering oracle and portable fallback.

## What it does

- Runs the system `traceroute` (or `tracert` on Windows) and streams hops into the UI as they arrive.
- Sends three probes per hop and merges multi-line ECMP responders, matching normal traceroute behavior instead of treating one silent probe as a lost hop.
- Defaults to ICMP probes on macOS/Windows, which reaches targets that filter UDP; use `--protocol udp` to match a plain `traceroute` run.
- Looks up each public hop through [ip-api.com](https://ip-api.com/) in batches, with [ipwho.is](https://ipwho.is/) as a fallback. Results are cached for seven days.
- Locates your own public origin through [ifconfig.co](https://ifconfig.co/), so the route starts where you are.
- Draws a Natural Earth world map in Unicode braille, with a red great-circle route, pulsing reticle, city codes and live telemetry. Land masses get a faint background tint, while coastlines are traced on the rendered dot grid so they stay continuous at every zoom.
- Uses an adaptive camera: start at world scale, zoom into the first city, then pull back just enough to keep the growing route visible. The current scale is shown as `ZOOM` in the map header.
- Interpolates great-circle arcs and splits them at the antimeridian, so a Honolulu → Tokyo hop wraps across the Pacific instead of cutting across the whole map.
- Reports `TARGET LOCKED` only when the final hop really is the resolved target. Otherwise you get `NO TARGET LOCK`.
- Boots with an orbital-array startup sequence, then lets you pause, retrace and switch themes without leaving the terminal.
- Starts instantly as a self-contained native binary (about 3.6 MB) and runs geolocation, origin lookup and update checks on a background worker so network latency never stalls the animation.

![Route being acquired live, with a partial great-circle path and active reticle](docs/preview-live.png)

### Retarget without restarting

Press `n` (or `/`) while the uplink is running, type a hostname or a full URL, and press Enter. The current trace is aborted and the same session immediately starts a fresh trace, keeping the theme and terminal state. Press Esc to cancel the prompt.

```text
› NEW TARGET > https://example.com/status                         [ENTER] TRACE  [ESC] CANCEL
```

The input is normalized, so `https://example.com/status`, `example.com/status` and `example.com:443` all become `example.com`.

### Adaptive camera

The camera starts at world scale, zooms into the first city, and then pulls back as the route grows. The `ZOOM` label in the map header shows the current scale.

![City-level camera zoom around Stockholm](docs/preview-zoom.png)

### Easter egg: Severnaya spike

When a trace really reaches its target, press `s` to open a compact box where the spike message types itself out slowly:

```text
┤ SPIKE READY ├                                      SEVERNAYA // 1995
SATELLITE SPIKE // SAT-06                          COUNTER-TRACE READY
▁▂▃▄▅▆▇█████████▇▇▆▅▄▃▂▁
DATA SPIKE  // READY                                      SLUGHEADS.EXE
    "Better luck next time, slugheads."
                                          — BORIS GRISHENKO
TARGET 203.0.113.7                                              PRESS ENTER
```

Press Enter to send it. The compose box closes and a `SPIKE SENT` box grows from the center over about a second and then stays for five seconds:

```text
┤ SPIKE SENT ├                                       SEVERNAYA // 1995
SATELLITE SPIKE // SAT-06                            COUNTER-TRACE BLOCKED
PING 203.0.113.7                                              8.2 ms  //  ACK
SPIKE SENT // COUNTER-TRACE BLOCKED
PRESS ESC TO DISMISS
```

Esc closes either box early. The ping is genuine: `ACK` shows the real round-trip time, and `NO ACK` appears when the target filters ICMP. The event log records `SPIKE SENT // COUNTER-TRACE BLOCKED`. Press `s` and Enter again to replay it. Targets like the demo's fictional `goldeneye.example` intentionally end in `NO ACK`.

This is a text-only homage to Boris Grishenko and his counter-trace spike in *GoldenEye* (1995). No film stills or other copyrighted assets are embedded.

![Severnaya spike easter egg overlay](docs/preview-spike.png)

## Requirements

- **Official native builds** are available for macOS 15+ (Apple Silicon and Intel), Linux x86-64 (x86-64-v3, glibc 2.35+) and Linux arm64 (glibc 2.35+), plus Windows 10/11 x86-64 (experimental). They do not need Node.js.
- **Node.js 22.18 or newer** is only needed for the TypeScript reference implementation in `src/`, or as the curl installer's fallback on other architectures.
- `traceroute` on macOS/Linux, or the built-in `tracert` on Windows.
- A terminal with Unicode braille and truecolor support (Ghostty, iTerm2, WezTerm, Kitty, Apple Terminal, Windows Terminal, etc.).
- Network access for geolocation. Use `--no-geo` for an offline, coordinates-free run; `--demo` works completely offline.

## Quick start

### Homebrew

Homebrew 7 requires third-party taps to be trusted explicitly:

```sh
brew tap LarssonOskar/goldeneye
brew trust LarssonOskar/goldeneye
brew install goldeneye-tracert
goldeneye-tracert --demo
```

The formula installs the prebuilt native Blood binary on macOS (Apple Silicon
and Intel) and Linux (x86-64 and arm64). The formula lives in
[LarssonOskar/homebrew-goldeneye](https://github.com/LarssonOskar/homebrew-goldeneye).

### curl installer (macOS and Linux)

On macOS and Linux you can install the latest native binary into
`~/.local/bin` without Homebrew:

```sh
curl -fsSL https://github.com/LarssonOskar/goldeneye-tracert/releases/latest/download/install.sh | sh
```

The installer verifies the release's SHA-256 checksums before installing and
checks the installed version. Pin a release or choose another directory with:

```sh
curl -fsSL https://github.com/LarssonOskar/goldeneye-tracert/releases/latest/download/install.sh | sh -s -- --version v0.8.2 --dir /usr/local/bin
```

It installs native builds for macOS arm64/x64 and Linux x64/arm64. On other
architectures it falls back to the TypeScript reference build when Node.js
22.18 or newer is available. Set `GOLDENEYE_VERSION`, `GOLDENEYE_INSTALL_DIR`
or `GOLDENEYE_DATA_DIR` to configure it, or run with `--help` for all options.

### Windows installer

On Windows 10/11 x86-64, install the native binary into
`%LOCALAPPDATA%\Programs\goldeneye-tracert` and add it to your user `PATH`
with PowerShell:

```powershell
irm https://github.com/LarssonOskar/goldeneye-tracert/releases/latest/download/install.ps1 | iex
```

To pin a release or choose another directory, download the script and run it
with parameters:

```powershell
pwsh -File install.ps1 -Version v0.8.2 -InstallDir C:\Tools\goldeneye
```

The script verifies the release's SHA-256 checksum and runs the installed
binary with `--version` before finishing.

### Updating

The interactive uplink checks the latest GitHub release once per day. When a newer version exists, the footer shows `[ UPDATE vX.Y.Z ]` and `[U]PDATE`, and the event log records `UPDATE vX.Y.Z AVAILABLE // PRESS U`. Press `u` to run `brew update` and `brew upgrade goldeneye-tracert`; the app restores the terminal, shows Homebrew's output, and exits so you can restart it.

You can also update directly:

```sh
goldeneye-tracert --update
```

If you installed with the curl or PowerShell installer, rerun the installer to update. The `--update` / `U` flow targets Homebrew installs.

Use `--no-update-check` to skip the daily GitHub request, for example in scripts or on metered connections. `--demo` never performs an update check.

### From source

```sh
git clone https://github.com/LarssonOskar/goldeneye-tracert.git
cd goldeneye-tracert

# native Blood build (macOS 15+ Apple Silicon, Blood 0.0.28)
cd blood
blood build . -o .build/goldeneye --release
./.build/goldeneye --demo

# TypeScript reference build (Node.js 22.18+)
node src/cli.ts --demo

# trace something real with the reference build
node src/cli.ts 1.1.1.1

# install the reference command locally
npm install
npm link
goldeneye-tracert example.com --theme green
```

Or run the TypeScript reference through npm:

```sh
npm start -- --demo
```

## Usage

```text
goldeneye-tracert <host> [options]
goldeneye-tracert --demo
```

| Flag | Description |
| --- | --- |
| `-d, --demo` | Simulate a round-the-world trace (Stockholm → Tokyo, with a LAN hop and a timeout). |
| `-m, --max-hops <n>` | Maximum hops, 1–64 (default `30`). |
| `-t, --theme <name>` | `gold` (default), `green` or `ice`. |
| `--protocol <name>` | `icmp` or `udp`. Defaults to ICMP on macOS/Windows and UDP on Linux. |
| `--once` | Render one final frame and exit. Automatic when stdout is not a TTY. |
| `--json` | Print the final mission state as JSON instead of drawing. |
| `--no-geo` | Skip IP geolocation. Useful offline or when you do not want lookups. |
| `--no-color` | Disable ANSI colors. |
| `--beep` | Emit a terminal bell when the target locks. |
| `--update` | Run `brew update` and `brew upgrade goldeneye-tracert`, then exit. |
| `--no-update-check` | Disable the daily GitHub release check. |
| `--width`, `--height` | Override terminal dimensions (handy for screenshots and tests). |
| `-h, --help` | Show help. |
| `-v, --version` | Show the version. |

### Keys

| Key | Action |
| --- | --- |
| `q` / `Ctrl+C` | Close the uplink and restore the terminal. |
| `Space` | Pause / resume the route animation and demo feed. |
| `r` | Retrace the current target. |
| `n` / `/` | Enter a new target or URL in the current session without restarting. |
| `s` | When the target is locked, open the Severnaya spike confirmation; Enter sends it. |
| `u` | When an update is available, run the Homebrew upgrade and exit. |
| `t` | Cycle gold → green → ice. |
| any key during boot | Skip the boot sequence. |

### Examples

```sh
# classic amber terminal
goldeneye-tracert 8.8.8.8

# a green phosphor run with a longer trace
goldeneye-tracert example.com --max-hops 24 --theme green

# one static, color-free frame for logs or CI
goldeneye-tracert 1.1.1.1 --once --no-color

# keep the JSON around for a later render
goldeneye-tracert --demo --json > mission.json

# no geolocation at all
goldeneye-tracert 1.1.1.1 --no-geo
```

## Themes

| Gold | Green |
| --- | --- |
| ![Gold theme](docs/preview.png) | ![Green theme](docs/preview-green.png) |

Ice: ![Ice theme](docs/preview-ice.png)

## Boot sequence

![GoldenEye Tracert boot sequence](docs/boot.png)

## How it works

The official app lives in `blood/`. The TypeScript reference in `src/` mirrors
the same behavior for golden-frame comparisons and portable fallback.

1. **Trace** — `blood/runner.blood` spawns the platform traceroute binary and `blood/traceroute.blood` parses its output line by line. Header parsing gives us the resolved target IP and hop limit.
2. **Locate** — public hop IPs are batched through ip-api.com with ipwho.is as fallback, cached in `~/.cache/goldeneye-tracert/geo.json`, and RFC1918/loopback/CGNAT addresses are skipped. Origin lookup runs through ifconfig.co. HTTPS uses the statically linked AWS-LC TLS 1.3 backend (`tls.awslc`), and the network work runs on a background `std.tasks` worker (`blood/net_worker.blood`) so the UI never blocks.
3. **Project** — `blood/geo.blood` computes haversine distances and spherical interpolation. `blood/map.blood` maps lat/lon to terminal cells and splits paths where they cross the antimeridian.
4. **Draw** — `blood/braille.blood` gives each character cell a 2×4 braille dot matrix. `blood/frame.blood` composes the map, reticle, labels and telemetry panels; `blood/boot.blood` handles the startup sequence. The whole frame is written to the alternate screen at ~15 fps.
5. **Reveal** — hops are plotted one at a time along their great-circle arcs. When the route reaches the resolved target, the reticle locks; otherwise the trace ends with `NO TARGET LOCK`.

The land mask is generated from [Natural Earth 1:50m land](https://www.naturalearthdata.com/) (public domain) and baked into `src/data/land.ts` as a gzipped mask, then mirrored into `blood/land_data.blood`. To regenerate it:

```sh
npm run build:land
cd blood && node sync-land.mjs
```

### Protocols and ECMP paths

macOS/Windows default to ICMP probes because they often reach targets that silently drop UDP. Linux defaults to UDP so the command works without extra privileges; use `--protocol icmp` with the required capabilities if ICMP works better on your network. Windows always uses `tracert` and therefore ICMP.

Each hop is probed three times. If several ECMP gateways answer for the same TTL, all replies are parsed, the active node shows `+N`, and the event log records `+N ECMP`. The primary route follows the fastest responder; faint dark-red branches connect the previous hop to the alternate responders when their coordinates are available. It still does not pin a single flow or draw a complete second route, but the alternate paths are no longer hidden.

Not reaching the target is often the target or its edge network filtering probes. Try `--protocol icmp` (the default on macOS) or `--protocol udp` to see which works for that network. `TARGET LOCKED` only appears when the final responder really is the resolved target IP.

## Privacy

- Geolocation sends public hop IPs to ip-api.com (HTTP) and, on failure, ipwho.is (HTTPS). Use `--no-geo` to disable it entirely.
- The update check asks the GitHub Releases API for the latest version once per day. The result is cached in `~/.cache/goldeneye-tracert/update.json`. Use `--no-update-check` to disable it; `--demo` skips it too.
- Nothing else is sent anywhere. The cache is local and can be removed with `rm -rf ~/.cache/goldeneye-tracert`.
- The demo route is entirely fictional and makes no network requests.

## Development

The official implementation lives in `blood/` and is built with Blood 0.0.28:

```sh
cd blood
blood check .
blood test .                  # 20 unit + integration tests
blood build . -o .build/goldeneye --release

node verify.mjs --sweep       # 30 golden checks + 500-frame parity sweep
python3 pty-smoke.py          # 4 real-PTY interactive scenarios
node bench.mjs --runs 15      # Blood binary vs Node reference
```

The TypeScript reference in `src/` is kept as the rendering oracle and
fallback, with its own suite:

```sh
npm install
npm test           # 65 node:test unit + CLI integration tests
npm run typecheck  # strict TypeScript, no emit
npm start -- --demo
```

The reference follows a test-driven loop at these seams:

- `parseHopLine` / `parseTracerouteHeader` — real traceroute text formats
- `geo` — haversine, great-circle interpolation, antimeridian behavior
- `map` — projection and route splitting
- `renderFrame` — exact frame dimensions and visible mission state
- `main` — end-to-end CLI behavior with an injected runner and geo provider

Preview screenshots are generated from the TypeScript oracle with headless Chrome:

```sh
npm run preview
npm run preview:boot
npm run preview:green
npm run preview:ice
npm run preview:live
npm run preview:zoom
npm run preview:spike
```

## Credits

- Inspired by the satellite-uplink computer displays in *GoldenEye* (1995). This is a fan project and is not affiliated with MGM, EON Productions or the James Bond franchise.
- Land data: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Geolocation: [ip-api.com](https://ip-api.com/) and [ipwho.is](https://ipwho.is/).

## License

MIT
