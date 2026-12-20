// SKYWARD: Alpine Approach — Arcade-authentic jet flight model, ring scoring, skimming, and RWY 07 landing grading.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const TERRAIN = global.SKYWARD_TERRAIN;

  function createInitialState(presetId) {
    const p = CFG.PRESETS[presetId] || CFG.PRESETS[1];
    return {
      presetId: presetId || 1,
      time: 0,
      sortieTime: 0,
      pos: [p.pos[0], p.pos[1], p.pos[2]],
      prevPos: [p.pos[0], p.pos[1], p.pos[2]],
      yaw: p.yaw,
      pitch: p.pitch,
      roll: p.roll,
      speed: p.speed,
      vsi: Math.sin(p.pitch) * p.speed,
      agl: 50,
      gLoad: 1.0 / Math.max(Math.cos(p.roll), 0.36),
      throttle: p.throttle,
      gearDown: p.gearDown,
      gearDeploy: p.gearDown ? 1 : 0,
      airbrake: p.airbrake,
      airbrakeDeploy: p.airbrake ? 1 : 0,
      cameraMode: p.cameraMode,
      autopilot: p.autopilot,
      controlPitch: 0,
      controlRoll: 0,
      controlYaw: 0,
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
      landed: false,
      landingGrade: null,
      landingSummary: '',
      crashed: false,
      crashReason: '',
      bannerText: '',
      bannerSub: '',
      bannerTimer: 0,
      bannerColor: '#48f0c8',
      events: [],
    };
  }

  function pushBanner(state, text, sub, color, duration) {
    state.bannerText = text;
    state.bannerSub = sub || '';
    state.bannerColor = color || '#48f0c8';
    state.bannerTimer = duration || 2.2;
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

    // Rollout on runway deck: idle thrust, airbrake deployed, track centerline to full stop.
    if (state.onGround) {
      state.throttle = 0;
      state.gearDown = true;
      state.airbrake = true;
      const alignYaw = CFG.RUNWAY.headingRad + M.clamp(-rwy.across * 0.014, -8 * CFG.DEG, 8 * CFG.DEG);
      const yawErr = M.wrapAngle(alignYaw - state.yaw);
      return { pitch: 0, roll: 0, yaw: M.clamp(yawErr * 2.2, -0.7, 0.7) };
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
      targetSpeed = rwy.distToThreshold > -45 ? 49 : 55;
      state.gearDown = true;
    }
    state.airbrake = state.speed > targetSpeed + 6 || (onFinal && rwy.distToThreshold > -45);
    const desiredThrottle = M.clamp(0.22 + (targetSpeed - state.speed) * 0.045, 0.0, 0.92);
    state.throttle = M.lerp(state.throttle, desiredThrottle, M.clamp(dt * 3.8, 0.03, 0.22));

    // Pitch, flare, and bank commands.
    let desiredPitch;
    let desiredRoll;
    if (onFinal) {
      const deckY = CFG.RUNWAY.elevation + 0.25 + CFG.AIRCRAFT.gearHeight;
      const hAboveDeck = state.pos[1] - deckY;
      if (rwy.distToThreshold > -95 && hAboveDeck < 16) {
        // Progressive flare into butter-smooth ~120-260 FPM touchdown on RWY 07.
        const targetVsi = rwy.distToThreshold < 0
          ? -M.clamp(Math.max(hAboveDeck - 2.6, 0) * 0.22, 0.4, 1.8)
          : -M.clamp(hAboveDeck * 0.24, 0.55, 1.9);
        desiredPitch = M.clamp(Math.asin(M.clamp(targetVsi / Math.max(state.speed, 44), -0.14, 0.10)), -4.5 * CFG.DEG, 3.0 * CFG.DEG);
        desiredRoll = M.clamp(yawErr * 1.4, -10 * CFG.DEG, 10 * CFG.DEG);
      } else {
        desiredPitch = M.clamp(Math.atan2(toTarget[1], horizDist), -7 * CFG.DEG, 6 * CFG.DEG);
        desiredRoll = M.clamp(yawErr * 1.65, -22 * CFG.DEG, 22 * CFG.DEG);
      }
    } else {
      const safeTargetY = Math.max(targetPos[1], minSafeAlt);
      desiredPitch = M.clamp(Math.atan2(safeTargetY - state.pos[1], horizDist), -10 * CFG.DEG, 16 * CFG.DEG);
      desiredRoll = state.presetId === 3 && state.time < 0.7
        ? 34 * CFG.DEG
        : M.clamp(yawErr * 1.85, -34 * CFG.DEG, 34 * CFG.DEG);
    }

    const rollCmd = M.clamp((desiredRoll - state.roll) * 2.5, -1, 1);
    const pitchCmd = M.clamp((desiredPitch - state.pitch) * 3.2, -1, 1);
    const yawCmd = M.clamp(yawErr * 0.7, -0.45, 0.45);
    return { pitch: pitchCmd, roll: rollCmd, yaw: yawCmd };
  }

  // Evaluate RWY 07 landing grade once aircraft slows cleanly on the runway deck.
  function finalizeLanding(state, touchdownSinkFpm, touchdownAcross) {
    state.landed = true;
    state.autopilot = false;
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
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);

    if (state.crashed || state.landed) {
      state.throttle = Math.max(0, state.throttle - dt * 1.4);
      state.speed = Math.max(0, state.speed - dt * 18);
      return;
    }

    state.sortieTime += dt;
    state.prevPos[0] = state.pos[0];
    state.prevPos[1] = state.pos[1];
    state.prevPos[2] = state.pos[2];

    // Smooth gear & airbrake actuators.
    state.gearDeploy = M.lerp(state.gearDeploy, state.gearDown ? 1 : 0, M.clamp(dt * 5.2, 0, 1));
    state.airbrakeDeploy = M.lerp(state.airbrakeDeploy, state.airbrake ? 1 : 0, M.clamp(dt * 6.5, 0, 1));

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
    }

    state.controlPitch = M.lerp(state.controlPitch, cmdPitch, M.clamp(dt * (Math.abs(cmdPitch) < 0.05 ? 14.0 : 6.0), 0, 1));
    state.controlRoll = M.lerp(state.controlRoll, cmdRoll, M.clamp(dt * (Math.abs(cmdRoll) < 0.05 ? 14.0 : 6.5), 0, 1));
    state.controlYaw = M.lerp(state.controlYaw, cmdYaw, M.clamp(dt * 8.0, 0, 1));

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
      // Gentle pitch return from steep climbs/dives while holding shallow glideslope trim (-5..+5 deg).
      if (Math.abs(cmdPitch) < 0.05 && !state.autopilot && Math.abs(state.pitch) > 5 * CFG.DEG) {
        const trimTarget = Math.sign(state.pitch) * 5 * CFG.DEG;
        state.pitch = M.lerp(state.pitch, trimTarget, M.clamp(dt * 0.85, 0, 1));
      }

      // Coordinated banking turn: banking smoothly swings heading.
      const bankTurn = Math.sin(state.roll) * (CFG.GRAVITY / Math.max(state.speed, 45)) * 3.6;
      const rudderTurn = state.controlYaw * 0.52 * authority;
      state.yaw = M.wrapAngle(state.yaw + (bankTurn + rudderTurn) * dt);
      state.gLoad = 1.0 / Math.max(Math.cos(state.roll), 0.36) + state.controlPitch * 1.15;
    } else {
      // On-runway nosewheel steering & rollout deceleration.
      state.roll = M.lerp(state.roll, 0, dt * 8);
      state.pitch = M.lerp(state.pitch, 0.6 * CFG.DEG, dt * 6);
      state.yaw = M.wrapAngle(state.yaw + (state.controlYaw + state.controlRoll * 0.5) * 0.55 * dt);
      state.gLoad = 1.0;
    }

    // Longitudinal thrust, drag, airbrake, gear drag, and gravity exchange.
    const abBoost = effectiveThrottle > ac.afterburnerThreshold ? 1.28 : 1.0;
    const thrust = effectiveThrottle * ac.maxThrust * abBoost;
    const baseDrag = 0.00175 * state.speed * state.speed;
    const brakeDrag = state.airbrakeDeploy * (15.5 + 0.0020 * state.speed * state.speed);
    const gearDrag = state.gearDeploy * 6.5;
    const turnDrag = Math.abs(Math.sin(state.roll)) * 3.8;
    const groundRollDrag = state.onGround ? (11.5 + state.airbrakeDeploy * 13.0 + (effectiveThrottle < 0.18 ? 6.5 : 0)) : 0;
    const gravityAccel = state.onGround ? 0 : -CFG.GRAVITY * Math.sin(state.pitch) * 1.35;

    const accel = thrust - baseDrag - brakeDrag - gearDrag - turnDrag - groundRollDrag + gravityAccel;
    const minSpd = state.onGround ? 0 : ac.minSpeed;
    state.speed = M.clamp(state.speed + accel * dt, minSpd, ac.maxSpeed);

    // Stall detection & nose drop below stall speed in flight.
    state.stalling = !state.onGround && state.speed < ac.stallSpeed && state.agl > 8;
    if (state.stalling) {
      state.pitch = M.lerp(state.pitch, -14 * CFG.DEG, dt * 1.4);
    }

    // Advance aircraft position along flight vector.
    const basis = M.basisFromEuler(state.yaw, state.pitch, state.roll);
    const prevY = state.pos[1];
    state.pos[0] += basis.forward[0] * state.speed * dt;
    if (!state.onGround || (state.speed > ac.stallSpeed && input.pitch > 0.35 && state.throttle > 0.6)) {
      state.pos[1] += basis.forward[1] * state.speed * dt;
    }
    state.pos[2] += basis.forward[2] * state.speed * dt;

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
    if (state.onGround && rwy.onDeck && state.pos[1] <= groundY + ac.gearHeight + 1.2) {
      state.pos[1] = groundY + ac.gearHeight;
      if (state.speed < 20 || (rwy.along > CFG.RUNWAY.length * 0.5 - 12 && state.speed < 34)) {
        finalizeLanding(state, state.touchdownSinkFpm || 180, state.touchdownAcross || 0);
      }
    } else if (state.pos[1] <= groundY + wheelClearance) {
      if (rwy.onDeck) {
        const sinkFpm = Math.max(0, -state.vsi * CFG.M_TO_FT * 60);
        const hdgErrDeg = Math.abs(M.wrapAngle(state.yaw - CFG.RUNWAY.headingRad)) * CFG.RAD_TO_DEG;

        if (!state.onGround) {
          // Initial touchdown evaluation with realistic, fair arcade-sim tolerances.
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
          // Clean touchdown! Auto-spoilers & idle throttle engage unless pilot pushes Shift for go-around.
          state.onGround = true;
          state.touchdownSinkFpm = sinkFpm;
          state.touchdownAcross = rwy.across;
          state.airbrake = true;
          if (input.throttleDelta <= 0) state.throttle = Math.min(state.throttle, 0.08);
          if (sinkFpm > 720) {
            state.integrity = Math.max(55, state.integrity - Math.round((sinkFpm - 700) * 0.05));
          }
          pushBanner(state, 'TOUCHDOWN RWY 07', 'AUTO-BRAKE ENGAGED · DECELERATING TO STOP', '#48f0c8', 2.4);
          state.events.push({ type: 'touchdown' });
        }

        state.pos[1] = groundY + ac.gearHeight;
        // Complete landing once rolled out below 20 m/s (or gently arrest near runway end).
        if (state.onGround && (state.speed < 20 || (rwy.along > CFG.RUNWAY.length * 0.5 - 12 && state.speed < 34))) {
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
  };
})(window);
