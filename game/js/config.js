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

  // Sun direction: ~14.5 deg golden-hour alpine sun pouring down the sunset fjord pass (~33 deg left of RWY 07)
  // so right flanks, twin peaks, fjord water & RWY 07 blaze in warm gold while left faces hold cool violet-blue shadows.
  const sunRaw = [0.58, 0.252, -0.774];
  const sunLen = Math.hypot(sunRaw[0], sunRaw[1], sunRaw[2]);

  // 8 holographic target rings smoothly tracing the fjord canyon center into RWY 07 final.
  const RINGS = [
    { id: 1, pos: [-1400, 66, 411],  yaw: 69 * DEG, radius: 25, label: 'GATE 01 · FJORD ENTRY' },
    { id: 2, pos: [-1100, 48, 294],  yaw: 69 * DEG, radius: 24, label: 'GATE 02 · BASALT NARROWS' },
    { id: 3, pos: [-800,  34, 183],  yaw: 70 * DEG, radius: 24, label: 'GATE 03 · WATER SKIM' },
    { id: 4, pos: [-500,  46,  80],  yaw: 71 * DEG, radius: 24, label: 'GATE 04 · PINE BEND' },
    { id: 5, pos: [-230,  62, -10],  yaw: 71 * DEG, radius: 24, label: 'GATE 05 · ALPINE PASS' },
    { id: 6, pos: approachPoint(460, 49),   yaw: RWY_HDG_RAD, radius: 23, label: 'GATE 06 · BAY ALIGN' },
    { id: 7, pos: approachPoint(280, 36),   yaw: RWY_HDG_RAD, radius: 22, label: 'GATE 07 · OUTER FINAL' },
    { id: 8, pos: approachPoint(115, 24.5), yaw: RWY_HDG_RAD, radius: 21, label: 'GATE 08 · RWY 07 SHORT FINAL' },
  ];

  // Four real-physics initial presets (?preset=1..4 or keys 1..4).
  const PRESETS = {
    1: {
      name: 'Canyon Chase',
      pos: [-1208, 60, 338],
      yaw: 69 * DEG,
      pitch: -2.4 * DEG,
      roll: -12 * DEG,
      speed: 102,
      throttle: 0.62,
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
      pos: approachPoint(260, 38.5),
      yaw: RWY_HDG_RAD,
      pitch: -3.6 * DEG,
      roll: 0.4 * DEG,
      speed: 68,
      throttle: 0.34,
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
      pos: [-395, 76, 56],
      yaw: 65 * DEG,
      pitch: -0.8 * DEG,
      roll: 34 * DEG,
      speed: 112,
      throttle: 0.74,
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
      pos: approachPoint(22, 18.8),
      yaw: RWY_HDG_RAD,
      pitch: -0.7 * DEG,
      roll: 0.0,
      speed: 55,
      throttle: 0.14,
      gearDown: true,
      airbrake: true,
      cameraMode: 'chase',
      nextRing: 8, // All rings cleared, flaring smoothly across RWY 07 threshold & piano keys with 2W/2R PAPI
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
      gridX: 570,
      gridZ: 420,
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
