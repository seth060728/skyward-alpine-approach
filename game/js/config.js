// SKYWARD: Alpine Approach — World, aircraft, course, and preset configuration.
(function (global) {
  'use strict';

  const DEG = Math.PI / 180;
  const RWY_HDG_RAD = 70 * DEG;
  const RWY_DIR = [Math.sin(RWY_HDG_RAD), 0, -Math.cos(RWY_HDG_RAD)];
  const RWY_RIGHT = [Math.cos(RWY_HDG_RAD), 0, Math.sin(RWY_HDG_RAD)];

  const RWY_CENTER = [680, 14.0, -340];
  const RWY_LENGTH = 540;
  const RWY_WIDTH = 38;
  const RWY_THRESHOLD = [
    RWY_CENTER[0] - RWY_DIR[0] * (RWY_LENGTH * 0.5),
    RWY_CENTER[1],
    RWY_CENTER[2] - RWY_DIR[2] * (RWY_LENGTH * 0.5),
  ];
  const RWY_DEPARTURE = [
    RWY_CENTER[0] + RWY_DIR[0] * (RWY_LENGTH * 0.5),
    RWY_CENTER[1],
    RWY_CENTER[2] + RWY_DIR[2] * (RWY_LENGTH * 0.5),
  ];

  // Helper to place a ring point along RWY 07 extended approach centerline.
  function approachPoint(distBeforeThreshold, alt) {
    return [
      RWY_THRESHOLD[0] - RWY_DIR[0] * distBeforeThreshold,
      alt,
      RWY_THRESHOLD[2] - RWY_DIR[2] * distBeforeThreshold,
    ];
  }

  // Sun direction: low golden-hour sun ahead-left of RWY 07 across the fjord.
  const sunRaw = [0.68, 0.19, -0.71];
  const sunLen = Math.hypot(sunRaw[0], sunRaw[1], sunRaw[2]);

  // 8 holographic target rings tracing the alpine fjord canyon into RWY 07 final.
  const RINGS = [
    { id: 1, pos: [-1420, 72, 540],  yaw: 62 * DEG, radius: 24, label: 'GATE 01 · FJORD ENTRY' },
    { id: 2, pos: [-1100, 52, 370],  yaw: 61 * DEG, radius: 23, label: 'GATE 02 · BASALT NARROWS' },
    { id: 3, pos: [-760,  32, 165],  yaw: 59 * DEG, radius: 22, label: 'GATE 03 · WATER SKIM' },
    { id: 4, pos: [-440,  48, -15],  yaw: 61 * DEG, radius: 22, label: 'GATE 04 · PINE BEND' },
    { id: 5, pos: [-220,  96, -148], yaw: 66 * DEG, radius: 23, label: 'GATE 05 · ALPINE RIDGE' },
    { id: 6, pos: approachPoint(450, 54), yaw: RWY_HDG_RAD, radius: 22, label: 'GATE 06 · BAY ALIGN' },
    { id: 7, pos: approachPoint(275, 38), yaw: RWY_HDG_RAD, radius: 21, label: 'GATE 07 · OUTER FINAL' },
    { id: 8, pos: approachPoint(115, 24.5), yaw: RWY_HDG_RAD, radius: 19, label: 'GATE 08 · RWY 07 SHORT FINAL' },
  ];

  // Four real-physics initial presets (?preset=1..4 or keys 1..4).
  const PRESETS = {
    1: {
      name: 'Canyon Chase',
      pos: [-1230, 56, 434],
      yaw: 61.5 * DEG,
      pitch: -1.6 * DEG,
      roll: -14 * DEG,
      speed: 108,
      throttle: 0.88,
      gearDown: false,
      airbrake: false,
      cameraMode: 'chase',
      nextRing: 1, // Gate 02 dead ahead over glassy fjord canyon
      score: 1450,
      combo: 2,
      fuel: 89,
      integrity: 100,
      skimTime: 2.4,
      autopilot: true,
    },
    2: {
      name: 'Cockpit Final RWY 07',
      pos: approachPoint(255, 36.2),
      yaw: RWY_HDG_RAD,
      pitch: -3.2 * DEG,
      roll: 1.0 * DEG,
      speed: 74,
      throttle: 0.42,
      gearDown: true,
      airbrake: false,
      cameraMode: 'cockpit',
      nextRing: 7, // Gate 08 + RWY 07 directly ahead
      score: 5200,
      combo: 4,
      fuel: 68,
      integrity: 100,
      skimTime: 6.1,
      autopilot: true,
    },
    3: {
      name: 'Alpine High-Bank Turn',
      pos: [-365, 110, -74],
      yaw: 62 * DEG,
      pitch: 2.8 * DEG,
      roll: 38 * DEG,
      speed: 124,
      throttle: 0.96,
      gearDown: false,
      airbrake: false,
      cameraMode: 'chase',
      nextRing: 4, // Gate 05 + towering snow peaks & fjord coast
      score: 3650,
      combo: 3,
      fuel: 76,
      integrity: 100,
      skimTime: 4.8,
      autopilot: true,
    },
    4: {
      name: 'Runway 07 Flare',
      pos: approachPoint(38, 21.8),
      yaw: RWY_HDG_RAD,
      pitch: -1.6 * DEG,
      roll: 0.0,
      speed: 64,
      throttle: 0.26,
      gearDown: true,
      airbrake: true,
      cameraMode: 'chase',
      nextRing: 8, // All rings cleared, flaring cleanly over RWY 07 threshold
      score: 6450,
      combo: 5,
      fuel: 61,
      integrity: 100,
      skimTime: 7.5,
      autopilot: true,
    },
  };

  global.SKYWARD_CONFIG = {
    DEG,
    RAD_TO_DEG: 180 / Math.PI,
    MPS_TO_KTS: 1.943844,
    M_TO_FT: 3.28084,
    GRAVITY: 9.81,
    WATER_LEVEL: 0,
    SUN_DIR: [sunRaw[0] / sunLen, sunRaw[1] / sunLen, sunRaw[2] / sunLen],
    WORLD: {
      minX: -1950,
      maxX: 1450,
      minZ: -1200,
      maxZ: 1200,
      gridX: 168,
      gridZ: 128,
    },
    RUNWAY: {
      name: 'RWY 07',
      headingDeg: 70,
      headingRad: RWY_HDG_RAD,
      center: RWY_CENTER,
      threshold: RWY_THRESHOLD,
      departure: RWY_DEPARTURE,
      dir: RWY_DIR,
      right: RWY_RIGHT,
      length: RWY_LENGTH,
      width: RWY_WIDTH,
      elevation: RWY_CENTER[1],
      glideSlopeDeg: 4.2,
    },
    AIRCRAFT: {
      minSpeed: 42,
      stallSpeed: 50,
      cruiseSpeed: 105,
      maxSpeed: 168,
      maxThrust: 44,
      afterburnerThreshold: 0.84,
      baseFuelRate: 0.34,
      abFuelRate: 0.82,
      skimMaxAgl: 28,
      gearHeight: 2.05,
    },
    RINGS,
    PRESETS,
    approachPoint,
  };
})(window);
