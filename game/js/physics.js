// SKYWARD: Alpine Approach — Arcade-authentic jet flight model, ring scoring, skimming, and RWY 07 landing grading.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const TERRAIN = global.SKYWARD_TERRAIN;

  function createInitialState(presetId, weatherOverride) {
    const p = CFG.PRESETS[presetId] || CFG.PRESETS[1];
    const weather = (weatherOverride && CFG.WEATHERS[weatherOverride])
      ? weatherOverride
      : (p.weather || 'sunset');
    const initFlare = p.gearDown && p.nextRing >= CFG.RINGS.length ? 0.62 : 0;
    const initAoa = p.gearDown
      ? M.smoothstep(74, 46, p.speed) * (2.2 * CFG.DEG) + initFlare * (2.5 * CFG.DEG)
      : 0;
    return {
      presetId: presetId || 1,
      weather,
      time: 0,
      sortieTime: 0,
      pos: [p.pos[0], p.pos[1], p.pos[2]],
      prevPos: [p.pos[0], p.pos[1], p.pos[2]],
      flightTrail: [[p.pos[0], p.pos[2]]],
      yaw: p.yaw,
      pitch: p.pitch,
      roll: p.roll,
      speed: p.speed,
      vsi: Math.sin(p.pitch - initAoa) * p.speed,
      agl: 50,
      gLoad: 1.0 / Math.max(Math.cos(p.roll), 0.36),
      throttle: p.throttle,
      gearDown: p.gearDown,
      gearDeploy: p.gearDown ? 1 : 0,
      airbrake: p.airbrake,
      airbrakeDeploy: p.airbrake ? 1 : 0,
      spoilerDeploy: 0,
      cameraMode: p.cameraMode,
      autopilot: p.autopilot,
      controlPitch: 0,
      controlRoll: 0,
      controlYaw: 0,
      aoa: initAoa,
      flareBlend: initFlare,
      apPitchTarget: p.pitch,
      nextRing: p.nextRing,
      ringsCleared: p.nextRing,
      perfectRings: Math.max(0, p.nextRing - 1),
      score: p.score,
      combo: p.combo,
      fuel: p.fuel,
      integrity: p.integrity,
      skimTime: p.skimTime,
      skimming: false,
      stalling: false,
      onGround: false,
      noseOnGround: false,
      touchdownAge: 0,
      noseTouchAge: 0,
      mainCompression: 0,
      mainCompVel: 0,
      noseCompression: 0,
      noseCompVel: 0,
      sinkOffset: 0,
      brakeForce: 0,
      rolloutRumble: 0,
      touchdownSmoke: 0,
      landed: false,
      landingReveal: 0,
      landingGrade: null,
      landingSummary: '',
      crashed: false,
      crashReason: '',
      bannerText: '',
      bannerSub: '',
      bannerTimer: 0,
      bannerAge: 0,
      bannerDuration: 2.2,
      bannerColor: '#48f0c8',
      events: [],
    };
  }

  function pushBanner(state, text, sub, color, duration) {
    state.bannerText = text;
    state.bannerSub = sub || '';
    state.bannerColor = color || '#48f0c8';
    state.bannerDuration = duration || 2.2;
    state.bannerTimer = state.bannerDuration;
    state.bannerAge = 0;
  }

  // Compute active navigation target (next holographic ring, or RWY 07 touchdown zone once all rings cleared).
  function getActiveTarget(state) {
    if (state.nextRing < CFG.RINGS.length) {
      const r = CFG.RINGS[state.nextRing];
      return { kind: 'ring', pos: r.pos, label: r.label, radius: r.radius };
    }
    const td = TERRAIN.runwayLocalToWorld(-CFG.RUNWAY.length * 0.5 + 85, 0, 2.0);
    return { kind: 'runway', pos: td, label: 'RWY 07 TOUCHDOWN', radius: 18 };
  }

  // Smooth terrain-aware autopilot along the fjord course and stabilized RWY 07 flare & rollout.
  function computeAutopilot(state, dt) {
    const rwy = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);

    // Rollout on runway deck: idle thrust, spoilers deployed, smooth centerline tracking to full stop.
    if (state.onGround) {
      state.throttle = M.lerp(state.throttle, 0, 1 - Math.exp(-dt * 4.5));
      state.gearDown = true;
      state.airbrake = true;
      const steerAuthority = M.smoothstep(1.5, 14, state.speed);
      const alignYaw = CFG.RUNWAY.headingRad + M.clamp(-rwy.across * 0.011, -6 * CFG.DEG, 6 * CFG.DEG);
      const yawErr = M.wrapAngle(alignYaw - state.yaw);
      return { pitch: 0, roll: 0, yaw: M.clamp(yawErr * 1.9, -0.55, 0.55) * steerAuthority };
    }

    const onFinal = state.nextRing >= CFG.RINGS.length;
    let targetPos;
    if (!onFinal) {
      targetPos = CFG.RINGS[state.nextRing].pos;
    } else {
      const aimAlong = M.clamp(rwy.along + 150, -CFG.RUNWAY.length * 0.5 + 55, CFG.RUNWAY.length * 0.5 - 60);
      targetPos = TERRAIN.runwayLocalToWorld(aimAlong, 0, CFG.AIRCRAFT.gearHeight + 0.25);
    }

    const toTarget = M.vec3Sub(targetPos, state.pos);
    const horizDist = Math.hypot(toTarget[0], toTarget[2]) || 1;
    let desiredYaw = Math.atan2(toTarget[0], -toTarget[2]);

    // Terrain lookahead avoidance when cruising canyon or turning (disabled once aligned on final).
    let minSafeAlt = 0;
    const inRunwayCorridor = onFinal || (state.nextRing >= CFG.RINGS.length - 1 && Math.abs(rwy.across) < 120);
    if (!inRunwayCorridor) {
      const hx = Math.sin(state.yaw);
      const hz = -Math.cos(state.yaw);
      let maxAhead = CFG.WATER_LEVEL;
      for (const dist of [85, 175, 280]) {
        const th = TERRAIN.sampleTerrainHeight(state.pos[0] + hx * dist, state.pos[2] + hz * dist);
        if (th > maxAhead) maxAhead = th;
      }
      minSafeAlt = Math.max(maxAhead + 28, 22);
      if (maxAhead > state.pos[1] - 24) {
        const yL = state.yaw - 22 * CFG.DEG;
        const yR = state.yaw + 22 * CFG.DEG;
        const hL = TERRAIN.sampleTerrainHeight(state.pos[0] + Math.sin(yL) * 170, state.pos[2] - Math.cos(yL) * 170);
        const hR = TERRAIN.sampleTerrainHeight(state.pos[0] + Math.sin(yR) * 170, state.pos[2] - Math.cos(yR) * 170);
        desiredYaw = M.wrapAngle(desiredYaw + M.clamp((hL - hR) * 0.0045, -24 * CFG.DEG, 24 * CFG.DEG));
      }
    }

    const yawErr = M.wrapAngle(desiredYaw - state.yaw);

    // Phase-scheduled target airspeed, landing gear deployment, and speedbrake control.
    const deckY = CFG.RUNWAY.elevation + 0.25 + CFG.AIRCRAFT.gearHeight;
    const hAboveDeck = Math.max(0, state.pos[1] - deckY);
    const flareZone = onFinal
      ? M.smoothstep(18.0, 0.0, hAboveDeck) * M.smoothstep(-150, -5, rwy.distToThreshold)
      : 0;

    let targetSpeed = 98;
    if (state.nextRing === 5) {
      targetSpeed = 82;
    } else if (state.nextRing === 6) {
      targetSpeed = 68;
      state.gearDown = true;
    } else if (state.nextRing === 7) {
      targetSpeed = 60;
      state.gearDown = true;
    } else if (onFinal) {
      targetSpeed = M.lerp(56, 48, M.smoothstep(-140, 15, rwy.distToThreshold));
      state.gearDown = true;
    }
    state.airbrake = state.speed > targetSpeed + 6 || (onFinal && rwy.distToThreshold > -45);
    const rawThrottle = M.clamp(0.22 + (targetSpeed - state.speed) * 0.045, 0.0, 0.92);
    // Smoothly retard thrust toward idle as flare deepens so touchdown energy bleeds cleanly.
    const desiredThrottle = onFinal ? M.lerp(rawThrottle, 0.04, M.smoothstep(0.18, 0.85, flareZone)) : rawThrottle;
    state.throttle = M.lerp(state.throttle, desiredThrottle, 1 - Math.exp(-dt * 3.6));

    // Pitch, progressive flare curve, and bank commands.
    let desiredPitch;
    let desiredRoll;
    if (onFinal) {
      const approachFlightPitch = M.clamp(Math.atan2(toTarget[1], horizDist), -6.5 * CFG.DEG, 5.0 * CFG.DEG);
      if (flareZone > 0.005) {
        // Exponential flare sink-rate curve: converges smoothly to ~120-190 FPM with a natural nose-up attitude.
        const overDeck = M.smoothstep(-40, 20, rwy.distToThreshold);
        const preDeckVsi = -M.clamp(0.75 + Math.max(hAboveDeck - 1.6, 0) * 0.25, 0.68, 2.8);
        const onDeckVsi = -M.clamp(0.56 + hAboveDeck * 0.22, 0.56, 2.2);
        const targetVsi = M.lerp(preDeckVsi, onDeckVsi, overDeck);
        const flareFlightPitch = Math.asin(M.clamp(targetVsi / Math.max(state.speed, 44), -0.14, 0.08));
        const blendedFlightPitch = M.lerp(approachFlightPitch, flareFlightPitch, flareZone);
        desiredPitch = M.clamp(blendedFlightPitch + state.aoa, -5.0 * CFG.DEG, 6.2 * CFG.DEG);
        // Smoothly level wings and align nose onto RWY 07 centerline as wheels approach asphalt.
        const flareRollGain = M.lerp(1.55, 0.72, flareZone);
        const maxBank = M.lerp(18, 5, flareZone) * CFG.DEG;
        desiredRoll = M.clamp(yawErr * flareRollGain, -maxBank, maxBank);
      } else {
        desiredPitch = M.clamp(approachFlightPitch + state.aoa, -7 * CFG.DEG, 6 * CFG.DEG);
        desiredRoll = M.clamp(yawErr * 1.65, -22 * CFG.DEG, 22 * CFG.DEG);
      }
    } else {
      const safeTargetY = Math.max(targetPos[1], minSafeAlt);
      desiredPitch = M.clamp(Math.atan2(safeTargetY - state.pos[1], horizDist), -10 * CFG.DEG, 16 * CFG.DEG);
      desiredRoll = state.presetId === 3 && state.time < 0.7
        ? 34 * CFG.DEG
        : M.clamp(yawErr * 1.85, -34 * CFG.DEG, 34 * CFG.DEG);
    }

    // Smooth autopilot pitch target so attitude transitions never snap or step abruptly.
    const pitchSmoothRate = onFinal ? 3.8 : 6.0;
    state.apPitchTarget = M.lerp(state.apPitchTarget, desiredPitch, 1 - Math.exp(-dt * pitchSmoothRate));

    const rollCmd = M.clamp((desiredRoll - state.roll) * 2.4, -1, 1);
    const pitchCmd = M.clamp((state.apPitchTarget - state.pitch) * 3.0, -1, 1);
    const yawCmd = M.clamp(yawErr * (onFinal ? 0.85 : 0.7), -0.45, 0.45);
    return { pitch: pitchCmd, roll: rollCmd, yaw: yawCmd };
  }

  // Critically-damped oleo shock-strut spring update (keeps wheels planted while fuselage cushions impact).
  function stepOleoSuspension(state, dt) {
    const mainRest = state.onGround ? 0.28 : 0.0;
    const mainAcc = (mainRest - state.mainCompression) * 34.0 - state.mainCompVel * 8.6;
    state.mainCompVel += mainAcc * dt;
    state.mainCompression = M.clamp(state.mainCompression + state.mainCompVel * dt, 0, 1.0);
    if (state.mainCompression === 0 && state.mainCompVel < 0) state.mainCompVel = 0;

    const noseRest = (state.onGround && state.noseOnGround) ? 0.24 : 0.0;
    const noseAcc = (noseRest - state.noseCompression) * 32.0 - state.noseCompVel * 8.4;
    state.noseCompVel += noseAcc * dt;
    state.noseCompression = M.clamp(state.noseCompression + state.noseCompVel * dt, 0, 1.0);
    if (state.noseCompression === 0 && state.noseCompVel < 0) state.noseCompVel = 0;

    state.sinkOffset = state.mainCompression * 0.38 + state.noseCompression * 0.07;
  }

  // Evaluate RWY 07 landing grade once aircraft settles cleanly into low-speed rollout.
  function finalizeLanding(state, touchdownSinkFpm, touchdownAcross) {
    state.landed = true;
    state.autopilot = false;
    state.landingReveal = 0;
    const sinkScore = Math.abs(touchdownSinkFpm) < 360 ? 2 : Math.abs(touchdownSinkFpm) < 760 ? 1 : 0;
    const alignScore = Math.abs(touchdownAcross) < 8.0 ? 2 : Math.abs(touchdownAcross) < 15.0 ? 1 : 0;
    const total = sinkScore + alignScore;
    const grade = total >= 4 ? 'S' : total >= 2 ? 'A' : 'B';
    const bonus = grade === 'S' ? 2500 : grade === 'A' ? 1600 : 900;
    state.landingGrade = grade;
    state.score += bonus;
    state.landingSummary = `TOUCHDOWN ${Math.round(Math.abs(touchdownSinkFpm))} FPM · OFFSET ${Math.abs(touchdownAcross).toFixed(1)}m · +${bonus}`;
    pushBanner(state, `RWY 07 LANDING — GRADE ${grade}`, state.landingSummary, grade === 'S' ? '#ffd166' : '#48f0c8', 10);
    state.events.push({ type: 'landed', grade });
  }

  function stepPhysics(state, input, dt) {
    state.events.length = 0;
    state.time += dt;
    if (state.bannerTimer > 0) {
      state.bannerTimer = Math.max(0, state.bannerTimer - dt);
      state.bannerAge += dt;
    }

    if (state.crashed) {
      state.throttle = Math.max(0, state.throttle - dt * 1.4);
      state.speed = Math.max(0, state.speed - dt * 18);
      state.rolloutRumble = 0;
      state.touchdownSmoke = Math.max(0, state.touchdownSmoke - dt * 2.5);
      return;
    }

    // After landing grade is awarded, continue silky-smooth rollout to a complete stop (never freeze abruptly!).
    if (state.landed) {
      state.landingReveal = M.clamp(state.landingReveal + dt * 1.45, 0, 1);
      state.touchdownAge += dt;
      if (state.noseOnGround) state.noseTouchAge += dt;
      state.throttle = Math.max(0, state.throttle - dt * 2.0);
      state.airbrake = state.speed > 2.5;
      state.airbrakeDeploy = M.lerp(state.airbrakeDeploy, state.airbrake ? 1 : 0, 1 - Math.exp(-dt * 4.5));
      state.spoilerDeploy = M.lerp(state.spoilerDeploy, state.speed > 2.5 ? 1 : 0, 1 - Math.exp(-dt * 4.0));
      state.roll = M.lerp(state.roll, 0, 1 - Math.exp(-dt * 7.5));
      state.pitch = M.lerp(state.pitch, 0.35 * CFG.DEG, 1 - Math.exp(-dt * 4.5));
      if (!state.noseOnGround && state.pitch <= 0.85 * CFG.DEG) {
        state.noseOnGround = true;
        state.noseCompVel = 1.6;
      }
      stepOleoSuspension(state, dt);

      const rwyNow = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
      const steerAuth = M.smoothstep(0.6, 10, state.speed);
      const alignYaw = CFG.RUNWAY.headingRad + M.clamp(-rwyNow.across * 0.011, -5 * CFG.DEG, 5 * CFG.DEG);
      state.yaw = M.wrapAngle(state.yaw + M.wrapAngle(alignYaw - state.yaw) * 1.8 * steerAuth * dt);

      const endMargin = CFG.RUNWAY.length * 0.5 - 8 - rwyNow.along;
      const stopDecel = endMargin < 24 ? 14.0 : (6.5 + state.speed * 0.28);
      state.speed = Math.max(0, state.speed - stopDecel * dt);
      if (state.speed > 0.04 && endMargin > 0.5) {
        const b = M.basisFromEuler(state.yaw, 0, 0);
        state.pos[0] += b.forward[0] * state.speed * dt;
        state.pos[2] += b.forward[2] * state.speed * dt;
      } else {
        state.speed = 0;
      }
      const deckSurface = CFG.RUNWAY.elevation + 0.25;
      state.pos[1] = deckSurface + CFG.AIRCRAFT.gearHeight - state.sinkOffset;
      state.vsi = 0;
      state.agl = Math.max(0, state.pos[1] - deckSurface);
      const spdFrac = M.clamp(state.speed / 55, 0, 1);
      state.rolloutRumble = spdFrac * spdFrac * 0.85;
      state.touchdownSmoke = Math.max(0, state.touchdownSmoke - dt * 2.2);
      return;
    }

    state.sortieTime += dt;
    state.prevPos[0] = state.pos[0];
    state.prevPos[1] = state.pos[1];
    state.prevPos[2] = state.pos[2];

    // Smooth gear, airbrake & ground-spoiler actuators.
    state.gearDeploy = M.lerp(state.gearDeploy, state.gearDown ? 1 : 0, 1 - Math.exp(-dt * 5.2));
    state.airbrakeDeploy = M.lerp(state.airbrakeDeploy, state.airbrake ? 1 : 0, 1 - Math.exp(-dt * 6.0));
    const spoilerTarget = state.onGround ? 1 : 0;
    state.spoilerDeploy = M.lerp(state.spoilerDeploy, spoilerTarget, 1 - Math.exp(-dt * 6.8));
    state.touchdownSmoke = Math.max(0, state.touchdownSmoke - dt * 1.9);

    // Pre-query runway geometry for continuous flare envelope & aerodynamic AoA.
    const rwyPre = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
    const deckYPre = CFG.RUNWAY.elevation + 0.25 + CFG.AIRCRAFT.gearHeight;
    const hAbovePre = Math.max(0, state.pos[1] - deckYPre);
    const inFlareCorridor = !state.onGround && state.gearDeploy > 0.35 &&
      rwyPre.distToThreshold > -160 && rwyPre.distToThreshold < CFG.RUNWAY.length + 30 &&
      Math.abs(rwyPre.across) < 55;
    const targetFlareBlend = inFlareCorridor
      ? M.smoothstep(18.0, 0.0, hAbovePre) * M.smoothstep(-145, -5, rwyPre.distToThreshold)
      : 0;
    state.flareBlend = M.lerp(state.flareBlend, targetFlareBlend, 1 - Math.exp(-dt * 4.5));

    // Approach & flare aerodynamic angle-of-attack so the jet descends nose-high and kisses mains first!
    const targetAoa = state.onGround
      ? 0
      : state.gearDeploy * M.smoothstep(74, 46, state.speed) * (2.2 * CFG.DEG) + state.flareBlend * (2.5 * CFG.DEG);
    state.aoa = M.lerp(state.aoa, targetAoa, 1 - Math.exp(-dt * (state.onGround ? 5.0 : 3.8)));

    // Resolve pilot controls vs autopilot.
    let cmdPitch = input.pitch;
    let cmdRoll = input.roll;
    let cmdYaw = input.yaw;

    if (state.autopilot) {
      const ap = computeAutopilot(state, dt);
      cmdPitch = ap.pitch;
      cmdRoll = ap.roll;
      cmdYaw = ap.yaw;
    } else {
      state.throttle = M.clamp(state.throttle + input.throttleDelta * dt * 0.62, 0, 1);
      state.apPitchTarget = state.pitch;
    }

    state.controlPitch = M.lerp(state.controlPitch, cmdPitch, 1 - Math.exp(-dt * (Math.abs(cmdPitch) < 0.05 ? 12.0 : 6.0)));
    state.controlRoll = M.lerp(state.controlRoll, cmdRoll, 1 - Math.exp(-dt * (Math.abs(cmdRoll) < 0.05 ? 12.0 : 6.5)));
    state.controlYaw = M.lerp(state.controlYaw, cmdYaw, 1 - Math.exp(-dt * 8.0));

    // Fuel consumption (afterburner burns faster, rewarding throttle discipline).
    const ac = CFG.AIRCRAFT;
    const isAB = state.throttle > ac.afterburnerThreshold;
    const burnRate = (ac.baseFuelRate + (isAB ? ac.abFuelRate : 0)) * (0.25 + state.throttle * 0.75);
    state.fuel = Math.max(0, state.fuel - burnRate * dt);
    const effectiveThrottle = state.fuel > 0 ? state.throttle : 0;

    // Control authority scales smoothly with airspeed + wings/pitch level-return assist.
    const authority = M.clamp(state.speed / 80, 0.55, 1.12);
    if (!state.onGround) {
      const rollRate = state.controlRoll * 1.32 * authority;
      state.roll = M.clamp(state.roll + rollRate * dt, -58 * CFG.DEG, 58 * CFG.DEG);
      if (Math.abs(cmdRoll) < 0.05 && !state.autopilot) {
        state.roll *= Math.exp(-dt * 2.4);
      }

      const pitchRate = state.controlPitch * 0.88 * authority;
      state.pitch = M.clamp(state.pitch + pitchRate * dt, -34 * CFG.DEG, 38 * CFG.DEG);
      // Gentle pitch return from steep climbs/dives while holding shallow glideslope/flare trim (-5..+6 deg).
      if (Math.abs(cmdPitch) < 0.05 && !state.autopilot && Math.abs(state.pitch) > 6 * CFG.DEG) {
        const trimTarget = Math.sign(state.pitch) * 6 * CFG.DEG;
        state.pitch = M.lerp(state.pitch, trimTarget, 1 - Math.exp(-dt * 0.85));
      }

      // Coordinated banking turn: banking smoothly swings heading.
      const bankTurn = Math.sin(state.roll) * (CFG.GRAVITY / Math.max(state.speed, 45)) * 3.6;
      const rudderTurn = state.controlYaw * 0.52 * authority;
      state.yaw = M.wrapAngle(state.yaw + (bankTurn + rudderTurn) * dt);
      state.gLoad = 1.0 / Math.max(Math.cos(state.roll), 0.36) + state.controlPitch * 1.15;
      state.brakeForce = M.lerp(state.brakeForce, 0, 1 - Math.exp(-dt * 5.0));
      state.rolloutRumble = M.lerp(state.rolloutRumble, 0, 1 - Math.exp(-dt * 8.0));
    } else {
      // On-runway progressive derotation (smooth nosewheel lowering), wings-level settle, & centerline steering.
      state.touchdownAge += dt;
      if (state.noseOnGround) state.noseTouchAge += dt;
      state.roll = M.lerp(state.roll, 0, 1 - Math.exp(-dt * 7.5));

      const taxiPitch = 0.35 * CFG.DEG;
      const holdBack = !state.autopilot && state.speed > 34 ? Math.max(0, state.controlPitch) * 2.2 * CFG.DEG : 0;
      const derotProgress = M.smoothstep(0.24, 1.45, state.touchdownAge);
      const startPitch = state.touchdownPitch !== undefined ? state.touchdownPitch : state.pitch;
      const derotTarget = Math.max(taxiPitch, M.lerp(Math.max(startPitch, taxiPitch), taxiPitch, derotProgress) + holdBack);
      state.pitch = M.lerp(state.pitch, derotTarget, 1 - Math.exp(-dt * (state.noseOnGround ? 5.5 : 3.6)));

      if (!state.noseOnGround && state.touchdownAge > 0.32 && state.pitch <= 0.85 * CFG.DEG) {
        state.noseOnGround = true;
        state.noseTouchAge = 0;
        state.noseCompVel = 2.6;
        state.touchdownSmoke = Math.max(state.touchdownSmoke, 0.28);
        state.events.push({ type: 'nose_touch' });
      }

      // Smooth speed-scaled nosewheel steering + subtle runway weathervane hold for manual rollout stability.
      const steerScale = M.smoothstep(0.8, 14, state.speed);
      const pilotSteer = (state.controlYaw + state.controlRoll * 0.45) * 0.50 * steerScale;
      let weathervane = 0;
      if (!state.autopilot && Math.abs(cmdYaw) < 0.05 && Math.abs(cmdRoll) < 0.05) {
        const hdgDiff = M.wrapAngle(CFG.RUNWAY.headingRad - state.yaw);
        if (Math.abs(hdgDiff) < 18 * CFG.DEG) {
          weathervane = hdgDiff * 0.55 * steerScale;
        }
      }
      state.yaw = M.wrapAngle(state.yaw + (pilotSteer + weathervane) * dt);
      state.gLoad = M.lerp(state.gLoad, 1.0 + state.mainCompVel * 0.08, 1 - Math.exp(-dt * 8.0));

      // Progressive auto-brake ramp-in (gentle during initial derotation, firm once nosewheel & spoilers settle).
      const brakingAllowed = effectiveThrottle < 0.25 && input.throttleDelta <= 0;
      const brakeTarget = brakingAllowed
        ? (state.noseOnGround ? 1.0 : 0.35 + M.smoothstep(0.2, 1.3, state.touchdownAge) * 0.45)
        : 0;
      state.brakeForce = M.lerp(state.brakeForce, brakeTarget, 1 - Math.exp(-dt * 2.5));

      const spdNorm = M.clamp(state.speed / 55, 0, 1);
      state.rolloutRumble = spdNorm * spdNorm * (state.noseOnGround ? 1.0 : 0.62);
    }

    // Update oleo strut spring-damper compression every step.
    stepOleoSuspension(state, dt);

    // Longitudinal thrust, drag, airbrake, spoilers, gear drag, and natural rollout deceleration curve.
    const abBoost = effectiveThrottle > ac.afterburnerThreshold ? 1.28 : 1.0;
    const thrust = effectiveThrottle * ac.maxThrust * abBoost;
    const baseDrag = 0.00175 * state.speed * state.speed;
    const brakeDrag = state.airbrakeDeploy * (state.onGround ? (6.8 + 0.0018 * state.speed * state.speed) : (12.5 + 0.0020 * state.speed * state.speed));
    const spoilerDrag = state.spoilerDeploy * (2.6 + 0.0014 * state.speed * state.speed);
    const gearDrag = state.gearDeploy * (state.onGround ? 1.8 : 6.0);
    const turnDrag = Math.abs(Math.sin(state.roll)) * 3.8;
    let groundRollDrag = 0;
    if (state.onGround) {
      const highSpdAssist = M.smoothstep(62, 115, state.speed) * 0.55 + M.smoothstep(50, 185, rwyPre.along) * 0.65;
      const wheelBrake = state.brakeForce * (5.6 + state.speed * 0.050) * (1 + highSpdAssist);
      groundRollDrag = 1.8 + wheelBrake;
    }
    const gravityAccel = state.onGround ? 0 : -CFG.GRAVITY * Math.sin(state.pitch - state.aoa) * 1.35;

    const accel = thrust - baseDrag - brakeDrag - spoilerDrag - gearDrag - turnDrag - groundRollDrag + gravityAccel;
    const minSpd = state.onGround ? 0 : ac.minSpeed;
    state.speed = M.clamp(state.speed + accel * dt, minSpd, ac.maxSpeed);

    // Stall detection & nose drop below stall speed in flight.
    state.stalling = !state.onGround && state.speed < ac.stallSpeed && state.agl > 8;
    if (state.stalling) {
      state.pitch = M.lerp(state.pitch, -14 * CFG.DEG, 1 - Math.exp(-dt * 1.4));
    }

    // Advance aircraft position along flight-path vector (pitch minus approach/flare AoA).
    const flightPitch = state.onGround ? 0 : (state.pitch - state.aoa);
    const flightBasis = M.basisFromEuler(state.yaw, flightPitch, state.roll);
    const prevY = state.pos[1];
    state.pos[0] += flightBasis.forward[0] * state.speed * dt;
    if (!state.onGround || (state.speed > ac.stallSpeed && input.pitch > 0.35 && state.throttle > 0.6)) {
      let dy = flightBasis.forward[1] * state.speed * dt;
      // Subtle aerodynamic ground-effect cushion over RWY 07 corridor softens manual & AP touchdowns naturally.
      if (!state.onGround && inFlareCorridor && hAbovePre < 9.5 && dy < 0) {
        const ge = M.smoothstep(9.5, 0.3, hAbovePre);
        const cushion = state.autopilot ? 0.14 : 0.22;
        dy *= (1 - ge * cushion);
      }
      state.pos[1] += dy;
    }
    state.pos[2] += flightBasis.forward[2] * state.speed * dt;

    // Record breadcrumb track for tactical topographic minimap (every ~28m, capped at 96 points).
    const tr = state.flightTrail;
    if (tr) {
      const last = tr[tr.length - 1];
      if (!last || Math.hypot(state.pos[0] - last[0], state.pos[2] - last[1]) > 28) {
        tr.push([state.pos[0], state.pos[2]]);
        if (tr.length > 96) tr.shift();
      }
    }

    // Gentle sink when stalling.
    if (state.stalling) {
      state.pos[1] -= (ac.stallSpeed - state.speed) * 0.35 * dt;
    }

    state.vsi = (state.pos[1] - prevY) / Math.max(dt, 0.001);

    // Terrain & fjord surface height queries.
    const terrainH = TERRAIN.sampleTerrainHeight(state.pos[0], state.pos[2]);
    const rwy = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
    const groundY = rwy.onDeck ? CFG.RUNWAY.elevation + 0.25 : Math.max(terrainH, CFG.WATER_LEVEL);
    const overWater = !rwy.onDeck && terrainH <= CFG.WATER_LEVEL + 0.5;
    state.agl = Math.max(0, state.pos[1] - groundY);

    // Low-altitude sea/canyon skimming bonus!
    if (!state.onGround && overWater && state.agl < ac.skimMaxAgl && state.agl > 2.0 && state.speed > 75) {
      state.skimming = true;
      state.skimTime += dt;
      state.score += Math.round(110 * dt);
    } else {
      state.skimming = false;
    }

    // Holographic ring gate passage check.
    if (state.nextRing < CFG.RINGS.length) {
      const ring = CFG.RINGS[state.nextRing];
      const rBasis = M.basisFromEuler(ring.yaw, 0, 0);
      const dPrev = M.vec3Dot(M.vec3Sub(state.prevPos, ring.pos), rBasis.forward);
      const dCurr = M.vec3Dot(M.vec3Sub(state.pos, ring.pos), rBasis.forward);
      if (dPrev <= 0 && dCurr >= 0) {
        const t = dPrev === dCurr ? 0.5 : -dPrev / (dCurr - dPrev);
        const crossPt = [
          M.lerp(state.prevPos[0], state.pos[0], t),
          M.lerp(state.prevPos[1], state.pos[1], t),
          M.lerp(state.prevPos[2], state.pos[2], t),
        ];
        const radial = M.vec3Len(M.vec3Sub(crossPt, ring.pos));
        if (radial <= ring.radius * 1.18) {
          const isPerfect = radial <= ring.radius * 0.52;
          state.ringsCleared++;
          state.nextRing++;
          if (isPerfect) {
            state.combo++;
            state.perfectRings++;
            const pts = 600 + state.combo * 150;
            state.score += pts;
            pushBanner(state, `PERFECT RING x${state.combo}`, `${ring.label} · +${pts}`, '#ffd166', 2.0);
            state.events.push({ type: 'ring', perfect: true, combo: state.combo });
          } else {
            state.combo = 1;
            state.score += 350;
            pushBanner(state, 'RING CLEARED', `${ring.label} · +350`, '#48f0c8', 1.7);
            state.events.push({ type: 'ring', perfect: false, combo: 1 });
          }
        }
      } else if (dCurr > 85) {
        // Advance past bypassed gate so canyon navigation never forces a 180-degree loop into cliffs.
        state.nextRing++;
        state.combo = 1;
        pushBanner(state, 'GATE BYPASSED', `TRACKING NEXT WAYPOINT`, '#ffc857', 1.5);
      }
    }

    // Contact, Touchdown, Rollout, and Crash Evaluation.
    const gearReady = state.gearDown || state.gearDeploy >= 0.45;
    const wheelClearance = gearReady ? ac.gearHeight : 0.95;
    const settledDeckY = groundY + ac.gearHeight - state.sinkOffset;
    const rolloutReady = state.noseOnGround && state.noseTouchAge > 0.35;
    const nearRunwayEnd = rwy.along > CFG.RUNWAY.length * 0.5 - 24 && state.speed < 34;
    if (state.onGround && rwy.onDeck && state.pos[1] <= groundY + ac.gearHeight + 1.2) {
      state.pos[1] = settledDeckY;
      if ((rolloutReady && state.speed < 14) || nearRunwayEnd) {
        finalizeLanding(state, state.touchdownSinkFpm || 180, state.touchdownAcross || 0);
      }
    } else if (state.pos[1] <= groundY + wheelClearance) {
      if (rwy.onDeck) {
        const sinkFpm = Math.max(0, -state.vsi * CFG.M_TO_FT * 60);
        const hdgErrDeg = Math.abs(M.wrapAngle(state.yaw - CFG.RUNWAY.headingRad)) * CFG.RAD_TO_DEG;

        if (!state.onGround) {
          // Initial touchdown evaluation with realistic, fair arcade-sim tolerances (manual G-gear tolerance preserved).
          if (!gearReady) {
            state.crashed = true;
            state.integrity = 0;
            state.crashReason = 'GEAR UP IMPACT ON RWY 07 — PRESS G BEFORE LANDING';
            pushBanner(state, 'CRASH · GEAR UP', state.crashReason, '#ff5c5c', 12);
            state.events.push({ type: 'crash' });
            return;
          }
          if (sinkFpm > 1450 || Math.abs(state.roll) > 26 * CFG.DEG || hdgErrDeg > 38 || state.speed > 122) {
            state.crashed = true;
            state.integrity = 0;
            state.crashReason = sinkFpm > 1450
              ? `HARD IMPACT (${Math.round(sinkFpm)} FPM SINK) — FLARE BEFORE TOUCHDOWN`
              : state.speed > 122
                ? `OVERSPEED TOUCHDOWN (${Math.round(state.speed * CFG.MPS_TO_KTS)} KTS) — DECELERATE ON FINAL`
                : 'UNSTABLE RUNWAY ALIGNMENT — WINGS LEVEL ON RWY 07';
            pushBanner(state, 'CRASH · HARD TOUCHDOWN', state.crashReason, '#ff5c5c', 12);
            state.events.push({ type: 'crash' });
            return;
          }
          // Clean main-gear touchdown: excite oleo shock absorber, deploy spoilers, hold flare pitch for smooth derotation.
          const impactNorm = M.clamp(sinkFpm / 750, 0.22, 1.0);
          state.onGround = true;
          state.touchdownAge = 0;
          state.touchdownSinkFpm = sinkFpm;
          state.touchdownAcross = rwy.across;
          state.touchdownPitch = M.clamp(state.pitch, 0.35 * CFG.DEG, 7.5 * CFG.DEG);
          state.noseOnGround = state.pitch <= 0.85 * CFG.DEG;
          state.noseTouchAge = 0;
          state.mainCompVel = 3.8 + impactNorm * 5.2;
          if (state.noseOnGround) state.noseCompVel = 2.4 + impactNorm * 2.2;
          state.brakeForce = 0;
          state.touchdownSmoke = 0.55 + impactNorm * 0.45;
          state.airbrake = true;
          if (input.throttleDelta <= 0) state.throttle = Math.min(state.throttle, 0.06);
          if (sinkFpm > 720) {
            state.integrity = Math.max(55, state.integrity - Math.round((sinkFpm - 700) * 0.05));
          }
          pushBanner(state, 'TOUCHDOWN RWY 07', 'SPOILERS DEPLOYED · SMOOTH ROLLOUT', '#48f0c8', 2.0);
          state.events.push({ type: 'touchdown', sinkFpm, intensity: impactNorm });
        }

        state.pos[1] = groundY + ac.gearHeight - state.sinkOffset;
        // Complete landing once nosewheel settles & speed drops smoothly below 14 m/s (or gently arrested near runway end).
        if (state.onGround && ((state.noseOnGround && state.noseTouchAge > 0.35 && state.speed < 14) || nearRunwayEnd)) {
          finalizeLanding(state, state.touchdownSinkFpm || 180, state.touchdownAcross || 0);
        }
      } else {
        // Off-runway impact (water or mountain terrain).
        state.crashed = true;
        state.integrity = 0;
        state.pos[1] = groundY + 0.9;
        state.crashReason = state.onGround
          ? 'RUNWAY OVERRUN OFF ISLAND TERRACE'
          : overWater
            ? 'FJORD WATER IMPACT — WATCH AGL RADAR'
            : 'ALPINE TERRAIN IMPACT — PULL UP OVER RIDGES';
        pushBanner(state, 'AIRFRAME LOST', `${state.crashReason} · PRESS R TO RESTART`, '#ff5c5c', 12);
        state.events.push({ type: 'crash' });
      }
    } else if (state.onGround && state.pos[1] > groundY + ac.gearHeight + 1.5) {
      state.onGround = false;
    }

    // Soft world boundary turnback nudge so pilot stays in the alpine fjord arena.
    if (state.pos[0] > CFG.WORLD.maxX - 80 || state.pos[0] < CFG.WORLD.minX + 80 ||
        state.pos[2] > CFG.WORLD.maxZ - 80 || state.pos[2] < CFG.WORLD.minZ + 80) {
      const toCenter = Math.atan2(-state.pos[0], state.pos[2]);
      const turn = M.wrapAngle(toCenter - state.yaw);
      state.yaw = M.wrapAngle(state.yaw + M.clamp(turn, -1.2, 1.2) * dt);
    }
  }

  global.SKYWARD_PHYSICS = {
    createInitialState,
    getActiveTarget,
    stepPhysics,
    pushBanner,
  };
})(window);
