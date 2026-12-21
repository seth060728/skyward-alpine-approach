// SKYWARD: Alpine Approach — Zero-dependency WebGL 1.0 cinematic golden-hour renderer:
// Sunset sky dome, baked world shadow/AO terrain, 3-tier ranges, alpha-cutout conifer forest,
// 3D cloud sea, multi-scale fjord water, PBR-lit aircraft + reflective canopy, and optical light halos.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const TERRAIN = global.SKYWARD_TERRAIN;
  const AIRCRAFT = global.SKYWARD_AIRCRAFT;

  // ---- Shared GLSL Helpers ----
  const GLSL_NOISE_AND_ACES = `
    vec2 hash22(vec2 p) {
      vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
      return fract(sin(q) * 43758.5453);
    }
    float gNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float a = dot(hash22(i + vec2(0.0, 0.0)) * 2.0 - 1.0, f - vec2(0.0, 0.0));
      float b = dot(hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));
      float c = dot(hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));
      float d = dot(hash22(i + vec2(1.0, 1.0)) * 2.0 - 1.0, f - vec2(1.0, 1.0));
      // Full-contrast [0,1] gradient noise (previous 0.72 scaling crushed cloud/rock/water variance).
      return clamp(mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.48 + 0.5, 0.0, 1.0);
    }
    float fbm3(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
      for (int i = 0; i < 3; i++) {
        v += a * gNoise(p);
        p = rot * p * 2.06 + vec2(13.7, 7.1);
        a *= 0.5;
      }
      return v / 0.875;
    }
    vec3 acesTone(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    vec3 evalSkyGradient(vec3 dir, vec3 sunDir) {
      float h = clamp(dir.y, -0.25, 1.0);
      float sunDot = max(dot(dir, sunDir), 0.0);
      vec3 colZenith  = vec3(0.075, 0.135, 0.31);
      vec3 colMid     = vec3(0.27,  0.28,  0.48);
      vec3 colHorizon = vec3(0.95,  0.57,  0.30);
      vec3 colAnti    = vec3(0.42,  0.40,  0.56);
      vec3 horiz      = mix(colAnti, colHorizon, 0.38 + 0.62 * pow(sunDot, 1.15));
      vec3 sky = mix(horiz, colMid, smoothstep(0.0, 0.24, max(h, 0.0)));
      sky = mix(sky, colZenith, smoothstep(0.18, 0.74, max(h, 0.0)));
      if (h < 0.0) {
        sky = mix(horiz * 0.68, vec3(0.10, 0.13, 0.24), smoothstep(0.0, -0.22, h));
      }
      sky += vec3(1.0, 0.60, 0.28) * pow(sunDot, 4.0) * 0.36;
      sky += vec3(1.0, 0.84, 0.56) * pow(sunDot, 36.0) * 0.65;
      return sky;
    }
  `;

  // ---- 1. Golden-Hour Sunset Sky Dome ----
  const SKY_VS = `
    attribute vec2 aPos;
    varying vec2 vNdc;
    void main() {
      vNdc = aPos;
      gl_Position = vec4(aPos, 0.9999, 1.0);
    }
  `;

  const SKY_FS = `
    precision highp float;
    varying vec2 vNdc;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform vec3 uCamFwd;
    uniform vec2 uTanHalfFov;
    uniform vec3 uSunDir;
    uniform float uTime;
    ${GLSL_NOISE_AND_ACES}

    float fbm4(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
      for (int i = 0; i < 4; i++) {
        v += a * gNoise(p);
        p = rot * p * 2.04 + vec2(17.3, 9.2);
        a *= 0.5;
      }
      return v / 0.9375;
    }

    void main() {
      vec3 dir = normalize(
        uCamFwd +
        uCamRight * (vNdc.x * uTanHalfFov.x) +
        uCamUp * (vNdc.y * uTanHalfFov.y)
      );
      float sunDot = max(dot(dir, uSunDir), 0.0);
      vec3 sky = evalSkyGradient(dir, uSunDir);

      // Soft crisp golden sun disc with subtle atmospheric aureole (no harsh over-bloom).
      float disc = smoothstep(0.9987, 0.9995, sunDot);
      sky = mix(sky, vec3(1.18, 1.06, 0.88), disc);

      // Multi-layered volumetric-feel sunset clouds: billowing backlit cumulus banks + high golden cirrus streaks.
      if (dir.y > 0.008) {
        vec2 uv1 = dir.xz / (dir.y + 0.16) * 0.68 + vec2(uTime * 0.0024, -uTime * 0.0012);
        vec2 warp = vec2(fbm3(uv1 * 0.85 + vec2(3.1, -1.7)), fbm3(uv1 * 0.85 - vec2(2.4, 4.2))) - 0.5;
        float cBase = fbm4(uv1 * 1.15 + warp * 0.70);
        float cBillow = fbm3(uv1 * 2.8 - warp * 0.45);
        float shape = cBase * 0.66 + cBillow * 0.34;
        float altFade = smoothstep(0.008, 0.10, dir.y) * (1.0 - smoothstep(0.46, 0.86, dir.y));
        float cloudMask = smoothstep(0.44, 0.68, shape) * altFade;

        // Directional self-shadowing toward sun creates bright warm-gold backlit rims & deep rose-violet cloud bases.
        float cTowardSun = fbm3((uv1 + uSunDir.xz * 0.075) * 1.15 + warp * 0.70);
        float rimLit = clamp((cBase - cTowardSun) * 3.4 + 0.46, 0.0, 1.0);
        float scatter = pow(sunDot, 2.0) * 0.62 + pow(sunDot, 10.0) * 0.48;
        vec3 cloudShadow = vec3(0.28, 0.24, 0.44);
        vec3 cloudLit    = vec3(1.12, 0.78, 0.46);
        vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(rimLit * (0.40 + 0.60 * pow(sunDot, 0.85)) + scatter, 0.0, 1.0));
        sky = mix(sky, cloudCol, cloudMask * 0.84);

        // High wispy alpine cirrus streaks catching warm sunset gold across the upper sky.
        vec2 uv2 = dir.xz / (dir.y + 0.26) * 1.25 + vec2(-uTime * 0.0016, uTime * 0.0008);
        float cirrus = smoothstep(0.50, 0.74, fbm3(vec2(uv2.x * 2.3, uv2.y * 0.72))) *
          smoothstep(0.05, 0.22, dir.y) * (1.0 - smoothstep(0.56, 0.92, dir.y));
        vec3 cirrusCol = mix(vec3(0.76, 0.64, 0.78), vec3(1.08, 0.86, 0.56), pow(sunDot, 0.95));
        sky = mix(sky, cirrusCol, cirrus * 0.44);
      }

      sky = acesTone(sky * 0.96);
      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  // ---- 2. Multi-Scale Eroded Alpine Terrain Shader (zero stripes, zero coarse Voronoi blocks, real cast shadows) ----
  const TERRAIN_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vMasks;
    void main() {
      vWorldPos = aPos;
      vNormal = normalize(aNorm);
      vMasks = aCol;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const TERRAIN_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vMasks;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uRwyCenter;
    uniform vec2 uRwyDir;
    uniform vec2 uRwyRight;
    uniform vec2 uWorldMin;
    uniform vec2 uWorldSpan;
    uniform sampler2D uWorldMap;
    uniform float uIsFarRange;
    ${GLSL_NOISE_AND_ACES}

    float triNoise(vec3 p, vec3 w, float freq) {
      return gNoise(p.zy * freq) * w.x + gNoise(p.xz * freq) * w.y + gNoise(p.xy * freq) * w.z;
    }

    // Continuous multi-scale domain-warped rock & crag relief (sharp vertical diaclase fissures + jagged ledges, zero 3D-print stripes).
    float triRockRelief(vec3 p, vec3 w) {
      vec3 q = p + vec3(
        (gNoise(p.xz * 0.0095 + vec2(2.3, -1.7)) - 0.5) * 22.0,
        (gNoise(p.xz * 0.0125 - vec2(4.1,  3.2)) - 0.5) * 14.0,
        (gNoise(p.xz * 0.0095 + vec2(-3.5, 2.8)) - 0.5) * 22.0
      );
      // Macro alpine buttress ribs (stays crisp even on distant 1500-4500m peaks!).
      float rMacro = 1.0 - abs(triNoise(q, w, 0.014) * 2.0 - 1.0);
      // Meso chiseled granite crags & couloir walls.
      float rMeso  = 1.0 - abs(triNoise(q + vec3(17.3, -9.1, 6.4), w, 0.048) * 2.0 - 1.0);
      // Fine fractured rock grain.
      float rFine  = triNoise(p - vec3(5.2, 11.4, -8.3), w, 0.145);
      return rMacro * rMacro * 0.46 + rMeso * rMeso * 0.36 + rFine * 0.18;
    }

    void main() {
      vec3 geoN = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 p = vWorldPos;
      vec2 wp = p.xz;
      float dist = length(uCamPos - p);

      float ridgeBoost = vMasks.r;
      float erosionSig = vMasks.g;
      float cavityAO   = vMasks.b;

      // Sample baked RGBA8 WorldMap (R=sunVis, G=skyAO, B=height, A=snowTrap) inside main world bounds.
      vec2 wmUV = (wp - uWorldMin) / uWorldSpan;
      float inBounds =
        smoothstep(0.0, 0.035, wmUV.x) * (1.0 - smoothstep(0.965, 1.0, wmUV.x)) *
        smoothstep(0.0, 0.035, wmUV.y) * (1.0 - smoothstep(0.965, 1.0, wmUV.y));
      vec4 wm = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998));

      float farSunVis = smoothstep(-0.10, 0.34, dot(geoN, L)) * (0.48 + 0.52 * ridgeBoost);
      float sunVis = uIsFarRange > 0.5 ? farSunVis : mix(farSunVis, wm.r, inBounds);
      float skyAO  = uIsFarRange > 0.5 ? clamp(0.42 + ridgeBoost * 0.54, 0.32, 1.0) : mix(cavityAO, wm.g, inBounds);
      float snowTrap = uIsFarRange > 0.5 ? clamp(0.55 - ridgeBoost * 0.32, 0.15, 0.85) : mix(0.5, wm.a, inBounds);

      // Analytic RWY 07 island plateau mask (keeps meadow/bluff seamless with flat runway plateau).
      vec2 rRel = wp - uRwyCenter.xz;
      float rAlong = dot(rRel, uRwyDir);
      float rAcross = dot(rRel, uRwyRight);
      float islandMask = (1.0 - smoothstep(292.0, 344.0, abs(rAlong))) *
        (1.0 - smoothstep(76.0, 108.0, abs(rAcross - 12.0))) *
        smoothstep(10.8, 13.3, p.y) * (1.0 - smoothstep(15.2, 18.2, p.y)) * (1.0 - uIsFarRange);

      // Smooth triplanar blend weights.
      vec3 tw = pow(abs(geoN), vec3(3.0));
      tw = tw / (tw.x + tw.y + tw.z + 0.0001);

      float midFade  = 1.0 - smoothstep(420.0, 2600.0, dist);
      float nearFade = 1.0 - smoothstep(140.0, 920.0, dist);

      // Multi-scale domain-warped geological noise (breaks up any texture repetition).
      float nMacro  = fbm3(wp * 0.0028 + vec2(3.1, -4.7));
      float nCoarse = fbm3(wp * 0.0095 - vec2(1.8, 2.9));
      float rockRel = triRockRelief(p, tw);
      float triMed  = triNoise(p + vec3(4.2, -7.1, 3.8), tw, 0.042);
      float triFine = triNoise(p - vec3(8.5, 3.3, -6.2), tw, 0.145) * (0.35 + 0.65 * midFade);
      float triMicro = triNoise(p + vec3(2.1, -5.7, 9.4), tw, 0.36) * nearFade;

      // Analytical triplanar normal perturbation from continuous rock relief + wind-carved snow ripples.
      // Notice: macro buttress perturbation stays strong on distant peaks (uIsFarRange) so far peaks never look like smooth cones!
      float rockSteep = smoothstep(0.86, 0.42, geoN.y);
      float eps = mix(1.8, 7.5, clamp(dist / 2200.0, 0.0, 1.0));
      float rx = triRockRelief(p + vec3(eps, 0.0, 0.0), tw) - triRockRelief(p - vec3(eps, 0.0, 0.0), tw);
      float ry = triRockRelief(p + vec3(0.0, eps, 0.0), tw) - triRockRelief(p - vec3(0.0, eps, 0.0), tw);
      float rz = triRockRelief(p + vec3(0.0, 0.0, eps), tw) - triRockRelief(p - vec3(0.0, 0.0, eps), tw);
      float fineCrevice = smoothstep(0.62, 0.90, rockRel) * (0.40 + 0.60 * midFade);

      // Wind-carved alpine snow sastrugi & snow-flute ripples.
      vec2 windUV = vec2(wp.x * 0.085 + wp.y * 0.032, wp.y * 0.022 - wp.x * 0.014);
      float sastrugiX = (gNoise(windUV + vec2(0.28, 0.0)) - gNoise(windUV - vec2(0.28, 0.0))) * nearFade;
      float sastrugiZ = (gNoise(windUV + vec2(0.0, 0.28)) - gNoise(windUV - vec2(0.0, 0.28))) * nearFade;

      float distKeep = mix(0.55 + 0.45 * midFade, 0.92, uIsFarRange);
      float bumpAmp = (0.58 + rockSteep * 1.48) * distKeep;
      vec3 rockN = normalize(geoN + vec3(rx, ry * 0.62, rz) * bumpAmp);
      vec3 snowN = normalize(geoN + vec3(rx * mix(0.36, 0.72, uIsFarRange) + sastrugiX * 0.28, ry * 0.24, rz * mix(0.36, 0.72, uIsFarRange) + sastrugiZ * 0.28) * distKeep);

      float effNy = mix(geoN.y, rockN.y, 0.38);

      // 1. Matte Alpine Granite & Weathered Slate (natural mineral contrast, lifted so shadows never crush to black).
      vec3 deepBasalt  = vec3(0.145, 0.160, 0.205);
      vec3 midGranite  = vec3(0.285, 0.295, 0.330);
      vec3 paleGneiss  = vec3(0.440, 0.420, 0.400);
      vec3 warmQuartz  = vec3(0.475, 0.385, 0.305);
      float mineralMix = clamp(nMacro * 0.42 + triMed * 0.36 + (1.0 - rockRel) * 0.28, 0.0, 1.0);
      vec3 rockCol = mix(deepBasalt, midGranite, mineralMix);
      rockCol = mix(rockCol, paleGneiss, smoothstep(0.50, 0.82, ridgeBoost) * 0.46 + smoothstep(0.56, 0.86, nCoarse) * 0.20);
      rockCol = mix(rockCol, warmQuartz, smoothstep(0.56, 0.84, nMacro * 0.6 + triMed * 0.4) * 0.26);
      rockCol *= 0.82 + 0.34 * triFine + 0.18 * (triMicro - 0.5);
      rockCol *= 1.0 - fineCrevice * 0.42;

      // 2. Alluvial Talus & Scree Fans deposited below cliffs by hydraulic/thermal erosion.
      float talusSig = smoothstep(0.52, 0.76, erosionSig) * smoothstep(0.36, 0.74, geoN.y);
      float highScree = smoothstep(72.0 + nCoarse * 22.0, 118.0 + nCoarse * 18.0, p.y);
      float screeMix = clamp(max(talusSig * 0.85, highScree), 0.0, 1.0);
      vec3 screeCol = mix(vec3(0.23, 0.24, 0.275), vec3(0.40, 0.385, 0.375), triFine * 0.65 + triMed * 0.35);
      screeCol *= 0.88 + 0.24 * (triMicro - 0.5);

      // 3. Boreal Conifer Forest Floor -> Subalpine Heather Meadow.
      float groveDapple = gNoise(wp * 0.068 + vec2(nCoarse * 2.2, -nCoarse * 1.9));
      vec3 mossFloor   = vec3(0.085, 0.155, 0.110);
      vec3 alpinePine  = vec3(0.145, 0.245, 0.140);
      vec3 heatherGold = vec3(0.310, 0.305, 0.160);
      vec3 forestCol = mix(mossFloor, alpinePine, groveDapple * 0.58 + triMed * 0.42);
      float subAlpine = smoothstep(40.0, 80.0, p.y) * smoothstep(0.36, 0.74, nCoarse);
      forestCol = mix(forestCol, heatherGold, subAlpine * 0.65);
      forestCol *= 0.86 + 0.30 * triFine;

      vec3 vegCol = mix(forestCol, screeCol, screeMix);

      // Slope + carved bedrock gully transition between vegetation/scree and bare alpine granite.
      float carvedGully = smoothstep(0.46, 0.26, erosionSig) * 0.24;
      float cliffMix = smoothstep(0.80, 0.52, effNy + (triMed - 0.5) * 0.12 - carvedGully);
      vec3 slopeCol = mix(vegCol, rockCol, cliffMix);

      // 4. Physically Grounded Alpine Snowpack:
      // Crisp snow fields on ridges, gullies & alpine ledges while dark bare granite ribs break cleanly through steep faces —
      // including on distant 4-tier massifs so far peaks NEVER turn into smooth frosted snow cones!
      float inCouloir = clamp((0.50 - erosionSig) * 2.1 + (snowTrap - 0.50) * 1.4, 0.0, 1.0);
      float snowLineAlt = mix(76.0, 108.0, uIsFarRange) + (nMacro - 0.5) * 34.0 + (nCoarse - 0.5) * 22.0 - inCouloir * 34.0;
      float farRockRibs = uIsFarRange * smoothstep(0.44, 0.78, rockRel) * 0.34;
      float snowSlope = smoothstep(0.42, 0.68, effNy + (triMed - 0.50) * 0.20 + inCouloir * 0.18 - farRockRibs);
      float snowBand = smoothstep(snowLineAlt - 14.0, snowLineAlt + 24.0, p.y) * snowSlope;
      float summitSnow = smoothstep(140.0 + nMacro * 24.0, 218.0, p.y) * smoothstep(mix(0.28, 0.46, uIsFarRange), mix(0.56, 0.74, uIsFarRange), effNy - farRockRibs * 0.85);
      float corniceSnow = smoothstep(95.0, 160.0, p.y) * smoothstep(0.56, 0.84, ridgeBoost) * smoothstep(0.36, 0.64, geoN.y) * 0.68;
      float snowAmt = clamp(max(max(snowBand, summitSnow), corniceSnow) * (0.84 + 0.26 * triFine), 0.0, 1.0);

      // Neutral alpine snow white with tactile micro-grain (never blown out, never plastic).
      vec3 snowBase = mix(vec3(0.80, 0.84, 0.90), vec3(0.92, 0.92, 0.93), triMed * 0.5 + ridgeBoost * 0.5);
      snowBase *= 0.93 + 0.11 * (triFine - 0.5) + 0.08 * (triMicro - 0.5);
      slopeCol = mix(slopeCol, snowBase, snowAmt);

      vec3 N = normalize(mix(rockN, snowN, snowAmt));

      // 5. Wet Dark Basalt Coastal Collar right above fjord water (y = 0..4.5m).
      float wetShore = (1.0 - smoothstep(0.4, 4.6, p.y + (triMed - 0.5) * 1.8)) * (1.0 - uIsFarRange);
      vec3 wetBasalt = mix(vec3(0.13, 0.15, 0.185), vec3(0.26, 0.27, 0.285), smoothstep(0.54, 0.86, geoN.y) * 0.6 + triFine * 0.4);
      slopeCol = mix(slopeCol, wetBasalt, wetShore * 0.76);

      // 6. Richly Textured Alpine Meadow, Grass Tufts, Gravel Shoulder & Craggy Bluff on RWY 07 Island!
      float turfMacro  = fbm3(wp * 0.022 + vec2(2.8, -1.5));
      float turfMed    = gNoise(wp * 0.14 + vec2(-3.1, 4.7));
      float grassBlade = gNoise(wp * 1.15 + vec2(5.4, -2.9)) * nearFade;
      float pebbleGrn  = gNoise(wp * 2.80 - vec2(1.9, 6.2)) * nearFade;
      vec3 turfDark   = vec3(0.165, 0.265, 0.140);
      vec3 turfMid    = vec3(0.275, 0.365, 0.180);
      vec3 turfGold   = vec3(0.435, 0.405, 0.215);
      vec3 meadowCol  = mix(turfDark, turfMid, turfMacro * 0.52 + turfMed * 0.48);
      meadowCol = mix(meadowCol, turfGold, smoothstep(0.42, 0.76, turfMacro) * 0.56);
      // Natural feathered gravel/dirt verge next to RWY 07 embankment (eliminates razor-pasted apron seam!).
      float vergeNoise = (turfMed - 0.5) * 14.0;
      float rwyShoulder = (1.0 - smoothstep(276.0, 326.0, abs(rAlong) + vergeNoise)) *
        (1.0 - smoothstep(22.0, 56.0, abs(rAcross) + vergeNoise * 0.65));
      float edgeRock = smoothstep(68.0, 100.0, abs(rAcross - 12.0)) + smoothstep(285.0, 336.0, abs(rAlong));
      vec3 gravelCol = mix(vec3(0.28, 0.28, 0.265), vec3(0.40, 0.39, 0.36), pebbleGrn * 0.6 + turfMed * 0.4);
      meadowCol = mix(meadowCol, gravelCol, clamp(rwyShoulder * (0.42 + 0.34 * turfMed) + edgeRock * 0.52, 0.0, 0.82));
      meadowCol *= 0.80 + 0.28 * grassBlade + 0.16 * (pebbleGrn - 0.5);
      // Perturb island ground normal slightly with grass/pebble grain so sunlit turf reads crisp & tactile!
      if (islandMask > 0.05) {
        N = normalize(mix(N, normalize(vec3((grassBlade - 0.5) * 0.26, 1.0, (pebbleGrn - 0.5) * 0.26)), islandMask * 0.72));
      }

      float bluffMask = (1.0 - smoothstep(298.0, 358.0, abs(rAlong))) *
        (1.0 - smoothstep(82.0, 122.0, abs(rAcross - 12.0))) *
        smoothstep(1.8, 11.6, p.y) * (1.0 - islandMask) * (1.0 - uIsFarRange);
      vec3 baseCol = mix(slopeCol, rockCol * 1.18, bluffMask * 0.82);
      baseCol = mix(baseCol, meadowCol, islandMask);

      baseCol *= 0.90 + smoothstep(0.54, 0.88, ridgeBoost) * 0.20;
      float occ = clamp(skyAO * (0.58 + 0.42 * cavityAO) * (1.0 - fineCrevice * 0.28), 0.32, 1.0);

      // ---- Cinema Golden-Hour Alpine Lighting: Warm Golden Sun vs Luminous Cool Violet-Blue Shadows ----
      float ndl = max(dot(N, L), 0.0);
      float directSun = ndl * mix(0.10, 1.0, sunVis);
      vec3 sunCol = vec3(1.78, 1.14, 0.58);
      vec3 coolSkyLow  = vec3(0.20, 0.24, 0.44);
      vec3 coolSkyHigh = vec3(0.36, 0.43, 0.68);
      vec3 coolShadow  = mix(coolSkyLow, coolSkyHigh, N.y * 0.5 + 0.5);
      vec3 bounce = vec3(0.24, 0.17, 0.15) * max(dot(N, vec3(-L.x, 0.34, -L.z)), 0.0) * (0.34 + snowAmt * 0.38);
      float shadowLift = 0.96 + snowAmt * 0.30 + islandMask * 0.18;

      vec3 lit = baseCol * (coolShadow * occ * shadowLift + bounce + sunCol * directSun * (0.98 + ridgeBoost * 0.16));

      // Restrained micro ice-crystal sparkle on sunlit snow + wet basalt shore sheen (dry granite is strictly matte!).
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float crystalCell = step(0.84, gNoise(wp * 1.65 + V.xz * 4.5));
      float snowSparkle = snowAmt * sunVis * nearFade * (pow(ndh, 110.0) * 0.05 + pow(ndh, 240.0) * crystalCell * 0.26);
      float shoreSpec   = wetShore * sunVis * pow(ndh, 46.0) * 0.22;
      lit += sunCol * (snowSparkle + shoreSpec);

      // ---- 4-Tier Atmospheric Perspective & Golden-Lavender Valley Mist ----
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.1);
      vec3 hazeCool = vec3(0.32, 0.36, 0.58);
      vec3 hazeWarm = vec3(0.98, 0.62, 0.34);
      vec3 hazeCol  = mix(hazeCool, hazeWarm, sunAlign * 0.84);

      // Distinct layered aerial haze separates near canyon walls, mid massifs, and 4 distant alpine tiers!
      float distDens = uIsFarRange > 0.5 ? 0.00031 : 0.00024;
      float distFog = 1.0 - exp(-dist * distDens);
      float altClear = clamp(p.y / 520.0, 0.0, 1.0);
      float aerialFog = distFog * mix(1.0, 0.66, altClear);

      float heightMist = exp(-max(p.y, 0.0) * 0.0105);
      float valleyMist = (1.0 - exp(-dist * 0.00048)) * heightMist * 0.58;
      float totalFog = clamp(max(aerialFog, valleyMist), 0.0, 0.86);

      vec3 valleyCol = mix(vec3(0.44, 0.44, 0.66), vec3(1.02, 0.72, 0.46), sunAlign * 0.78);
      vec3 mixFogCol = mix(hazeCol, valleyCol, clamp(valleyMist * 1.45, 0.0, 0.68));

      vec3 finalCol = mix(lit, mixFogCol, totalFog);
      finalCol = acesTone(finalCol * 0.94);
      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  // ---- 3. Hard-Surface, PBR Aircraft, Reflective Canopy & Procedural Asphalt Shader ----
  const LIT_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    uniform mat4 uVP;
    uniform mat4 uModel;
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    varying vec3 vNormal;
    varying vec3 vColor;
    void main() {
      vLocalPos = aPos;
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize(mat3(uModel) * aNorm);
      vColor = aCol;
      gl_Position = uVP * wp;
    }
  `;

  const LIT_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    varying vec3 vNormal;
    varying vec3 vColor;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uRwyCenter;
    uniform vec2 uRwyDir;
    uniform vec2 uRwyRight;
    uniform vec2 uWorldMin;
    uniform vec2 uWorldSpan;
    uniform sampler2D uWorldMap;
    uniform float uSurfaceMode; // 0=buildings/boulders, 1=jet metal/paint, 2=asphalt tarmac, 3=reflective canopy glass
    ${GLSL_NOISE_AND_ACES}

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      float dist = length(uCamPos - vWorldPos);

      vec3 baseCol = vColor;
      float specPow = 28.0;
      float specAmt = 0.06;
      float envMix = 0.0;
      float sunVis = 1.0;

      // Sample world shadow for ground structures, tarmac, and shore boulders.
      if (uSurfaceMode < 0.5 || (uSurfaceMode > 1.5 && uSurfaceMode < 2.5)) {
        vec2 wmUV = (vWorldPos.xz - uWorldMin) / uWorldSpan;
        vec4 wm = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998));
        sunVis = mix(0.42, 1.0, wm.r);
      }

      // Procedural PBR Runway Asphalt (aggregate grain, tire skid wear, expansion seams, grazing sheen).
      if (uSurfaceMode > 1.5 && uSurfaceMode < 2.5) {
        vec2 rRel = vWorldPos.xz - uRwyCenter.xz;
        float rAlong = dot(rRel, uRwyDir);
        float rAcross = dot(rRel, uRwyRight);
        float nearFade = 1.0 - smoothstep(120.0, 750.0, dist);
        float aggCoarse = fbm3(vec2(rAlong * 0.14, rAcross * 0.18));
        float aggMicro  = gNoise(vec2(rAlong * 1.65, rAcross * 1.95)) * nearFade;
        float isPaint   = smoothstep(0.60, 0.78, max(baseCol.r, max(baseCol.g, baseCol.b)));

        // Longitudinal tire rubber tracks & subtle slab seams on asphalt (weathered paint on markings).
        float skidBand = (1.0 - smoothstep(1.5, 9.5, abs(rAcross))) *
          smoothstep(-230.0, -180.0, rAlong) * (1.0 - smoothstep(-60.0, 40.0, rAlong));
        float skidStripes = gNoise(vec2(rAlong * 0.04, rAcross * 1.35));
        float seam = smoothstep(0.95, 0.99, abs(sin(rAlong * 0.34))) * 0.08 * nearFade;

        baseCol *= 0.86 + 0.26 * aggCoarse + 0.16 * (aggMicro - 0.5);
        baseCol *= 1.0 - seam * (1.0 - isPaint * 0.6);
        baseCol *= 1.0 - skidBand * (0.20 + 0.24 * skidStripes) * (1.0 - isPaint * 0.75);

        // Micro asphalt normal tilt for subtle sunset grazing glint.
        N = normalize(N + vec3((aggMicro - 0.5) * 0.08, 0.0, (aggCoarse - 0.5) * 0.08) * nearFade);
        specPow = mix(36.0, 18.0, isPaint);
        specAmt = mix(0.24, 0.08, isPaint);
        envMix = mix(0.14, 0.04, isPaint);
      } else if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5) {
        // VX-7 Jet airframe: brushed satin aviation aluminum PBR response, crisp panel seams & subtle weathering.
        float panelZ = smoothstep(0.955, 0.994, abs(sin(vLocalPos.z * 2.8)));
        float panelX = smoothstep(0.965, 0.995, abs(sin(vLocalPos.x * 2.4)));
        float panelLine = max(panelZ, panelX) * 0.11;
        float metalGrain = gNoise(vec2(vLocalPos.z * 7.0, vLocalPos.x * 3.5));
        float sootAft = smoothstep(2.6, 5.8, vLocalPos.z) * 0.10;
        baseCol *= (1.0 - panelLine - sootAft) * (0.94 + 0.10 * metalGrain);
        specPow = 72.0;
        specAmt = 0.78;
        envMix = 0.42;
      } else if (uSurfaceMode > 2.5) {
        // Glossy tinted fighter canopy glass: strong Fresnel golden sky reflection & solar glint.
        specPow = 180.0;
        specAmt = 1.45;
        envMix = 0.78;
      } else {
        // Buildings & shore granite boulders: subtle surface texture so walls never look like flat boxes.
        float tex = fbm3(vWorldPos.xz * 0.18 + vWorldPos.yy * 0.25);
        baseCol *= 0.85 + 0.30 * tex;
      }

      float ndl = max(dot(N, L), 0.0) * sunVis;
      float ndv = max(dot(N, V), 0.0);
      vec3 sunCol = vec3(1.52, 1.02, 0.56);
      vec3 skyAmb = mix(vec3(0.18, 0.22, 0.40), vec3(0.36, 0.42, 0.62), N.y * 0.5 + 0.5);
      vec3 warmFill = vec3(0.24, 0.17, 0.13) * max(dot(N, vec3(-L.x, 0.28, -L.z)), 0.0) * 0.34;
      vec3 lit = baseCol * (skyAmb * 1.08 + warmFill + sunCol * ndl);

      // Schlick Fresnel environment reflection + specular highlight.
      vec3 R = reflect(-V, N);
      vec3 envRefl = evalSkyGradient(R, L);
      float fresnel = pow(1.0 - ndv, 3.6);
      if (envMix > 0.01) {
        float reflWeight = uSurfaceMode > 2.5
          ? clamp(0.22 + fresnel * 0.76, 0.0, 0.94)
          : clamp(envMix * (0.28 + fresnel * 0.95), 0.0, 0.68);
        lit = mix(lit, envRefl, reflWeight);
      }

      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      lit += sunCol * pow(ndh, specPow) * specAmt * sunVis;

      if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5) {
        // Warm golden rim along aircraft wings & fuselage curves.
        lit += vec3(1.0, 0.76, 0.46) * pow(1.0 - ndv, 2.8) * 0.32;
      }

      // Atmospheric haze matching terrain.
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.2);
      vec3 fogCol = mix(vec3(0.28, 0.32, 0.52), vec3(0.95, 0.58, 0.32), sunAlign * 0.82);
      float fog = 1.0 - exp(-dist * 0.00024);
      vec3 finalCol = mix(lit, fogCol, clamp(fog, 0.0, 0.84));
      finalCol = acesTone(finalCol * 0.96);

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  // ---- 4. Alpha-Cutout Ecological Conifer Forest Shader (zero cones, real mountain shadows + sunlit needle rim) ----
  const FOLIAGE_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol; // [u, v, tint]
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec2 vUv;
    varying float vTint;
    void main() {
      vWorldPos = aPos;
      vNormal = normalize(aNorm);
      vUv = aCol.xy;
      vTint = aCol.z;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const FOLIAGE_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec2 vUv;
    varying float vTint;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec2 uWorldMin;
    uniform vec2 uWorldSpan;
    uniform sampler2D uFoliageTex;
    uniform sampler2D uWorldMap;
    ${GLSL_NOISE_AND_ACES}

    void main() {
      vec4 tex = texture2D(uFoliageTex, vUv);
      if (tex.a < 0.36) discard;

      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      float dist = length(uCamPos - vWorldPos);

      vec2 wmUV = (vWorldPos.xz - uWorldMin) / uWorldSpan;
      vec4 wm = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998));
      float sunVis = wm.r;
      float skyAO  = wm.g;

      // Two-sided foliage wrap lighting + golden backlit subsurface needle glow.
      float ndl = max(dot(N, L) * 0.65 + 0.35, 0.0) * mix(0.26, 1.0, sunVis);
      float backlit = pow(max(dot(-V, L), 0.0), 2.6) * mix(0.25, 1.0, sunVis) * 0.46;

      vec3 col = tex.rgb * vTint;
      vec3 sunCol = vec3(1.65, 1.08, 0.58);
      vec3 ambCol = vec3(0.26, 0.31, 0.48) * max(skyAO, 0.42);
      vec3 lit = col * (ambCol + sunCol * (ndl * 0.96 + backlit));

      float sunAlign = pow(max(dot(-V, L), 0.0), 2.2);
      vec3 fogCol = mix(vec3(0.28, 0.32, 0.52), vec3(0.95, 0.58, 0.32), sunAlign * 0.82);
      float distFog = 1.0 - exp(-dist * 0.00028);
      float valleyMist = (1.0 - exp(-dist * 0.00046)) * exp(-max(vWorldPos.y, 0.0) * 0.0115) * 0.52;
      float totalFog = clamp(max(distFog, valleyMist), 0.0, 0.86);

      vec3 finalCol = mix(lit, fogCol, totalFog);
      finalCol = acesTone(finalCol * 0.96);
      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  // ---- 5. Multi-Scale Fjord Water Shader (3-scale wind ripples, Fresnel sunset sky, cliff reflections, shore surf) ----
  const WATER_VS = `
    attribute vec3 aPos;
    attribute float aDepth;
    attribute float aCliff;
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vCliff;
    void main() {
      vWorldPos = aPos;
      vDepth = aDepth;
      vCliff = aCliff;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const WATER_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vCliff;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec2 uWorldMin;
    uniform vec2 uWorldSpan;
    uniform sampler2D uWorldMap;
    uniform float uTime;
    ${GLSL_NOISE_AND_ACES}

    void main() {
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec2 p = vWorldPos.xz;
      float dist = length(uCamPos - vWorldPos);
      float midFade  = 1.0 - smoothstep(260.0, 2200.0, dist);
      float nearFade = 1.0 - smoothstep(140.0, 1100.0, dist);
      float t = uTime;

      // Sample mountain cast shadows onto the fjord water surface!
      vec2 wmUV = (p - uWorldMin) / uWorldSpan;
      float inBounds =
        smoothstep(0.0, 0.04, wmUV.x) * (1.0 - smoothstep(0.96, 1.0, wmUV.x)) *
        smoothstep(0.0, 0.04, wmUV.y) * (1.0 - smoothstep(0.96, 1.0, wmUV.y));
      float waterSunVis = mix(1.0, texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998)).r, inBounds);

      // Non-repeating 3-scale domain-warped wind swells & silky capillary ripples.
      vec2 wWarp = vec2(gNoise(p * 0.014 + vec2(1.7, -2.3)), gNoise(p * 0.014 - vec2(3.1, 4.2))) * 2.2;
      vec2 uv1 = p * 0.038 + wWarp + vec2(t * 0.14, -t * 0.09);
      vec2 uv2 = p * 0.118 - wWarp * 0.7 + vec2(-t * 0.24, t * 0.19);
      vec2 uv3 = p * 0.295 + vec2(t * 0.36, t * 0.28);
      float e1 = 0.22;
      float n1x = gNoise(uv1 + vec2(e1, 0.0)) - gNoise(uv1 - vec2(e1, 0.0));
      float n1z = gNoise(uv1 + vec2(0.0, e1)) - gNoise(uv1 - vec2(0.0, e1));
      float e2 = 0.24;
      float n2x = (gNoise(uv2 + vec2(e2, 0.0)) - gNoise(uv2 - vec2(e2, 0.0))) * midFade;
      float n2z = (gNoise(uv2 + vec2(0.0, e2)) - gNoise(uv2 - vec2(0.0, e2))) * midFade;
      float e3 = 0.24;
      float n3x = (gNoise(uv3 + vec2(e3, 0.0)) - gNoise(uv3 - vec2(e3, 0.0))) * nearFade;
      float n3z = (gNoise(uv3 + vec2(0.0, e3)) - gNoise(uv3 - vec2(0.0, e3))) * nearFade;

      vec3 N = normalize(vec3(
        n1x * 0.14 + n2x * 0.11 + n3x * 0.07,
        1.0,
        n1z * 0.14 + n2z * 0.11 + n3z * 0.07
      ));

      // Bathymetric glacial fjord water absorption (turquoise shallows -> deep alpine cobalt/sapphire).
      float foamTex = fbm3(p * 0.095 + vec2(t * 0.09, -t * 0.07));
      float depth = max(vDepth + (foamTex - 0.5) * 1.8, 0.0);
      vec3 shallowCol = vec3(0.09, 0.38, 0.39);
      vec3 midCol     = vec3(0.032, 0.165, 0.29);
      vec3 deepCol    = vec3(0.018, 0.075, 0.185);
      vec3 waterBase = mix(shallowCol, midCol, smoothstep(0.3, 6.8, depth));
      waterBase = mix(waterBase, deepCol, smoothstep(5.5, 22.0, depth));
      waterBase *= mix(0.68, 1.0, waterSunVis);

      // Physical Schlick Fresnel sky + dark canyon wall reflections.
      float ndv = max(dot(N, V), 0.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);
      vec3 R = reflect(-V, N);
      R.y = max(R.y, 0.02);
      vec3 skyRefl = evalSkyGradient(R, L);

      // Towering fjord walls cast dark blue-slate silhouette reflection near steep canyon cliffs.
      float nearCliff = clamp(vCliff * (1.0 - smoothstep(2.0, 26.0, depth) * 0.42), 0.0, 1.0);
      vec3 cliffRefl = vec3(0.055, 0.078, 0.165);
      vec3 envRefl = mix(skyRefl, cliffRefl, nearCliff * 0.58);
      vec3 col = mix(waterBase, envRefl, clamp(0.18 + fresnel * 0.78, 0.0, 0.92));

      // Silky shimmering golden sunset reflection trail across the rippling fjord water!
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float glintVis = mix(0.28, 1.0, waterSunVis) * (1.0 - nearCliff * 0.35);
      float sparkle = (pow(ndh, 320.0) * 3.4 + pow(ndh, 64.0) * 0.72 + pow(ndh, 14.0) * 0.18) * glintVis;
      col += vec3(1.06, 0.78, 0.44) * sparkle;

      // Organic lacy shoreline breaking waves & subtle coastal whitewash kissing both canyon walls & island rocks.
      float shoreBand = (1.0 - smoothstep(0.0, 3.8 + foamTex * 3.6, depth)) * smoothstep(-0.6, 0.35, vDepth);
      float waveCrest = sin(depth * 1.65 - t * 2.2 + foamTex * 6.8) * 0.5 + 0.5;
      float surfLines = pow(waveCrest, 4.0) * (1.0 - smoothstep(0.8, 11.5, depth)) * smoothstep(0.28, 0.72, foamTex);
      float foamAmt = clamp(shoreBand * (0.64 + 0.36 * smoothstep(0.24, 0.68, foamTex)) + surfLines * 0.66, 0.0, 0.90);
      vec3 foamCol = mix(vec3(0.62, 0.72, 0.85), vec3(0.97, 0.92, 0.84), waterSunVis * 0.65 + 0.28);
      col = mix(col, foamCol, foamAmt);

      // Horizon-matched atmospheric haze.
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.2);
      vec3 fogCol = mix(vec3(0.28, 0.32, 0.52), vec3(0.95, 0.58, 0.32), sunAlign * 0.82);
      float fog = 1.0 - exp(-dist * 0.00034);
      col = mix(col, fogCol, clamp(fog, 0.0, 0.86));
      col = acesTone(col * 0.96);

      // Feathered shoreline alpha eliminates hard polygon water-cliff cut seams.
      float shoreAlpha = mix(0.28, 0.98, smoothstep(0.0, 2.2, depth));
      gl_FragColor = vec4(col, clamp(max(shoreAlpha, foamAmt * 0.92), 0.0, 0.98));
    }
  `;

  // ---- 6. 3D Volumetric-Style Alpine Valley Cloud Sea & High Sunset Cloud Banners ----
  const CLOUD_VS = `
    attribute vec3 aPos;
    attribute vec2 aUv;
    attribute float aLayer;
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    varying float vLayer;
    void main() {
      vWorldPos = aPos;
      vLayer = aLayer;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const CLOUD_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying float vLayer;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec2 uWorldMin;
    uniform vec2 uWorldSpan;
    uniform sampler2D uWorldMap;
    uniform float uTime;
    ${GLSL_NOISE_AND_ACES}

    void main() {
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec2 p = vWorldPos.xz;
      float dist = length(uCamPos - vWorldPos);
      float isHigh = step(0.5, vLayer);

      // Soft grazing-angle fade prevents horizontal cloud decks from EVER drawing a razor-sharp horizon shelf line!
      float angleFade = smoothstep(0.025, 0.18, abs(V.y));
      if (angleFade < 0.01) discard;

      // Soft terrain-clearance feathering using baked WorldMap height eliminates hard intersection seams on hills & trees!
      vec2 wmUV = (p - uWorldMin) / uWorldSpan;
      float inBounds =
        smoothstep(0.0, 0.03, wmUV.x) * (1.0 - smoothstep(0.97, 1.0, wmUV.x)) *
        smoothstep(0.0, 0.03, wmUV.y) * (1.0 - smoothstep(0.97, 1.0, wmUV.y));
      float terrainH = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998)).b * 620.0 - 30.0;
      float terrainClear = mix(1.0, smoothstep(terrainH + 10.0, terrainH + 74.0, vWorldPos.y), inBounds);

      // Keep low valley mist exclusively in distant outer passes while high clouds float overhead.
      float clearRadius = mix(1750.0, 480.0, isHigh);
      float distMask = smoothstep(clearRadius, clearRadius + 1050.0, dist) * (1.0 - smoothstep(3900.0, 5400.0, dist));
      float envMask = distMask * angleFade * terrainClear;
      if (envMask < 0.01) discard;

      float scale = mix(0.00088, 0.00058, isHigh);
      vec2 drift = vec2(uTime * 2.8, -uTime * 1.4) * scale;
      vec2 q = p * scale + drift + vec2(vLayer * 4.7, -vLayer * 3.1);
      float warp = fbm3(q * 0.85 + vec2(2.1, -3.4));
      float dens = fbm3(q * 1.55 + vec2(warp * 0.75, -warp * 0.55));
      float detail = gNoise(q * 3.8 - drift * 2.0);
      float cloud = dens * 0.70 + detail * 0.30;

      float thresh = mix(0.45, 0.46, isHigh);
      float alpha = smoothstep(thresh, thresh + 0.30, cloud) * envMask * mix(0.48, 0.44, isHigh);
      if (alpha < 0.01) discard;

      float sunAlign = pow(max(dot(-V, L), 0.0), 1.9);
      float rim = clamp((cloud - fbm3((q + L.xz * 0.09) * 1.55)) * 3.4 + 0.48, 0.0, 1.0);
      vec3 shadowCol = mix(vec3(0.36, 0.38, 0.58), vec3(0.30, 0.28, 0.48), isHigh);
      vec3 sunlitCol = mix(vec3(1.08, 0.82, 0.56), vec3(1.12, 0.78, 0.48), isHigh);
      vec3 col = mix(shadowCol, sunlitCol, clamp(rim * 0.55 + sunAlign * 0.68, 0.0, 1.0));
      col = acesTone(col * 0.94);

      gl_FragColor = vec4(col, alpha);
    }
  `;

  // ---- 7. Sleek Emissive / Holographic Ring Shader ----
  const EMISSIVE_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    uniform mat4 uVP;
    uniform mat4 uModel;
    varying vec3 vColor;
    varying vec3 vLocalPos;
    void main() {
      vColor = aCol;
      vLocalPos = aPos;
      gl_Position = uVP * uModel * vec4(aPos, 1.0);
    }
  `;

  const EMISSIVE_FS = `
    precision highp float;
    varying vec3 vColor;
    varying vec3 vLocalPos;
    uniform vec4 uTint;
    uniform float uTime;
    uniform float uPulse;
    void main() {
      float scan = uPulse > 0.5 ? (0.86 + 0.14 * sin(vLocalPos.y * 18.0 - uTime * 5.5)) : 1.0;
      gl_FragColor = vec4(vColor * uTint.rgb * scan, uTint.a);
    }
  `;

  // ---- 8. Additive Optical Light Halo Billboards (PAPI, Threshold, Edge, Beacon) ----
  const HALO_VS = `
    attribute vec2 aQuad;
    uniform mat4 uVP;
    uniform vec3 uWorldPos;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform float uSize;
    varying vec2 vUv;
    void main() {
      vUv = aQuad;
      vec3 wp = uWorldPos + (uCamRight * aQuad.x + uCamUp * aQuad.y) * uSize;
      gl_Position = uVP * vec4(wp, 1.0);
    }
  `;

  const HALO_FS = `
    precision highp float;
    varying vec2 vUv;
    uniform vec4 uColor;
    void main() {
      float r2 = dot(vUv, vUv);
      if (r2 > 1.0) discard;
      float core = exp(-r2 * 14.0);
      float glow = exp(-r2 * 3.8) * 0.45;
      float a = clamp(core + glow, 0.0, 1.0) * uColor.a;
      gl_FragColor = vec4(uColor.rgb * (0.85 + core * 0.55), a);
    }
  `;

  // ---- 9. Wingtip Vapor Trail Shader ----
  const TRAIL_VS = `
    attribute vec3 aPos;
    attribute float aAlpha;
    uniform mat4 uVP;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const TRAIL_FS = `
    precision highp float;
    varying float vAlpha;
    void main() {
      gl_FragColor = vec4(0.98, 0.94, 0.88, vAlpha);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader error: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
    }
    return p;
  }

  function uploadStaticMesh(gl, mesh, useU16Index) {
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    let ibo = null;
    if (mesh.indices) {
      ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, useU16Index ? new Uint16Array(mesh.indices) : mesh.indices, gl.STATIC_DRAW);
    }
    return { vbo, ibo, vertexCount: mesh.vertexCount || 0, indexCount: mesh.indexCount || 0 };
  }

  function createWorldMapTexture(gl, worldMap) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, worldMap.width, worldMap.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, worldMap.data);
    // NPOT-safe WebGL 1.0 parameters (linear filtering, clamp to edge, no mipmaps).
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  function createFoliageTexture(gl, canvas) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true, alpha: false }) ||
               canvas.getContext('experimental-webgl', { antialias: true, preserveDrawingBuffer: true, alpha: false });
    if (!gl) return null;

    const skyProg      = createProgram(gl, SKY_VS, SKY_FS);
    const terrainProg  = createProgram(gl, TERRAIN_VS, TERRAIN_FS);
    const litProg      = createProgram(gl, LIT_VS, LIT_FS);
    const foliageProg  = createProgram(gl, FOLIAGE_VS, FOLIAGE_FS);
    const waterProg    = createProgram(gl, WATER_VS, WATER_FS);
    const cloudProg    = createProgram(gl, CLOUD_VS, CLOUD_FS);
    const emissiveProg = createProgram(gl, EMISSIVE_VS, EMISSIVE_FS);
    const haloProg     = createProgram(gl, HALO_VS, HALO_FS);
    const trailProg    = createProgram(gl, TRAIL_VS, TRAIL_FS);

    // Fullscreen sky quad & billboard halo quad.
    const skyVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    const trailVbo = gl.createBuffer();

    // Build & upload terrain, baked world shadow/AO texture, foliage atlas, water, clouds, runway, jet.
    const terrainBufs = TERRAIN.buildTerrainMesh().chunks.map(function (c) {
      return uploadStaticMesh(gl, c, true);
    });
    const worldMapTex = createWorldMapTexture(gl, TERRAIN.getWorldMap());
    const foliageTex  = createFoliageTexture(gl, TERRAIN.buildFoliageAtlasCanvas());

    const farMtnBuf   = uploadStaticMesh(gl, TERRAIN.buildFarMountainsMesh(), false);
    const waterBufs   = TERRAIN.buildWaterMesh().chunks.map(function (c) {
      return uploadStaticMesh(gl, c, true);
    });
    const rwyData     = TERRAIN.buildRunwayComplex();
    const rwyTarmacBuf   = uploadStaticMesh(gl, rwyData.tarmacMesh, false);
    const rwySolidBuf    = uploadStaticMesh(gl, rwyData.solidMesh, false);
    const rwyEmissiveBuf = uploadStaticMesh(gl, rwyData.emissiveMesh, false);
    const forestBuf   = uploadStaticMesh(gl, TERRAIN.buildForestMesh(), false);
    const bouldersBuf = uploadStaticMesh(gl, TERRAIN.buildBouldersMesh(), false);
    const cloudBuf    = uploadStaticMesh(gl, TERRAIN.buildCloudLayersMesh(), false);
    const ringBuf     = uploadStaticMesh(gl, TERRAIN.buildRingMesh(), false);
    const papiCubeBuf = uploadStaticMesh(gl, TERRAIN.buildUnitCube([1, 1, 1]), false);

    // Swept-wing jet shadow silhouette projected onto RWY 07 deck during flare & rollout.
    const shadowDiscBuf = (function () {
      const verts = [];
      function tri(a, b, c) {
        verts.push(a[0], 0, a[1], 0, 1, 0, 1, 1, 1, b[0], 0, b[1], 0, 1, 0, 1, 1, 1, c[0], 0, c[1], 0, 1, 0, 1, 1, 1);
      }
      tri([0, -1.0], [0.22, 0.15], [-0.22, 0.15]);
      tri([0.22, 0.15], [0, 0.95], [-0.22, 0.15]);
      tri([0, -0.18], [1.05, 0.42], [0.16, 0.46]);
      tri([0, -0.18], [-0.16, 0.46], [-1.05, 0.42]);
      tri([0, 0.55], [0.48, 0.88], [0.12, 0.92]);
      tri([0, 0.55], [-0.12, 0.92], [-0.48, 0.88]);
      return uploadStaticMesh(gl, { vertices: new Float32Array(verts), vertexCount: verts.length / 9 }, false);
    })();

    const jetRaw = AIRCRAFT.buildAircraftMeshes();
    const jetBuf = {
      body:        uploadStaticMesh(gl, jetRaw.body, false),
      canopy:      uploadStaticMesh(gl, jetRaw.canopy, false),
      aileron:     uploadStaticMesh(gl, jetRaw.aileron, false),
      elevator:    uploadStaticMesh(gl, jetRaw.elevator, false),
      airbrake:    uploadStaticMesh(gl, jetRaw.airbrake, false),
      gear:        uploadStaticMesh(gl, jetRaw.gear, false),
      burner:      uploadStaticMesh(gl, jetRaw.burner, false),
      navLights:   uploadStaticMesh(gl, jetRaw.navLights, false),
      cockpitNose: uploadStaticMesh(gl, jetRaw.cockpitNose, false),
    };

    const identityMat = M.mat4Identity();
    const rwyDirXZ    = new Float32Array([CFG.RUNWAY.dir[0], CFG.RUNWAY.dir[2]]);
    const rwyRightXZ  = new Float32Array([CFG.RUNWAY.right[0], CFG.RUNWAY.right[2]]);
    const worldMinXZ  = new Float32Array([CFG.WORLD.minX, CFG.WORLD.minZ]);
    const worldSpanXZ = new Float32Array([CFG.WORLD.maxX - CFG.WORLD.minX, CFG.WORLD.maxZ - CFG.WORLD.minZ]);

    function bindInterleaved(prog, buf) {
      const stride = 36;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.vbo);
      const aPos  = gl.getAttribLocation(prog, 'aPos');
      const aNorm = gl.getAttribLocation(prog, 'aNorm');
      const aCol  = gl.getAttribLocation(prog, 'aCol');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, stride, 0);
      if (aNorm >= 0) {
        gl.enableVertexAttribArray(aNorm);
        gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, stride, 12);
      }
      if (aCol >= 0) {
        gl.enableVertexAttribArray(aCol);
        gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, stride, 24);
      }
    }

    function drawTerrain(buf, vpMat, camPos, isFarRange) {
      gl.useProgram(terrainProg);
      bindInterleaved(terrainProg, buf);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, worldMapTex);
      gl.uniform1i(gl.getUniformLocation(terrainProg, 'uWorldMap'), 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(terrainProg, 'uVP'), false, vpMat);
      gl.uniform3fv(gl.getUniformLocation(terrainProg, 'uCamPos'), camPos);
      gl.uniform3fv(gl.getUniformLocation(terrainProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform3fv(gl.getUniformLocation(terrainProg, 'uRwyCenter'), CFG.RUNWAY.center);
      gl.uniform2fv(gl.getUniformLocation(terrainProg, 'uRwyDir'), rwyDirXZ);
      gl.uniform2fv(gl.getUniformLocation(terrainProg, 'uRwyRight'), rwyRightXZ);
      gl.uniform2fv(gl.getUniformLocation(terrainProg, 'uWorldMin'), worldMinXZ);
      gl.uniform2fv(gl.getUniformLocation(terrainProg, 'uWorldSpan'), worldSpanXZ);
      gl.uniform1f(gl.getUniformLocation(terrainProg, 'uIsFarRange'), isFarRange ? 1.0 : 0.0);
      if (buf.ibo) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.ibo);
        gl.drawElements(gl.TRIANGLES, buf.indexCount, gl.UNSIGNED_SHORT, 0);
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, buf.vertexCount);
      }
    }

    function drawLit(buf, modelMat, vpMat, camPos, surfaceMode) {
      gl.useProgram(litProg);
      bindInterleaved(litProg, buf);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, worldMapTex);
      gl.uniform1i(gl.getUniformLocation(litProg, 'uWorldMap'), 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(litProg, 'uVP'), false, vpMat);
      gl.uniformMatrix4fv(gl.getUniformLocation(litProg, 'uModel'), false, modelMat);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uCamPos'), camPos);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uRwyCenter'), CFG.RUNWAY.center);
      gl.uniform2fv(gl.getUniformLocation(litProg, 'uRwyDir'), rwyDirXZ);
      gl.uniform2fv(gl.getUniformLocation(litProg, 'uRwyRight'), rwyRightXZ);
      gl.uniform2fv(gl.getUniformLocation(litProg, 'uWorldMin'), worldMinXZ);
      gl.uniform2fv(gl.getUniformLocation(litProg, 'uWorldSpan'), worldSpanXZ);
      gl.uniform1f(gl.getUniformLocation(litProg, 'uSurfaceMode'), surfaceMode || 0.0);
      if (buf.ibo) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.ibo);
        gl.drawElements(gl.TRIANGLES, buf.indexCount, gl.UNSIGNED_SHORT, 0);
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, buf.vertexCount);
      }
    }

    function drawFoliage(buf, vpMat, camPos) {
      gl.useProgram(foliageProg);
      bindInterleaved(foliageProg, buf);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, foliageTex);
      gl.uniform1i(gl.getUniformLocation(foliageProg, 'uFoliageTex'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, worldMapTex);
      gl.uniform1i(gl.getUniformLocation(foliageProg, 'uWorldMap'), 1);
      gl.uniformMatrix4fv(gl.getUniformLocation(foliageProg, 'uVP'), false, vpMat);
      gl.uniform3fv(gl.getUniformLocation(foliageProg, 'uCamPos'), camPos);
      gl.uniform3fv(gl.getUniformLocation(foliageProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform2fv(gl.getUniformLocation(foliageProg, 'uWorldMin'), worldMinXZ);
      gl.uniform2fv(gl.getUniformLocation(foliageProg, 'uWorldSpan'), worldSpanXZ);
      gl.drawArrays(gl.TRIANGLES, 0, buf.vertexCount);
    }

    function drawEmissive(buf, modelMat, vpMat, tint, time, pulse) {
      gl.useProgram(emissiveProg);
      bindInterleaved(emissiveProg, buf);
      gl.uniformMatrix4fv(gl.getUniformLocation(emissiveProg, 'uVP'), false, vpMat);
      gl.uniformMatrix4fv(gl.getUniformLocation(emissiveProg, 'uModel'), false, modelMat);
      gl.uniform4fv(gl.getUniformLocation(emissiveProg, 'uTint'), tint);
      gl.uniform1f(gl.getUniformLocation(emissiveProg, 'uTime'), time);
      gl.uniform1f(gl.getUniformLocation(emissiveProg, 'uPulse'), pulse ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, buf.vertexCount);
    }

    function drawHalo(worldPos, col4, size, cam) {
      gl.uniform3fv(gl.getUniformLocation(haloProg, 'uWorldPos'), worldPos);
      gl.uniform4fv(gl.getUniformLocation(haloProg, 'uColor'), col4);
      gl.uniform1f(gl.getUniformLocation(haloProg, 'uSize'), size);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    function computeCamera(state, aspect) {
      const basis = M.basisFromEuler(state.yaw, state.pitch, state.roll);
      let eye, target, up, fovDeg;
      if (state.cameraMode === 'cockpit') {
        eye = [
          state.pos[0] + basis.forward[0] * 2.15 + basis.up[0] * 1.08,
          state.pos[1] + basis.forward[1] * 2.15 + basis.up[1] * 1.08,
          state.pos[2] + basis.forward[2] * 2.15 + basis.up[2] * 1.08,
        ];
        target = M.vec3Add(eye, M.vec3Scale(basis.forward, 80));
        up = basis.up;
        fovDeg = 60;
      } else {
        const speedLag = M.clamp((state.speed - 65) * 0.04, 0, 3.2);
        const flareLow = state.gearDown && state.agl < 22 ? M.smoothstep(22, 6, state.agl) : 0;
        const distBack = 16.8 + speedLag - flareLow * 1.4;
        const heightUp = 5.75 - flareLow * 2.15;
        const rawEye = [
          state.pos[0] - basis.forward[0] * distBack + basis.up[0] * heightUp * 0.45,
          state.pos[1] - basis.forward[1] * distBack + heightUp * 0.82,
          state.pos[2] - basis.forward[2] * distBack + basis.up[2] * heightUp * 0.45,
        ];
        const floorY = Math.max(TERRAIN.sampleTerrainHeight(rawEye[0], rawEye[2]), 0) + 3.2;
        eye = [rawEye[0], Math.max(rawEye[1], floorY), rawEye[2]];
        target = [
          state.pos[0] + basis.forward[0] * 26 + basis.up[0] * 0.9,
          state.pos[1] + basis.forward[1] * 26 + basis.up[1] * 0.9,
          state.pos[2] + basis.forward[2] * 26 + basis.up[2] * 0.9,
        ];
        up = M.vec3Norm([
          basis.up[0] * 0.34,
          0.66 + basis.up[1] * 0.34,
          basis.up[2] * 0.34,
        ]);
        fovDeg = 57 + M.clamp((state.speed - 90) * 0.08, 0, 7);
      }

      const fovRad = fovDeg * CFG.DEG;
      const proj = M.mat4Perspective(fovRad, aspect, 0.6, 5600);
      const view = M.mat4LookAt(eye, target, up);
      const vp = M.mat4Multiply(proj, view);
      const camFwd = M.vec3Norm(M.vec3Sub(target, eye));
      const camRight = M.vec3Norm(M.vec3Cross(camFwd, up));
      const camUp = M.vec3Cross(camRight, camFwd);
      const tanY = Math.tan(fovRad * 0.5);
      return { eye, target, camFwd, camRight, camUp, tanHalfFov: [tanY * aspect, tanY], vp, basis };
    }

    function computePapiWhiteCount(pos) {
      const td = TERRAIN.runwayLocalToWorld(-CFG.RUNWAY.length * 0.5 + 68, 0, 0);
      const horiz = Math.hypot(pos[0] - td[0], pos[2] - td[2]) || 1;
      const deg = Math.atan2(Math.max(pos[1] - td[1], 0), horiz) * CFG.RAD_TO_DEG;
      let whites = 0;
      if (deg > 3.0) whites++;
      if (deg > 3.8) whites++;
      if (deg > 4.6) whites++;
      if (deg > 5.4) whites++;
      return whites;
    }

    function render(state, trails) {
      const width = canvas.width;
      const height = canvas.height;
      gl.viewport(0, 0, width, height);
      gl.clearDepth(1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);

      const cam = computeCamera(state, width / height);
      const time = state.time;

      // 1. Golden-Hour Sunset Sky Dome
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(skyProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
      const skyPos = gl.getAttribLocation(skyProg, 'aPos');
      gl.enableVertexAttribArray(skyPos);
      gl.vertexAttribPointer(skyPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3fv(gl.getUniformLocation(skyProg, 'uCamRight'), cam.camRight);
      gl.uniform3fv(gl.getUniformLocation(skyProg, 'uCamUp'), cam.camUp);
      gl.uniform3fv(gl.getUniformLocation(skyProg, 'uCamFwd'), cam.camFwd);
      gl.uniform2fv(gl.getUniformLocation(skyProg, 'uTanHalfFov'), cam.tanHalfFov);
      gl.uniform3fv(gl.getUniformLocation(skyProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform1f(gl.getUniformLocation(skyProg, 'uTime'), time);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.depthMask(true);

      // 2. Opaque 3-Tier Far Ranges, 4-Chunk Eroded Alpine Terrain, Granite Boulders, Ecological Forest, RWY 07
      drawTerrain(farMtnBuf, cam.vp, cam.eye, true);
      for (let ci = 0; ci < terrainBufs.length; ci++) {
        drawTerrain(terrainBufs[ci], cam.vp, cam.eye, false);
      }
      drawLit(bouldersBuf, identityMat, cam.vp, cam.eye, 0.0);
      drawFoliage(forestBuf, cam.vp, cam.eye);
      drawLit(rwyTarmacBuf, identityMat, cam.vp, cam.eye, 2.0);
      drawLit(rwySolidBuf, identityMat, cam.vp, cam.eye, 0.0);

      // 3. Multi-Scale Bathymetric Fjord Water (2 seamless 1:1 chunks, zero shoreline clipping triangles!)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(waterProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, worldMapTex);
      gl.uniform1i(gl.getUniformLocation(waterProg, 'uWorldMap'), 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(waterProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uCamPos'), cam.eye);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform2fv(gl.getUniformLocation(waterProg, 'uWorldMin'), worldMinXZ);
      gl.uniform2fv(gl.getUniformLocation(waterProg, 'uWorldSpan'), worldSpanXZ);
      gl.uniform1f(gl.getUniformLocation(waterProg, 'uTime'), time);
      const wPos   = gl.getAttribLocation(waterProg, 'aPos');
      const wDepth = gl.getAttribLocation(waterProg, 'aDepth');
      const wCliff = gl.getAttribLocation(waterProg, 'aCliff');
      for (let wi = 0; wi < waterBufs.length; wi++) {
        const wb = waterBufs[wi];
        gl.bindBuffer(gl.ARRAY_BUFFER, wb.vbo);
        gl.enableVertexAttribArray(wPos);
        gl.vertexAttribPointer(wPos, 3, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(wDepth);
        gl.vertexAttribPointer(wDepth, 1, gl.FLOAT, false, 20, 12);
        gl.enableVertexAttribArray(wCliff);
        gl.vertexAttribPointer(wCliff, 1, gl.FLOAT, false, 20, 16);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wb.ibo);
        gl.drawElements(gl.TRIANGLES, wb.indexCount, gl.UNSIGNED_SHORT, 0);
      }

      // 4. 3D Volumetric-Style Distant Alpine Valley Cloud Sea & High Sunset Cloud Banners (soft terrain-feathered!)
      gl.depthMask(false);
      gl.useProgram(cloudProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, worldMapTex);
      gl.uniform1i(gl.getUniformLocation(cloudProg, 'uWorldMap'), 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, cloudBuf.vbo);
      const cPos = gl.getAttribLocation(cloudProg, 'aPos');
      const cUv  = gl.getAttribLocation(cloudProg, 'aUv');
      const cLay = gl.getAttribLocation(cloudProg, 'aLayer');
      gl.enableVertexAttribArray(cPos);
      gl.vertexAttribPointer(cPos, 3, gl.FLOAT, false, 24, 0);
      if (cUv >= 0) {
        gl.enableVertexAttribArray(cUv);
        gl.vertexAttribPointer(cUv, 2, gl.FLOAT, false, 24, 12);
      }
      gl.enableVertexAttribArray(cLay);
      gl.vertexAttribPointer(cLay, 1, gl.FLOAT, false, 24, 20);
      gl.uniformMatrix4fv(gl.getUniformLocation(cloudProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(cloudProg, 'uCamPos'), cam.eye);
      gl.uniform3fv(gl.getUniformLocation(cloudProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform2fv(gl.getUniformLocation(cloudProg, 'uWorldMin'), worldMinXZ);
      gl.uniform2fv(gl.getUniformLocation(cloudProg, 'uWorldSpan'), worldSpanXZ);
      gl.uniform1f(gl.getUniformLocation(cloudProg, 'uTime'), time);
      gl.drawArrays(gl.TRIANGLES, 0, cloudBuf.vertexCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      // 5. Runway Lamps, Dynamic PAPI, Ground-Contact Aircraft Shadow & Optical Light Halos
      drawEmissive(rwyEmissiveBuf, identityMat, cam.vp, [1, 1, 1, 1], time, false);
      const rwyNow = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
      if (rwyNow.onDeck && state.agl < 34) {
        const sFade = 1.0 - M.smoothstep(1.5, 34.0, state.agl);
        const sScale = 1.0 + state.agl * 0.024;
        // Project crisp swept-wing shadow onto sunlit RWY 07 asphalt right beneath & slightly down-sun of the jet.
        const off = M.clamp(state.agl * 0.35, 0.20, 4.8);
        const sPos = [
          state.pos[0] - CFG.SUN_DIR[0] * off,
          CFG.RUNWAY.elevation + 0.38,
          state.pos[2] - CFG.SUN_DIR[2] * off,
        ];
        const yawBasis = M.basisFromEuler(state.yaw, 0, 0);
        const sMat = M.mat4FromBasis(sPos, yawBasis.right, [0, 1, 0], yawBasis.forward, [6.8 * sScale, 1, 7.6 * sScale]);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        drawEmissive(shadowDiscBuf, sMat, cam.vp, [0.01, 0.015, 0.03, 0.78 * sFade], time, false);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      const papiWhites = computePapiWhiteCount(state.pos);
      for (let i = 0; i < rwyData.papiPositions.length; i++) {
        const p = rwyData.papiPositions[i];
        const isWhite = i < papiWhites;
        const pMat = M.mat4FromBasis(p, [1, 0, 0], [0, 1, 0], [0, 0, -1], [0.92, 0.56, 0.92]);
        drawEmissive(papiCubeBuf, pMat, cam.vp, isWhite ? [1.0, 0.96, 0.84, 1.0] : [1.0, 0.18, 0.14, 1.0], time, false);
      }

      // Soft additive optical halos on PAPI, threshold, runway edge, approach bars & tower beacon.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(haloProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
      const hQuad = gl.getAttribLocation(haloProg, 'aQuad');
      gl.enableVertexAttribArray(hQuad);
      gl.vertexAttribPointer(hQuad, 2, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(haloProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(haloProg, 'uCamRight'), cam.camRight);
      gl.uniform3fv(gl.getUniformLocation(haloProg, 'uCamUp'), cam.camUp);
      for (let i = 0; i < rwyData.lightHalos.length; i++) {
        const lh = rwyData.lightHalos[i];
        drawHalo(lh.pos, [lh.col[0], lh.col[1], lh.col[2], 0.52], lh.size, cam);
      }
      for (let i = 0; i < rwyData.papiPositions.length; i++) {
        const isWhite = i < papiWhites;
        const col4 = isWhite ? [1.0, 0.95, 0.82, 0.72] : [1.0, 0.22, 0.16, 0.78];
        drawHalo(rwyData.papiPositions[i], col4, 3.6, cam);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      // 6. VX-7 Aircraft (smooth-lofted PBR airframe + reflective dark-glass canopy + articulated surfaces)
      const jetMat = M.mat4FromBasis(state.pos, cam.basis.right, cam.basis.up, cam.basis.forward);
      if (state.cameraMode === 'cockpit') {
        drawLit(jetBuf.cockpitNose, jetMat, cam.vp, cam.eye, 1.0);
      } else {
        drawLit(jetBuf.body, jetMat, cam.vp, cam.eye, 1.0);
        drawLit(jetBuf.canopy, jetMat, cam.vp, cam.eye, 3.0);

        const ailDefl = state.controlRoll * 0.42;
        const ailL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-3.65, 0.04, 2.08), M.mat4FromRotationX(-ailDefl)));
        const ailR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 3.65, 0.04, 2.08), M.mat4FromRotationX(ailDefl)));
        drawLit(jetBuf.aileron, ailL, cam.vp, cam.eye, 1.0);
        drawLit(jetBuf.aileron, ailR, cam.vp, cam.eye, 1.0);

        const elevDefl = -state.controlPitch * 0.40;
        const elevL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-2.1, 0.08, 5.12), M.mat4FromRotationX(elevDefl)));
        const elevR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 2.1, 0.08, 5.12), M.mat4FromRotationX(elevDefl)));
        drawLit(jetBuf.elevator, elevL, cam.vp, cam.eye, 1.0);
        drawLit(jetBuf.elevator, elevR, cam.vp, cam.eye, 1.0);

        if (state.airbrakeDeploy > 0.03) {
          const brkMat = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(0, 0.56, 1.75), M.mat4FromRotationX(state.airbrakeDeploy * 0.78)));
          drawLit(jetBuf.airbrake, brkMat, cam.vp, cam.eye, 1.0);
        }

        if (state.gearDeploy > 0.05) {
          const gMat = M.mat4Multiply(jetMat, M.mat4FromBasis([0, (1 - state.gearDeploy) * 1.1, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [1, state.gearDeploy, 1]));
          drawLit(jetBuf.gear, gMat, cam.vp, cam.eye, 1.0);
        }

        drawEmissive(jetBuf.navLights, jetMat, cam.vp, [1, 1, 1, 1], time, false);

        // Twin glowing engine exhaust cores & subtle afterburner plumes (scales cleanly with throttle; idle stays subtle).
        if (state.throttle > 0.14 && state.fuel > 0 && !state.crashed) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          gl.depthMask(false);
          const ab = state.throttle > CFG.AIRCRAFT.afterburnerThreshold ? 1.30 : (state.throttle > 0.45 ? 0.62 : 0.24);
          const flicker = 0.90 + 0.18 * Math.sin(time * 48.0);
          const lenScale = (0.18 + state.throttle * 0.85) * ab * flicker;
          const alphaScale = state.throttle > 0.45 ? 0.78 : 0.42;
          for (const side of [-1, 1]) {
            const bLocal = M.mat4FromBasis([side * 1.12, -0.04, 5.20], [1, 0, 0], [0, 1, 0], [0, 0, -1], [0.92, 0.92, lenScale]);
            const bMat = M.mat4Multiply(jetMat, bLocal);
            drawEmissive(jetBuf.burner, bMat, cam.vp, [1.0, 0.78, 0.46, alphaScale], time, false);
          }
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      }

      // 7. Sleek Translucent Holographic Target Rings (render next 2 upcoming rings only -> zero distant clutter!)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const maxRingVis = Math.min(state.nextRing + 2, CFG.RINGS.length);
      for (let i = state.nextRing; i < maxRingVis; i++) {
        const ring = CFG.RINGS[i];
        const isNext = i === state.nextRing;
        const rBasis = M.basisFromEuler(ring.yaw, 0, 0);
        const rMat = M.mat4FromBasis(ring.pos, rBasis.right, rBasis.up, rBasis.forward, [ring.radius, ring.radius, ring.radius]);
        const tint = isNext ? [1.0, 0.88, 0.42, 0.72] : [0.34, 0.96, 0.92, 0.22];
        drawEmissive(ringBuf, rMat, cam.vp, tint, time, true);
      }

      // 8. Soft Wispy Wingtip Vapor Trails (Chase view)
      if (state.cameraMode === 'chase' && trails) {
        const ribbon = trails.buildRibbonVertices(cam.eye);
        if (ribbon.length > 0) {
          gl.useProgram(trailProg);
          gl.bindBuffer(gl.ARRAY_BUFFER, trailVbo);
          gl.bufferData(gl.ARRAY_BUFFER, ribbon, gl.DYNAMIC_DRAW);
          const tPos   = gl.getAttribLocation(trailProg, 'aPos');
          const tAlpha = gl.getAttribLocation(trailProg, 'aAlpha');
          gl.enableVertexAttribArray(tPos);
          gl.vertexAttribPointer(tPos, 3, gl.FLOAT, false, 16, 0);
          gl.enableVertexAttribArray(tAlpha);
          gl.vertexAttribPointer(tAlpha, 1, gl.FLOAT, false, 16, 12);
          gl.uniformMatrix4fv(gl.getUniformLocation(trailProg, 'uVP'), false, cam.vp);
          gl.drawArrays(gl.TRIANGLES, 0, ribbon.length / 4);
        }
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);

      return { cam, papiWhites };
    }

    return { render, computePapiWhiteCount };
  }

  global.SKYWARD_RENDERER = { createRenderer };
})(window);
