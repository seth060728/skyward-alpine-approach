# skyward-alpine-approach

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/seth060728/skyward-alpine-approach/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/seth060728/skyward-alpine-approach/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**SKYWARD: Alpine Approach** is a zero-dependency WebGL 3D + Canvas 2D avionics flight game built from scratch for desktop browsers. Pilot the twin-engine `VX-7 ALPINE` light jet through a golden-hour alpine fjord canyon, thread 8 holographic target rings (with center `PERFECT` combos and low-altitude water-skimming bonuses), manage fuel and afterburner throttle, and execute a stabilized PAPI-guided approach and S/A/B-graded landing on island runway `RWY 07`.

## Features

- **Zero dependencies & fully offline:** Pure vanilla WebGL 1.0 + Canvas 2D HUD loaded via classic `<script defer>` scripts — works directly via `file://` double-click or any static HTTP server with zero network requests and zero console errors.
- **4-layer golden-hour alpine fjord:** Animated reflective bay water with golden sun glitter, basalt canyon cliffs with procedural pine forests, snow-capped alpine peaks, and coastal island runway `RWY 07` complete with threshold piano keys, painted `07` markings, dynamic 4-light PAPI glideslope lamps, control tower, and hangars.
- **Dual-view lit avionics:** Toggle between Chase view (with a backlit triple-MFD instrument pod: Artificial Horizon, HSI Radar, Twin N1/Gear/PAPI display) and Cockpit view (`C`) with windscreen framing, nose cone, and a full backlit 3-screen glass-cockpit panel.
- **Responsive controls & WebAudio:** Keyboard (`WASD` / Arrows, `Q/E` yaw, `Shift/Ctrl` throttle, `C` view, `T` weather: Sunset/Cloud Sea/Aurora, `G` gear, `B` airbrake, `R` reset, `1–4` flight presets) and mouse virtual joystick + scroll-wheel throttle, paired with procedural WebAudio twin-jet turbine, wind, ring chime, and stall audio.

## Run it

Open `game/index.html` directly in desktop Chrome (double-click via `file://`), or generate the make.fun submission output locally with Node.js 22+:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
