// SKYWARD: Alpine Approach — Zero-dependency WebGL 1.0 cinematic golden-hour renderer:
// Sunset sky dome, stratified rock-fissure alpine terrain, heightmap-reflected glacial fjord water,
// 8-archetype botanical forest, PBR satin-composite/bare-titanium/reflective-glass VX-7 jet & architectural RWY 07 airbase.
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const TERRAIN = global.SKYWARD_TERRAIN;
  const TREES = global.SKYWARD_TREES;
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
    vec3 evalSkyGradient(vec3 dir, vec3 sunDir, vec3 wW) {
      float h = clamp(dir.y, -0.25, 1.0);
      float sunDot = max(dot(dir, sunDir), 0.0);

      // 1. Sunset Golden Hour palette
      vec3 sZen   = vec3(0.070, 0.130, 0.30);
      vec3 sMid   = vec3(0.26,  0.27,  0.47);
      vec3 sHor   = vec3(0.94,  0.56,  0.29);
      vec3 sAnti  = vec3(0.40,  0.39,  0.55);
      vec3 sH     = mix(sAnti, sHor, 0.38 + 0.62 * pow(sunDot, 1.15));
      vec3 skySun = mix(sH, sMid, smoothstep(0.0, 0.24, max(h, 0.0)));
      skySun = mix(skySun, sZen, smoothstep(0.18, 0.74, max(h, 0.0)));
      if (h < 0.0) skySun = mix(sH * 0.68, vec3(0.10, 0.13, 0.24), smoothstep(0.0, -0.22, h));
      skySun += vec3(1.0, 0.60, 0.28) * pow(sunDot, 4.0) * 0.34;
      skySun += vec3(1.0, 0.84, 0.56) * pow(sunDot, 38.0) * 0.60;

      // 2. Cloudy / Alpine Cloud Sea overcast palette (luminous silver-slate with subtle warm horizon break)
      vec3 cZen   = vec3(0.19, 0.26, 0.38);
      vec3 cMid   = vec3(0.42, 0.49, 0.59);
      vec3 cHor   = vec3(0.76, 0.78, 0.81);
      vec3 cAnti  = vec3(0.56, 0.62, 0.70);
      vec3 cH     = mix(cAnti, cHor, 0.45 + 0.55 * pow(sunDot, 1.3));
      vec3 skyCld = mix(cH, cMid, smoothstep(0.0, 0.28, max(h, 0.0)));
      skyCld = mix(skyCld, cZen, smoothstep(0.24, 0.82, max(h, 0.0)));
      if (h < 0.0) skyCld = mix(cH * 0.72, vec3(0.24, 0.29, 0.38), smoothstep(0.0, -0.22, h));
      skyCld += vec3(0.88, 0.86, 0.82) * pow(sunDot, 5.0) * 0.20;

      // 3. Aurora Polar Night palette (deep arctic indigo zenith + luminous emerald-teal horizon airglow + moonlight halo)
      vec3 aZen   = vec3(0.012, 0.024, 0.062);
      vec3 aMid   = vec3(0.026, 0.056, 0.115);
      vec3 aHor   = vec3(0.052, 0.135, 0.190);
      vec3 skyAur = mix(aHor, aMid, smoothstep(0.0, 0.24, max(h, 0.0)));
      skyAur = mix(skyAur, aZen, smoothstep(0.18, 0.78, max(h, 0.0)));
      if (h < 0.0) skyAur = mix(aHor * 0.60, vec3(0.010, 0.020, 0.048), smoothstep(0.0, -0.22, h));
      skyAur += vec3(0.32, 0.48, 0.74) * pow(sunDot, 8.0) * 0.20;
      skyAur += vec3(0.74, 0.84, 0.98) * pow(sunDot, 64.0) * 0.34;

      return skySun * wW.x + skyCld * wW.y + skyAur * wW.z;
    }

    // Multi-layered flowing Aurora Borealis curtains arcing majestically right across the alpine canyon sky notch & fjord water!
    vec3 evalAuroraCurtains(vec3 dir, float time) {
      if (dir.y < 0.015) return vec3(0.0);
      float elevFade = smoothstep(0.020, 0.095, dir.y) * (1.0 - smoothstep(0.56, 0.92, dir.y));
      vec2 p = dir.xz / (dir.y + 0.14);
      // Fjord viewing frame: along runs out over RWY 07 & far snow peaks; across sweeps left-to-right across the sky!
      float along  = dot(p, vec2(0.94, -0.34));
      float across = dot(p, vec2(0.34,  0.94));
      vec3 accum = vec3(0.0);
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        // Place 3 sweeping undulating aurora curtains cleanly spanning dir.y = 0.06..0.38 above the peaks!
        float centerAlong = 2.05 + fi * 1.15;
        float wave1 = sin(across * (0.72 + fi * 0.24) + time * (0.28 + fi * 0.06) + fi * 1.8) * 0.62;
        float wave2 = sin(across * (1.85 - fi * 0.30) - time * (0.20 + fi * 0.05) + along * 0.32) * 0.28;
        float fold = along - (centerAlong + wave1 + wave2);
        float ribbon = exp(-fold * fold * (5.2 - fi * 0.80));
        // Sharp vertical magnetic-field curtain rays & luminous green lower border!
        float rayWarp = across * 4.8 + wave1 * 2.6 + time * 0.22 + fi * 3.1;
        float streaks = 0.28 + 0.72 * fbm3(vec2(rayWarp, dir.y * 2.6 - time * 0.08));
        float fineRay = 0.38 + 0.62 * pow(0.5 + 0.5 * sin(across * 16.5 + wave1 * 5.6 - time * 1.15 + fi * 2.2), 1.9);
        // Realistic vertical emission gradient: bright glowing emerald bottom -> cyan mid -> subtle violet upper veil!
        float vGrad = clamp((dir.y - 0.04) / 0.32, 0.0, 1.0);
        vec3 colBot = vec3(0.10, 1.28, 0.62);
        vec3 colMid = vec3(0.12, 0.96, 0.94);
        vec3 colTop = vec3(0.54, 0.28, 0.98);
        vec3 cBand = mix(colBot, colMid, smoothstep(0.12, 0.52, vGrad));
        cBand = mix(cBand, colTop, smoothstep(0.56, 0.98, vGrad));
        float lowerRim = exp(-pow((vGrad - 0.14) / 0.16, 2.0)) * 0.58;
        float weight = (1.10 - fi * 0.14) * ribbon * streaks * fineRay * (0.72 + lowerRim);
        accum += cBand * weight;
      }
      return accum * elevFade * 1.38;
    }

    vec3 evalHazeColor(vec3 viewDir, vec3 sunDir, vec3 wW) {
      float sunAlign = pow(max(dot(-viewDir, sunDir), 0.0), 2.1);
      vec3 hSun = mix(vec3(0.30, 0.35, 0.60), vec3(0.98, 0.62, 0.35), sunAlign * 0.84);
      vec3 hCld = mix(vec3(0.46, 0.52, 0.62), vec3(0.76, 0.78, 0.82), sunAlign * 0.55 + 0.25);
      vec3 hAur = mix(vec3(0.032, 0.068, 0.125), vec3(0.065, 0.185, 0.205), sunAlign * 0.45 + 0.30);
      return hSun * wW.x + hCld * wW.y + hAur * wW.z;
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
    uniform vec3 uWeatherW;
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

    vec3 evalStarfield(vec3 dir, float time) {
      if (dir.y < 0.02) return vec3(0.0);
      float az = atan(dir.z, dir.x);
      float el = asin(clamp(dir.y, -1.0, 1.0));
      vec2 suv = vec2(az * 38.0, el * 38.0);
      vec2 cell = floor(suv);
      vec2 f = fract(suv) - 0.5;
      vec2 rnd = hash22(cell);
      vec2 offset = (rnd - 0.5) * 0.68;
      float d = length(f - offset);
      float bright = step(0.80, rnd.x) * smoothstep(0.11, 0.015, d);
      float twinkle = 0.68 + 0.32 * sin(time * (2.2 + rnd.y * 4.5) + rnd.x * 40.0);
      vec3 starCol = mix(vec3(0.76, 0.88, 1.0), vec3(1.0, 0.90, 0.74), rnd.y);
      // Secondary finer distant star layer.
      vec2 suv2 = vec2(az * 86.0 + 17.3, el * 86.0 - 9.1);
      vec2 c2 = floor(suv2);
      vec2 r2 = hash22(c2);
      float b2 = step(0.84, r2.y) * smoothstep(0.13, 0.02, length(fract(suv2) - 0.5 - (r2 - 0.5) * 0.6));
      float hFade = smoothstep(0.03, 0.22, dir.y);
      return (starCol * bright * twinkle * 1.15 + vec3(0.82, 0.90, 1.0) * b2 * 0.52) * hFade;
    }

    void main() {
      vec3 dir = normalize(
        uCamFwd +
        uCamRight * (vNdc.x * uTanHalfFov.x) +
        uCamUp * (vNdc.y * uTanHalfFov.y)
      );
      float sunDot = max(dot(dir, uSunDir), 0.0);
      vec3 sky = evalSkyGradient(dir, uSunDir, uWeatherW);

      // Sun disc (Sunset), diffused veiled sun (Cloudy), crisp polar Moon disc (Aurora Night).
      float sunDisc = smoothstep(0.9987, 0.9995, sunDot);
      sky = mix(sky, vec3(1.16, 1.04, 0.86), sunDisc * uWeatherW.x);
      sky += vec3(0.45, 0.45, 0.44) * smoothstep(0.992, 0.9994, sunDot) * uWeatherW.y;
      float moonDisc = smoothstep(0.9990, 0.99955, sunDot);
      sky = mix(sky, vec3(0.94, 0.97, 1.04), moonDisc * uWeatherW.z);

      // Twinkling Arctic stars + flowing volumetric Aurora Borealis curtains in Aurora Night mode!
      if (uWeatherW.z > 0.01 && dir.y > 0.01) {
        vec3 stars = evalStarfield(dir, uTime);
        vec3 aurora = evalAuroraCurtains(dir, uTime);
        sky += stars * uWeatherW.z * (1.0 - clamp(length(aurora) * 0.42, 0.0, 0.65));
        sky += aurora * uWeatherW.z;
      }

      // Sky-dome high-altitude clouds & dramatic overcast stratocumulus canopy.
      if (dir.y > 0.008) {
        vec2 uv1 = dir.xz / (dir.y + 0.16) * 0.68 + vec2(uTime * 0.0028, -uTime * 0.0014);
        vec2 warp = vec2(fbm3(uv1 * 0.85 + vec2(3.1, -1.7)), fbm3(uv1 * 0.85 - vec2(2.4, 4.2))) - 0.5;
        float cBase = fbm4(uv1 * 1.15 + warp * 0.70);
        float cBillow = fbm3(uv1 * 2.8 - warp * 0.45);
        float shape = cBase * 0.66 + cBillow * 0.34;
        float altFade = smoothstep(0.008, 0.10, dir.y) * (1.0 - smoothstep(0.48, 0.88, dir.y));
        float threshLo = mix(0.44, 0.30, uWeatherW.y);
        float threshHi = mix(0.68, 0.62, uWeatherW.y);
        float cloudMask = smoothstep(threshLo, threshHi, shape) * mix(altFade, smoothstep(0.008, 0.08, dir.y), uWeatherW.y * 0.75);

        float cTowardSun = fbm3((uv1 + uSunDir.xz * 0.075) * 1.15 + warp * 0.70);
        float rimLit = clamp((cBase - cTowardSun) * 3.4 + 0.46, 0.0, 1.0);
        float scatter = pow(sunDot, 2.0) * 0.60 + pow(sunDot, 10.0) * 0.45;

        vec3 shSun = vec3(0.28, 0.24, 0.44);
        vec3 ltSun = vec3(1.10, 0.76, 0.45);
        vec3 colSun = mix(shSun, ltSun, clamp(rimLit * (0.40 + 0.60 * pow(sunDot, 0.85)) + scatter, 0.0, 1.0));

        vec3 shCld = vec3(0.32, 0.37, 0.46);
        vec3 ltCld = vec3(0.84, 0.86, 0.90);
        vec3 colCld = mix(shCld, ltCld, clamp(rimLit * 0.78 + pow(sunDot, 2.5) * 0.34, 0.0, 1.0));

        vec3 shAur = vec3(0.025, 0.045, 0.088);
        vec3 ltAur = vec3(0.075, 0.210, 0.215);
        vec3 colAur = mix(shAur, ltAur, clamp(rimLit * 0.65 + 0.15, 0.0, 1.0));

        vec3 cloudCol = colSun * uWeatherW.x + colCld * uWeatherW.y + colAur * uWeatherW.z;
        float cloudOp = 0.84 * uWeatherW.x + 0.92 * uWeatherW.y + 0.30 * uWeatherW.z;
        sky = mix(sky, cloudCol, cloudMask * cloudOp);

        vec2 uv2 = dir.xz / (dir.y + 0.26) * 1.25 + vec2(-uTime * 0.0018, uTime * 0.0009);
        float cirrus = smoothstep(0.50, 0.74, fbm3(vec2(uv2.x * 2.3, uv2.y * 0.72))) *
          smoothstep(0.05, 0.22, dir.y) * (1.0 - smoothstep(0.56, 0.92, dir.y));
        vec3 cirrusSun = mix(vec3(0.76, 0.64, 0.78), vec3(1.06, 0.84, 0.55), pow(sunDot, 0.95));
        vec3 cirrusCld = vec3(0.76, 0.80, 0.86);
        vec3 cirrusAur = vec3(0.10, 0.24, 0.28);
        vec3 cirrusCol = cirrusSun * uWeatherW.x + cirrusCld * uWeatherW.y + cirrusAur * uWeatherW.z;
        sky = mix(sky, cirrusCol, cirrus * (0.44 * uWeatherW.x + 0.32 * uWeatherW.y + 0.16 * uWeatherW.z));
      }

      sky = acesTone(sky * 0.96);
      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  // ---- 2. Multi-Scale Fractured Alpine Granite, Diagonal Fault-Block Geology & Crisp Geometry-Driven Snow Shader ----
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
    uniform vec3 uWeatherW;
    uniform float uIsFarRange;
    ${GLSL_NOISE_AND_ACES}

    float triNoise(vec3 p, vec3 w, float freq) {
      return gNoise(p.zy * freq) * w.x + gNoise(p.xz * freq) * w.y + gNoise(p.xy * freq) * w.z;
    }

    // Fast 2D angular Voronoi fracture field: returns vec2(cellShade, sharpEdgeDist) for cleaved granite blocks & hairline cracks!
    vec2 voronoiFracture(vec2 p) {
      vec2 n = floor(p);
      vec2 f = fract(p);
      float md1 = 8.0;
      float md2 = 8.0;
      float id = 0.0;
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = hash22(n + g);
          vec2 r = g + o - f;
          float d = dot(r, r);
          if (d < md1) {
            md2 = md1;
            md1 = d;
            id = o.x;
          } else if (d < md2) {
            md2 = d;
          }
        }
      }
      float edge = sqrt(md2) - sqrt(md1);
      return vec2(id, edge);
    }

    // Triplanar angular granite fracture (uses the 2 dominant axes for crisp cliff detail at 60fps+).
    vec2 triVoronoi(vec3 p, vec3 w, float freq) {
      vec2 vx = voronoiFracture(p.zy * freq);
      vec2 vz = voronoiFracture(p.xy * freq);
      vec2 vy = voronoiFracture(p.xz * freq);
      return vx * w.x + vy * w.y + vz * w.z;
    }

    // Matches terrain.js sampleFaultOffset(x, z): 3 oblique tectonic fault lines offsetting rock lithology & carving sharp fault scarps!
    vec2 evalFaultZone(vec2 wp) {
      float w1 = (gNoise(wp * 0.0018 + vec2(2.1, -1.4)) - 0.5) * 195.0;
      float w2 = (gNoise(wp * 0.0021 + vec2(-3.4, 2.7)) - 0.5) * 170.0;
      float d1 = wp.x * 0.78 + wp.y * 0.62 + 310.0 + w1;
      float d2 = wp.x * 0.56 - wp.y * 0.83 - 260.0 + w2;
      float d3 = wp.x * 0.92 - wp.y * 0.39 + 760.0 + w1 * 0.7;
      float slip =
        (smoothstep(-26.0, 26.0, d1) - 0.5) * 44.0 +
        (smoothstep(-22.0, 22.0, d2) - 0.5) * -38.0 +
        (smoothstep(-30.0, 30.0, d3) - 0.5) * 32.0;
      float crush = max(
        max(exp(-pow(d1 / 12.0, 2.0)), exp(-pow(d2 / 11.0, 2.0))),
        exp(-pow(d3 / 14.0, 2.0))
      );
      return vec2(slip, crush);
    }

    // Non-periodic isotropic tilted alpine granite & fault-block geology (ZERO black sharpie-cracks, ZERO vertical stretching!):
    // Returns vec4(heightRelief, naturalCrevice, blockTone, faultShelf).
    vec4 evalGeology(vec3 p, vec3 w, float midFade, float nearFade) {
      vec2 fz = evalFaultZone(p.xz);
      float faultSlip = fz.x;
      float faultCrush = fz.y;

      // Steeply tilted (~25 deg tectonic dip) isotropic coordinates so granite cleavage cuts diagonally across cliffs with ZERO vertical stretching!
      vec3 qTilt = vec3(
        p.x * 0.906 - (p.y + faultSlip) * 0.422,
        p.x * 0.422 + (p.y + faultSlip) * 0.906,
        p.z
      );

      // Scale 1 (Meso ~28m): Broad angular cleaved granite buttress blocks (isotropic, never vertically stretched).
      vec2 vMacro = triVoronoi(qTilt, w, 0.034);
      float crackMacro = 1.0 - smoothstep(0.03, 0.16, vMacro.y);

      // Scale 2 (Fine ~8.5m): Rotated secondary fractured granite slabs & oblique diaclase joints (isotropic!).
      vec3 qJoint = vec3(
        p.x * 0.88 + p.y * 0.34,
        p.y * 0.92 - p.x * 0.24,
        p.z * 0.92 - p.y * 0.22
      );
      vec2 vFine = triVoronoi(qJoint + vec3(7.3, -4.1, 9.2), w, 0.115);
      float crackFine = (1.0 - smoothstep(0.03, 0.18, vFine.y)) * (0.30 + 0.70 * midFade);

      // Scale 3 (Micro ~2.4m): Fine crystalline rock cleavage & micro-spall grain.
      float rMicro = 1.0 - abs(triNoise(p + vec3(-3.7, 8.2, 4.9), w, 0.44) * 2.0 - 1.0);
      float crackMicro = pow(rMicro, 3.0) * nearFade;

      // Subtle diagonal fault-scarp shelf signal where tectonic slip steps the rock mass.
      float faultShelf = faultCrush * 0.55;

      float relief =
        vMacro.x * 0.40 +
        smoothstep(0.0, 0.30, vMacro.y) * 0.22 +
        vFine.x * 0.24 * (0.35 + 0.65 * midFade) +
        smoothstep(0.0, 0.32, vFine.y) * 0.14 * (0.35 + 0.65 * midFade);

      // Controlled natural rock-shadow crevices (subtle recessed seams in granite, NEVER harsh pitch-black ink lines!).
      float crevice = clamp(crackMacro * 0.32 + crackFine * 0.26 + crackMicro * 0.16 + faultCrush * 0.24, 0.0, 0.78);
      float blockTone = clamp(vMacro.x * 0.58 + vFine.x * 0.42, 0.0, 1.0);
      return vec4(relief, crevice, blockTone, faultShelf);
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

      float farSunVis = smoothstep(-0.14, 0.32, dot(geoN, L)) * (0.42 + 0.58 * ridgeBoost);
      float sunVis = uIsFarRange > 0.5 ? farSunVis : mix(farSunVis, wm.r, inBounds);
      float skyAO  = uIsFarRange > 0.5 ? clamp(0.38 + ridgeBoost * 0.58, 0.26, 1.0) : mix(cavityAO, wm.g, inBounds);
      float snowTrap = uIsFarRange > 0.5 ? clamp(0.52 - ridgeBoost * 0.34, 0.14, 0.86) : mix(0.5, wm.a, inBounds);

      // Analytic RWY 07 island plateau mask.
      vec2 rRel = wp - uRwyCenter.xz;
      float rAlong = dot(rRel, uRwyDir);
      float rAcross = dot(rRel, uRwyRight);
      float islandMask = (1.0 - smoothstep(286.0, 322.0, abs(rAlong))) *
        (1.0 - smoothstep(70.0, 96.0, abs(rAcross - 12.0))) *
        smoothstep(11.6, 13.6, p.y) * (1.0 - smoothstep(15.2, 18.2, p.y)) * (1.0 - uIsFarRange);

      vec3 tw = pow(abs(geoN), vec3(4.2));
      tw = tw / (tw.x + tw.y + tw.z + 0.0001);

      // Distance-filtered 5-octave multi-scale detail attenuation (crisp mineral grit up close, zero aliasing far away!).
      float midFade   = 1.0 - smoothstep(380.0, 2200.0, dist);
      float nearFade  = 1.0 - smoothstep(95.0, 760.0, dist);
      float closeFade = 1.0 - smoothstep(35.0, 320.0, dist);

      float nMacro   = fbm3(wp * 0.0024 + vec2(3.1, -4.7));
      float nCoarse  = fbm3(wp * 0.0082 - vec2(1.8, 2.9));
      float triFine  = triNoise(p - vec3(8.5, 3.3, -6.2), tw, 0.36) * (0.20 + 0.80 * midFade);
      float triMicro = triNoise(p + vec3(2.1, -5.7, 9.4), tw, 1.25) * nearFade;
      float triGrit  = triNoise(p - vec3(6.3, 4.1, 1.9), tw, 3.40) * closeFade;

      vec4 geo0 = evalGeology(p, tw, midFade, nearFade);
      float rockRel   = geo0.x;
      float crevice   = geo0.y * (0.48 + 0.52 * midFade);
      float blockTone = geo0.z;

      // Crisp finite-difference angular rock facet normal + high-frequency crystalline granite micro-bump!
      float eps = mix(0.55, 4.2, clamp(dist / 1900.0, 0.0, 1.0));
      float rx = evalGeology(p + vec3(eps, 0.0, 0.0), tw, midFade, nearFade).x - evalGeology(p - vec3(eps, 0.0, 0.0), tw, midFade, nearFade).x;
      float ry = evalGeology(p + vec3(0.0, eps, 0.0), tw, midFade, nearFade).x - evalGeology(p - vec3(0.0, eps, 0.0), tw, midFade, nearFade).x;
      float rz = evalGeology(p + vec3(0.0, 0.0, eps), tw, midFade, nearFade).x - evalGeology(p - vec3(0.0, 0.0, eps), tw, midFade, nearFade).x;

      float mEps = 0.24;
      float mx = (triNoise(p + vec3(mEps, 0.0, 0.0), tw, 1.25) - triNoise(p - vec3(mEps, 0.0, 0.0), tw, 1.25)) * nearFade * 0.42;
      float my = (triNoise(p + vec3(0.0, mEps, 0.0), tw, 1.25) - triNoise(p - vec3(0.0, mEps, 0.0), tw, 1.25)) * nearFade * 0.38;
      float mz = (triNoise(p + vec3(0.0, 0.0, mEps), tw, 1.25) - triNoise(p - vec3(0.0, 0.0, mEps), tw, 1.25)) * nearFade * 0.42;

      vec2 windUV = vec2(wp.x * 0.16 + wp.y * 0.055, wp.y * 0.040 - wp.x * 0.024);
      float sastrugiX = (gNoise(windUV + vec2(0.22, 0.0)) - gNoise(windUV - vec2(0.22, 0.0))) * nearFade;
      float sastrugiZ = (gNoise(windUV + vec2(0.0, 0.22)) - gNoise(windUV - vec2(0.0, 0.22))) * nearFade;

      float rockSteep = smoothstep(0.90, 0.32, geoN.y);
      float distKeep = mix(0.66 + 0.34 * midFade, 0.92, uIsFarRange);
      float bumpAmp = (0.58 + rockSteep * 1.42) * distKeep;
      vec3 rockN = normalize(geoN + vec3(rx * bumpAmp + mx, ry * bumpAmp * 0.85 + my, rz * bumpAmp + mz));
      vec3 snowN = normalize(geoN + vec3(rx * mix(0.18, 0.50, uIsFarRange) + sastrugiX * 0.26 + mx * 0.45, ry * 0.16 + my * 0.35, rz * mix(0.18, 0.50, uIsFarRange) + sastrugiZ * 0.26 + mz * 0.45) * distKeep);

      // 1. Readable Cold Fractured Alpine Granite, Blue-Grey Gneiss & Silver-Quartz (lifted shadows — ZERO crushed black or brown mud!).
      vec3 darkSlate   = vec3(0.175, 0.194, 0.242);
      vec3 coldGranite = vec3(0.305, 0.324, 0.366);
      vec3 paleQuartz  = vec3(0.495, 0.504, 0.524);
      vec3 coolMineral = vec3(0.365, 0.356, 0.348);
      vec3 rockCol = mix(darkSlate, coldGranite, smoothstep(0.14, 0.82, blockTone));
      rockCol = mix(rockCol, paleQuartz, smoothstep(0.56, 0.88, blockTone * 0.58 + ridgeBoost * 0.42) * 0.46);
      rockCol = mix(rockCol, coolMineral, smoothstep(0.56, 0.88, nMacro) * 0.20);
      // Multi-scale crystalline mineral granite grit (crisp fine stone surface up close, never smooth clay!).
      rockCol *= 0.86 + 0.18 * (triFine - 0.5) + 0.22 * (triMicro - 0.5) + 0.18 * (triGrit - 0.5);
      rockCol *= 1.0 - crevice * 0.30;

      // 2. Angular Cold-Grey Alluvial Talus & Scree Fans below cliffs.
      float talusSig = smoothstep(0.52, 0.76, erosionSig) * smoothstep(0.36, 0.76, geoN.y);
      float highScree = smoothstep(70.0 + nCoarse * 18.0, 114.0 + nCoarse * 16.0, p.y);
      float screeMix = clamp(max(talusSig * 0.88, highScree), 0.0, 1.0);
      vec3 screeCol = mix(vec3(0.210, 0.228, 0.268), vec3(0.388, 0.395, 0.412), blockTone * 0.50 + triFine * 0.50);
      screeCol *= 0.86 + 0.24 * (triMicro - 0.5) + 0.18 * (triGrit - 0.5);

      // 3. Boreal Forest Moss Floor -> Subalpine Tundra/Heather.
      float groveDapple = gNoise(wp * 0.092 + vec2(nCoarse * 2.0, -nCoarse * 1.7));
      vec3 mossFloor   = vec3(0.068, 0.132, 0.096);
      vec3 alpinePine  = vec3(0.125, 0.214, 0.126);
      vec3 heatherGold = vec3(0.255, 0.250, 0.155);
      vec3 forestCol = mix(mossFloor, alpinePine, groveDapple * 0.55 + triFine * 0.45);
      float subAlpine = smoothstep(40.0, 78.0, p.y) * smoothstep(0.34, 0.72, nCoarse);
      forestCol = mix(forestCol, heatherGold, subAlpine * 0.58);
      forestCol *= 0.86 + 0.20 * (triFine - 0.5) + 0.16 * (triMicro - 0.5);

      vec3 vegCol = mix(forestCol, screeCol, screeMix);

      // Crisp slope + eroded bedrock gully transition between forest/scree and fractured granite walls.
      float effSlopeY = mix(geoN.y, rockN.y, 0.24);
      float carvedGully = smoothstep(0.47, 0.24, erosionSig) * 0.26;
      float cliffMix = smoothstep(0.81, 0.58, effSlopeY + (blockTone - 0.5) * 0.06 - carvedGully);
      vec3 slopeCol = mix(vegCol, rockCol, cliffMix);

      // 4. Slope-Accurate Alpine Snowfields: Steep >45 deg cliffs stay BROAD EXPOSED FRACTURED GRANITE;
      // Snow packs cleanly onto flatter ledges, diagonal fault benches, glacial cirques, couloir chutes & arête cornices (ZERO black ink-cracks on snow!).
      float inCouloir = clamp((0.50 - erosionSig) * 2.2 + (snowTrap - 0.50) * 1.3, 0.0, 1.0);
      float snowLineAlt = mix(78.0, 114.0, uIsFarRange) + (nMacro - 0.5) * 40.0 - inCouloir * 34.0;
      float farRockRibs = uIsFarRange * smoothstep(0.24, 0.72, (1.0 - blockTone) * 0.65 + crevice * 0.45) * 0.32;

      float snowSupport = geoN.y + inCouloir * 0.18 + geo0.w * 0.12 - crevice * 0.10 - farRockRibs + (blockTone - 0.5) * 0.06 + (triFine - 0.5) * 0.04;
      float snowSlope   = smoothstep(0.61, 0.73, snowSupport);
      float snowBand    = smoothstep(snowLineAlt - 12.0, snowLineAlt + 22.0, p.y) * snowSlope;
      float summitSnow  = smoothstep(156.0 + nMacro * 26.0, 236.0, p.y) *
        smoothstep(mix(0.46, 0.54, uIsFarRange), mix(0.60, 0.68, uIsFarRange), snowSupport);
      float corniceSnow = smoothstep(106.0, 174.0, p.y) * smoothstep(0.64, 0.85, ridgeBoost) * smoothstep(0.44, 0.64, geoN.y) * 0.78;
      float snowAmt = clamp(max(max(snowBand, summitSnow), corniceSnow), 0.0, 1.0);

      vec3 snowBase = mix(vec3(0.81, 0.85, 0.92), vec3(0.93, 0.93, 0.94), ridgeBoost * 0.55 + blockTone * 0.45);
      snowBase *= 0.94 + 0.09 * (triFine - 0.5) + 0.10 * (triMicro - 0.5) + 0.08 * (triGrit - 0.5);
      slopeCol = mix(slopeCol, snowBase, snowAmt);

      vec3 N = normalize(mix(rockN, snowN, snowAmt));

      // 5. Wet Dark Basalt Coastal Collar right above fjord water (y = 0..4.0m).
      float wetShore = (1.0 - smoothstep(0.2, 4.0, p.y + (blockTone - 0.5) * 1.4)) * (1.0 - uIsFarRange);
      vec3 wetBasalt = mix(vec3(0.095, 0.115, 0.148), vec3(0.21, 0.225, 0.255), smoothstep(0.54, 0.86, geoN.y) * 0.50 + triFine * 0.50);
      wetBasalt *= 0.86 + 0.24 * (triMicro - 0.5);
      slopeCol = mix(slopeCol, wetBasalt, wetShore * 0.82);

      // 6. Rich Mottled Alpine Meadow Tussocks, Dry Golden Grass, Gravel Verge & Fractured Coastal Basalt Cliffs on RWY 07 Headland!
      float turfMacro  = fbm3(wp * 0.026 + vec2(2.8, -1.5));
      float turfPatch  = fbm3(wp * 0.090 - vec2(4.2, 2.3));
      float turfMed    = gNoise(wp * 0.32 + vec2(-3.1, 4.7));
      float grassBlade = gNoise(wp * 2.10 + vec2(5.4, -2.9)) * nearFade;
      float pebbleGrn  = gNoise(wp * 4.80 - vec2(1.9, 6.2)) * closeFade;
      vec3 turfDark   = vec3(0.138, 0.225, 0.118);
      vec3 turfMid    = vec3(0.275, 0.355, 0.165);
      vec3 turfGold   = vec3(0.495, 0.420, 0.205);
      vec3 turfEarth  = vec3(0.320, 0.290, 0.225);
      vec3 meadowCol  = mix(turfDark, turfMid, smoothstep(0.22, 0.76, turfMacro * 0.55 + turfPatch * 0.45));
      meadowCol = mix(meadowCol, turfGold, smoothstep(0.38, 0.74, turfPatch) * 0.74);
      meadowCol = mix(meadowCol, turfEarth, smoothstep(0.54, 0.84, turfMed) * 0.38);
      float vergeNoise = (turfMed - 0.5) * 14.0;
      float rwyShoulder = (1.0 - smoothstep(276.0, 326.0, abs(rAlong) + vergeNoise)) *
        (1.0 - smoothstep(20.0, 52.0, abs(rAcross) + vergeNoise * 0.65));
      float edgeRock = smoothstep(62.0, 92.0, abs(rAcross - 12.0)) + smoothstep(278.0, 322.0, abs(rAlong));
      vec3 gravelCol = mix(vec3(0.27, 0.275, 0.265), vec3(0.43, 0.415, 0.38), pebbleGrn * 0.55 + turfMed * 0.45);
      meadowCol = mix(meadowCol, gravelCol, clamp(rwyShoulder * (0.58 + 0.34 * turfMed) + edgeRock * 0.64, 0.0, 0.90));
      meadowCol *= 0.78 + 0.30 * grassBlade + 0.20 * (pebbleGrn - 0.5);
      if (islandMask > 0.05) {
        N = normalize(mix(N, normalize(vec3((grassBlade - 0.5) * 0.32, 1.0, (pebbleGrn - 0.5) * 0.32)), islandMask * 0.76));
      }

      // Craggy fractured coastal granite/basalt bluffs around RWY 07 headland (blends naturally with meadow & wet littoral rocks!).
      float bluffMask = (1.0 - smoothstep(286.0, 390.0, abs(rAlong))) *
        (1.0 - smoothstep(72.0, 146.0, abs(rAcross - 12.0))) *
        smoothstep(0.4, 12.6, p.y) * (1.0 - islandMask) * (1.0 - uIsFarRange);
      vec3 baseCol = mix(slopeCol, rockCol * 1.15, bluffMask * 0.88);
      baseCol = mix(baseCol, meadowCol, islandMask);

      baseCol *= 0.91 + smoothstep(0.54, 0.88, ridgeBoost) * 0.18;
      float occ = clamp(skyAO * (0.60 + 0.40 * cavityAO) * (1.0 - crevice * 0.16), 0.40, 1.0);

      // ---- Weather-Consistent Alpine Lighting (Sunset Gold / Cloudy Soft Diffused / Aurora Polar Moonlight + Emerald Glow) ----
      float ndl = max(dot(N, L), 0.0);
      float shadowFloor = mix(0.10, 0.42, uWeatherW.y);
      float directSun = ndl * mix(shadowFloor, 1.0, sunVis);

      vec3 sunColSun = vec3(1.86, 1.15, 0.56);
      vec3 sunColCld = vec3(0.92, 0.94, 0.98);
      vec3 sunColAur = vec3(0.36, 0.56, 0.82);
      vec3 sunCol = sunColSun * uWeatherW.x + sunColCld * uWeatherW.y + sunColAur * uWeatherW.z;

      vec3 ambSun = mix(vec3(0.24, 0.29, 0.56), vec3(0.39, 0.46, 0.76), N.y * 0.5 + 0.5);
      vec3 ambCld = mix(vec3(0.34, 0.40, 0.50), vec3(0.62, 0.68, 0.78), N.y * 0.5 + 0.5);
      vec3 ambAur = mix(vec3(0.042, 0.088, 0.165), vec3(0.095, 0.265, 0.255), N.y * 0.5 + 0.5);
      vec3 coolShadow = ambSun * uWeatherW.x + ambCld * uWeatherW.y + ambAur * uWeatherW.z;

      vec3 bncSun = vec3(0.28, 0.21, 0.19);
      vec3 bncCld = vec3(0.20, 0.23, 0.28);
      vec3 bncAur = vec3(0.06, 0.24, 0.18);
      vec3 bounce = (bncSun * uWeatherW.x + bncCld * uWeatherW.y + bncAur * uWeatherW.z) *
        max(dot(N, vec3(-L.x, 0.34, -L.z)), 0.0) * (0.36 + snowAmt * 0.46);
      float shadowLift = 0.98 + snowAmt * 0.24 + islandMask * 0.18;

      vec3 lit = baseCol * (coolShadow * occ * shadowLift + bounce + sunCol * directSun * (1.02 + ridgeBoost * 0.16));

      // Warm subtle runway & airbase spill light on island grass at night!
      if (uWeatherW.z > 0.01 && islandMask > 0.02) {
        float rwyGlow = (1.0 - smoothstep(18.0, 74.0, abs(rAcross))) * (1.0 - smoothstep(260.0, 315.0, abs(rAlong)));
        lit += baseCol * vec3(0.55, 0.42, 0.22) * rwyGlow * uWeatherW.z * 0.48;
      }

      // Restrained ice-crystal micro-glitter on sunlit/moonlit snow + wet basalt shore sheen.
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float crystalA = step(0.86, gNoise(wp * 2.80 + V.xz * 6.8));
      float crystalB = step(0.89, gNoise(wp * 6.20 - V.xz * 9.8));
      float specVis = mix(1.0, 0.28, uWeatherW.y);
      float snowSparkle = snowAmt * sunVis * nearFade * specVis * (pow(ndh, 130.0) * 0.045 + pow(ndh, 240.0) * (crystalA * 0.20 + crystalB * 0.28));
      float shoreSpec   = wetShore * sunVis * specVis * pow(ndh, 56.0) * 0.18;
      lit += sunCol * (snowSparkle + shoreSpec);

      // ---- 4-Tier Layered Atmospheric Perspective & Weather-Consistent Valley Mist ----
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.1);
      vec3 hazeCol = evalHazeColor(V, L, uWeatherW);

      float cldFogBoost = 1.0 + uWeatherW.y * 0.42;
      float distDens = (uIsFarRange > 0.5 ? 0.00031 : 0.00021) * cldFogBoost;
      float distFog = 1.0 - exp(-dist * distDens);
      float altClear = clamp(p.y / 700.0, 0.0, 1.0);
      float aerialFog = distFog * mix(1.0, 0.54, altClear);

      float heightMist = exp(-max(p.y, 0.0) * mix(0.0102, 0.0076, uWeatherW.y));
      float valleyMist = (1.0 - exp(-dist * mix(0.00050, 0.00072, uWeatherW.y))) * heightMist * mix(0.60, 0.78, uWeatherW.y);
      float totalFog = clamp(max(aerialFog, valleyMist), 0.0, 0.88);

      vec3 vSun = mix(vec3(0.42, 0.43, 0.68), vec3(1.00, 0.71, 0.46), sunAlign * 0.78);
      vec3 vCld = mix(vec3(0.58, 0.64, 0.72), vec3(0.84, 0.86, 0.88), sunAlign * 0.45 + 0.25);
      vec3 vAur = vec3(0.045, 0.125, 0.165);
      vec3 valleyCol = vSun * uWeatherW.x + vCld * uWeatherW.y + vAur * uWeatherW.z;
      vec3 mixFogCol = mix(hazeCol, valleyCol, clamp(valleyMist * 1.45, 0.0, 0.74));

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
    uniform vec3 uWeatherW;
    uniform vec3 uJetLightPos;
    uniform vec2 uJetLightDir;
    uniform float uJetLightOn;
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
        // 1: VX-7 Satin Aerospace Composite & Riveted Aluminum Skin (3D panel seams across wings, fuselage AND vertical tails + rudder seams!).
        float pZ1 = smoothstep(0.960, 0.996, abs(sin(vLocalPos.z * 2.15 + 0.4)));
        float pZ2 = smoothstep(0.974, 0.997, abs(sin(vLocalPos.z * 5.60))) * 0.55;
        float pX1 = smoothstep(0.962, 0.996, abs(sin(vLocalPos.x * 2.05 + floor(vLocalPos.z * 0.7) * 0.6)));
        float pY1 = smoothstep(0.958, 0.996, abs(sin(vLocalPos.y * 2.85 + 0.3))) * (1.0 - abs(N.y));
        float panelLine = max(max(pZ1, pZ2), max(pX1, pY1)) * 0.28;
        vec2 sheetId = floor(vec2((vLocalPos.x + vLocalPos.y * 0.85) * 1.45, vLocalPos.z * 1.05));
        float sheetTint = gNoise(sheetId * 1.7 + vec2(3.7, 1.9));
        float rivet = gNoise(vec2(vLocalPos.z * 24.0, (vLocalPos.x + vLocalPos.y) * 24.0));
        float brushGrain = gNoise(vec2(vLocalPos.z * 14.0, (vLocalPos.x + vLocalPos.y) * 3.5));
        float rootCrease = exp(-abs(abs(vLocalPos.x) - 1.06) * 4.5) * smoothstep(-1.5, 3.8, vLocalPos.z) * smoothstep(0.48, -0.05, abs(vLocalPos.y)) * 0.22;
        float aftStreak = smoothstep(2.4, 5.2, vLocalPos.z) * (0.14 + 0.16 * gNoise(vec2(vLocalPos.x * 6.0, vLocalPos.z * 1.2)));
        baseCol *= (1.0 - panelLine - aftStreak - rootCrease) * (0.86 + 0.17 * sheetTint + 0.08 * brushGrain + 0.04 * (rivet - 0.5));
        specPow = mix(64.0, 122.0, sheetTint);
        specAmt = mix(0.62, 0.96, sheetTint);
        envMix = mix(0.32, 0.48, sheetTint);
        metallic = 0.36;
      } else if (uSurfaceMode > 2.5 && uSurfaceMode < 3.5) {
        // 3: Glossy Deep Obsidian-Tint Fighter Canopy Glass & Panoramic ATC Control Tower Glass (dark glass core + razor-sharp mirror Fresnel & sun glint!).
        baseCol = vec3(0.010, 0.020, 0.038);
        specPow = 420.0;
        specAmt = 3.60;
        envMix = 0.96;
        metallic = 0.10;
      } else if (uSurfaceMode > 3.5) {
        // 4: Bare Brushed & Heat-Blued Aerospace Titanium (aft engine shrouds, 20-petal turkey-feather nozzles, chrome oleo pistons!).
        float brush = gNoise(vec2(vLocalPos.z * 32.0, vLocalPos.x * 7.5));
        float petalSeam = smoothstep(0.94, 0.994, abs(sin(atan(vLocalPos.y, vLocalPos.x) * 20.0))) * 0.20;
        float heatBand = smoothstep(4.15, 5.25, vLocalPos.z);
        vec3 heatTint = mix(vec3(1.0), vec3(0.86, 0.84, 1.12), heatBand * 0.65);
        baseCol = baseCol * heatTint * (0.86 + 0.24 * brush) * (1.0 - petalSeam);
        specPow = 152.0;
        specAmt = 1.65;
        envMix = 0.76;
        metallic = 0.90;
      } else {
        // 0: Airport Architectural Structures (corrugated steel siding + standing-seam roof normal ribs + strong ground AO) & Cleaved Granite Boulders!
        vec2 rRel = vWorldPos.xz - uRwyCenter.xz;
        float rAlong = dot(rRel, uRwyDir);
        float rAcross = dot(rRel, uRwyRight);
        float isAirport = (1.0 - smoothstep(260.0, 320.0, abs(rAlong))) * (1.0 - smoothstep(75.0, 115.0, abs(rAcross - 12.0)));
        float rockTex = fbm3(vWorldPos.xz * 0.28 + vWorldPos.yy * 0.34);
        float rockCrack = pow(1.0 - abs(gNoise(vWorldPos.xz * 0.74 + vWorldPos.yy * 0.78) * 2.0 - 1.0), 2.8);
        float microTex = gNoise(vWorldPos.xz * 2.50 + vWorldPos.yy * 2.70);
        float isWall = 1.0 - smoothstep(0.32, 0.68, abs(N.y));
        float isRoof = smoothstep(0.55, 0.88, N.y);
        float ribWave = sin(vWorldPos.y * 6.8) * 0.5 + 0.5;
        float wallJoint = smoothstep(0.92, 0.99, abs(sin(rAlong * 0.52))) * 0.24;
        float groundAO = smoothstep(14.0, 18.2, vWorldPos.y);
        float grime = fbm3(vec2(rAlong * 0.18, vWorldPos.y * 0.35));
        float bldgWallMod = (0.82 + 0.26 * ribWave) * (1.0 - wallJoint) * mix(0.48, 1.0, groundAO) * (0.84 + 0.28 * grime);
        float seamPhase = rAlong * 1.45;
        float roofSeam = smoothstep(0.84, 0.98, abs(sin(seamPhase))) * 0.28;
        float roofDrift = smoothstep(0.48, 0.74, fbm3(vec2(rAlong * 0.095, rAcross * 0.12)));
        // Physical standing-seam roof rib & wall corrugation normal perturbation so golden sunlight catches crisp architectural ribs!
        if (isAirport > 0.2) {
          float seamSlope = cos(seamPhase) * 0.24 * isRoof;
          N = normalize(N + vec3(uRwyDir.x * seamSlope, (ribWave - 0.5) * 0.16 * isWall, uRwyDir.y * seamSlope));
        }
        vec3 rockMod = baseCol * (0.80 + 0.32 * rockTex + 0.18 * (microTex - 0.5)) * (1.0 - rockCrack * 0.44);
        vec3 wallCol = baseCol * bldgWallMod;
        vec3 roofCol = mix(baseCol * (0.84 + 0.22 * grime) * (1.0 - roofSeam), vec3(0.84, 0.87, 0.92), roofDrift * 0.56);
        baseCol = mix(rockMod, mix(wallCol, roofCol, isRoof), isAirport * max(isWall, isRoof));
        specPow = mix(22.0, mix(50.0, 82.0, isRoof), isAirport);
        specAmt = mix(0.05, mix(0.24, 0.38, isRoof), isAirport);
        envMix  = mix(0.02, mix(0.14, 0.24, isRoof), isAirport);
      }

      float ndl = max(dot(N, L), 0.0) * mix(mix(0.45, 1.0, sunVis), 1.0, uWeatherW.y * 0.55);
      float ndv = max(dot(N, V), 0.0);

      vec3 sunCol = vec3(1.52, 1.02, 0.56) * uWeatherW.x +
                    vec3(0.86, 0.90, 0.96) * uWeatherW.y +
                    vec3(0.42, 0.62, 0.88) * uWeatherW.z;
      vec3 skyAmbSun = mix(vec3(0.18, 0.22, 0.40), vec3(0.36, 0.42, 0.62), N.y * 0.5 + 0.5);
      vec3 skyAmbCld = mix(vec3(0.32, 0.37, 0.46), vec3(0.58, 0.64, 0.74), N.y * 0.5 + 0.5);
      vec3 skyAmbAur = mix(vec3(0.055, 0.105, 0.195), vec3(0.115, 0.285, 0.295), N.y * 0.5 + 0.5);
      vec3 skyAmb = skyAmbSun * uWeatherW.x + skyAmbCld * uWeatherW.y + skyAmbAur * uWeatherW.z;

      vec3 fillCol = vec3(0.24, 0.17, 0.13) * uWeatherW.x + vec3(0.18, 0.20, 0.25) * uWeatherW.y + vec3(0.08, 0.26, 0.22) * uWeatherW.z;
      vec3 warmFill = fillCol * max(dot(N, vec3(-L.x, 0.28, -L.z)), 0.0) * 0.34;
      vec3 lit = baseCol * (skyAmb * (1.08 - metallic * 0.35) + warmFill + sunCol * ndl);

      // Nighttime runway edge/centerline spill, warm apron floodlights, and aircraft landing-light beam on RWY 07 tarmac!
      if (uWeatherW.z > 0.01 && (uSurfaceMode > 1.5 && uSurfaceMode < 2.5 || uSurfaceMode < 0.5)) {
        vec2 rRelN = vWorldPos.xz - uRwyCenter.xz;
        float rAlongN = dot(rRelN, uRwyDir);
        float rAcrossN = dot(rRelN, uRwyRight);
        float onRwySpan = 1.0 - smoothstep(262.0, 295.0, abs(rAlongN));
        float edgeGlow = exp(-pow((abs(rAcrossN) - 19.5) / 8.5, 2.0)) * onRwySpan;
        float ctrGlow  = exp(-pow(rAcrossN / 5.5, 2.0)) * onRwySpan * 0.45;
        float thrGlow  = exp(-pow((rAlongN + 266.0) / 16.0, 2.0)) * (1.0 - smoothstep(16.0, 28.0, abs(rAcrossN)));
        float apronGlow = (1.0 - smoothstep(95.0, 175.0, abs(rAlongN - 22.0))) * exp(-pow((rAcrossN - 44.0) / 26.0, 2.0));
        vec3 rwyNightLight = vec3(0.95, 0.80, 0.50) * (edgeGlow * 0.55 + apronGlow * 0.58) +
                             vec3(0.86, 0.92, 1.0) * ctrGlow +
                             vec3(0.18, 0.95, 0.48) * thrGlow * 0.65;
        // Aircraft nose landing-light beam sweeping forward across RWY 07 asphalt.
        if (uJetLightOn > 0.5) {
          vec2 toFrag = vWorldPos.xz - uJetLightPos.xz;
          float fwdD = dot(toFrag, uJetLightDir);
          float sideD = length(toFrag - uJetLightDir * fwdD);
          float beam = smoothstep(0.0, 8.0, fwdD) * (1.0 - smoothstep(32.0, 96.0, fwdD)) *
                       exp(-pow(sideD / (3.2 + max(fwdD, 0.0) * 0.18), 2.0));
          rwyNightLight += vec3(1.15, 1.08, 0.92) * beam * 0.88;
        }
        lit += baseCol * rwyNightLight * uWeatherW.z;
      }

      // Schlick Fresnel environment reflection + specular highlight (weather-consistent!).
      vec3 R = reflect(-V, N);
      vec3 envRefl = evalSkyGradient(R, L, uWeatherW);
      float fresnel = pow(1.0 - ndv, 3.4);
      if (envMix > 0.01) {
        if (uSurfaceMode > 2.5 && uSurfaceMode < 3.5) {
          vec3 skyR = evalSkyGradient(normalize(vec3(R.x, max(R.y, 0.06), R.z)), L, uWeatherW);
          float glassFres = pow(1.0 - ndv, 4.2);
          float reflWeight = clamp(0.05 + glassFres * 0.88, 0.0, 0.94);
          lit = mix(lit * 0.55, skyR * vec3(1.05, 0.98, 0.94), reflWeight);
          vec3 Hc = normalize(L + V);
          lit += mix(vec3(1.15, 0.94, 0.72), vec3(0.60, 0.96, 0.88), uWeatherW.z) * pow(max(dot(N, Hc), 0.0), 72.0) * 0.42;
        } else if (uSurfaceMode > 3.5) {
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
      float specScale = mix(1.0, 0.42, uWeatherW.y);
      lit += specTint * pow(ndh, specPow) * specAmt * sunVis * specScale;

      if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5) {
        // Subtle weather-matched rim along aircraft wings & chined fuselage curves (warm gold / silver / aurora cyan!).
        vec3 rimCol = vec3(1.0, 0.76, 0.46) * uWeatherW.x + vec3(0.84, 0.90, 0.98) * uWeatherW.y + vec3(0.28, 0.92, 0.78) * uWeatherW.z;
        lit += rimCol * pow(1.0 - ndv, 3.0) * mix(0.26, 0.42, uWeatherW.z);
      }

      // Atmospheric haze matching terrain.
      vec3 fogCol = evalHazeColor(V, L, uWeatherW);
      float fog = 1.0 - exp(-dist * 0.00024 * (1.0 + uWeatherW.y * 0.42));
      vec3 finalCol = mix(lit, fogCol, clamp(fog, 0.0, 0.84));
      finalCol = acesTone(finalCol * 0.96);

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  // ---- 4a. True 3D Volumetric Branching Alpine Trees Shader (Bark Furrows, Layered Needles, Branch-Tip Snow) ----
  const TREE_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    attribute vec2 aMatAo; // x=mat (0 bark, 1 needles, 2 snow), y=baked canopy AO
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vMatAo;
    void main() {
      vWorldPos = aPos;
      vNormal = normalize(aNorm);
      vColor = aCol;
      vMatAo = aMatAo;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const TREE_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vMatAo;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uWeatherW;
    uniform vec2 uWorldMin;
    uniform vec2 uWorldSpan;
    uniform sampler2D uWorldMap;
    ${GLSL_NOISE_AND_ACES}

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 p = vWorldPos;
      float dist = length(uCamPos - p);
      float mat = vMatAo.x;
      float ao  = clamp(vMatAo.y, 0.24, 1.0);

      vec2 wmUV = (p.xz - uWorldMin) / uWorldSpan;
      vec4 wm = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998));
      float sunVis = mix(0.32, 1.0, wm.r);
      float skyAO  = max(wm.g, 0.42);
      float nearFade = 1.0 - smoothstep(45.0, 360.0, dist);

      vec3 col = vColor;
      float backlit = 0.0;
      float spec = 0.0;
      if (mat < 0.5) {
        // Bark: vertical procedural bark fissures & lichen flecks (matte wood!).
        float furrow = gNoise(vec2((p.x + p.z) * 5.8, p.y * 1.4));
        float fineBark = gNoise(vec2((p.x - p.z) * 14.0, p.y * 4.5)) * nearFade;
        col *= 0.74 + 0.34 * furrow + 0.16 * (fineBark - 0.5);
      } else if (mat < 1.5) {
        // Layered 3D conifer needles: multi-scale pine-spray micro-dapple + soft backlit subsurface glow!
        float nSpray = fbm3(p.xz * 1.35 + vec2(p.y * 0.95, -p.y * 0.75));
        float nTwig  = gNoise(p.xz * 5.4 + vec2(p.y * 4.2, p.y * 2.1)) * nearFade;
        col *= 0.78 + 0.32 * nSpray + 0.24 * (nTwig - 0.5);
        N = normalize(N + vec3((nSpray - 0.5) * 0.36, (nTwig - 0.5) * 0.24, (nTwig - 0.5) * 0.36));
        backlit = pow(max(dot(-V, L), 0.0), 2.6) * sunVis * 0.40 * (0.4 + 0.6 * ao);
      } else {
        // Branch-tip alpine snow cushions: crisp micro-grain + restrained sunlit crystal glints.
        float sGrain = gNoise(p.xz * 4.2 + p.yy * 3.1) * nearFade;
        col *= 0.92 + 0.14 * (sGrain - 0.5);
        vec3 H = normalize(L + V);
        spec = pow(max(dot(N, H), 0.0), 84.0) * sunVis * mix(0.24, 0.06, uWeatherW.y);
      }

      // Wrap diffuse lighting keeps dense conifer boughs volumetric & readable from all angles!
      float wrap = mat < 0.5 ? 0.15 : 0.36;
      float ndl = max((dot(N, L) + wrap) / (1.0 + wrap), 0.0) * mix(sunVis, 0.85, uWeatherW.y * 0.5);
      vec3 sunCol = vec3(1.68, 1.08, 0.56) * uWeatherW.x +
                    vec3(0.88, 0.92, 0.98) * uWeatherW.y +
                    vec3(0.38, 0.58, 0.86) * uWeatherW.z;
      vec3 ambCol = (mix(vec3(0.20, 0.26, 0.46), vec3(0.34, 0.42, 0.66), N.y * 0.5 + 0.5) * uWeatherW.x +
                     mix(vec3(0.30, 0.36, 0.46), vec3(0.56, 0.63, 0.74), N.y * 0.5 + 0.5) * uWeatherW.y +
                     mix(vec3(0.045, 0.095, 0.175), vec3(0.105, 0.285, 0.265), N.y * 0.5 + 0.5) * uWeatherW.z) * skyAO;

      vec3 lit = col * (ambCol * ao + sunCol * (ndl * (0.52 + 0.48 * ao) + backlit)) + sunCol * spec;

      vec3 fogCol = evalHazeColor(V, L, uWeatherW);
      float cldFogBoost = 1.0 + uWeatherW.y * 0.42;
      float distFog = 1.0 - exp(-dist * 0.00026 * cldFogBoost);
      float valleyMist = (1.0 - exp(-dist * 0.00046 * cldFogBoost)) * exp(-max(p.y, 0.0) * 0.011) * mix(0.52, 0.72, uWeatherW.y);
      vec3 finalCol = mix(lit, fogCol, clamp(max(distFog, valleyMist), 0.0, 0.86));
      finalCol = acesTone(finalCol * 0.95);
      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  // ---- 4b. Distant Alpha-Cutout Ecological Conifer Forest Shader (for far canyon slopes beyond 3D grove range) ----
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
    uniform vec3 uWeatherW;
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
      vec3 sunCol = vec3(1.62, 1.06, 0.57) * uWeatherW.x +
                    vec3(0.86, 0.90, 0.96) * uWeatherW.y +
                    vec3(0.36, 0.56, 0.84) * uWeatherW.z;
      vec3 ambCol = (vec3(0.24, 0.29, 0.46) * uWeatherW.x +
                     vec3(0.42, 0.48, 0.58) * uWeatherW.y +
                     vec3(0.065, 0.165, 0.195) * uWeatherW.z) * max(skyAO, 0.40);
      vec3 lit = col * (ambCol + sunCol * (ndl * 0.94 + backlit * (1.0 - uWeatherW.y * 0.6)));

      vec3 fogCol = evalHazeColor(V, L, uWeatherW);
      float cldFogBoost = 1.0 + uWeatherW.y * 0.42;
      float distFog = 1.0 - exp(-dist * 0.00028 * cldFogBoost);
      float valleyMist = (1.0 - exp(-dist * 0.00046 * cldFogBoost)) * exp(-max(vWorldPos.y, 0.0) * 0.0115) * mix(0.52, 0.72, uWeatherW.y);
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
    uniform vec3 uWeatherW;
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

      // Fine directional glacial fjord capillary ripples + glassy calm wind-slick corridors!
      vec2 wWarp = vec2(gNoise(p * 0.022 + vec2(1.7, -2.3)), gNoise(p * 0.022 - vec2(3.1, 4.2))) * 1.1;
      vec2 uv1 = p * 0.140 + wWarp + vec2(t * 0.16, -t * 0.10);
      vec2 uv2 = p * 0.420 - wWarp * 0.5 + vec2(-t * 0.28, t * 0.20);
      vec2 uv3 = p * 1.150 + vec2(t * 0.42, t * 0.30);
      float e1 = 0.24;
      float n1x = gNoise(uv1 + vec2(e1, 0.0)) - gNoise(uv1 - vec2(e1, 0.0));
      float n1z = gNoise(uv1 + vec2(0.0, e1)) - gNoise(uv1 - vec2(0.0, e1));
      float e2 = 0.24;
      float n2x = (gNoise(uv2 + vec2(e2, 0.0)) - gNoise(uv2 - vec2(e2, 0.0))) * midFade;
      float n2z = (gNoise(uv2 + vec2(0.0, e2)) - gNoise(uv2 - vec2(0.0, e2))) * midFade;
      float e3 = 0.24;
      float n3x = (gNoise(uv3 + vec2(e3, 0.0)) - gNoise(uv3 - vec2(e3, 0.0))) * nearFade;
      float n3z = (gNoise(uv3 + vec2(0.0, e3)) - gNoise(uv3 - vec2(0.0, e3))) * nearFade;

      vec3 N = normalize(vec3(
        (n1x * 0.058 + n2x * 0.048 + n3x * 0.036) * rippleAmp,
        1.0,
        (n1z * 0.058 + n2z * 0.048 + n3z * 0.036) * rippleAmp
      ));

      // Bathymetric glacial fjord water absorption (deep cold sapphire/slate-teal).
      float foamTex = fbm3(p * 0.14 + vec2(t * 0.08, -t * 0.06));
      float depth = max(vDepth + (foamTex - 0.5) * 1.1, 0.0);
      vec3 shallowCol = vec3(0.055, 0.240, 0.285);
      vec3 midCol     = vec3(0.020, 0.102, 0.198);
      vec3 deepCol    = vec3(0.011, 0.044, 0.122);
      vec3 waterBase = mix(shallowCol, midCol, smoothstep(0.30, 5.8, depth));
      waterBase = mix(waterBase, deepCol, smoothstep(4.8, 20.0, depth));
      waterBase *= mix(0.60, 1.0, waterSunVis) * (1.0 * uWeatherW.x + 0.85 * uWeatherW.y + 0.34 * uWeatherW.z);

      // Physical Schlick Fresnel + Smooth Continuous Secant-Interpolated Heightmap Mountain & Aurora Reflection!
      float ndv = max(dot(N, V), 0.0);
      float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);
      vec3 R = reflect(-V, N);
      R.y = max(R.y, 0.010);
      vec3 skyRefl = evalSkyGradient(R, L, uWeatherW);
      // Mirror shimmering emerald-cyan-violet Aurora Borealis curtains onto the dark fjord ripples!
      if (uWeatherW.z > 0.01) {
        vec3 aurDir = normalize(vec3(R.x + N.x * 0.85, clamp(R.y * 0.72 + 0.06, 0.06, 0.26), R.z + N.z * 0.85));
        skyRefl += evalAuroraCurtains(aurDir, t) * uWeatherW.z * 0.92;
      }

      // Continuous linear-interpolated heightmap intersection finds exact mountain silhouette & elevation with ZERO step banding!
      vec2 rHoriz = normalize(R.xz + N.xz * 2.2 + vec2(1e-5, 0.0));
      float rSlope = max(R.y + (N.x + N.z) * 0.08, 0.014) / max(length(R.xz), 0.001);
      float maxExcess = -200.0;
      float hitH = 0.0;
      float hitSun = 0.4;
      float hitDist = 600.0;
      float prevDiff = -50.0;
      float prevD = 0.0;
      float prevH = 0.0;
      float prevSun = 0.4;
      float found = 0.0;
      float stepD = 24.0;
      for (int s = 0; s < 14; s++) {
        vec2 sp = p + rHoriz * stepD;
        vec2 suv = (sp - uWorldMin) / uWorldSpan;
        if (suv.x > 0.01 && suv.x < 0.99 && suv.y > 0.01 && suv.y < 0.99) {
          vec4 swm = texture2D(uWorldMap, suv);
          float sh = swm.b * 620.0 - 30.0;
          float rayY = stepD * rSlope;
          float diff = sh - rayY;
          if (diff > maxExcess) maxExcess = diff;
          if (found < 0.5 && diff > 0.0) {
            float frac = clamp(-prevDiff / max(diff - prevDiff, 0.001), 0.0, 1.0);
            hitDist = mix(prevD, stepD, frac);
            hitH    = mix(prevH, sh, frac);
            hitSun  = mix(prevSun, swm.r, frac);
            found = 1.0;
          }
          prevDiff = diff;
          prevD = stepD;
          prevH = sh;
          prevSun = swm.r;
        }
        stepD = stepD * 1.26 + 14.0;
      }

      // Silky continuous silhouette mask (zero hard-edged posterized step patches!).
      float mtnOcc = smoothstep(-14.0, 26.0, maxExcess);

      // Weather-consistent alpine fjord cliff & snow reflection.
      float reflSnow = smoothstep(78.0, 156.0, hitH);
      float reflShimmer = 0.92 + 0.16 * gNoise(p * 0.48 + vec2(t * 0.24, -t * 0.18));
      vec3 rRockSun = mix(vec3(0.032, 0.048, 0.115), vec3(0.145, 0.155, 0.215), hitSun * 0.65);
      vec3 rRockCld = mix(vec3(0.105, 0.128, 0.168), vec3(0.220, 0.245, 0.290), hitSun * 0.45);
      vec3 rRockAur = mix(vec3(0.012, 0.025, 0.055), vec3(0.038, 0.088, 0.115), hitSun * 0.55);
      vec3 reflRockCol = (rRockSun * uWeatherW.x + rRockCld * uWeatherW.y + rRockAur * uWeatherW.z) * reflShimmer;

      vec3 rSnowSun = mix(vec3(0.20, 0.25, 0.42), vec3(0.68, 0.62, 0.56), hitSun * 0.85);
      vec3 rSnowCld = mix(vec3(0.36, 0.42, 0.50), vec3(0.64, 0.68, 0.74), hitSun * 0.55);
      vec3 rSnowAur = mix(vec3(0.04, 0.11, 0.16), vec3(0.16, 0.34, 0.36), hitSun * 0.70);
      vec3 reflSnowCol = (rSnowSun * uWeatherW.x + rSnowCld * uWeatherW.y + rSnowAur * uWeatherW.z) * reflShimmer;

      vec3 mtnRefl = mix(reflRockCol, reflSnowCol, reflSnow);
      float reflFog = 1.0 - exp(-hitDist * 0.00050);
      mtnRefl = mix(mtnRefl, skyRefl * 0.78, clamp(reflFog * 0.55 + rippleAmp * 0.16, 0.0, 0.72));

      float nearCliff = clamp(vCliff * (1.0 - smoothstep(1.5, 22.0, depth) * 0.55), 0.0, 1.0);
      float reflBlend = clamp(max(mtnOcc * 0.88, nearCliff * 0.36), 0.0, 0.90);
      vec3 envRefl = mix(skyRefl, mtnRefl, reflBlend);
      vec3 col = mix(waterBase, envRefl, clamp(0.18 + fresnel * 0.78, 0.0, 0.92));

      // Shimmering sunset / overcast / polar moon glint path broken by fjord wind ripples.
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float glintVis = mix(0.16, 1.0, waterSunVis) * (1.0 - mtnOcc * 0.74) * (1.0 - nearCliff * 0.38);
      float fineSparkle = (pow(ndh, 480.0) * 1.85 + pow(ndh, 110.0) * 0.30 + pow(ndh, 24.0) * 0.05) * glintVis;
      vec3 glintCol = vec3(1.06, 0.75, 0.40) * uWeatherW.x + vec3(0.42, 0.46, 0.52) * uWeatherW.y + vec3(0.62, 0.80, 1.02) * uWeatherW.z;
      col += glintCol * fineSparkle;

      // Delicate broken coastal water-lapping foam.
      float foamPatch = fbm3(p * 0.072 + vec2(-2.4, 5.1));
      float foamBreak = smoothstep(0.46, 0.80, foamPatch * 0.60 + foamTex * 0.40);
      float shoreBand = (1.0 - smoothstep(0.0, 0.95 + foamTex * 1.1, depth)) * smoothstep(-0.15, 0.18, vDepth) * foamBreak;
      float waveCrest = sin(depth * 2.6 - t * 2.0 + foamTex * 7.5) * 0.5 + 0.5;
      float surfLines = pow(waveCrest, 6.5) * (1.0 - smoothstep(0.3, 4.2, depth)) * smoothstep(0.52, 0.82, foamTex) * foamBreak;
      float foamAmt = clamp(shoreBand * 0.38 + surfLines * 0.28, 0.0, 0.44);
      vec3 foamSun = mix(vec3(0.48, 0.58, 0.72), vec3(0.84, 0.82, 0.78), waterSunVis * 0.55 + 0.25);
      vec3 foamCld = vec3(0.68, 0.72, 0.78);
      vec3 foamAur = vec3(0.16, 0.32, 0.38);
      vec3 foamCol = foamSun * uWeatherW.x + foamCld * uWeatherW.y + foamAur * uWeatherW.z;
      col = mix(col, foamCol, foamAmt);

      vec3 fogCol = evalHazeColor(V, L, uWeatherW);
      float fog = 1.0 - exp(-dist * 0.00034 * (1.0 + uWeatherW.y * 0.42));
      col = mix(col, fogCol, clamp(fog, 0.0, 0.86));
      col = acesTone(col * 0.95);

      float shoreAlpha = mix(0.08, 0.98, smoothstep(0.0, 1.4, depth));
      gl_FragColor = vec4(col, clamp(max(shoreAlpha, foamAmt * 0.75), 0.0, 0.98));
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
    uniform vec3 uWeatherW;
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

      float angleFade = smoothstep(0.020, 0.16, abs(V.y));
      if (angleFade < 0.01) discard;

      vec2 wmUV = (p - uWorldMin) / uWorldSpan;
      float inBounds =
        smoothstep(0.0, 0.03, wmUV.x) * (1.0 - smoothstep(0.97, 1.0, wmUV.x)) *
        smoothstep(0.0, 0.03, wmUV.y) * (1.0 - smoothstep(0.97, 1.0, wmUV.y));
      float terrainH = texture2D(uWorldMap, clamp(wmUV, 0.002, 0.998)).b * 620.0 - 30.0;
      float terrainClear = mix(1.0, smoothstep(terrainH + 4.0, terrainH + 48.0, vWorldPos.y), inBounds);

      // In Cloudy mode, bring the valley cloud sea much closer & richer so peaks rise out of a real sea of clouds!
      float clearRadius = mix(mix(1650.0, 260.0, uWeatherW.y), mix(460.0, 220.0, uWeatherW.y), isHigh);
      float distMask = smoothstep(clearRadius, clearRadius + mix(950.0, 460.0, uWeatherW.y), dist) * (1.0 - smoothstep(4000.0, 5400.0, dist));
      float envMask = distMask * angleFade * terrainClear;
      if (envMask < 0.01) discard;

      float scale = mix(0.00092, 0.00060, isHigh);
      vec2 drift = vec2(uTime * 4.8, -uTime * 2.2) * scale;
      vec2 q = p * scale + drift + vec2(vLayer * 4.7, -vLayer * 3.1);
      float warp = fbm3(q * 0.85 + vec2(2.1, -3.4));
      float dens = fbm3(q * 1.55 + vec2(warp * 0.75, -warp * 0.55));
      float detail = gNoise(q * 3.8 - drift * 2.0);
      float cloud = dens * 0.70 + detail * 0.30;

      float thresh = mix(mix(0.45, 0.31, uWeatherW.y), mix(0.46, 0.35, uWeatherW.y), isHigh);
      float weatherOp = 0.44 * uWeatherW.x + 0.82 * uWeatherW.y + 0.16 * uWeatherW.z;
      float alpha = smoothstep(thresh, thresh + 0.28, cloud) * envMask * weatherOp;
      if (alpha < 0.01) discard;

      float sunAlign = pow(max(dot(-V, L), 0.0), 1.9);
      float rim = clamp((cloud - fbm3((q + L.xz * 0.09) * 1.55)) * 3.4 + 0.48, 0.0, 1.0);

      vec3 shSun = mix(vec3(0.36, 0.38, 0.58), vec3(0.30, 0.28, 0.48), isHigh);
      vec3 ltSun = mix(vec3(1.06, 0.80, 0.54), vec3(1.10, 0.76, 0.46), isHigh);
      vec3 cSun  = mix(shSun, ltSun, clamp(rim * 0.55 + sunAlign * 0.68, 0.0, 1.0));

      vec3 shCld = mix(vec3(0.44, 0.50, 0.59), vec3(0.38, 0.44, 0.54), isHigh);
      vec3 ltCld = vec3(0.92, 0.94, 0.96);
      vec3 cCld  = mix(shCld, ltCld, clamp(rim * 0.72 + sunAlign * 0.34, 0.0, 1.0));

      vec3 shAur = vec3(0.03, 0.06, 0.12);
      vec3 ltAur = vec3(0.09, 0.24, 0.26);
      vec3 cAur  = mix(shAur, ltAur, clamp(rim * 0.65 + 0.20, 0.0, 1.0));

      vec3 col = cSun * uWeatherW.x + cCld * uWeatherW.y + cAur * uWeatherW.z;
      col = acesTone(col * 0.94);

      gl_FragColor = vec4(col, alpha);
    }
  `;

  // ---- 6b. True 3D Drifting Volumetric Multi-Puff Cumulus & Alpine Cloud Sea Shader ----
  const VOL_CLOUD_VS = `
    attribute vec3 aCenter;
    attribute vec2 aCorner;
    attribute vec3 aMeta;  // x=radius, y=heightFrac (0 base..1 crown), z=tier (0 valley, 1 mid, 2 high)
    attribute vec3 aDrift; // x=seed, y=driftSpeed, z=baseAlpha
    uniform mat4 uVP;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vWorldPos;
    varying vec3 vMeta;
    varying vec2 vSeedAlpha;
    void main() {
      // Smooth continuous wind drift wrapping cleanly inside the alpine arena!
      vec2 wind = vec2(0.86, -0.51);
      float span = 5200.0;
      vec2 drifted = aCenter.xz + wind * (uTime * aDrift.y);
      drifted = mod(drifted + span * 0.5, span) - span * 0.5;
      float bobY = sin(uTime * 0.25 + aDrift.x) * 2.2;
      vec3 center = vec3(drifted.x, aCenter.y + bobY, drifted.y);
      float rad = aMeta.x;
      vec3 wp = center + uCamRight * (aCorner.x * rad * 1.24) + uCamUp * (aCorner.y * rad * 0.86);
      vUv = aCorner;
      vWorldPos = wp;
      vMeta = aMeta;
      vSeedAlpha = vec2(aDrift.x, aDrift.z);
      gl_Position = uVP * vec4(wp, 1.0);
    }
  `;

  const VOL_CLOUD_FS = `
    precision highp float;
    varying vec2 vUv;
    varying vec3 vWorldPos;
    varying vec3 vMeta;
    varying vec2 vSeedAlpha;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uWeatherW;
    uniform float uTime;
    ${GLSL_NOISE_AND_ACES}

    void main() {
      float r2 = dot(vUv, vUv);
      if (r2 > 1.0) discard;

      float dist = length(uCamPos - vWorldPos);
      float nearSoft = smoothstep(55.0, 210.0, dist);
      float farSoft  = 1.0 - smoothstep(3200.0, 4800.0, dist);
      if (nearSoft * farSoft < 0.01) discard;

      float seed = vSeedAlpha.x;
      float tier = vMeta.z;
      float hFrac = vMeta.y;

      vec2 nUv = vUv * 1.45 + vec2(seed * 0.37, -seed * 0.53) + vec2(uTime * 0.014, -uTime * 0.008);
      float n1 = fbm3(nUv);
      float n2 = gNoise(nUv * 2.7 + vec2(3.1, -2.4));
      float billow = n1 * 0.72 + n2 * 0.28;
      float radial = 1.0 - sqrt(r2);
      float shape = smoothstep(0.06, 0.58, radial * 0.82 + (billow - 0.44) * 0.62);
      if (shape < 0.01) discard;

      float isValley = 1.0 - step(0.5, tier);
      float tierVisSun = mix(0.24, 0.92, 1.0 - isValley);
      float tierVisCld = mix(0.96, 0.72, 1.0 - isValley);
      float tierVisAur = mix(0.12, 0.22, 1.0 - isValley);
      float weatherVis = tierVisSun * uWeatherW.x + tierVisCld * uWeatherW.y + tierVisAur * uWeatherW.z;
      float alpha = shape * vSeedAlpha.y * weatherVis * nearSoft * farSoft * mix(0.68, 0.78, uWeatherW.y);
      if (alpha < 0.008) discard;

      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      float sunAlign = max(dot(-V, L), 0.0);
      float hgScatter = pow(sunAlign, 3.0) * 0.58 + pow(sunAlign, 12.0) * 0.45;
      float topShade = clamp(hFrac * 0.54 + (vUv.y * 0.5 + 0.5) * 0.46 + (billow - 0.5) * 0.34, 0.0, 1.0);

      vec3 shSun = vec3(0.26, 0.25, 0.46);
      vec3 ltSun = vec3(1.22, 0.86, 0.54);
      vec3 cSun  = mix(shSun, ltSun, clamp(smoothstep(0.14, 0.86, topShade) * 0.86 + hgScatter * 0.55, 0.0, 1.0));
      cSun += vec3(1.16, 0.78, 0.42) * hgScatter * (1.0 - shape * 0.42) * 0.46;

      // Dramatic volumetric cloud-sea contrast: deep cool slate undersides -> luminous creamy white cauliflower tops!
      vec3 shCld = vec3(0.32, 0.39, 0.50);
      vec3 ltCld = vec3(1.04, 1.05, 1.08);
      vec3 cCld  = mix(shCld, ltCld, clamp(smoothstep(0.12, 0.84, topShade) * 0.92 + hgScatter * 0.26, 0.0, 1.0));

      vec3 shAur = vec3(0.024, 0.044, 0.095);
      vec3 ltAur = vec3(0.105, 0.280, 0.300);
      vec3 cAur  = mix(shAur, ltAur, clamp(topShade * 0.72 + hgScatter * 0.30, 0.0, 1.0));

      vec3 col = cSun * uWeatherW.x + cCld * uWeatherW.y + cAur * uWeatherW.z;
      vec3 fogCol = evalHazeColor(V, L, uWeatherW);
      float fog = 1.0 - exp(-dist * 0.00016);
      col = mix(col, fogCol, clamp(fog, 0.0, 0.58));
      col = acesTone(col * 0.95);
      gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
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

  // Soft translucent golden-hour tire touchdown rubber smoke puff shader (reuses HALO_VS billboard).
  const SMOKE_FS = `
    precision highp float;
    varying vec2 vUv;
    uniform vec4 uColor;
    void main() {
      float r2 = dot(vUv, vUv);
      if (r2 > 1.0) discard;
      float soft = pow(1.0 - r2, 1.85);
      float lit = mix(0.80, 1.06, clamp(vUv.y * 0.5 + 0.5, 0.0, 1.0));
      gl_FragColor = vec4(uColor.rgb * lit, soft * uColor.a);
    }
  `;

  // ---- 9. Soft Gaussian Wingtip Vapor Trail Shader (feathered edges — ZERO rigid ruler wires!) ----
  const TRAIL_VS = `
    attribute vec3 aPos;
    attribute float aAlpha;
    attribute float aAcross;
    uniform mat4 uVP;
    varying float vAlpha;
    varying float vAcross;
    void main() {
      vAlpha = aAlpha;
      vAcross = aAcross;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const TRAIL_FS = `
    precision highp float;
    varying float vAlpha;
    varying float vAcross;
    void main() {
      float edge = exp(-vAcross * vAcross * 4.2);
      gl_FragColor = vec4(0.96, 0.92, 0.88, vAlpha * edge);
    }
  `;

  // ---- 10. Soft Feathered Analytical Multi-Lobe Aircraft Ground Shadow Shader (ZERO hard polygon spikes!) ----
  const SHADOW_VS = `
    attribute vec2 aQuad;
    uniform mat4 uVP;
    uniform mat4 uModel;
    varying vec2 vUv;
    void main() {
      vUv = aQuad;
      gl_Position = uVP * uModel * vec4(aQuad.x, 0.0, aQuad.y, 1.0);
    }
  `;

  const SHADOW_FS = `
    precision highp float;
    varying vec2 vUv;
    uniform float uAlpha;
    uniform float uBlur;
    void main() {
      vec2 p = vUv; // x in [-1..1] across span, y in [-1..1] nose (-1) to tail (+1)
      float ax = abs(p.x);
      // Soft elongated fuselage oval
      float dFuse = length(vec2(p.x / 0.16, (p.y + 0.04) / 0.76));
      // Soft swept main wings (sweep backward as |x| increases)
      float wingZ = 0.06 + ax * 0.34;
      float wingChord = mix(0.26, 0.10, clamp(ax / 0.84, 0.0, 1.0));
      float dWing = length(vec2(max(ax - 0.78, 0.0) / 0.14, (p.y - wingZ) / wingChord));
      // Soft horizontal stabilators
      float tailZ = 0.58 + ax * 0.22;
      float dTail = length(vec2(max(ax - 0.38, 0.0) / 0.12, (p.y - tailZ) / 0.13));

      float d = min(dFuse, min(dWing, dTail));
      float bodyShad = 1.0 - smoothstep(0.65, 1.05 + uBlur, d);
      // Subtle grounded wheel-footprint AO spots beneath nose & main gear tires
      float wNose = exp(-dot((p - vec2(0.0, -0.46)) / vec2(0.12, 0.14), (p - vec2(0.0, -0.46)) / vec2(0.12, 0.14)));
      float wMain = exp(-dot((vec2(ax, p.y) - vec2(0.26, 0.12)) / vec2(0.14, 0.16), (vec2(ax, p.y) - vec2(0.26, 0.12)) / vec2(0.14, 0.16)));
      float a = clamp(bodyShad * 0.72 + (wNose * 0.25 + wMain * 0.42), 0.0, 1.0) * uAlpha;
      if (a < 0.008) discard;
      gl_FragColor = vec4(0.015, 0.020, 0.036, a);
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
    const treeProg     = createProgram(gl, TREE_VS, TREE_FS);
    const foliageProg  = createProgram(gl, FOLIAGE_VS, FOLIAGE_FS);
    const waterProg    = createProgram(gl, WATER_VS, WATER_FS);
    const cloudProg    = createProgram(gl, CLOUD_VS, CLOUD_FS);
    const volCloudProg = createProgram(gl, VOL_CLOUD_VS, VOL_CLOUD_FS);
    const emissiveProg = createProgram(gl, EMISSIVE_VS, EMISSIVE_FS);
    const haloProg     = createProgram(gl, HALO_VS, HALO_FS);
    const smokeProg    = createProgram(gl, HALO_VS, SMOKE_FS);
    const trailProg    = createProgram(gl, TRAIL_VS, TRAIL_FS);
    const shadowProg   = createProgram(gl, SHADOW_VS, SHADOW_FS);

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
    const treeBufs    = TREES.buildTreesMesh().chunks.map(function (c) {
      return uploadStaticMesh(gl, c, true);
    });
    const bouldersBuf = uploadStaticMesh(gl, TERRAIN.buildBouldersMesh(), false);
    const cloudBuf    = uploadStaticMesh(gl, TERRAIN.buildCloudLayersMesh(), false);
    const volCloudBuf = uploadStaticMesh(gl, TERRAIN.buildVolumetricCloudsMesh(), false);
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
      airbrake:      uploadStaticMesh(gl, jetRaw.airbrake, false),
      spoilerL:      uploadStaticMesh(gl, jetRaw.spoilerL, false),
      spoilerR:      uploadStaticMesh(gl, jetRaw.spoilerR, false),
      gearUpper:     uploadStaticMesh(gl, jetRaw.gearUpper, false),
      gearNoseLower: uploadStaticMesh(gl, jetRaw.gearNoseLower, false),
      gearMainLower: uploadStaticMesh(gl, jetRaw.gearMainLower, false),
      burner:        uploadStaticMesh(gl, jetRaw.burner, false),
      navLights:   uploadStaticMesh(gl, jetRaw.navLights, false),
      cockpitNose: uploadStaticMesh(gl, jetRaw.cockpitNose, false),
    };

    const identityMat = M.mat4Identity();
    const rwyDirXZ    = new Float32Array([CFG.RUNWAY.dir[0], CFG.RUNWAY.dir[2]]);
    const rwyRightXZ  = new Float32Array([CFG.RUNWAY.right[0], CFG.RUNWAY.right[2]]);
    const worldMinXZ  = new Float32Array([CFG.WORLD.minX, CFG.WORLD.minZ]);
    const worldSpanXZ = new Float32Array([CFG.WORLD.maxX - CFG.WORLD.minX, CFG.WORLD.maxZ - CFG.WORLD.minZ]);

    // Smooth weather interpolation state (snaps on boot/preset reload, smoothly blends on live [T] switch!).
    const weatherState = {
      initialized: false,
      w: [1, 0, 0],
      sunDir: [CFG.SUN_DIR[0], CFG.SUN_DIR[1], CFG.SUN_DIR[2]],
      jetLightPos: [0, 0, 0],
      jetLightDir: [1, 0],
      jetLightOn: 0.0,
    };

    function updateWeather(state, dt, snap) {
      const cfgW = CFG.WEATHERS[state.weather] || CFG.WEATHERS.sunset;
      const k = (snap || !weatherState.initialized) ? 1.0 : (1 - Math.exp(-dt * 3.8));
      for (let i = 0; i < 3; i++) {
        weatherState.w[i] = M.lerp(weatherState.w[i], cfgW.weights[i], k);
        weatherState.sunDir[i] = M.lerp(weatherState.sunDir[i], cfgW.sunDir[i], k);
      }
      const wSum = weatherState.w[0] + weatherState.w[1] + weatherState.w[2] || 1;
      weatherState.w[0] /= wSum;
      weatherState.w[1] /= wSum;
      weatherState.w[2] /= wSum;
      const sLen = Math.hypot(weatherState.sunDir[0], weatherState.sunDir[1], weatherState.sunDir[2]) || 1;
      weatherState.sunDir[0] /= sLen;
      weatherState.sunDir[1] /= sLen;
      weatherState.sunDir[2] /= sLen;
      weatherState.initialized = true;
    }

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
      gl.uniform3fv(gl.getUniformLocation(terrainProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(terrainProg, 'uWeatherW'), weatherState.w);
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
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uWeatherW'), weatherState.w);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uJetLightPos'), weatherState.jetLightPos);
      gl.uniform2fv(gl.getUniformLocation(litProg, 'uJetLightDir'), weatherState.jetLightDir);
      gl.uniform1f(gl.getUniformLocation(litProg, 'uJetLightOn'), weatherState.jetLightOn);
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

    function drawTrees3D(bufs, vpMat, camPos) {
      gl.useProgram(treeProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, worldMapTex);
      gl.uniform1i(gl.getUniformLocation(treeProg, 'uWorldMap'), 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(treeProg, 'uVP'), false, vpMat);
      gl.uniform3fv(gl.getUniformLocation(treeProg, 'uCamPos'), camPos);
      gl.uniform3fv(gl.getUniformLocation(treeProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(treeProg, 'uWeatherW'), weatherState.w);
      gl.uniform2fv(gl.getUniformLocation(treeProg, 'uWorldMin'), worldMinXZ);
      gl.uniform2fv(gl.getUniformLocation(treeProg, 'uWorldSpan'), worldSpanXZ);
      const aPos   = gl.getAttribLocation(treeProg, 'aPos');
      const aNorm  = gl.getAttribLocation(treeProg, 'aNorm');
      const aCol   = gl.getAttribLocation(treeProg, 'aCol');
      const aMatAo = gl.getAttribLocation(treeProg, 'aMatAo');
      const stride = 44;
      for (let i = 0; i < bufs.length; i++) {
        const b = bufs[i];
        if (!b.indexCount) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(aNorm);
        gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, stride, 12);
        gl.enableVertexAttribArray(aCol);
        gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, stride, 24);
        gl.enableVertexAttribArray(aMatAo);
        gl.vertexAttribPointer(aMatAo, 2, gl.FLOAT, false, stride, 36);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo);
        gl.drawElements(gl.TRIANGLES, b.indexCount, gl.UNSIGNED_SHORT, 0);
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
      gl.uniform3fv(gl.getUniformLocation(foliageProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(foliageProg, 'uWeatherW'), weatherState.w);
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

    const camState = {
      initialized: false,
      mode: null,
      relEye: [0, 0, 0],
      relTarget: [0, 0, 0],
      up: [0, 1, 0],
      trackY: 0,
      fov: 57,
      flareLow: 0,
      rolloutBlend: 0,
      touchDip: 0,
      touchDipVel: 0,
      lastPos: [0, 0, 0],
    };

    function resetCamera() {
      camState.initialized = false;
      camState.touchDip = 0;
      camState.touchDipVel = 0;
      weatherState.initialized = false;
    }

    function computeCamera(state, aspect, dt) {
      const stepDt = M.clamp(dt || (1 / 60), 0.004, 0.05);
      const basis = M.basisFromEuler(state.yaw, state.pitch, state.roll);

      // Detect preset reload, mode switch, or teleport so camera snaps cleanly on frame 1.
      const jumpDist = Math.hypot(
        state.pos[0] - camState.lastPos[0],
        state.pos[1] - camState.lastPos[1],
        state.pos[2] - camState.lastPos[2]
      );
      const snap = !camState.initialized || camState.mode !== state.cameraMode || jumpDist > 40;

      // Subtle critically-damped touchdown camera cushion impulse (absorbs landing weight without harsh shake).
      if (!snap && state.events) {
        for (let i = 0; i < state.events.length; i++) {
          const ev = state.events[i];
          if (ev.type === 'touchdown') {
            const strength = M.clamp(ev.intensity || 0.45, 0.25, 1.0);
            camState.touchDipVel -= 0.72 + strength * 0.68;
          } else if (ev.type === 'nose_touch') {
            camState.touchDipVel -= 0.28;
          }
        }
      }
      const dipAcc = -camState.touchDip * 34.0 - camState.touchDipVel * 10.6;
      camState.touchDipVel += dipAcc * stepDt;
      camState.touchDip = M.clamp(camState.touchDip + camState.touchDipVel * stepDt, -0.26, 0.10);

      // Gentle speed-attenuated tarmac micro-vibration (decays smoothly as speed^2 during rollout).
      const rumbleAmt = state.rolloutRumble || 0;
      const rumbleY = rumbleAmt * (Math.sin(state.time * 43.0) * 0.015 + Math.sin(state.time * 67.0) * 0.009);
      const rumbleX = rumbleAmt * Math.sin(state.time * 31.0) * 0.008;

      const flareTarget = state.gearDeploy * M.smoothstep(24, 3.5, state.agl);
      const rolloutTarget = state.onGround ? 1 : 0;
      if (snap) {
        camState.flareLow = flareTarget;
        camState.rolloutBlend = rolloutTarget;
        camState.touchDip = 0;
        camState.touchDipVel = 0;
      } else {
        camState.flareLow = M.lerp(camState.flareLow, flareTarget, 1 - Math.exp(-stepDt * 3.8));
        camState.rolloutBlend = M.lerp(camState.rolloutBlend, rolloutTarget, 1 - Math.exp(-stepDt * 2.4));
      }

      let eye, target, up, fovDeg;
      if (state.cameraMode === 'cockpit') {
        const seatBob = camState.touchDip * 0.16 + rumbleY * 0.45;
        eye = [
          state.pos[0] + basis.forward[0] * 2.15 + basis.up[0] * (1.08 + seatBob),
          state.pos[1] + basis.forward[1] * 2.15 + basis.up[1] * (1.08 + seatBob),
          state.pos[2] + basis.forward[2] * 2.15 + basis.up[2] * (1.08 + seatBob),
        ];
        target = M.vec3Add(eye, M.vec3Scale(basis.forward, 80));
        up = basis.up;
        const desiredFov = 60 - camState.rolloutBlend * M.smoothstep(48, 8, state.speed) * 2.0;
        camState.fov = snap ? desiredFov : M.lerp(camState.fov, desiredFov, 1 - Math.exp(-stepDt * 3.4));
        fovDeg = camState.fov;
      } else {
        const speedCloseIn = camState.rolloutBlend * M.smoothstep(45, 6, state.speed) * 1.15;
        const speedLag = M.clamp((state.speed - 65) * 0.04, 0, 3.2) - speedCloseIn;
        const parkedShowcase = state.landed ? M.smoothstep(14, 0.5, state.speed) : 0;
        const distBack = 16.5 + speedLag - camState.flareLow * 1.2 + parkedShowcase * 1.2;
        const heightUp = 5.65 - camState.flareLow * 2.10 + camState.rolloutBlend * 0.65 + parkedShowcase * 0.35;
        // Post-landing 3/4 showcase orbit frames landed VX-7 jet, RWY 07 markings, ATC tower & lush close-up 3D snow-tipped pine/spruce groves!
        const sideShift = parkedShowcase * 8.8;
        const desiredRelEye = [
          -basis.forward[0] * distBack + basis.up[0] * heightUp * 0.45 + basis.right[0] * sideShift,
          -basis.forward[1] * distBack + heightUp * 0.82,
          -basis.forward[2] * distBack + basis.up[2] * heightUp * 0.45 + basis.right[2] * sideShift,
        ];
        const desiredRelTarget = [
          basis.forward[0] * 26 + basis.up[0] * 0.9 - basis.right[0] * (parkedShowcase * 6.2),
          basis.forward[1] * 26 + basis.up[1] * 0.9 - camState.rolloutBlend * 1.35 + parkedShowcase * 1.6,
          basis.forward[2] * 26 + basis.up[2] * 0.9 - basis.right[2] * (parkedShowcase * 6.2),
        ];
        const desiredUp = M.vec3Norm([
          basis.up[0] * 0.34,
          0.66 + basis.up[1] * 0.34,
          basis.up[2] * 0.34,
        ]);
        const rolloutFovEase = camState.rolloutBlend * M.smoothstep(48, 6, state.speed) * 2.5;
        const desiredFov = 57 + M.clamp((state.speed - 90) * 0.08, 0, 7) - rolloutFovEase;

        if (snap) {
          camState.relEye = desiredRelEye;
          camState.relTarget = desiredRelTarget;
          camState.up = desiredUp;
          camState.trackY = state.pos[1];
          camState.fov = desiredFov;
        } else {
          // Softly damp chase offset & vertical tracking during flare/touchdown so transition is silky with zero jump.
          const offsetRate = M.lerp(9.5, 5.8, Math.max(camState.flareLow, camState.rolloutBlend));
          const kOff = 1 - Math.exp(-stepDt * offsetRate);
          const kY = 1 - Math.exp(-stepDt * M.lerp(13.0, 8.0, Math.max(camState.flareLow, camState.rolloutBlend)));
          const kUp = 1 - Math.exp(-stepDt * 8.5);
          for (let i = 0; i < 3; i++) {
            camState.relEye[i] = M.lerp(camState.relEye[i], desiredRelEye[i], kOff);
            camState.relTarget[i] = M.lerp(camState.relTarget[i], desiredRelTarget[i], kOff);
            camState.up[i] = M.lerp(camState.up[i], desiredUp[i], kUp);
          }
          camState.up = M.vec3Norm(camState.up);
          camState.trackY = M.lerp(camState.trackY, state.pos[1], kY);
          camState.fov = M.lerp(camState.fov, desiredFov, 1 - Math.exp(-stepDt * 3.4));
        }

        const rawEye = [
          state.pos[0] + camState.relEye[0] + basis.right[0] * rumbleX,
          camState.trackY + camState.relEye[1] + camState.touchDip + rumbleY,
          state.pos[2] + camState.relEye[2] + basis.right[2] * rumbleX,
        ];
        // Smooth-max floor clearance prevents any hard clamp kink when skimming low over RWY 07 asphalt.
        const eyeRwy = TERRAIN.isOnRunway(rawEye[0], rawEye[2]);
        const floorY = eyeRwy.onDeck
          ? CFG.RUNWAY.elevation + 1.85
          : Math.max(TERRAIN.sampleTerrainHeight(rawEye[0], rawEye[2]), 0) + 3.2;
        const diff = rawEye[1] - floorY;
        const smoothEyeY = floorY + 0.5 * (diff + Math.sqrt(diff * diff + 0.9));

        eye = [rawEye[0], smoothEyeY, rawEye[2]];
        target = [
          state.pos[0] + camState.relTarget[0],
          camState.trackY + camState.relTarget[1] + camState.touchDip * 0.25,
          state.pos[2] + camState.relTarget[2],
        ];
        up = camState.up;
        fovDeg = camState.fov;
      }

      camState.initialized = true;
      camState.mode = state.cameraMode;
      camState.lastPos[0] = state.pos[0];
      camState.lastPos[1] = state.pos[1];
      camState.lastPos[2] = state.pos[2];

      const fovRad = fovDeg * CFG.DEG;
      const proj = M.mat4Perspective(fovRad, aspect, 0.45, 5800);
      const view = M.mat4LookAt(eye, target, up);
      const vp = M.mat4Multiply(proj, view);
      const camFwd = M.vec3Norm(M.vec3Sub(target, eye));
      const camRight = M.vec3Norm(M.vec3Cross(camFwd, up));
      const camUp = M.vec3Cross(camRight, camFwd);
      const tanY = Math.tan(fovRad * 0.5);
      return { eye, target, camFwd, camRight, camUp, tanHalfFov: [tanY * aspect, tanY], vp, basis, fovDeg };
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

    function render(state, trails, tireSmoke, dt) {
      const width = canvas.width;
      const height = canvas.height;
      gl.viewport(0, 0, width, height);
      gl.clearDepth(1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);

      const cam = computeCamera(state, width / height, dt);
      const time = state.time;
      updateWeather(state, M.clamp(dt || (1 / 60), 0.004, 0.05), false);
      const nightAmt = weatherState.w[2];

      // Aircraft nose landing-light projection onto RWY 07 tarmac when gear is deployed at night.
      const fwdLen = Math.hypot(cam.basis.forward[0], cam.basis.forward[2]) || 1;
      weatherState.jetLightPos[0] = state.pos[0];
      weatherState.jetLightPos[1] = state.pos[1];
      weatherState.jetLightPos[2] = state.pos[2];
      weatherState.jetLightDir[0] = cam.basis.forward[0] / fwdLen;
      weatherState.jetLightDir[1] = cam.basis.forward[2] / fwdLen;
      weatherState.jetLightOn = (nightAmt > 0.08 && state.gearDeploy > 0.35 && state.agl < 65) ? 1.0 : 0.0;

      // 1. Dynamic Weather Sky Dome (Sunset Golden Hour / Overcast Cloud Sky / Aurora Polar Night + Stars)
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
      gl.uniform3fv(gl.getUniformLocation(skyProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(skyProg, 'uWeatherW'), weatherState.w);
      gl.uniform1f(gl.getUniformLocation(skyProg, 'uTime'), time);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.depthMask(true);

      // 2. Opaque Cordilleras, Stratified Eroded Terrain, Boulders, True 3D Branching Trees, Far Forest & RWY 07 Airbase
      drawTerrain(farMtnBuf, cam.vp, cam.eye, true);
      for (let ci = 0; ci < terrainBufs.length; ci++) {
        drawTerrain(terrainBufs[ci], cam.vp, cam.eye, false);
      }
      drawLit(bouldersBuf, identityMat, cam.vp, cam.eye, 0.0);
      drawTrees3D(treeBufs, cam.vp, cam.eye);
      drawFoliage(forestBuf, cam.vp, cam.eye);
      drawLit(rwyTarmacBuf, identityMat, cam.vp, cam.eye, 2.0);
      drawLit(rwySolidBuf, identityMat, cam.vp, cam.eye, 0.0);
      drawLit(rwyGlassBuf, identityMat, cam.vp, cam.eye, 3.0);

      // 3. Weather-Consistent Glacial Fjord Water (Mountain + Aurora Reflections!)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(waterProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, worldMapTex);
      gl.uniform1i(gl.getUniformLocation(waterProg, 'uWorldMap'), 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(waterProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uCamPos'), cam.eye);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uWeatherW'), weatherState.w);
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

      // 4a. Layered Alpine Valley Cloud Sea & High Cloud Decks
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
      gl.uniform3fv(gl.getUniformLocation(cloudProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(cloudProg, 'uWeatherW'), weatherState.w);
      gl.uniform2fv(gl.getUniformLocation(cloudProg, 'uWorldMin'), worldMinXZ);
      gl.uniform2fv(gl.getUniformLocation(cloudProg, 'uWorldSpan'), worldSpanXZ);
      gl.uniform1f(gl.getUniformLocation(cloudProg, 'uTime'), time);
      gl.drawArrays(gl.TRIANGLES, 0, cloudBuf.vertexCount);

      // 4b. Sculpted 3D Drifting Volumetric Multi-Puff Cumulus & Cloud-Sea Billows
      gl.useProgram(volCloudProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, volCloudBuf.vbo);
      const vcCenter = gl.getAttribLocation(volCloudProg, 'aCenter');
      const vcCorner = gl.getAttribLocation(volCloudProg, 'aCorner');
      const vcMeta   = gl.getAttribLocation(volCloudProg, 'aMeta');
      const vcDrift  = gl.getAttribLocation(volCloudProg, 'aDrift');
      gl.enableVertexAttribArray(vcCenter);
      gl.vertexAttribPointer(vcCenter, 3, gl.FLOAT, false, 44, 0);
      gl.enableVertexAttribArray(vcCorner);
      gl.vertexAttribPointer(vcCorner, 2, gl.FLOAT, false, 44, 12);
      gl.enableVertexAttribArray(vcMeta);
      gl.vertexAttribPointer(vcMeta, 3, gl.FLOAT, false, 44, 20);
      gl.enableVertexAttribArray(vcDrift);
      gl.vertexAttribPointer(vcDrift, 3, gl.FLOAT, false, 44, 32);
      gl.uniformMatrix4fv(gl.getUniformLocation(volCloudProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(volCloudProg, 'uCamRight'), cam.camRight);
      gl.uniform3fv(gl.getUniformLocation(volCloudProg, 'uCamUp'), cam.camUp);
      gl.uniform3fv(gl.getUniformLocation(volCloudProg, 'uCamPos'), cam.eye);
      gl.uniform3fv(gl.getUniformLocation(volCloudProg, 'uSunDir'), weatherState.sunDir);
      gl.uniform3fv(gl.getUniformLocation(volCloudProg, 'uWeatherW'), weatherState.w);
      gl.uniform1f(gl.getUniformLocation(volCloudProg, 'uTime'), time);
      gl.drawArrays(gl.TRIANGLES, 0, volCloudBuf.vertexCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      // 5. Runway Lamps, Crisp Saturated PAPI Optics, Dual-Layer Aircraft Ground Shadow & Pinpoint Halos
      drawEmissive(rwyEmissiveBuf, identityMat, cam.vp, [1, 1, 1, 1], time, false);
      const rwyNow = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
      if (rwyNow.onDeck && state.agl < 32) {
        const sFade = 1.0 - M.smoothstep(0.5, 32.0, state.agl);
        const sScale = 1.0 + state.agl * 0.028;
        const blur = M.clamp(state.agl * 0.065, 0.12, 0.95);
        const yawBasis = M.basisFromEuler(state.yaw, 0, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.useProgram(shadowProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
        const sQuad = gl.getAttribLocation(shadowProg, 'aQuad');
        gl.enableVertexAttribArray(sQuad);
        gl.vertexAttribPointer(sQuad, 2, gl.FLOAT, false, 0, 0);
        gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, 'uVP'), false, cam.vp);
        // Single clean soft-feathered sun-cast shadow + grounded contact penumbra (ZERO jagged polygon spikes!).
        const off = M.clamp(state.agl * 0.36, 0.15, 4.2);
        const sPos = [
          state.pos[0] - CFG.SUN_DIR[0] * off,
          CFG.RUNWAY.elevation + 0.36,
          state.pos[2] - CFG.SUN_DIR[2] * off,
        ];
        const sMat = M.mat4FromBasis(sPos, yawBasis.right, [0, 1, 0], yawBasis.forward, [7.6 * sScale, 1, 8.6 * sScale]);
        gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, 'uModel'), false, sMat);
        gl.uniform1f(gl.getUniformLocation(shadowProg, 'uAlpha'), 0.56 * sFade);
        gl.uniform1f(gl.getUniformLocation(shadowProg, 'uBlur'), blur);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // Crisp saturated PAPI optical lenses inside compact baffled matte-black hoods (unoccluded front lens matching MFD 1:1!).
      const papiWhites = computePapiWhiteCount(state.pos);
      for (let i = 0; i < rwyData.papiPositions.length; i++) {
        const p = rwyData.papiPositions[i];
        const isWhite = i < papiWhites;
        const pMat = M.mat4FromBasis(p, CFG.RUNWAY.right, [0, 1, 0], CFG.RUNWAY.dir, [0.34, 0.16, 0.14]);
        drawEmissive(papiCubeBuf, pMat, cam.vp, isWhite ? [1.0, 0.96, 0.88, 1.0] : [1.0, 0.10, 0.06, 1.0], time, false);
      }

      // Optical halos on PAPI, threshold, runway edge, centerline, approach trestle & tower beacon (vivid at night!).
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
      const haloAlphaBoost = 1.0 + nightAmt * 1.95;
      const haloSizeBoost = 1.0 + nightAmt * 0.55;
      const activeSeq = (Math.floor(time * 4.5) % 6) + 1;
      for (let i = 0; i < rwyData.lightHalos.length; i++) {
        const lh = rwyData.lightHalos[i];
        if (lh.nightOnly && nightAmt < 0.05) continue;
        const baseA = lh.nightOnly ? (0.48 * nightAmt) : (0.28 * haloAlphaBoost);
        const isRabbit = lh.seqIdx && lh.seqIdx === activeSeq;
        const rabbitMul = isRabbit ? (1.6 + nightAmt * 0.9) : 1.0;
        drawHalo(lh.pos, [lh.col[0], lh.col[1], lh.col[2], Math.min(0.95, baseA * rabbitMul)], lh.size * 0.88 * haloSizeBoost * (isRabbit ? 1.45 : 1.0));
      }
      for (let i = 0; i < rwyData.papiPositions.length; i++) {
        const isWhite = i < papiWhites;
        const col4 = isWhite
          ? [1.0, 0.94, 0.82, Math.min(0.92, 0.36 * haloAlphaBoost)]
          : [1.0, 0.12, 0.08, Math.min(0.96, 0.58 * haloAlphaBoost)];
        drawHalo(rwyData.papiPositions[i], col4, 1.12 * haloSizeBoost);
      }
      // Aircraft wingtip nav & landing-light optical halos in Aurora Night mode!
      if (nightAmt > 0.08 && state.cameraMode !== 'cockpit') {
        const b = cam.basis;
        const portTip = [state.pos[0] - b.right[0] * 5.0 + b.forward[0] * -1.4, state.pos[1] - b.right[1] * 5.0 + b.forward[1] * -1.4, state.pos[2] - b.right[2] * 5.0 + b.forward[2] * -1.4];
        const stbdTip = [state.pos[0] + b.right[0] * 5.0 + b.forward[0] * -1.4, state.pos[1] + b.right[1] * 5.0 + b.forward[1] * -1.4, state.pos[2] + b.right[2] * 5.0 + b.forward[2] * -1.4];
        const tailTop = [state.pos[0] - b.forward[0] * 4.9 + b.up[0] * 1.9, state.pos[1] - b.forward[1] * 4.9 + b.up[1] * 1.9, state.pos[2] - b.forward[2] * 4.9 + b.up[2] * 1.9];
        drawHalo(portTip, [1.0, 0.14, 0.12, 0.72 * nightAmt], 1.15);
        drawHalo(stbdTip, [0.16, 1.0, 0.42, 0.72 * nightAmt], 1.15);
        const strobe = (time % 1.1) < 0.14 ? 1.0 : 0.25;
        drawHalo(tailTop, [0.92, 0.96, 1.0, 0.78 * nightAmt * strobe], 1.35 * strobe);
        if (state.gearDeploy > 0.35) {
          const noseL = [state.pos[0] + b.forward[0] * 3.8 - b.up[0] * 1.1, state.pos[1] + b.forward[1] * 3.8 - b.up[1] * 1.1, state.pos[2] + b.forward[2] * 3.8 - b.up[2] * 1.1];
          drawHalo(noseL, [1.0, 0.95, 0.82, 0.80 * nightAmt], 1.65);
        }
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

        // Upper-wing ground spoilers deploy smoothly on main-gear touchdown for aerodynamic braking & lift dump.
        if ((state.spoilerDeploy || 0) > 0.02) {
          const spAng = state.spoilerDeploy * 0.82;
          const spL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-2.02, 0.17, 1.44), M.mat4FromRotationX(spAng)));
          const spR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 2.02, 0.17, 1.44), M.mat4FromRotationX(spAng)));
          drawLit(jetBuf.spoilerL, spL, cam.vp, cam.eye, 4.0);
          drawLit(jetBuf.spoilerR, spR, cam.vp, cam.eye, 4.0);
        }

        // Articulated retractable tricycle landing gear with oleo shock-strut compression travel!
        if (state.gearDeploy > 0.05) {
          const extY = (1 - state.gearDeploy) * 1.1;
          const mainTravel = (state.mainCompression || 0) * 0.34;
          const noseTravel = (state.noseCompression || 0) * 0.28;
          const gUpper = M.mat4Multiply(jetMat, M.mat4FromBasis([0, extY, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [1, state.gearDeploy, 1]));
          const gMain  = M.mat4Multiply(jetMat, M.mat4FromBasis([0, extY + mainTravel, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [1, state.gearDeploy, 1]));
          const gNose  = M.mat4Multiply(jetMat, M.mat4FromBasis([0, extY + noseTravel, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [1, state.gearDeploy, 1]));
          drawLit(jetBuf.gearUpper, gUpper, cam.vp, cam.eye, 4.0);
          drawLit(jetBuf.gearMainLower, gMain, cam.vp, cam.eye, 4.0);
          drawLit(jetBuf.gearNoseLower, gNose, cam.vp, cam.eye, 4.0);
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

      // 7. Sleek Translucent Holographic Target Rings (distance-softened so close rings frame cleanly without cluttering aircraft/canyon!)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const maxRingVis = Math.min(state.nextRing + 2, CFG.RINGS.length);
      for (let i = state.nextRing; i < maxRingVis; i++) {
        const ring = CFG.RINGS[i];
        const isNext = i === state.nextRing;
        const rBasis = M.basisFromEuler(ring.yaw, 0, 0);
        const rMat = M.mat4FromBasis(ring.pos, rBasis.right, rBasis.up, rBasis.forward, [ring.radius, ring.radius, ring.radius]);
        const ringDist = M.vec3Len(M.vec3Sub(ring.pos, cam.eye));
        const nearSoft = M.lerp(0.18, 0.34, M.smoothstep(65, 220, ringDist));
        const tint = isNext ? [1.0, 0.88, 0.46, nearSoft] : [0.34, 0.96, 0.92, 0.12];
        drawEmissive(ringBuf, rMat, cam.vp, tint, time, true);
      }

      // 8. Soft Gaussian Wingtip Vapor Trails (Chase view)
      if (state.cameraMode === 'chase' && trails) {
        const ribbon = trails.buildRibbonVertices(cam.eye);
        if (ribbon.length > 0) {
          gl.useProgram(trailProg);
          gl.bindBuffer(gl.ARRAY_BUFFER, trailVbo);
          gl.bufferData(gl.ARRAY_BUFFER, ribbon, gl.DYNAMIC_DRAW);
          const tPos    = gl.getAttribLocation(trailProg, 'aPos');
          const tAlpha  = gl.getAttribLocation(trailProg, 'aAlpha');
          const tAcross = gl.getAttribLocation(trailProg, 'aAcross');
          gl.enableVertexAttribArray(tPos);
          gl.vertexAttribPointer(tPos, 3, gl.FLOAT, false, 20, 0);
          gl.enableVertexAttribArray(tAlpha);
          gl.vertexAttribPointer(tAlpha, 1, gl.FLOAT, false, 20, 12);
          gl.enableVertexAttribArray(tAcross);
          gl.vertexAttribPointer(tAcross, 1, gl.FLOAT, false, 20, 16);
          gl.uniformMatrix4fv(gl.getUniformLocation(trailProg, 'uVP'), false, cam.vp);
          gl.drawArrays(gl.TRIANGLES, 0, ribbon.length / 5);
        }
      }

      // 8b. Restrained Golden-Hour Tire Touchdown Smoke & Friction Wisps
      if (tireSmoke) {
        const puffs = tireSmoke.getPuffs();
        if (puffs.length > 0) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.useProgram(smokeProg);
          gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
          const smQuad = gl.getAttribLocation(smokeProg, 'aQuad');
          gl.enableVertexAttribArray(smQuad);
          gl.vertexAttribPointer(smQuad, 2, gl.FLOAT, false, 0, 0);
          gl.uniformMatrix4fv(gl.getUniformLocation(smokeProg, 'uVP'), false, cam.vp);
          gl.uniform3fv(gl.getUniformLocation(smokeProg, 'uCamRight'), cam.camRight);
          gl.uniform3fv(gl.getUniformLocation(smokeProg, 'uCamUp'), cam.camUp);
          const uWorldPos = gl.getUniformLocation(smokeProg, 'uWorldPos');
          const uColor    = gl.getUniformLocation(smokeProg, 'uColor');
          const uSize     = gl.getUniformLocation(smokeProg, 'uSize');
          for (let i = 0; i < puffs.length; i++) {
            const pf = puffs[i];
            const t = M.clamp(pf.age / pf.life, 0, 1);
            const alpha = pf.opacity * M.smoothstep(0, 0.14, t) * (1 - M.smoothstep(0.26, 1.0, t));
            if (alpha < 0.006) continue;
            const size = M.lerp(pf.r0, pf.r1, Math.pow(t, 0.72));
            gl.uniform3fv(uWorldPos, pf.pos);
            gl.uniform4f(uColor, 0.86, 0.82, 0.77, alpha);
            gl.uniform1f(uSize, size);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          }
        }
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);

      return { cam, papiWhites };
    }

    return { render, computePapiWhiteCount, resetCamera };
  }

  global.SKYWARD_RENDERER = { createRenderer };
})(window);
