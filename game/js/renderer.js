// SKYWARD: Alpine Approach — Zero-dependency WebGL 1.0 cinematic golden-hour renderer:
// Sunset sky dome, stratified rock-fissure alpine terrain, heightmap-reflected glacial fjord water,
// 8-archetype botanical forest, PBR satin-composite/bare-titanium/reflective-glass VX-7 jet & architectural RWY 07 airbase.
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
      vec3 colZenith  = vec3(0.070, 0.130, 0.30);
      vec3 colMid     = vec3(0.26,  0.27,  0.47);
      vec3 colHorizon = vec3(0.94,  0.56,  0.29);
      vec3 colAnti    = vec3(0.40,  0.39,  0.55);
      vec3 horiz      = mix(colAnti, colHorizon, 0.38 + 0.62 * pow(sunDot, 1.15));
      vec3 sky = mix(horiz, colMid, smoothstep(0.0, 0.24, max(h, 0.0)));
      sky = mix(sky, colZenith, smoothstep(0.18, 0.74, max(h, 0.0)));
      if (h < 0.0) {
        sky = mix(horiz * 0.68, vec3(0.10, 0.13, 0.24), smoothstep(0.0, -0.22, h));
      }
      sky += vec3(1.0, 0.60, 0.28) * pow(sunDot, 4.0) * 0.34;
      sky += vec3(1.0, 0.84, 0.56) * pow(sunDot, 38.0) * 0.60;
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

      float disc = smoothstep(0.9987, 0.9995, sunDot);
      sky = mix(sky, vec3(1.16, 1.04, 0.86), disc);

      if (dir.y > 0.008) {
        vec2 uv1 = dir.xz / (dir.y + 0.16) * 0.68 + vec2(uTime * 0.0024, -uTime * 0.0012);
        vec2 warp = vec2(fbm3(uv1 * 0.85 + vec2(3.1, -1.7)), fbm3(uv1 * 0.85 - vec2(2.4, 4.2))) - 0.5;
        float cBase = fbm4(uv1 * 1.15 + warp * 0.70);
        float cBillow = fbm3(uv1 * 2.8 - warp * 0.45);
        float shape = cBase * 0.66 + cBillow * 0.34;
        float altFade = smoothstep(0.008, 0.10, dir.y) * (1.0 - smoothstep(0.46, 0.86, dir.y));
        float cloudMask = smoothstep(0.44, 0.68, shape) * altFade;

        float cTowardSun = fbm3((uv1 + uSunDir.xz * 0.075) * 1.15 + warp * 0.70);
        float rimLit = clamp((cBase - cTowardSun) * 3.4 + 0.46, 0.0, 1.0);
        float scatter = pow(sunDot, 2.0) * 0.60 + pow(sunDot, 10.0) * 0.45;
        vec3 cloudShadow = vec3(0.28, 0.24, 0.44);
        vec3 cloudLit    = vec3(1.10, 0.76, 0.45);
        vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(rimLit * (0.40 + 0.60 * pow(sunDot, 0.85)) + scatter, 0.0, 1.0));
        sky = mix(sky, cloudCol, cloudMask * 0.84);

        vec2 uv2 = dir.xz / (dir.y + 0.26) * 1.25 + vec2(-uTime * 0.0016, uTime * 0.0008);
        float cirrus = smoothstep(0.50, 0.74, fbm3(vec2(uv2.x * 2.3, uv2.y * 0.72))) *
          smoothstep(0.05, 0.22, dir.y) * (1.0 - smoothstep(0.56, 0.92, dir.y));
        vec3 cirrusCol = mix(vec3(0.76, 0.64, 0.78), vec3(1.06, 0.84, 0.55), pow(sunDot, 0.95));
        sky = mix(sky, cirrusCol, cirrus * 0.44);
      }

      sky = acesTone(sky * 0.96);
      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  // ---- 2. Stratified Alpine Rock, Diaclase Fissure & Cornice Snow Terrain Shader (ZERO muddy smear, ZERO clay blobs!) ----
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

    // Non-periodic alpine granite & gneiss geology:
    // (1) steeply folded/tilted tectonic foliation planes (ZERO periodic horizontal zebra stripes!),
    // (2) vertical-to-diagonal glacial diaclase fissures & couloir rock ribs,
    // (3) fine angular cleaved granite grain.
    // Returns vec2(heightRelief, crackOcclusion).
    vec2 evalGeology(vec3 p, vec3 w, float midFade) {
      vec3 q = p + vec3(
        (gNoise(p.xz * 0.0080 + vec2(2.3, -1.7)) - 0.5) * 30.0,
        (gNoise(p.xz * 0.0105 - vec2(4.1,  3.2)) - 0.5) * 26.0,
        (gNoise(p.xz * 0.0080 + vec2(-3.5, 2.8)) - 0.5) * 30.0
      );

      // Tilted non-periodic folded metamorphic foliation (rotated ~28 deg so bedding never forms horizontal stripes!).
      vec3 qFold = vec3(
        q.x * 0.88 - q.y * 0.47,
        q.x * 0.47 + q.y * 0.88,
        q.z
      );
      float folMacro = 1.0 - abs(triNoise(qFold * vec3(0.45, 1.15, 0.45), w, 0.019) * 2.0 - 1.0);
      float folMeso  = 1.0 - abs(triNoise(qFold * vec3(0.65, 1.35, 0.65) + vec3(9.2, -4.1, 7.3), w, 0.056) * 2.0 - 1.0);
      float rockLedge = folMacro * folMacro * 0.58 + folMeso * folMeso * 0.42 * (0.35 + 0.65 * midFade);

      // Steep vertical-to-diagonal tectonic diaclase joints & granite buttress cracks cutting cleanly across foliation!
      vec3 qJoint = vec3(q.x * 0.96 + q.y * 0.14, q.y * 0.24, q.z * 0.96 - q.y * 0.12);
      float jMacro = 1.0 - abs(triNoise(qJoint, w, 0.022) * 2.0 - 1.0);
      float jMeso  = 1.0 - abs(triNoise(qJoint + vec3(13.7, -5.2, 8.1), w, 0.068) * 2.0 - 1.0);
      float joints = jMacro * jMacro * 0.56 + jMeso * jMeso * 0.44 * (0.35 + 0.65 * midFade);

      // High-frequency fractured angular rock micro-grain.
      float grain = triNoise(p - vec3(5.2, 11.4, -8.3), w, 0.175) * (0.30 + 0.70 * midFade);

      float relief = rockLedge * 0.46 + (1.0 - joints) * 0.36 + grain * 0.18;
      float crevice = clamp(pow(joints, 1.65) * 0.72 + pow(1.0 - folMacro, 2.2) * 0.28, 0.0, 1.0);
      return vec2(relief, crevice);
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

      // Sample baked RGBA8 WorldMap (R=sunVis, G=skyAO, B=height, A=snowTrap).
      vec2 wmUV = (wp - uWorldMin) / uWorldSpan;
      float inBounds =
        smoothstep(0.0, 0.035, wmUV.x) * (1.0 - smoothstep(0.965, 1.0, wmUV.x)) *
        smoothstep(0.0, 0.035, wmUV.y) * (1.0 - smoothstep(0.965, 1.0, wmUV.y));
      vec4 wm = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998));

      float farSunVis = smoothstep(-0.10, 0.34, dot(geoN, L)) * (0.48 + 0.52 * ridgeBoost);
      float sunVis = uIsFarRange > 0.5 ? farSunVis : mix(farSunVis, wm.r, inBounds);
      float skyAO  = uIsFarRange > 0.5 ? clamp(0.42 + ridgeBoost * 0.54, 0.32, 1.0) : mix(cavityAO, wm.g, inBounds);
      float snowTrap = uIsFarRange > 0.5 ? clamp(0.55 - ridgeBoost * 0.32, 0.15, 0.85) : mix(0.5, wm.a, inBounds);

      // Analytic RWY 07 island plateau mask.
      vec2 rRel = wp - uRwyCenter.xz;
      float rAlong = dot(rRel, uRwyDir);
      float rAcross = dot(rRel, uRwyRight);
      float islandMask = (1.0 - smoothstep(294.0, 336.0, abs(rAlong))) *
        (1.0 - smoothstep(74.0, 102.0, abs(rAcross - 12.0))) *
        smoothstep(11.4, 13.5, p.y) * (1.0 - smoothstep(15.2, 18.2, p.y)) * (1.0 - uIsFarRange);

      vec3 tw = pow(abs(geoN), vec3(3.5));
      tw = tw / (tw.x + tw.y + tw.z + 0.0001);

      float midFade  = 1.0 - smoothstep(420.0, 2600.0, dist);
      float nearFade = 1.0 - smoothstep(120.0, 880.0, dist);

      float nMacro  = fbm3(wp * 0.0028 + vec2(3.1, -4.7));
      float nCoarse = fbm3(wp * 0.0095 - vec2(1.8, 2.9));
      float triMed  = triNoise(p + vec3(4.2, -7.1, 3.8), tw, 0.044);
      float triFine = triNoise(p - vec3(8.5, 3.3, -6.2), tw, 0.155) * (0.35 + 0.65 * midFade);
      float triMicro = triNoise(p + vec3(2.1, -5.7, 9.4), tw, 0.38) * nearFade;

      // Analytical triplanar gradient normal from stratified bedrock + vertical diaclase joints (crisp close-up cliff faces!).
      vec2 geo0 = evalGeology(p, tw, midFade);
      float rockRel = geo0.x;
      float crevice = geo0.y * (0.42 + 0.58 * midFade);

      float eps = mix(1.4, 7.0, clamp(dist / 2200.0, 0.0, 1.0));
      float rx = evalGeology(p + vec3(eps, 0.0, 0.0), tw, midFade).x - evalGeology(p - vec3(eps, 0.0, 0.0), tw, midFade).x;
      float ry = evalGeology(p + vec3(0.0, eps, 0.0), tw, midFade).x - evalGeology(p - vec3(0.0, eps, 0.0), tw, midFade).x;
      float rz = evalGeology(p + vec3(0.0, 0.0, eps), tw, midFade).x - evalGeology(p - vec3(0.0, 0.0, eps), tw, midFade).x;

      // Wind-carved alpine snow sastrugi & snow-flute ripples.
      vec2 windUV = vec2(wp.x * 0.095 + wp.y * 0.036, wp.y * 0.025 - wp.x * 0.016);
      float sastrugiX = (gNoise(windUV + vec2(0.28, 0.0)) - gNoise(windUV - vec2(0.28, 0.0))) * nearFade;
      float sastrugiZ = (gNoise(windUV + vec2(0.0, 0.28)) - gNoise(windUV - vec2(0.0, 0.28))) * nearFade;

      float rockSteep = smoothstep(0.88, 0.36, geoN.y);
      float distKeep = mix(0.62 + 0.38 * midFade, 0.90, uIsFarRange);
      float bumpAmp = (0.76 + rockSteep * 1.95) * distKeep;
      vec3 rockN = normalize(geoN + vec3(rx, ry * 0.88, rz) * bumpAmp);
      vec3 snowN = normalize(geoN + vec3(rx * mix(0.32, 0.65, uIsFarRange) + sastrugiX * 0.26, ry * 0.24, rz * mix(0.32, 0.65, uIsFarRange) + sastrugiZ * 0.26) * distKeep);

      float effNy = mix(geoN.y, rockN.y, 0.44);

      // 1. Stratified Alpine Granite, Dark Metamorphic Gneiss & Warm Oxidized Mineral Strata Bands (strictly matte!).
      vec3 darkSlate   = vec3(0.135, 0.148, 0.192);
      vec3 midGranite  = vec3(0.275, 0.282, 0.315);
      vec3 paleQuartz  = vec3(0.455, 0.435, 0.410);
      vec3 warmOchre   = vec3(0.460, 0.365, 0.285);
      float strataTone = smoothstep(0.22, 0.78, rockRel);
      vec3 rockCol = mix(darkSlate, midGranite, clamp(strataTone * 0.56 + triMed * 0.44, 0.0, 1.0));
      rockCol = mix(rockCol, paleQuartz, smoothstep(0.54, 0.86, strataTone) * 0.42 + smoothstep(0.56, 0.86, ridgeBoost) * 0.28);
      rockCol = mix(rockCol, warmOchre, smoothstep(0.56, 0.84, nMacro * 0.55 + strataTone * 0.45) * 0.24);
      rockCol *= 0.82 + 0.34 * triFine + 0.20 * (triMicro - 0.5);
      // Darken horizontal bedding recesses & vertical diaclase cracks sharply so cliffs look chiseled & readable!
      rockCol *= 1.0 - crevice * 0.50;

      // 2. Angular Alluvial Talus & Scree Fans below cliffs.
      float talusSig = smoothstep(0.52, 0.76, erosionSig) * smoothstep(0.38, 0.74, geoN.y);
      float highScree = smoothstep(70.0 + nCoarse * 20.0, 114.0 + nCoarse * 18.0, p.y);
      float screeMix = clamp(max(talusSig * 0.88, highScree), 0.0, 1.0);
      vec3 screeCol = mix(vec3(0.21, 0.22, 0.255), vec3(0.39, 0.375, 0.365), triFine * 0.62 + triMed * 0.38);
      screeCol *= 0.84 + 0.32 * (triMicro - 0.5);

      // 3. Boreal Forest Moss Floor -> Subalpine Heather Meadow.
      float groveDapple = gNoise(wp * 0.068 + vec2(nCoarse * 2.2, -nCoarse * 1.9));
      vec3 mossFloor   = vec3(0.075, 0.140, 0.100);
      vec3 alpinePine  = vec3(0.135, 0.230, 0.130);
      vec3 heatherGold = vec3(0.295, 0.285, 0.150);
      vec3 forestCol = mix(mossFloor, alpinePine, groveDapple * 0.58 + triMed * 0.42);
      float subAlpine = smoothstep(42.0, 84.0, p.y) * smoothstep(0.34, 0.72, nCoarse);
      forestCol = mix(forestCol, heatherGold, subAlpine * 0.64);
      forestCol *= 0.84 + 0.32 * triFine;

      vec3 vegCol = mix(forestCol, screeCol, screeMix);

      // Crisp slope + carved bedrock couloir transition between forest/scree and stratified granite cliffs.
      float carvedGully = smoothstep(0.47, 0.24, erosionSig) * 0.28;
      float cliffMix = smoothstep(0.80, 0.54, effNy + (triMed - 0.5) * 0.10 - carvedGully);
      vec3 slopeCol = mix(vegCol, rockCol, cliffMix);

      // 4. Coherent Slope + Cirque + Couloir-Driven Alpine Snowfields (ZERO horizontal barcode/zebra stripes!).
      // Large organic wind-drifted snowfields settle on upper ridges, cirque bowls & couloir chutes while dark fractured rock ribs break cleanly through steep faces!
      float inCouloir = clamp((0.50 - erosionSig) * 2.1 + (snowTrap - 0.50) * 1.4, 0.0, 1.0);
      float driftPatch = fbm3(wp * 0.0068 + vec2(p.y * 0.003, -p.y * 0.002));
      float snowLineAlt = mix(72.0, 112.0, uIsFarRange) + (nMacro - 0.5) * 38.0 + (nCoarse - 0.5) * 24.0 - inCouloir * 34.0;
      float farRockRibs = uIsFarRange * smoothstep(0.38, 0.76, crevice + (1.0 - rockRel) * 0.42) * 0.34;
      float snowSlope = smoothstep(0.47, 0.65, effNy + (driftPatch - 0.48) * 0.24 + inCouloir * 0.20 - crevice * 0.22 - farRockRibs);
      float snowBand = smoothstep(snowLineAlt - 12.0, snowLineAlt + 22.0, p.y) * snowSlope;
      float summitSnow = smoothstep(148.0 + nMacro * 24.0, 224.0, p.y) * smoothstep(mix(0.32, 0.44, uIsFarRange), mix(0.54, 0.68, uIsFarRange), effNy + (driftPatch - 0.5) * 0.18 - crevice * 0.20 - farRockRibs * 0.80);
      float corniceSnow = smoothstep(96.0, 162.0, p.y) * smoothstep(0.58, 0.84, ridgeBoost) * smoothstep(0.38, 0.62, geoN.y) * 0.76;
      float snowAmt = clamp(max(max(snowBand, summitSnow), corniceSnow) * (0.88 + 0.20 * triFine), 0.0, 1.0);

      vec3 snowBase = mix(vec3(0.80, 0.84, 0.90), vec3(0.91, 0.91, 0.92), triMed * 0.5 + ridgeBoost * 0.5);
      snowBase *= 0.93 + 0.11 * (triFine - 0.5) + 0.08 * (triMicro - 0.5);
      slopeCol = mix(slopeCol, snowBase, snowAmt);

      vec3 N = normalize(mix(rockN, snowN, snowAmt));

      // 5. Wet Dark Basalt Coastal Collar right above fjord water (y = 0..4.4m).
      float wetShore = (1.0 - smoothstep(0.3, 4.4, p.y + (triMed - 0.5) * 1.6)) * (1.0 - uIsFarRange);
      vec3 wetBasalt = mix(vec3(0.11, 0.13, 0.165), vec3(0.24, 0.25, 0.27), smoothstep(0.54, 0.86, geoN.y) * 0.55 + triFine * 0.45);
      slopeCol = mix(slopeCol, wetBasalt, wetShore * 0.80);

      // 6. Rich Mottled Alpine Meadow Tussocks, Dry Golden Grass, Gravel Verge & Steep Basalt Sea-Cliff on RWY 07 Promontory!
      float turfMacro  = fbm3(wp * 0.026 + vec2(2.8, -1.5));
      float turfPatch  = fbm3(wp * 0.085 - vec2(4.2, 2.3));
      float turfMed    = gNoise(wp * 0.24 + vec2(-3.1, 4.7));
      float grassBlade = gNoise(wp * 1.55 + vec2(5.4, -2.9)) * nearFade;
      float pebbleGrn  = gNoise(wp * 3.40 - vec2(1.9, 6.2)) * nearFade;
      vec3 turfDark   = vec3(0.145, 0.235, 0.120);
      vec3 turfMid    = vec3(0.275, 0.355, 0.165);
      vec3 turfGold   = vec3(0.485, 0.415, 0.205);
      vec3 turfEarth  = vec3(0.320, 0.285, 0.220);
      vec3 meadowCol  = mix(turfDark, turfMid, smoothstep(0.25, 0.78, turfMacro * 0.55 + turfPatch * 0.45));
      meadowCol = mix(meadowCol, turfGold, smoothstep(0.40, 0.76, turfPatch) * 0.72);
      meadowCol = mix(meadowCol, turfEarth, smoothstep(0.58, 0.86, turfMed) * 0.34);
      float vergeNoise = (turfMed - 0.5) * 14.0;
      float rwyShoulder = (1.0 - smoothstep(276.0, 326.0, abs(rAlong) + vergeNoise)) *
        (1.0 - smoothstep(20.0, 52.0, abs(rAcross) + vergeNoise * 0.65));
      float edgeRock = smoothstep(64.0, 96.0, abs(rAcross - 12.0)) + smoothstep(282.0, 330.0, abs(rAlong));
      vec3 gravelCol = mix(vec3(0.28, 0.28, 0.26), vec3(0.43, 0.41, 0.37), pebbleGrn * 0.6 + turfMed * 0.4);
      meadowCol = mix(meadowCol, gravelCol, clamp(rwyShoulder * (0.54 + 0.36 * turfMed) + edgeRock * 0.58, 0.0, 0.88));
      meadowCol *= 0.76 + 0.34 * grassBlade + 0.20 * (pebbleGrn - 0.5);
      if (islandMask > 0.05) {
        N = normalize(mix(N, normalize(vec3((grassBlade - 0.5) * 0.34, 1.0, (pebbleGrn - 0.5) * 0.34)), islandMask * 0.76));
      }

      // Exposed dark stratified basalt escarpment around the RWY 07 headland rim (kills smooth green potato look!).
      float bluffMask = (1.0 - smoothstep(294.0, 362.0, abs(rAlong))) *
        (1.0 - smoothstep(78.0, 126.0, abs(rAcross - 12.0))) *
        smoothstep(0.6, 12.2, p.y) * (1.0 - islandMask) * (1.0 - uIsFarRange);
      vec3 baseCol = mix(slopeCol, rockCol * 1.12, bluffMask * 0.90);
      baseCol = mix(baseCol, meadowCol, islandMask);

      baseCol *= 0.90 + smoothstep(0.54, 0.88, ridgeBoost) * 0.20;
      float occ = clamp(skyAO * (0.56 + 0.44 * cavityAO) * (1.0 - crevice * 0.32), 0.30, 1.0);

      // ---- Golden-Hour Alpine Lighting: Warm Golden Sun vs Luminous Cool Violet-Blue Shadows ----
      float ndl = max(dot(N, L), 0.0);
      float directSun = ndl * mix(0.10, 1.0, sunVis);
      vec3 sunCol = vec3(1.76, 1.12, 0.57);
      vec3 coolSkyLow  = vec3(0.19, 0.23, 0.44);
      vec3 coolSkyHigh = vec3(0.35, 0.41, 0.67);
      vec3 coolShadow  = mix(coolSkyLow, coolSkyHigh, N.y * 0.5 + 0.5);
      vec3 bounce = vec3(0.24, 0.17, 0.15) * max(dot(N, vec3(-L.x, 0.34, -L.z)), 0.0) * (0.34 + snowAmt * 0.38);
      float shadowLift = 0.95 + snowAmt * 0.28 + islandMask * 0.18;

      vec3 lit = baseCol * (coolShadow * occ * shadowLift + bounce + sunCol * directSun * (0.98 + ridgeBoost * 0.16));

      // Restrained ice-crystal micro-glint on sunlit snow + wet basalt shore sheen (dry rock stays strictly matte!).
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float crystalCell = step(0.86, gNoise(wp * 1.85 + V.xz * 4.8));
      float snowSparkle = snowAmt * sunVis * nearFade * (pow(ndh, 130.0) * 0.035 + pow(ndh, 280.0) * crystalCell * 0.22);
      float shoreSpec   = wetShore * sunVis * pow(ndh, 52.0) * 0.18;
      lit += sunCol * (snowSparkle + shoreSpec);

      // ---- 4-Tier Layered Atmospheric Perspective & Golden-Lavender Valley Mist ----
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.1);
      vec3 hazeCool = vec3(0.31, 0.35, 0.57);
      vec3 hazeWarm = vec3(0.96, 0.60, 0.33);
      vec3 hazeCol  = mix(hazeCool, hazeWarm, sunAlign * 0.82);

      // Distinct stepped aerial perspective separation across the 4 receding alpine cordillera tiers!
      float distDens = uIsFarRange > 0.5 ? 0.00027 : 0.00022;
      float distFog = 1.0 - exp(-dist * distDens);
      float altClear = clamp(p.y / 660.0, 0.0, 1.0);
      float aerialFog = distFog * mix(1.0, 0.58, altClear);

      float heightMist = exp(-max(p.y, 0.0) * 0.0108);
      float valleyMist = (1.0 - exp(-dist * 0.00046)) * heightMist * 0.56;
      float totalFog = clamp(max(aerialFog, valleyMist), 0.0, 0.86);

      vec3 valleyCol = mix(vec3(0.43, 0.43, 0.65), vec3(1.00, 0.70, 0.45), sunAlign * 0.76);
      vec3 mixFogCol = mix(hazeCol, valleyCol, clamp(valleyMist * 1.45, 0.0, 0.68));

      vec3 finalCol = mix(lit, mixFogCol, totalFog);
      finalCol = acesTone(finalCol * 0.94);
      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  // ---- 3. Hard-Surface PBR Shader: Architectural Corrugation, Satin Jet Livery, Bare Titanium, Reflective Glass, Asphalt ----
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
    uniform float uSurfaceMode; // 0=buildings/boulders, 1=jet satin composite/paint, 2=asphalt tarmac, 3=reflective glass, 4=bare brushed titanium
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
      float metallic = 0.0;
      float sunVis = 1.0;

      // Sample world shadow for ground structures, tarmac, and shore boulders.
      if (uSurfaceMode < 0.5 || (uSurfaceMode > 1.5 && uSurfaceMode < 2.5)) {
        vec2 wmUV = (vWorldPos.xz - uWorldMin) / uWorldSpan;
        vec4 wm = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998));
        sunVis = mix(0.42, 1.0, wm.r);
      }

      if (uSurfaceMode > 1.5 && uSurfaceMode < 2.5) {
        // 2: Procedural PBR Runway Asphalt (coarse/fine aggregate, heavy rubber touchdown skid tracks, slab expansion seams).
        vec2 rRel = vWorldPos.xz - uRwyCenter.xz;
        float rAlong = dot(rRel, uRwyDir);
        float rAcross = dot(rRel, uRwyRight);
        float nearFade = 1.0 - smoothstep(120.0, 760.0, dist);
        float aggCoarse = fbm3(vec2(rAlong * 0.14, rAcross * 0.18));
        float aggMicro  = gNoise(vec2(rAlong * 1.85, rAcross * 2.15)) * nearFade;
        float isPaint   = smoothstep(0.60, 0.78, max(baseCol.r, max(baseCol.g, baseCol.b)));

        float skidBand = (1.0 - smoothstep(1.2, 10.2, abs(rAcross))) *
          smoothstep(-236.0, -172.0, rAlong) * (1.0 - smoothstep(-50.0, 52.0, rAlong));
        float skidStripes = gNoise(vec2(rAlong * 0.035, rAcross * 1.45));
        float tarCrack = smoothstep(0.955, 0.992, abs(sin(rAlong * 0.34 + aggCoarse * 0.2))) * 0.10 * nearFade;
        float laneSeam = smoothstep(0.96, 0.994, abs(sin(rAcross * 0.42))) * 0.06 * nearFade;

        baseCol *= 0.85 + 0.26 * aggCoarse + 0.18 * (aggMicro - 0.5);
        baseCol *= 1.0 - (tarCrack + laneSeam) * (1.0 - isPaint * 0.55);
        baseCol *= 1.0 - skidBand * (0.24 + 0.28 * skidStripes) * (1.0 - isPaint * 0.70);

        N = normalize(N + vec3((aggMicro - 0.5) * 0.09, 0.0, (aggCoarse - 0.5) * 0.09) * nearFade);
        specPow = mix(34.0, 18.0, isPaint);
        specAmt = mix(0.22, 0.07, isPaint);
        envMix = mix(0.12, 0.03, isPaint);
      } else if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5) {
        // 1: VX-7 Satin Aerospace Composite & Painted Aluminum (crisp wing/stab/fuselage panel grids, rivet micro-grain, wing-root AO, exhaust soot).
        float pZ1 = smoothstep(0.955, 0.995, abs(sin(vLocalPos.z * 2.45)));
        float pZ2 = smoothstep(0.968, 0.996, abs(sin(vLocalPos.z * 6.20))) * 0.60;
        float pX1 = smoothstep(0.960, 0.995, abs(sin(vLocalPos.x * 2.25)));
        float pX2 = smoothstep(0.972, 0.997, abs(sin(vLocalPos.x * 5.40))) * 0.45;
        float panelLine = max(max(pZ1, pZ2), max(pX1, pX2)) * 0.16;
        // Subtle panel-to-panel tonal sheen variance so wing & stabilator skins read as riveted aerospace alloy sheets!
        float sheetTint = gNoise(floor(vec2(vLocalPos.x * 1.4, vLocalPos.z * 1.1)) + vec2(3.7, 1.9));
        float rivet = gNoise(vec2(vLocalPos.z * 18.0, vLocalPos.x * 18.0));
        float metalGrain = gNoise(vec2(vLocalPos.z * 9.0, vLocalPos.x * 4.5));
        float rootCrease = exp(-abs(abs(vLocalPos.x) - 1.05) * 4.2) * smoothstep(-1.4, 3.6, vLocalPos.z) * smoothstep(0.45, -0.05, abs(vLocalPos.y)) * 0.18;
        float sootAft = smoothstep(2.9, 5.4, vLocalPos.z) * 0.15;
        baseCol *= (1.0 - panelLine - sootAft - rootCrease) * (0.90 + 0.11 * sheetTint + 0.08 * metalGrain + 0.04 * (rivet - 0.5));
        specPow = 86.0;
        specAmt = 0.76;
        envMix = 0.38;
        metallic = 0.28;
      } else if (uSurfaceMode > 2.5 && uSurfaceMode < 3.5) {
        // 3: Glossy Tinted Fighter Canopy Glass & ATC Control Tower Glass (gold-amber stealth coating + crisp sky Fresnel!).
        specPow = 220.0;
        specAmt = 1.65;
        envMix = 0.86;
        metallic = 0.18;
      } else if (uSurfaceMode > 3.5) {
        // 4: Bare Brushed & Heat-Anodized Titanium (aft engine shrouds, 16-petal turkey-feather nozzles, chrome struts!).
        float brush = gNoise(vec2(vLocalPos.z * 28.0, vLocalPos.x * 6.5));
        float petalSeam = smoothstep(0.95, 0.995, abs(sin(atan(vLocalPos.y, vLocalPos.x) * 16.0))) * 0.16;
        // Subtle blue-violet / bronze exhaust thermal anodization near rear nozzle rim.
        float heatBand = smoothstep(4.2, 5.3, vLocalPos.z);
        vec3 heatTint = mix(vec3(1.0), vec3(0.92, 0.88, 1.08), heatBand * 0.55);
        baseCol = baseCol * heatTint * (0.88 + 0.22 * brush) * (1.0 - petalSeam);
        specPow = 128.0;
        specAmt = 1.35;
        envMix = 0.68;
        metallic = 0.85;
      } else {
        // 0: Airport Architectural Structures (corrugated steel siding + concrete weathering) & Fractured Granite Boulders!
        vec2 rRel = vWorldPos.xz - uRwyCenter.xz;
        float rAlong = dot(rRel, uRwyDir);
        float rAcross = dot(rRel, uRwyRight);
        float isAirport = (1.0 - smoothstep(260.0, 320.0, abs(rAlong))) * (1.0 - smoothstep(75.0, 115.0, abs(rAcross - 12.0)));
        float rockTex = fbm3(vWorldPos.xz * 0.22 + vWorldPos.yy * 0.28);
        float microTex = gNoise(vWorldPos.xz * 1.45 + vWorldPos.yy * 1.65);
        // Crisp architectural corrugated steel cladding ribs, vertical panel joints & weathered concrete base splash on hangars/tower!
        float isWall = 1.0 - smoothstep(0.35, 0.72, abs(N.y));
        float ribWave = sin(vWorldPos.y * 6.4) * 0.5 + 0.5;
        float wallJoint = smoothstep(0.93, 0.99, abs(sin(rAlong * 0.52))) * 0.18;
        float groundAO = smoothstep(14.0, 18.8, vWorldPos.y);
        float grime = fbm3(vec2(rAlong * 0.18, vWorldPos.y * 0.35));
        float bldgMod = (0.85 + 0.22 * ribWave) * (1.0 - wallJoint) * mix(0.66, 1.0, groundAO) * (0.88 + 0.22 * grime);
        baseCol *= mix(0.80 + 0.36 * rockTex + 0.12 * (microTex - 0.5), bldgMod, isAirport * isWall);
        specPow = mix(22.0, 42.0, isAirport * isWall);
        specAmt = mix(0.05, 0.18, isAirport * isWall);
        envMix  = mix(0.02, 0.10, isAirport * isWall);
      }

      float ndl = max(dot(N, L), 0.0) * sunVis;
      float ndv = max(dot(N, V), 0.0);
      vec3 sunCol = vec3(1.52, 1.02, 0.56);
      vec3 skyAmb = mix(vec3(0.18, 0.22, 0.40), vec3(0.36, 0.42, 0.62), N.y * 0.5 + 0.5);
      vec3 warmFill = vec3(0.24, 0.17, 0.13) * max(dot(N, vec3(-L.x, 0.28, -L.z)), 0.0) * 0.34;
      vec3 lit = baseCol * (skyAmb * (1.08 - metallic * 0.35) + warmFill + sunCol * ndl);

      // Schlick Fresnel environment reflection + specular highlight (gold-amber optical tint on canopy glass!).
      vec3 R = reflect(-V, N);
      vec3 envRefl = evalSkyGradient(R, L);
      float fresnel = pow(1.0 - ndv, 3.2);
      if (envMix > 0.01) {
        if (uSurfaceMode > 2.5 && uSurfaceMode < 3.5) {
          // Curved fighter glass reflects warm sunset sky + cool zenith with subtle gold-amber optical coating.
          vec3 glassRefl = envRefl * vec3(1.08, 0.96, 0.84) + vec3(0.14, 0.09, 0.04) * (1.0 - ndv);
          float reflWeight = clamp(0.34 + fresnel * 0.62, 0.0, 0.95);
          lit = mix(lit, glassRefl, reflWeight);
        } else if (uSurfaceMode > 3.5) {
          // Bare metallic titanium tints environment reflections by metal albedo.
          float reflWeight = clamp(0.38 + fresnel * 0.54, 0.0, 0.90);
          lit = mix(lit, envRefl * (baseCol * 1.45 + 0.15), reflWeight);
        } else {
          float reflWeight = clamp(envMix * (0.24 + fresnel * 0.92), 0.0, 0.62);
          lit = mix(lit, envRefl, reflWeight);
        }
      }

      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      vec3 specTint = mix(sunCol, sunCol * (baseCol * 1.2 + 0.25), metallic);
      lit += specTint * pow(ndh, specPow) * specAmt * sunVis;

      if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5) {
        // Subtle warm golden rim along aircraft wings & chined fuselage curves.
        lit += vec3(1.0, 0.76, 0.46) * pow(1.0 - ndv, 3.0) * 0.26;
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

  // ---- 4. Alpha-Cutout Ecological Conifer Forest Shader (8 botanical archetypes, vertical AO, backlit needle glow) ----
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

      float ndl = max(dot(N, L) * 0.65 + 0.35, 0.0) * mix(0.24, 1.0, sunVis);
      float backlit = pow(max(dot(-V, L), 0.0), 2.8) * mix(0.22, 1.0, sunVis) * 0.42;

      vec3 col = tex.rgb * vTint;
      vec3 sunCol = vec3(1.62, 1.06, 0.57);
      vec3 ambCol = vec3(0.24, 0.29, 0.46) * max(skyAO, 0.40);
      vec3 lit = col * (ambCol + sunCol * (ndl * 0.94 + backlit));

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

  // ---- 5. Photorealistic Glacial Fjord Water (Heightmap-Traced Mountain Reflections + Fine Calm Wind-Slick Ripples!) ----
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
      float midFade  = 1.0 - smoothstep(240.0, 1900.0, dist);
      float nearFade = 1.0 - smoothstep(120.0, 950.0, dist);
      float t = uTime;

      // Sample mountain cast shadows onto the fjord water surface.
      vec2 wmUV = (p - uWorldMin) / uWorldSpan;
      float inBounds =
        smoothstep(0.0, 0.04, wmUV.x) * (1.0 - smoothstep(0.96, 1.0, wmUV.x)) *
        smoothstep(0.0, 0.04, wmUV.y) * (1.0 - smoothstep(0.96, 1.0, wmUV.y));
      float waterSunVis = mix(1.0, texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998)).r, inBounds);

      // Natural alpine fjord wind-slick streaks: glassy calm bands interwoven with fine capillary wind-gust ripples
      // (eliminates embossed silver-foil oversized waves completely!).
      float windGust = smoothstep(0.28, 0.76, fbm3(p * 0.0042 + vec2(t * 0.015, -t * 0.010)));
      float rippleAmp = mix(0.28, 1.0, windGust);

      vec2 wWarp = vec2(gNoise(p * 0.018 + vec2(1.7, -2.3)), gNoise(p * 0.018 - vec2(3.1, 4.2))) * 1.4;
      vec2 uv1 = p * 0.075 + wWarp + vec2(t * 0.12, -t * 0.08);
      vec2 uv2 = p * 0.220 - wWarp * 0.6 + vec2(-t * 0.22, t * 0.16);
      vec2 uv3 = p * 0.560 + vec2(t * 0.34, t * 0.26);
      float e1 = 0.24;
      float n1x = gNoise(uv1 + vec2(e1, 0.0)) - gNoise(uv1 - vec2(e1, 0.0));
      float n1z = gNoise(uv1 + vec2(0.0, e1)) - gNoise(uv1 - vec2(0.0, e1));
      float e2 = 0.26;
      float n2x = (gNoise(uv2 + vec2(e2, 0.0)) - gNoise(uv2 - vec2(e2, 0.0))) * midFade;
      float n2z = (gNoise(uv2 + vec2(0.0, e2)) - gNoise(uv2 - vec2(0.0, e2))) * midFade;
      float e3 = 0.26;
      float n3x = (gNoise(uv3 + vec2(e3, 0.0)) - gNoise(uv3 - vec2(e3, 0.0))) * nearFade;
      float n3z = (gNoise(uv3 + vec2(0.0, e3)) - gNoise(uv3 - vec2(0.0, e3))) * nearFade;

      // Subtle, physically-scaled water surface slope (no chunky plastic ripples!).
      vec3 N = normalize(vec3(
        (n1x * 0.036 + n2x * 0.032 + n3x * 0.024) * rippleAmp,
        1.0,
        (n1z * 0.036 + n2z * 0.032 + n3z * 0.024) * rippleAmp
      ));

      // Bathymetric glacial fjord water absorption (deep cold sapphire/slate-teal).
      float foamTex = fbm3(p * 0.11 + vec2(t * 0.08, -t * 0.06));
      float depth = max(vDepth + (foamTex - 0.5) * 1.4, 0.0);
      vec3 shallowCol = vec3(0.065, 0.265, 0.295);
      vec3 midCol     = vec3(0.024, 0.118, 0.215);
      vec3 deepCol    = vec3(0.014, 0.056, 0.140);
      vec3 waterBase = mix(shallowCol, midCol, smoothstep(0.25, 6.2, depth));
      waterBase = mix(waterBase, deepCol, smoothstep(5.0, 22.0, depth));
      waterBase *= mix(0.66, 1.0, waterSunVis);

      // Physical Schlick Fresnel + Heightmap-Traced Alpine Mountain Reflection!
      float ndv = max(dot(N, V), 0.0);
      float fresnel = 0.03 + 0.97 * pow(1.0 - ndv, 4.4);
      vec3 R = reflect(-V, N);
      R.y = max(R.y, 0.012);
      vec3 skyRefl = evalSkyGradient(R, L);

      // Soft, wave-perturbed 8-step continuous heightmap mountain reflection (silky & 60fps+ fast!).
      vec2 rHoriz = normalize(R.xz + N.xz * 4.2 + vec2(1e-5, 0.0));
      float rSlope = max(R.y + (N.x + N.z) * 0.12, 0.015) / max(length(R.xz), 0.001);
      float mtnOcc = 0.0;
      float mtnHAcc = 0.0;
      float mtnSunAcc = 0.0;
      float mtnDistAcc = 0.0;
      float wSum = 0.001;
      float stepD = 30.0;
      for (int s = 0; s < 8; s++) {
        vec2 sp = p + rHoriz * stepD;
        vec2 suv = (sp - uWorldMin) / uWorldSpan;
        if (suv.x > 0.01 && suv.x < 0.99 && suv.y > 0.01 && suv.y < 0.99) {
          vec4 swm = texture2D(uWorldMap, suv);
          float sh = swm.b * 620.0 - 30.0;
          float rayY = stepD * rSlope;
          float occ = smoothstep(-26.0, 62.0, sh - rayY) * (1.0 - mtnOcc * 0.72);
          if (occ > 0.01) {
            mtnOcc = max(mtnOcc, smoothstep(-24.0, 58.0, sh - rayY));
            mtnHAcc += sh * occ;
            mtnSunAcc += swm.r * occ;
            mtnDistAcc += stepD * occ;
            wSum += occ;
          }
        }
        stepD = stepD * 1.48 + 22.0;
      }

      float avgH = mtnHAcc / wSum;
      float avgSun = mtnSunAcc / wSum;
      float avgDist = mtnDistAcc / wSum;

      // Liquid shimmering mountain reflection (cool deep violet-indigo cliff vs warm golden snow peak, smoothly rippled).
      float reflSnow = smoothstep(76.0, 170.0, avgH);
      float reflRipple = 0.93 + 0.14 * gNoise(p * 0.16 + vec2(t * 0.18, -t * 0.14));
      vec3 reflRockCol = mix(vec3(0.055, 0.075, 0.155), vec3(0.24, 0.20, 0.19), avgSun * 0.72) * reflRipple;
      vec3 reflSnowCol = mix(vec3(0.18, 0.22, 0.36), vec3(0.66, 0.52, 0.40), avgSun * 0.84) * reflRipple;
      vec3 mtnRefl = mix(reflRockCol, reflSnowCol, reflSnow);
      float reflFog = 1.0 - exp(-avgDist * 0.00058);
      mtnRefl = mix(mtnRefl, skyRefl * 0.72, clamp(reflFog * 0.58 + rippleAmp * 0.20, 0.0, 0.78));

      float nearCliff = clamp(vCliff * (1.0 - smoothstep(1.5, 22.0, depth) * 0.45), 0.0, 1.0);
      float reflBlend = clamp(max(mtnOcc * 0.82, nearCliff * 0.48), 0.0, 0.86);
      vec3 envRefl = mix(skyRefl, mtnRefl, reflBlend);
      vec3 col = mix(waterBase, envRefl, clamp(0.14 + fresnel * 0.80, 0.0, 0.90));

      // Restrained, fine-grained golden sunset glint path (strictly occluded by cast shadows & reflected mountains).
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float glintVis = mix(0.18, 1.0, waterSunVis) * (1.0 - mtnOcc * 0.68) * (1.0 - nearCliff * 0.40);
      float fineSparkle = (pow(ndh, 520.0) * 1.45 + pow(ndh, 110.0) * 0.26 + pow(ndh, 24.0) * 0.05) * glintVis;
      col += vec3(1.04, 0.74, 0.40) * fineSparkle;

      // Broken organic fBm-modulated coastal surf wisps (eliminates rigid uniform white shoreline ribbon!) + dark wet-shore edge.
      float foamPatch = fbm3(p * 0.042 + vec2(-2.4, 5.1));
      float foamBreak = smoothstep(0.36, 0.74, foamPatch * 0.65 + foamTex * 0.35);
      float shoreBand = (1.0 - smoothstep(0.0, 1.6 + foamTex * 2.4, depth)) * smoothstep(-0.35, 0.20, vDepth) * foamBreak;
      float waveCrest = sin(depth * 2.2 - t * 2.0 + foamTex * 7.2) * 0.5 + 0.5;
      float surfLines = pow(waveCrest, 5.5) * (1.0 - smoothstep(0.4, 6.2, depth)) * smoothstep(0.44, 0.78, foamTex) * foamBreak;
      float foamAmt = clamp(shoreBand * 0.68 + surfLines * 0.42, 0.0, 0.72);
      vec3 foamCol = mix(vec3(0.56, 0.66, 0.80), vec3(0.92, 0.88, 0.82), waterSunVis * 0.60 + 0.28);
      col = mix(col, foamCol, foamAmt);

      float sunAlign = pow(max(dot(-V, L), 0.0), 2.2);
      vec3 fogCol = mix(vec3(0.28, 0.32, 0.52), vec3(0.95, 0.58, 0.32), sunAlign * 0.82);
      float fog = 1.0 - exp(-dist * 0.00034);
      col = mix(col, fogCol, clamp(fog, 0.0, 0.86));
      col = acesTone(col * 0.95);

      float shoreAlpha = mix(0.24, 0.98, smoothstep(0.0, 1.9, depth));
      gl_FragColor = vec4(col, clamp(max(shoreAlpha, foamAmt * 0.88), 0.0, 0.98));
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

      float angleFade = smoothstep(0.025, 0.18, abs(V.y));
      if (angleFade < 0.01) discard;

      vec2 wmUV = (p - uWorldMin) / uWorldSpan;
      float inBounds =
        smoothstep(0.0, 0.03, wmUV.x) * (1.0 - smoothstep(0.97, 1.0, wmUV.x)) *
        smoothstep(0.0, 0.03, wmUV.y) * (1.0 - smoothstep(0.97, 1.0, wmUV.y));
      float terrainH = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998)).b * 620.0 - 30.0;
      float terrainClear = mix(1.0, smoothstep(terrainH + 10.0, terrainH + 74.0, vWorldPos.y), inBounds);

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
      float alpha = smoothstep(thresh, thresh + 0.30, cloud) * envMask * mix(0.46, 0.42, isHigh);
      if (alpha < 0.01) discard;

      float sunAlign = pow(max(dot(-V, L), 0.0), 1.9);
      float rim = clamp((cloud - fbm3((q + L.xz * 0.09) * 1.55)) * 3.4 + 0.48, 0.0, 1.0);
      vec3 shadowCol = mix(vec3(0.36, 0.38, 0.58), vec3(0.30, 0.28, 0.48), isHigh);
      vec3 sunlitCol = mix(vec3(1.06, 0.80, 0.54), vec3(1.10, 0.76, 0.46), isHigh);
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

  // ---- 8. Crisp Aviation Optical Light Halo Billboards (Restrained, Saturated — ZERO overexposed white blobs!) ----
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
      float core = exp(-r2 * 18.0);
      float glow = exp(-r2 * 4.5) * 0.34;
      float a = clamp(core + glow, 0.0, 1.0) * uColor.a;
      gl_FragColor = vec4(uColor.rgb * (0.78 + core * 0.36), a);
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

    const skyVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    const trailVbo = gl.createBuffer();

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
    const rwyGlassBuf    = uploadStaticMesh(gl, rwyData.glassMesh, false);
    const rwyEmissiveBuf = uploadStaticMesh(gl, rwyData.emissiveMesh, false);
    const forestBuf   = uploadStaticMesh(gl, TERRAIN.buildForestMesh(), false);
    const bouldersBuf = uploadStaticMesh(gl, TERRAIN.buildBouldersMesh(), false);
    const cloudBuf    = uploadStaticMesh(gl, TERRAIN.buildCloudLayersMesh(), false);
    const ringBuf     = uploadStaticMesh(gl, TERRAIN.buildRingMesh(), false);
    const papiCubeBuf = uploadStaticMesh(gl, TERRAIN.buildUnitCube([1, 1, 1]), false);

    // Swept-wing jet shadow silhouette projected cleanly onto RWY 07 asphalt during flare & rollout.
    const shadowDiscBuf = (function () {
      const verts = [];
      function tri(a, b, c) {
        verts.push(a[0], 0, a[1], 0, 1, 0, 1, 1, 1, b[0], 0, b[1], 0, 1, 0, 1, 1, 1, c[0], 0, c[1], 0, 1, 0, 1, 1, 1);
      }
      tri([0, -1.0], [0.20, 0.14], [-0.20, 0.14]);
      tri([0.20, 0.14], [0, 0.90], [-0.20, 0.14]);
      tri([0, -0.18], [0.98, 0.36], [0.16, 0.44]);
      tri([0, -0.18], [-0.16, 0.44], [-0.98, 0.36]);
      tri([0, 0.50], [0.46, 0.82], [0.12, 0.88]);
      tri([0, 0.50], [-0.12, 0.88], [-0.46, 0.82]);
      return uploadStaticMesh(gl, { vertices: new Float32Array(verts), vertexCount: verts.length / 9 }, false);
    })();

    const jetRaw = AIRCRAFT.buildAircraftMeshes();
    const jetBuf = {
      body:        uploadStaticMesh(gl, jetRaw.body, false),
      titanium:    uploadStaticMesh(gl, jetRaw.titanium, false),
      canopy:      uploadStaticMesh(gl, jetRaw.canopy, false),
      aileronL:    uploadStaticMesh(gl, jetRaw.aileronL, false),
      aileronR:    uploadStaticMesh(gl, jetRaw.aileronR, false),
      flapL:       uploadStaticMesh(gl, jetRaw.flapL, false),
      flapR:       uploadStaticMesh(gl, jetRaw.flapR, false),
      elevatorL:   uploadStaticMesh(gl, jetRaw.elevatorL, false),
      elevatorR:   uploadStaticMesh(gl, jetRaw.elevatorR, false),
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

    function drawHalo(worldPos, col4, size) {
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
        const distBack = 16.5 + speedLag - flareLow * 1.2;
        const heightUp = 5.65 - flareLow * 2.10;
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
      const proj = M.mat4Perspective(fovRad, aspect, 0.45, 5800);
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

      // 2. Opaque 4-Tier Cordilleras, 6-Chunk Stratified Eroded Alpine Terrain, Granite Boulder Clusters, 8-Species Forest, RWY 07 Airbase
      drawTerrain(farMtnBuf, cam.vp, cam.eye, true);
      for (let ci = 0; ci < terrainBufs.length; ci++) {
        drawTerrain(terrainBufs[ci], cam.vp, cam.eye, false);
      }
      drawLit(bouldersBuf, identityMat, cam.vp, cam.eye, 0.0);
      drawFoliage(forestBuf, cam.vp, cam.eye);
      drawLit(rwyTarmacBuf, identityMat, cam.vp, cam.eye, 2.0);
      drawLit(rwySolidBuf, identityMat, cam.vp, cam.eye, 0.0);
      drawLit(rwyGlassBuf, identityMat, cam.vp, cam.eye, 3.0);

      // 3. Photorealistic Heightmap-Reflected Glacial Fjord Water (6 seamless Uint16 chunks)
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
        if (wb.indexCount === 0) continue;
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

      // 4. 3D Volumetric-Style Distant Alpine Valley Cloud Sea & High Sunset Cloud Banners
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

      // 5. Runway Lamps, Crisp Saturated PAPI Optics, Dual-Layer Aircraft Ground Shadow & Pinpoint Halos
      drawEmissive(rwyEmissiveBuf, identityMat, cam.vp, [1, 1, 1, 1], time, false);
      const rwyNow = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
      if (rwyNow.onDeck && state.agl < 36) {
        const sFade = 1.0 - M.smoothstep(0.5, 36.0, state.agl);
        const sScale = 1.0 + state.agl * 0.025;
        const yawBasis = M.basisFromEuler(state.yaw, 0, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        // Layer A: Grounding ambient-occlusion contact shadow directly beneath fuselage & landing gear!
        const cPos = [state.pos[0], CFG.RUNWAY.elevation + 0.37, state.pos[2]];
        const cMat = M.mat4FromBasis(cPos, yawBasis.right, [0, 1, 0], yawBasis.forward, [6.2 * sScale, 1, 7.0 * sScale]);
        drawEmissive(shadowDiscBuf, cMat, cam.vp, [0.01, 0.015, 0.025, 0.62 * sFade], time, false);
        // Layer B: Directional golden-hour sun-cast silhouette offset down-sun onto the tarmac!
        const off = M.clamp(state.agl * 0.55, 0.4, 7.5);
        const sPos = [
          state.pos[0] - CFG.SUN_DIR[0] * off,
          CFG.RUNWAY.elevation + 0.36,
          state.pos[2] - CFG.SUN_DIR[2] * off,
        ];
        const sMat = M.mat4FromBasis(sPos, yawBasis.right, [0, 1, 0], yawBasis.forward, [6.8 * sScale, 1, 7.8 * sScale]);
        drawEmissive(shadowDiscBuf, sMat, cam.vp, [0.015, 0.02, 0.035, 0.44 * sFade], time, false);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // Crisp saturated PAPI optical lenses inside baffled matte-black hoods (distinct pure aviation White vs vivid Red!).
      const papiWhites = computePapiWhiteCount(state.pos);
      for (let i = 0; i < rwyData.papiPositions.length; i++) {
        const p = rwyData.papiPositions[i];
        const isWhite = i < papiWhites;
        const pMat = M.mat4FromBasis(p, CFG.RUNWAY.right, [0, 1, 0], CFG.RUNWAY.dir, [0.56, 0.30, 0.18]);
        drawEmissive(papiCubeBuf, pMat, cam.vp, isWhite ? [1.0, 0.99, 0.94, 1.0] : [1.0, 0.12, 0.08, 1.0], time, false);
      }

      // Restrained pinpoint additive optical halos on PAPI, threshold, runway edge, approach trestle & tower beacon.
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
        drawHalo(lh.pos, [lh.col[0], lh.col[1], lh.col[2], 0.36], lh.size);
      }
      for (let i = 0; i < rwyData.papiPositions.length; i++) {
        const isWhite = i < papiWhites;
        const col4 = isWhite ? [1.0, 0.98, 0.90, 0.72] : [1.0, 0.14, 0.10, 0.84];
        drawHalo(rwyData.papiPositions[i], col4, 2.55);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      // 6. VX-7 Aircraft (spline-lofted satin composite + bare titanium nozzles/hardware + gold-tinted reflective canopy + symmetric flaps/gear/airbrake!)
      const jetMat = M.mat4FromBasis(state.pos, cam.basis.right, cam.basis.up, cam.basis.forward);
      if (state.cameraMode === 'cockpit') {
        drawLit(jetBuf.cockpitNose, jetMat, cam.vp, cam.eye, 1.0);
      } else {
        drawLit(jetBuf.body, jetMat, cam.vp, cam.eye, 1.0);
        drawLit(jetBuf.titanium, jetMat, cam.vp, cam.eye, 4.0);
        drawLit(jetBuf.canopy, jetMat, cam.vp, cam.eye, 3.0);

        // Symmetric swept trailing-edge landing flaps (zero Z-fighting, deflect downward up to 28 deg when gear is down!).
        const flapDefl = state.gearDeploy * 0.48;
        const flapL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-2.02, 0.06, 2.12), M.mat4FromRotationX(-flapDefl)));
        const flapR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 2.02, 0.06, 2.12), M.mat4FromRotationX(-flapDefl)));
        drawLit(jetBuf.flapL, flapL, cam.vp, cam.eye, 1.0);
        drawLit(jetBuf.flapR, flapR, cam.vp, cam.eye, 1.0);

        // Symmetric swept outboard ailerons.
        const ailDefl = state.controlRoll * 0.42;
        const ailL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-3.96, 0.07, 2.28), M.mat4FromRotationX(-ailDefl)));
        const ailR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 3.96, 0.07, 2.28), M.mat4FromRotationX(ailDefl)));
        drawLit(jetBuf.aileronL, ailL, cam.vp, cam.eye, 1.0);
        drawLit(jetBuf.aileronR, ailR, cam.vp, cam.eye, 1.0);

        // Symmetric swept horizontal elevators.
        const elevDefl = -state.controlPitch * 0.40;
        const elevL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-2.12, 0.06, 4.94), M.mat4FromRotationX(elevDefl)));
        const elevR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 2.12, 0.06, 4.94), M.mat4FromRotationX(elevDefl)));
        drawLit(jetBuf.elevatorL, elevL, cam.vp, cam.eye, 1.0);
        drawLit(jetBuf.elevatorR, elevR, cam.vp, cam.eye, 1.0);

        // Visibly articulated beveled dorsal speedbrake + dual chrome hydraulic actuators (completely flush/hidden when retracted!).
        if (state.airbrakeDeploy > 0.03) {
          const brkMat = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(0, 0.80, 1.32), M.mat4FromRotationX(state.airbrakeDeploy * 0.98)));
          drawLit(jetBuf.airbrake, brkMat, cam.vp, cam.eye, 4.0);
        }

        // Retractable tricycle landing gear (struts, chrome pistons, braces, open bay doors, beveled wheels).
        if (state.gearDeploy > 0.05) {
          const gMat = M.mat4Multiply(jetMat, M.mat4FromBasis([0, (1 - state.gearDeploy) * 1.1, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [1, state.gearDeploy, 1]));
          drawLit(jetBuf.gear, gMat, cam.vp, cam.eye, 4.0);
        }

        drawEmissive(jetBuf.navLights, jetMat, cam.vp, [1, 1, 1, 1], time, false);

        // Twin glowing engine exhaust cores & afterburner plumes (strictly off/cool at idle flare throttle <= 0.32!).
        if (state.throttle > 0.32 && state.fuel > 0 && !state.crashed) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          gl.depthMask(false);
          const thrNorm = M.clamp((state.throttle - 0.32) / 0.68, 0, 1);
          const ab = state.throttle > CFG.AIRCRAFT.afterburnerThreshold ? 1.25 : 0.62;
          const flicker = 0.90 + 0.16 * Math.sin(time * 48.0);
          const lenScale = (0.14 + Math.pow(thrNorm, 1.35) * 0.92) * ab * flicker;
          const alphaScale = Math.pow(thrNorm, 1.25) * 0.72;
          for (const side of [-1, 1]) {
            const bLocal = M.mat4FromBasis([side * 0.78, -0.02, 5.26], [1, 0, 0], [0, 1, 0], [0, 0, -1], [0.86, 0.86, lenScale]);
            const bMat = M.mat4Multiply(jetMat, bLocal);
            drawEmissive(jetBuf.burner, bMat, cam.vp, [1.0, 0.72, 0.38, alphaScale], time, false);
          }
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      }

      // 7. Sleek Translucent Holographic Target Rings (render next 2 upcoming rings subtly without cluttering landscape!)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const maxRingVis = Math.min(state.nextRing + 2, CFG.RINGS.length);
      for (let i = state.nextRing; i < maxRingVis; i++) {
        const ring = CFG.RINGS[i];
        const isNext = i === state.nextRing;
        const rBasis = M.basisFromEuler(ring.yaw, 0, 0);
        const rMat = M.mat4FromBasis(ring.pos, rBasis.right, rBasis.up, rBasis.forward, [ring.radius, ring.radius, ring.radius]);
        const tint = isNext ? [1.0, 0.86, 0.42, 0.48] : [0.34, 0.96, 0.92, 0.15];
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
