// SKYWARD: Alpine Approach — Main loop, keyboard/mouse controls, and ?preset=1..4 initializer.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const AIRCRAFT = global.SKYWARD_AIRCRAFT;
  const RENDERER = global.SKYWARD_RENDERER;
  const PHYS = global.SKYWARD_PHYSICS;
  const HUD = global.SKYWARD_HUD;
  const AUDIO = global.SKYWARD_AUDIO;

  function parseUrlParams() {
    let preset = null;
    let weather = null;
    try {
      const params = new URLSearchParams(global.location.search);
      const val = Number(params.get('preset'));
      if (val >= 1 && val <= 4) preset = Math.floor(val);
      const w = (params.get('weather') || '').toLowerCase();
      if (CFG.WEATHERS[w]) weather = w;
    } catch (_) {}
    return { preset, weather };
  }

  function boot() {
    const glCanvas = document.getElementById('gl-canvas');
    const hudCanvas = document.getElementById('hud-canvas');
    const statusPill = document.getElementById('status-pill');
    const errBox = document.getElementById('webgl-error');

    const renderer = RENDERER.createRenderer(glCanvas);
    if (!renderer) {
      if (errBox) errBox.hidden = false;
      return;
    }

    const hud = HUD.createHud(hudCanvas);
    const audio = AUDIO.createAudioEngine();
    const trails = AIRCRAFT.createWingtipTrails(44);
    const tireSmoke = AIRCRAFT.createTireSmoke(42);

    const urlParams = parseUrlParams();
    const urlPreset = urlParams.preset;
    let state = PHYS.createInitialState(urlPreset || 1, urlParams.weather);

    // Hide the autopilot hint pill during preset/weather captures so screenshots stay crisp.
    if ((urlPreset || urlParams.weather) && statusPill) statusPill.classList.add('hidden');

    function resize() {
      const w = Math.max(640, Math.min(1920, global.innerWidth || 1280));
      const h = Math.max(480, Math.min(1080, global.innerHeight || 720));
      glCanvas.width = w;
      glCanvas.height = h;
      hudCanvas.width = w;
      hudCanvas.height = h;
    }
    resize();
    global.addEventListener('resize', resize);

    // Pre-seed wingtip trails behind the aircraft along its real initial trajectory so vapor
    // ribbons look physically continuous from the first rendered frame.
    function seedTrails() {
      trails.clear();
      if (state.speed < 78) return;
      const basis = M.basisFromEuler(state.yaw, state.pitch, state.roll);
      for (let i = 14; i >= 0; i--) {
        const back = i * 1.15;
        const p = [
          state.pos[0] - basis.forward[0] * back,
          state.pos[1] - basis.forward[1] * back,
          state.pos[2] - basis.forward[2] * back,
        ];
        trails.push(p, basis, true);
      }
    }
    seedTrails();

    const keys = Object.create(null);
    const mouseStick = { active: false, x: 0, y: 0 };

    function engageManualPilot() {
      audio.unlock();
      if (state.autopilot) {
        state.autopilot = false;
        if (statusPill) statusPill.classList.add('hidden');
      }
    }

    function loadPreset(id, weatherOverride) {
      state = PHYS.createInitialState(id, weatherOverride);
      seedTrails();
      tireSmoke.clear();
      renderer.resetCamera();
      if (statusPill) {
        if (urlPreset) statusPill.classList.add('hidden');
        else statusPill.classList.remove('hidden');
      }
    }

    function cycleWeather() {
      const order = CFG.WEATHER_ORDER;
      const idx = order.indexOf(state.weather);
      const next = order[(idx + 1) % order.length];
      state.weather = next;
      const label = next === 'sunset' ? 'GOLDEN SUNSET' : (next === 'cloudy' ? 'ALPINE CLOUD SEA' : 'AURORA POLAR NIGHT');
      PHYS.pushBanner(state, `WEATHER · ${label}`, 'PRESS T TO SWITCH WEATHER / TIME OF DAY', next === 'aurora' ? '#48f0c8' : (next === 'cloudy' ? '#b8d4ee' : '#ffc857'), 2.0);
    }

    global.addEventListener('keydown', function (e) {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      keys[code] = true;
      audio.unlock();

      if (code === 'KeyC') {
        state.cameraMode = state.cameraMode === 'chase' ? 'cockpit' : 'chase';
      } else if (code === 'KeyT') {
        cycleWeather();
      } else if (code === 'KeyG') {
        engageManualPilot();
        state.gearDown = !state.gearDown;
      } else if (code === 'KeyB') {
        engageManualPilot();
        state.airbrake = !state.airbrake;
      } else if (code === 'KeyR') {
        loadPreset(state.presetId);
        state.autopilot = false;
        if (statusPill) statusPill.classList.add('hidden');
      } else if (code === 'KeyM') {
        audio.toggleMute();
      } else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
        loadPreset(Number(code.slice(-1)));
      } else if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'].includes(code)) {
        engageManualPilot();
      }
    });

    global.addEventListener('keyup', function (e) {
      keys[e.code] = false;
    });

    // Virtual mouse joystick (drag on canvas) + scroll wheel throttle.
    hudCanvas.addEventListener('pointerdown', function (e) {
      engageManualPilot();
      mouseStick.active = true;
      updateMouseStick(e);
      if (hudCanvas.setPointerCapture) hudCanvas.setPointerCapture(e.pointerId);
    });
    hudCanvas.addEventListener('pointermove', function (e) {
      if (mouseStick.active) updateMouseStick(e);
    });
    hudCanvas.addEventListener('pointerup', function () {
      mouseStick.active = false;
      mouseStick.x = 0;
      mouseStick.y = 0;
    });
    hudCanvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      engageManualPilot();
      state.throttle = M.clamp(state.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
    }, { passive: false });

    function updateMouseStick(e) {
      const rect = hudCanvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      mouseStick.x = Math.abs(nx) < 0.06 ? 0 : M.clamp(nx * 1.35, -1, 1);
      mouseStick.y = Math.abs(ny) < 0.06 ? 0 : M.clamp(ny * 1.35, -1, 1);
    }

    function sampleInput() {
      let pitch = 0;
      let roll = 0;
      let yaw = 0;
      let throttleDelta = 0;

      if (keys.KeyS || keys.ArrowDown) pitch += 1;
      if (keys.KeyW || keys.ArrowUp) pitch -= 1;
      if (keys.KeyD || keys.ArrowRight) roll += 1;
      if (keys.KeyA || keys.ArrowLeft) roll -= 1;
      if (keys.KeyE) yaw += 1;
      if (keys.KeyQ) yaw -= 1;
      if (keys.ShiftLeft || keys.ShiftRight) throttleDelta += 1;
      if (keys.ControlLeft || keys.ControlRight) throttleDelta -= 1;

      if (mouseStick.active) {
        roll = M.clamp(roll + mouseStick.x, -1, 1);
        pitch = M.clamp(pitch + mouseStick.y, -1, 1);
      }
      return { pitch, roll, yaw, throttleDelta };
    }

    // Expose read-only telemetry hook for automated play-testing verification.
    let lastCamInfo = null;
    global.__SKYWARD_STATE__ = function () { return state; };
    global.__SKYWARD_CAM__ = function () { return lastCamInfo; };

    let lastTs = performance.now();
    function frame(ts) {
      const dt = M.clamp((ts - lastTs) / 1000, 0.004, 0.05);
      lastTs = ts;

      PHYS.stepPhysics(state, sampleInput(), dt);
      const basis = M.basisFromEuler(state.yaw, state.pitch, state.roll);
      trails.push(state.pos, basis, !state.onGround && !state.crashed && state.speed > 86);
      tireSmoke.update(state, basis, dt);
      audio.update(state, dt);

      const renderInfo = renderer.render(state, trails, tireSmoke, dt);
      lastCamInfo = renderInfo ? renderInfo.cam : null;
      hud.render(state, renderInfo, mouseStick);
      global.requestAnimationFrame(frame);
    }

    // Render one immediate settled frame on boot, then run real-time rAF loop.
    PHYS.stepPhysics(state, sampleInput(), 1 / 60);
    const firstInfo = renderer.render(state, trails, tireSmoke, 1 / 60);
    lastCamInfo = firstInfo ? firstInfo.cam : null;
    hud.render(state, firstInfo, mouseStick);
    global.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
