// SKYWARD: Alpine Approach — Zero-dependency WebGL 1.0 renderer (sky, alpine terrain, fjord water, rings, jet).
(function (global) {
  'use strict';

  const CFG = global.SKYWARD_CONFIG;
  const M = global.SKYWARD_MATH;
  const TERRAIN = global.SKYWARD_TERRAIN;
  const AIRCRAFT = global.SKYWARD_AIRCRAFT;

  // ---- GLSL Shaders ----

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

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = p * 2.04 + vec2(17.3, 9.2);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(
        uCamFwd +
        uCamRight * (vNdc.x * uTanHalfFov.x) +
        uCamUp * (vNdc.y * uTanHalfFov.y)
      );
      float h = clamp(dir.y, -0.25, 1.0);
      float sunDot = max(dot(dir, uSunDir), 0.0);

      // 3-stop golden-hour alpine sky: deep cobalt zenith -> cool violet mid -> warm amber-gold horizon.
      vec3 colZenith = vec3(0.06, 0.13, 0.32);
      vec3 colMid = vec3(0.24, 0.27, 0.49);
      vec3 colHorizon = vec3(0.98, 0.56, 0.27);
      vec3 colBelow = vec3(0.12, 0.15, 0.26);

      vec3 sky = mix(colHorizon, colMid, smoothstep(0.0, 0.26, max(h, 0.0)));
      sky = mix(sky, colZenith, smoothstep(0.20, 0.76, max(h, 0.0)));
      if (h < 0.0) {
        sky = mix(colHorizon * 0.70, colBelow, smoothstep(0.0, -0.22, h));
      }

      // Warm Mie solar scattering + crisp sun disc.
      sky += vec3(1.0, 0.58, 0.24) * pow(sunDot, 4.5) * 0.46;
      sky += vec3(1.0, 0.84, 0.52) * pow(sunDot, 42.0) * 0.90;
      float disc = smoothstep(0.9986, 0.99945, sunDot);
      sky = mix(sky, vec3(1.0, 0.97, 0.88), disc);

      // 3-layer alpine sunset clouds: billowing backlit cumulus banks + wispy high cirrus + horizon glow.
      if (dir.y > 0.015) {
        vec2 uv1 = dir.xz / (dir.y + 0.13) * 0.78 + vec2(uTime * 0.0032, -uTime * 0.0016);
        float c1 = fbm(uv1 * 1.35);
        float c1Detail = fbm(uv1 * 3.4 + vec2(4.1, -2.7));
        float cloudShape = c1 * 0.68 + c1Detail * 0.32;
        float cloudMask = smoothstep(0.45, 0.74, cloudShape) *
          smoothstep(0.015, 0.14, dir.y) * (1.0 - smoothstep(0.52, 0.88, dir.y));
        // Directional backlit golden rim on cloud edges facing the sun, deep cool violet underbelly.
        float cSun = fbm((uv1 + uSunDir.xz * 0.06) * 1.35);
        float rimLit = clamp((c1 - cSun) * 3.4 + 0.42, 0.0, 1.0);
        vec3 cloudShadow = vec3(0.25, 0.22, 0.41);
        vec3 cloudGold = vec3(1.0, 0.74, 0.40);
        vec3 cloudCol = mix(cloudShadow, cloudGold, clamp(rimLit * (0.35 + 0.65 * pow(sunDot, 1.2)) + pow(sunDot, 2.0) * 0.45, 0.0, 1.0));
        sky = mix(sky, cloudCol, cloudMask * 0.78);

        // High thin sunlit cirrus streaks.
        vec2 uv2 = dir.xz / (dir.y + 0.26) * 1.35 + vec2(-uTime * 0.002, uTime * 0.001);
        float cirrus = smoothstep(0.55, 0.80, fbm(vec2(uv2.x * 2.5, uv2.y * 0.82))) *
          smoothstep(0.06, 0.24, dir.y) * (1.0 - smoothstep(0.60, 0.94, dir.y));
        sky = mix(sky, mix(vec3(0.74, 0.64, 0.76), vec3(1.0, 0.86, 0.60), pow(sunDot, 1.1)), cirrus * 0.38);
      }

      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  const LIT_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    uniform mat4 uVP;
    uniform mat4 uModel;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec3 vColor;
    void main() {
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
    varying vec3 vNormal;
    varying vec3 vColor;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uRwyCenter;
    uniform vec2 uRwyDir;
    uniform vec2 uRwyRight;
    uniform float uSpecular;
    uniform float uIsTerrain;

    vec2 hash22(vec2 p) {
      vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
      return fract(sin(q) * 43758.5453);
    }

    // Smooth isotropic 2D gradient noise (eliminates boxy value-noise mud on slopes).
    float gNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float a = dot(hash22(i + vec2(0.0, 0.0)) * 2.0 - 1.0, f - vec2(0.0, 0.0));
      float b = dot(hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));
      float c = dot(hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));
      float d = dot(hash22(i + vec2(1.0, 1.0)) * 2.0 - 1.0, f - vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.72 + 0.5;
    }

    float tFbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * gNoise(p);
        p = p * 2.07 + vec2(11.7, 5.3);
        a *= 0.5;
      }
      return v / 0.875;
    }

    // Fast 2x2 Worley/Voronoi cellular rock fracture: returns (edgeF2minusF1, cellTone, facetTiltX, facetTiltY).
    vec4 cellRock(vec2 p) {
      vec2 n = floor(p);
      vec2 f = fract(p);
      float d1 = 8.0;
      float d2 = 8.0;
      vec2 bestHash = vec2(0.5);
      for (int j = 0; j <= 1; j++) {
        for (int i = 0; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = hash22(n + g) * 0.78 + 0.11;
          vec2 r = g + o - f;
          float d = dot(r, r);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            bestHash = o;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
      float edge = sqrt(d2) - sqrt(d1);
      return vec4(edge, bestHash.x, (bestHash.x - 0.5) * 2.0, (bestHash.y - 0.5) * 2.0);
    }

    // Triplanar world-space noise eliminates vertical stretching on sheer alpine walls.
    float triNoise(vec3 p, vec3 w, float freq) {
      return gNoise(p.zy * freq) * w.x + gNoise(p.xz * freq) * w.y + gNoise(p.xy * freq) * w.z;
    }

    vec3 acesTone(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 geoN = normalize(vNormal);
      vec3 N = geoN;
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      float dist = length(uCamPos - vWorldPos);

      vec3 baseCol = vColor;
      float cavityAO = 1.0;
      float ridgeBoost = 0.5;
      float snowAmt = 0.0;
      float wetShore = 0.0;

      // Per-pixel dipping rock bedding, Voronoi granite fractures, eroded couloir snow, talus scree, and vegetation.
      if (uIsTerrain > 0.5) {
        vec3 p = vWorldPos;
        vec2 wp = p.xz;
        ridgeBoost = vColor.r;
        float erosionSig = vColor.g;
        cavityAO = vColor.b;

        // Analytic RWY 07 island terrace mask (exact match to terrain builder, freeing vertex G for erosion).
        vec2 rRel = wp - uRwyCenter.xz;
        float rAlong = dot(rRel, uRwyDir);
        float rAcross = dot(rRel, uRwyRight);
        float islandMask = (1.0 - smoothstep(292.0, 344.0, abs(rAlong))) *
          (1.0 - smoothstep(76.0, 108.0, abs(rAcross - 12.0))) *
          smoothstep(10.8, 13.3, p.y) * (1.0 - smoothstep(15.2, 18.2, p.y));

        vec3 tw = pow(abs(geoN), vec3(2.0));
        tw = tw / (tw.x + tw.y + tw.z + 0.001);

        // Smooth distance-based detail attenuation eliminates far-cliff aliasing/moire.
        float midFade = 1.0 - smoothstep(550.0, 2900.0, dist);
        float nearFade = 1.0 - smoothstep(180.0, 1150.0, dist);

        float nCoarse = tFbm(wp * 0.0072 + vec2(1.4, -2.1));
        float nWarp = tFbm(wp * 0.0034 - vec2(4.2, 1.9));
        float triMed = triNoise(p, tw, 0.032);
        float triFine = triNoise(p + vec3(7.3, -4.1, 2.9), tw, 0.11) * (0.35 + 0.65 * midFade);
        float triMicro = triNoise(p - vec3(3.1, 8.7, 5.4), tw, 0.28) * nearFade;

        // Gently dipping geological bedding planes (tilted across X/Z + warped so they never form flat contour rings).
        float dipY = p.y * 0.078 + p.x * 0.011 - p.z * 0.009 + (nWarp - 0.5) * 4.8 + (nCoarse - 0.5) * 1.4;
        float strataWave = sin(dipY * 6.28318) * 0.5 + 0.5;
        float strataSub = sin(dipY * 15.5 + triMed * 2.2) * 0.5 + 0.5;
        float strataBand = mix(0.5, strataWave * 0.68 + strataSub * 0.32, 0.30 + 0.70 * midFade);

        // Blended 2-plane triplanar Worley/Voronoi granite blocks & fracture joints (zero axis-switch seams).
        float wallBlend = smoothstep(0.28, 0.72, tw.x / (tw.x + tw.z + 0.001));
        vec4 cBigX = cellRock(vec2(p.z, p.y * 1.15) * 0.048 + vec2(nCoarse * 1.5, dipY * 0.16));
        vec4 cBigZ = cellRock(vec2(p.x, p.y * 1.15) * 0.048 + vec2(-nCoarse * 1.5, dipY * 0.16));
        vec4 cellBig = mix(cBigZ, cBigX, wallBlend);
        vec4 cSmX = cellRock(vec2(p.z, p.y * 1.15) * 0.145 + vec2(-nCoarse * 1.1, dipY * 0.38));
        vec4 cSmZ = cellRock(vec2(p.x, p.y * 1.15) * 0.145 + vec2(nCoarse * 1.1, dipY * 0.38));
        vec4 cellSmall = mix(cSmZ, cSmX, wallBlend);
        float crackBig = (1.0 - smoothstep(0.015, 0.19, cellBig.x)) * (0.42 + 0.58 * midFade);
        float crackSmall = (1.0 - smoothstep(0.015, 0.20, cellSmall.x)) * (0.25 + 0.75 * nearFade);
        float cracks = clamp(crackBig * 0.85 + crackSmall * 0.52, 0.0, 1.0);

        // Chiseled matte granite micro-normal perturbation (crisp fractured facets break smooth vertex shading).
        float rockMask = smoothstep(0.84, 0.48, geoN.y);
        float eps = 1.6;
        float bx = triNoise(p + vec3(eps, 0.0, 0.0), tw, 0.055) - triNoise(p - vec3(eps, 0.0, 0.0), tw, 0.055);
        float bz = triNoise(p + vec3(0.0, 0.0, eps), tw, 0.055) - triNoise(p - vec3(0.0, 0.0, eps), tw, 0.055);
        float ledgeTilt = cos(dipY * 6.28318) * 0.28 * midFade;
        vec3 facetTilt = vec3(
          cellBig.z * 0.58 + cellSmall.z * 0.36 * nearFade,
          cellBig.w * 0.32 + ledgeTilt,
          -cellBig.z * 0.50 + cellSmall.w * 0.36 * nearFade
        );
        float bumpScale = (0.16 + rockMask * 0.68) * (0.38 + 0.62 * midFade);
        N = normalize(geoN + (vec3(bx * 1.65, ledgeTilt * 0.42, bz * 1.65) + facetTilt * rockMask * 0.88) * bumpScale);

        float effNy = mix(geoN.y, N.y, 0.40);

        // Dry matte alpine granite & weathered slate palette (high tonal variance per cellular block, deep dark cracks).
        vec3 darkSlate = vec3(0.11, 0.13, 0.185);
        vec3 midGranite = vec3(0.25, 0.27, 0.32);
        vec3 paleGneiss = vec3(0.41, 0.385, 0.36);
        vec3 ochreSeam = vec3(0.46, 0.35, 0.26);
        vec3 rockCol = mix(darkSlate, midGranite, clamp(strataBand * 0.46 + cellBig.y * 0.38 + triMed * 0.26, 0.0, 1.0));
        rockCol = mix(rockCol, paleGneiss, smoothstep(0.54, 0.86, ridgeBoost) * 0.42 + smoothstep(0.68, 0.92, cellSmall.y) * 0.18 * nearFade);
        rockCol = mix(rockCol, ochreSeam, smoothstep(0.68, 0.90, strataWave) * 0.24 * (0.4 + 0.6 * triFine));
        rockCol *= 0.76 + 0.38 * triFine + 0.20 * (triMicro - 0.5);
        rockCol *= 1.0 - cracks * 0.64;

        // Deposited alluvial talus & scree aprons fanning below steep cliffs (driven by hydraulic erosion deposit signal).
        float talusSig = smoothstep(0.53, 0.78, erosionSig) * smoothstep(0.36, 0.72, geoN.y);
        float highScree = smoothstep(64.0 + nCoarse * 18.0, 102.0 + nCoarse * 16.0, p.y);
        float screeMix = clamp(max(talusSig * 0.82, highScree), 0.0, 1.0);
        vec3 screeCol = mix(vec3(0.20, 0.215, 0.26), vec3(0.37, 0.355, 0.35), triFine * 0.65 + cellSmall.y * 0.35);
        screeCol *= 0.86 + 0.26 * (triMicro - 0.5);

        // Layered boreal vegetation: dark spruce canopy-floor -> mid emerald pine -> warm subalpine heather meadow.
        float groveDapple = gNoise(wp * 0.075 + vec2(nCoarse * 2.4, -nCoarse * 1.8));
        vec3 spruceFloor = vec3(0.048, 0.125, 0.098);
        vec3 pineMid = vec3(0.105, 0.225, 0.135);
        vec3 heatherAmber = vec3(0.25, 0.29, 0.145);
        vec3 forestCol = mix(spruceFloor, pineMid, groveDapple * 0.60 + triMed * 0.40);
        float subAlpine = smoothstep(46.0, 82.0, p.y) * smoothstep(0.42, 0.76, nCoarse);
        forestCol = mix(forestCol, heatherAmber, subAlpine * 0.65);
        forestCol *= 0.80 + 0.36 * triFine;

        vec3 vegCol = mix(forestCol, screeCol, screeMix);

        // Slope + erosion-aware rock vs vegetation blend (carved gullies expose dark bedrock ribs).
        float carvedBedrock = smoothstep(0.46, 0.26, erosionSig) * 0.22;
        float cliffMix = smoothstep(0.79, 0.53, effNy + (triMed - 0.5) * 0.10 - carvedBedrock);
        vec3 slopeCol = mix(vegCol, rockCol, cliffMix);

        // Alpine snow distribution: collects in high eroded couloirs, ridges & bedding ledges while dark ribs break through.
        float inCouloir = clamp((0.50 - erosionSig) * 2.2 + (0.50 - ridgeBoost) * 1.4, 0.0, 1.0);
        float snowLineAlt = 80.0 + nCoarse * 32.0 - inCouloir * 34.0;
        float snowSlope = smoothstep(0.40, 0.66, effNy + (triMed - 0.50) * 0.18 + inCouloir * 0.14);
        float snowBand = smoothstep(snowLineAlt - 16.0, snowLineAlt + 28.0, p.y) * snowSlope;
        float summitSnow = smoothstep(138.0 + nCoarse * 22.0, 204.0, p.y) * smoothstep(0.28, 0.56, effNy);
        float ledgeSnow = smoothstep(86.0, 148.0, p.y) * smoothstep(0.60, 0.88, strataWave) * smoothstep(0.26, 0.54, geoN.y) * 0.55;
        snowAmt = clamp(max(max(snowBand, summitSnow), ledgeSnow) * (0.76 + 0.34 * triFine), 0.0, 1.0);
        vec3 snowCol = mix(vec3(0.76, 0.84, 0.96), vec3(1.0, 0.96, 0.90), triMed * 0.50 + ridgeBoost * 0.50);
        slopeCol = mix(slopeCol, snowCol, snowAmt);

        // Coastal rocky bluff & wet basalt collar right above fjord water (y = 0..4.5m) with readable shadow structure.
        wetShore = 1.0 - smoothstep(0.4, 4.4, p.y + (triMed - 0.5) * 1.6);
        vec3 wetBasalt = mix(vec3(0.11, 0.13, 0.17), vec3(0.25, 0.255, 0.26), smoothstep(0.56, 0.88, geoN.y) * 0.65 + cellBig.y * 0.35);
        slopeCol = mix(slopeCol, wetBasalt, wetShore * 0.76);

        // Bright, textured alpine coastal meadow & rocky gravel border on RWY 07 island (readable even in low sun).
        float turfCoarse = tFbm(wp * 0.022 + vec2(2.8, -1.5));
        float turfFine = gNoise(wp * 0.13 + vec2(-3.1, 4.7));
        vec3 turfDark = vec3(0.165, 0.285, 0.165);
        vec3 turfMid = vec3(0.275, 0.39, 0.20);
        vec3 turfDry = vec3(0.38, 0.39, 0.23);
        vec3 meadowCol = mix(turfDark, turfMid, turfCoarse * 0.62 + turfFine * 0.38);
        meadowCol = mix(meadowCol, turfDry, smoothstep(0.52, 0.82, turfCoarse) * 0.48);
        // Natural feathered gravel shoulder transition next to RWY 07 deck & rocky bluff rim.
        float rwyShoulder = (1.0 - smoothstep(278.0, 326.0, abs(rAlong))) * (1.0 - smoothstep(20.0, 52.0, abs(rAcross)));
        float edgeRock = smoothstep(72.0, 102.0, abs(rAcross - 12.0)) + smoothstep(285.0, 336.0, abs(rAlong));
        meadowCol = mix(meadowCol, vec3(0.30, 0.31, 0.30), clamp(rwyShoulder * (0.36 + 0.24 * turfFine) + edgeRock * 0.42, 0.0, 0.72));
        meadowCol *= 0.84 + 0.30 * (triMicro - 0.5);
        // Extend textured meadow/bluff slightly down the island embankment so western shoreline reads cleanly in Approach view.
        float bluffMask = (1.0 - smoothstep(298.0, 355.0, abs(rAlong))) * (1.0 - smoothstep(82.0, 118.0, abs(rAcross - 12.0))) * smoothstep(2.5, 11.5, p.y) * (1.0 - islandMask);
        vec3 bluffRock = mix(vec3(0.22, 0.24, 0.28), vec3(0.34, 0.33, 0.30), cellBig.y * 0.55 + strataBand * 0.45) * (1.0 - cracks * 0.42);
        baseCol = mix(slopeCol, bluffRock, bluffMask * 0.78);
        baseCol = mix(baseCol, meadowCol, islandMask);

        // Ridge-line sharpening + deep fracture/crevice AO contrast.
        float ridgeHi = smoothstep(0.54, 0.88, ridgeBoost);
        baseCol *= 0.86 + ridgeHi * 0.24;
        cavityAO *= 1.0 - cracks * 0.44;
      }

      // High-contrast golden-hour directional sunlight (warm amber-gold) vs cool alpine indigo shadow bounce.
      float ndl = max(dot(N, L), 0.0);
      vec3 sunCol = vec3(1.62, 1.02, 0.50);
      vec3 coolShadow = mix(vec3(0.11, 0.135, 0.30), vec3(0.29, 0.33, 0.56), N.y * 0.5 + 0.5);
      vec3 warmBounce = vec3(0.22, 0.15, 0.11) * max(dot(N, vec3(-L.x, 0.28, -L.z)), 0.0) * 0.34;
      float shadowLift = uIsTerrain > 0.5 ? (0.78 + snowAmt * 0.30) : 1.12;
      vec3 lit = baseCol * (coolShadow * cavityAO * shadowLift + warmBounce + sunCol * ndl * (0.96 + ridgeBoost * 0.20));

      // Strictly matte dry rock (zero plastic sheen, zero rock rim light); specular only on aircraft metal & wet shore.
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float specPow = uSpecular > 0.5 ? 40.0 : (snowAmt > 0.45 ? 88.0 : 32.0);
      float specAmt = uSpecular > 0.5 ? 0.62 : (uIsTerrain > 0.5 ? (snowAmt * 0.07 + wetShore * 0.16) : 0.04);
      lit += sunCol * pow(ndh, specPow) * specAmt;
      if (uSpecular > 0.5) {
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);
        lit += vec3(1.0, 0.78, 0.48) * rim * 0.48;
      }

      // Horizon-matched exponential atmospheric haze + low golden-lavender fjord valley mist.
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.4);
      vec3 fogCool = vec3(0.30, 0.33, 0.54);
      vec3 fogWarm = vec3(0.98, 0.58, 0.28);
      vec3 fogCol = mix(fogCool, fogWarm, sunAlign * 0.84);

      float baseDens = uIsTerrain > 0.5 ? 0.00037 : 0.00024;
      float distFog = 1.0 - exp(-dist * baseDens);
      float heightFactor = exp(-max(vWorldPos.y, 0.0) * 0.012);
      float valleyMist = (1.0 - exp(-dist * 0.00044)) * heightFactor * (uIsTerrain > 0.5 ? 0.50 : 0.22);
      float totalFog = clamp(max(distFog * mix(1.0, 0.70, clamp(vWorldPos.y / 380.0, 0.0, 1.0)), valleyMist), 0.0, 0.90);

      vec3 valleyCol = mix(vec3(0.42, 0.42, 0.62), vec3(1.0, 0.70, 0.42), sunAlign * 0.78);
      vec3 mixFogCol = mix(fogCol, valleyCol, clamp(valleyMist * 1.35, 0.0, 0.62));
      vec3 finalCol = mix(lit, mixFogCol, totalFog);
      finalCol = mix(finalCol, acesTone(finalCol * 1.06), 0.68);

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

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
    uniform float uTime;

    vec2 wHash2(vec2 p) {
      vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
      return fract(sin(q) * 43758.5453);
    }
    float wNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = dot(wHash2(i + vec2(0.0, 0.0)) * 2.0 - 1.0, f - vec2(0.0, 0.0));
      float b = dot(wHash2(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));
      float c = dot(wHash2(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));
      float d = dot(wHash2(i + vec2(1.0, 1.0)) * 2.0 - 1.0, f - vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.72 + 0.5;
    }
    float wFbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * wNoise(p);
        p = p * 2.12 + vec2(13.1, 7.7);
        a *= 0.5;
      }
      return v / 0.875;
    }
    vec3 acesTone(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec2 p = vWorldPos.xz;
      float dist = length(uCamPos - vWorldPos);
      float detailFade = 1.0 - smoothstep(220.0, 1850.0, dist);
      float t = uTime;

      // Dual-direction scrolled capillary ripples (crisp wind-driven water surface, never blobby swells).
      vec2 uvA = p * 0.13 + vec2(t * 0.34, -t * 0.22);
      vec2 uvB = p * 0.31 + vec2(-t * 0.48, t * 0.36);
      float eA = 0.42;
      float rxA = (wNoise(uvA + vec2(eA, 0.0)) - wNoise(uvA - vec2(eA, 0.0)));
      float rzA = (wNoise(uvA + vec2(0.0, eA)) - wNoise(uvA - vec2(0.0, eA)));
      float eB = 0.36;
      float rxB = (wNoise(uvB + vec2(eB, 0.0)) - wNoise(uvB - vec2(eB, 0.0))) * detailFade;
      float rzB = (wNoise(uvB + vec2(0.0, eB)) - wNoise(uvB - vec2(0.0, eB))) * detailFade;

      float swellX = sin(p.x * 0.052 + p.y * 0.028 + t * 1.25) * 0.035;
      float swellZ = cos(p.x * 0.036 - p.y * 0.068 + t * 1.55) * 0.035;
      vec3 N = normalize(vec3(
        swellX + rxA * 0.24 + rxB * 0.20,
        1.0,
        swellZ + rzA * 0.24 + rzB * 0.20
      ));

      // Terrain-aligned glacial fjord bathymetry gradient.
      float foamTex = wFbm(p * 0.11 + vec2(t * 0.12, -t * 0.09));
      float depth = max(vDepth + (foamTex - 0.5) * 1.6, 0.0);
      vec3 shallowCol = vec3(0.11, 0.40, 0.39);
      vec3 midCol = vec3(0.04, 0.19, 0.28);
      vec3 deepCol = vec3(0.02, 0.075, 0.16);
      vec3 waterBase = mix(shallowCol, midCol, smoothstep(0.4, 7.5, depth));
      waterBase = mix(waterBase, deepCol, smoothstep(6.0, 22.0, depth));

      // Fresnel sky reflection + canyon-wall shadow & dark cliff reflection near towering fjord walls.
      float ndv = max(dot(N, V), 0.0);
      float fresnel = pow(1.0 - ndv, 3.8);
      vec3 R = reflect(-V, N);
      float sunRefl = max(dot(R, L), 0.0);
      vec3 skyRefl = mix(vec3(0.14, 0.21, 0.40), vec3(0.98, 0.56, 0.26), pow(sunRefl, 1.8));

      // Towering cliffs cast dark ambient reflection onto adjacent fjord water (eliminates bright rock-water edge).
      float nearCliff = clamp(vCliff * (1.0 - smoothstep(1.5, 22.0, depth) * 0.45), 0.0, 1.0);
      vec3 cliffRefl = vec3(0.04, 0.055, 0.105);
      vec3 envRefl = mix(skyRefl, cliffRefl, nearCliff * 0.72);
      vec3 col = mix(waterBase * (1.0 - nearCliff * 0.35), envRefl, clamp(0.12 + fresnel * 0.78, 0.0, 0.90));

      // Fine wind-broken golden sun glitter path (damped inside deep canyon wall shadows).
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float glintMask = 1.0 - nearCliff * 0.65;
      float sparkle = (pow(ndh, 340.0) * 4.2 + pow(ndh, 64.0) * 0.75 + pow(ndh, 16.0) * 0.14) * glintMask;
      col += vec3(1.0, 0.80, 0.44) * sparkle;

      // Crisp organic shoreline foam & lacy lapping surf hugging exact terrain-aligned shoreline.
      float shoreBand = (1.0 - smoothstep(0.0, 2.3 + foamTex * 1.9, depth)) * smoothstep(-0.6, 0.25, vDepth);
      float waveCrest = sin(depth * 2.15 - t * 2.4 + foamTex * 6.2) * 0.5 + 0.5;
      float surfLines = pow(waveCrest, 5.0) * (1.0 - smoothstep(0.8, 7.8, depth)) * smoothstep(0.32, 0.74, foamTex);
      float foamAmt = clamp(shoreBand * (0.58 + 0.42 * smoothstep(0.28, 0.70, foamTex)) + surfLines * 0.65, 0.0, 0.92);
      vec3 foamCol = mix(vec3(0.68, 0.78, 0.88), vec3(0.98, 0.92, 0.84), pow(max(dot(-V, L), 0.0), 1.5) * 0.52 + 0.35);
      foamCol *= 1.0 - nearCliff * 0.26;
      col = mix(col, foamCol, foamAmt);

      // Matching horizon atmospheric haze.
      float fog = 1.0 - exp(-dist * 0.00041);
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.5);
      vec3 fogCol = mix(vec3(0.32, 0.35, 0.55), vec3(0.98, 0.60, 0.30), sunAlign * 0.82);
      col = mix(col, fogCol, clamp(fog, 0.0, 0.88));
      col = mix(col, acesTone(col * 1.05), 0.66);

      // Tight feathered alpha transition right at terrain contact prevents hard polygon cut seams.
      float shoreAlpha = mix(0.55, 0.97, smoothstep(0.0, 1.8, depth));
      gl_FragColor = vec4(col, clamp(max(shoreAlpha, foamAmt), 0.0, 0.98));
    }
  `;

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
      float scan = uPulse > 0.5 ? (0.82 + 0.18 * sin(vLocalPos.y * 16.0 - uTime * 6.0)) : 1.0;
      gl_FragColor = vec4(vColor * uTint.rgb * scan, uTint.a);
    }
  `;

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
      gl_FragColor = vec4(0.98, 0.95, 0.90, vAlpha);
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

  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true, alpha: false }) ||
               canvas.getContext('experimental-webgl', { antialias: true, preserveDrawingBuffer: true, alpha: false });
    if (!gl) return null;

    const skyProg = createProgram(gl, SKY_VS, SKY_FS);
    const litProg = createProgram(gl, LIT_VS, LIT_FS);
    const waterProg = createProgram(gl, WATER_VS, WATER_FS);
    const emissiveProg = createProgram(gl, EMISSIVE_VS, EMISSIVE_FS);
    const trailProg = createProgram(gl, TRAIL_VS, TRAIL_FS);

    // Fullscreen sky quad.
    const skyVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    // Dynamic wingtip contrail VBO.
    const trailVbo = gl.createBuffer();

    // Build and upload world + aircraft geometry (2 seamless Uint16 terrain chunks).
    const terrainBufs = TERRAIN.buildTerrainMesh().chunks.map(function (c) {
      return uploadStaticMesh(gl, c, true);
    });
    const farMtnBuf = uploadStaticMesh(gl, TERRAIN.buildFarMountainsMesh(), false);
    const waterBuf = uploadStaticMesh(gl, TERRAIN.buildWaterMesh(), true);
    const rwyData = TERRAIN.buildRunwayComplex();
    const rwySolidBuf = uploadStaticMesh(gl, rwyData.solidMesh, false);
    const rwyEmissiveBuf = uploadStaticMesh(gl, rwyData.emissiveMesh, false);
    const forestBuf = uploadStaticMesh(gl, TERRAIN.buildForestMesh(), false);
    const ringBuf = uploadStaticMesh(gl, TERRAIN.buildRingMesh(), false);
    const papiCubeBuf = uploadStaticMesh(gl, TERRAIN.buildUnitCube([1, 1, 1]), false);
    const shadowDiscBuf = (function () {
      // Swept-wing jet shadow silhouette (fuselage + wings + tailplane) projected onto runway deck during flare/rollout.
      const verts = [];
      function tri(a, b, c) {
        verts.push(a[0], 0, a[1], 0, 1, 0, 1, 1, 1, b[0], 0, b[1], 0, 1, 0, 1, 1, 1, c[0], 0, c[1], 0, 1, 0, 1, 1, 1);
      }
      // Fuselage diamond
      tri([0, -1.0], [0.22, 0.15], [-0.22, 0.15]);
      tri([0.22, 0.15], [0, 0.95], [-0.22, 0.15]);
      // Swept main wings
      tri([0, -0.18], [1.05, 0.42], [0.16, 0.46]);
      tri([0, -0.18], [-0.16, 0.46], [-1.05, 0.42]);
      // Tailplanes
      tri([0, 0.55], [0.48, 0.88], [0.12, 0.92]);
      tri([0, 0.55], [-0.12, 0.92], [-0.48, 0.88]);
      return uploadStaticMesh(gl, { vertices: new Float32Array(verts), vertexCount: verts.length / 9 }, false);
    })();
    const rwyDirXZ = new Float32Array([CFG.RUNWAY.dir[0], CFG.RUNWAY.dir[2]]);
    const rwyRightXZ = new Float32Array([CFG.RUNWAY.right[0], CFG.RUNWAY.right[2]]);

    const jetRaw = AIRCRAFT.buildAircraftMeshes();
    const jetBuf = {
      body: uploadStaticMesh(gl, jetRaw.body, false),
      aileron: uploadStaticMesh(gl, jetRaw.aileron, false),
      elevator: uploadStaticMesh(gl, jetRaw.elevator, false),
      airbrake: uploadStaticMesh(gl, jetRaw.airbrake, false),
      gear: uploadStaticMesh(gl, jetRaw.gear, false),
      burner: uploadStaticMesh(gl, jetRaw.burner, false),
      navLights: uploadStaticMesh(gl, jetRaw.navLights, false),
      cockpitNose: uploadStaticMesh(gl, jetRaw.cockpitNose, false),
    };

    const identityMat = M.mat4Identity();

    // Attribute binding helper for pos3/norm3/col3 buffers.
    function bindInterleaved(prog, buf) {
      const stride = 36;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.vbo);
      const aPos = gl.getAttribLocation(prog, 'aPos');
      const aNorm = gl.getAttribLocation(prog, 'aNorm');
      const aCol = gl.getAttribLocation(prog, 'aCol');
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

    function drawLit(buf, modelMat, vpMat, camPos, specular, isTerrain) {
      gl.useProgram(litProg);
      bindInterleaved(litProg, buf);
      gl.uniformMatrix4fv(gl.getUniformLocation(litProg, 'uVP'), false, vpMat);
      gl.uniformMatrix4fv(gl.getUniformLocation(litProg, 'uModel'), false, modelMat);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uCamPos'), camPos);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform3fv(gl.getUniformLocation(litProg, 'uRwyCenter'), CFG.RUNWAY.center);
      gl.uniform2fv(gl.getUniformLocation(litProg, 'uRwyDir'), rwyDirXZ);
      gl.uniform2fv(gl.getUniformLocation(litProg, 'uRwyRight'), rwyRightXZ);
      gl.uniform1f(gl.getUniformLocation(litProg, 'uSpecular'), specular ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(litProg, 'uIsTerrain'), isTerrain ? 1.0 : 0.0);
      if (buf.ibo) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.ibo);
        gl.drawElements(gl.TRIANGLES, buf.indexCount, gl.UNSIGNED_SHORT, 0);
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, buf.vertexCount);
      }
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
        // Responsive chase camera positioned cleanly behind and slightly above the jet.
        const speedLag = M.clamp((state.speed - 65) * 0.04, 0, 3.2);
        const distBack = 16.8 + speedLag;
        const heightUp = 5.75;
        const rawEye = [
          state.pos[0] - basis.forward[0] * distBack + basis.up[0] * heightUp * 0.45,
          state.pos[1] - basis.forward[1] * distBack + heightUp * 0.82,
          state.pos[2] - basis.forward[2] * distBack + basis.up[2] * heightUp * 0.45,
        ];
        // Prevent chase camera from clipping under terrain or fjord surface.
        const floorY = Math.max(TERRAIN.sampleTerrainHeight(rawEye[0], rawEye[2]), 0) + 3.2;
        eye = [rawEye[0], Math.max(rawEye[1], floorY), rawEye[2]];
        target = [
          state.pos[0] + basis.forward[0] * 26 + basis.up[0] * 0.9,
          state.pos[1] + basis.forward[1] * 26 + basis.up[1] * 0.9,
          state.pos[2] + basis.forward[2] * 26 + basis.up[2] * 0.9,
        ];
        // Blend world-up with slight bank follow so camera never fights the pilot.
        up = M.vec3Norm([
          basis.up[0] * 0.34,
          0.66 + basis.up[1] * 0.34,
          basis.up[2] * 0.34,
        ]);
        fovDeg = 57 + M.clamp((state.speed - 90) * 0.08, 0, 7);
      }

      const fovRad = fovDeg * CFG.DEG;
      const proj = M.mat4Perspective(fovRad, aspect, 0.6, 5200);
      const view = M.mat4LookAt(eye, target, up);
      const vp = M.mat4Multiply(proj, view);
      const camFwd = M.vec3Norm(M.vec3Sub(target, eye));
      const camRight = M.vec3Norm(M.vec3Cross(camFwd, up));
      const camUp = M.vec3Cross(camRight, camFwd);
      const tanY = Math.tan(fovRad * 0.5);
      return { eye, target, camFwd, camRight, camUp, tanHalfFov: [tanY * aspect, tanY], vp, basis };
    }

    // Compute live glideslope angle to RWY 07 touchdown zone for dynamic 4-light PAPI.
    function computePapiWhiteCount(pos) {
      const td = TERRAIN.runwayLocalToWorld(-CFG.RUNWAY.length * 0.5 + 68, 0, 0);
      const horiz = Math.hypot(pos[0] - td[0], pos[2] - td[2]) || 1;
      const deg = Math.atan2(Math.max(pos[1] - td[1], 0), horiz) * CFG.RAD_TO_DEG;
      // 4 thresholds centered on 4.2 deg: >5.4 (4W), >4.6 (3W), >3.8 (2W2R on-slope), >3.0 (1W), else 0W.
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

      // 1. Sky Dome Pass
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

      // 2. Opaque Terrain Chunks, Far Alpine Ranges, Conifer Forest, and Runway Complex
      drawLit(farMtnBuf, identityMat, cam.vp, cam.eye, false, true);
      for (let ci = 0; ci < terrainBufs.length; ci++) {
        drawLit(terrainBufs[ci], identityMat, cam.vp, cam.eye, false, true);
      }
      drawLit(forestBuf, identityMat, cam.vp, cam.eye, false, false);
      drawLit(rwySolidBuf, identityMat, cam.vp, cam.eye, false, false);

      // 3. Bathymetry-Aware Fjord Bay Water Surface (ripples, cliff reflections, golden glitter, shore foam)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(waterProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, waterBuf.vbo);
      const wPos = gl.getAttribLocation(waterProg, 'aPos');
      const wDepth = gl.getAttribLocation(waterProg, 'aDepth');
      const wCliff = gl.getAttribLocation(waterProg, 'aCliff');
      gl.enableVertexAttribArray(wPos);
      gl.vertexAttribPointer(wPos, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(wDepth);
      gl.vertexAttribPointer(wDepth, 1, gl.FLOAT, false, 20, 12);
      gl.enableVertexAttribArray(wCliff);
      gl.vertexAttribPointer(wCliff, 1, gl.FLOAT, false, 20, 16);
      gl.uniformMatrix4fv(gl.getUniformLocation(waterProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uCamPos'), cam.eye);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform1f(gl.getUniformLocation(waterProg, 'uTime'), time);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, waterBuf.ibo);
      gl.drawElements(gl.TRIANGLES, waterBuf.indexCount, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);

      // 4. Illuminated Runway Lights + Dynamic Glideslope PAPI + Ground-Contact Aircraft Shadow
      drawEmissive(rwyEmissiveBuf, identityMat, cam.vp, [1, 1, 1, 1], time, false);
      const rwyNow = TERRAIN.isOnRunway(state.pos[0], state.pos[2]);
      if (rwyNow.onDeck && state.agl < 28) {
        const sFade = 1.0 - M.smoothstep(1.5, 28.0, state.agl);
        const sScale = 1.0 + state.agl * 0.032;
        // Slight clamped down-sun projection places the swept-wing shadow visibly on the runway deck ahead/beside the jet.
        const off = M.clamp(state.agl * 0.42, 0.2, 6.5);
        const sPos = [
          state.pos[0] - CFG.SUN_DIR[0] * off,
          CFG.RUNWAY.elevation + 0.36,
          state.pos[2] - CFG.SUN_DIR[2] * off,
        ];
        const yawBasis = M.basisFromEuler(state.yaw, 0, 0);
        const sMat = M.mat4FromBasis(sPos, yawBasis.right, [0, 1, 0], yawBasis.forward, [6.2 * sScale, 1, 6.8 * sScale]);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        drawEmissive(shadowDiscBuf, sMat, cam.vp, [0.02, 0.03, 0.05, 0.58 * sFade], time, false);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      const papiWhites = computePapiWhiteCount(state.pos);
      for (let i = 0; i < rwyData.papiPositions.length; i++) {
        const p = rwyData.papiPositions[i];
        const isWhite = i < papiWhites;
        const pMat = M.mat4FromBasis(p, [1, 0, 0], [0, 1, 0], [0, 0, -1], [1.15, 0.68, 1.15]);
        drawEmissive(papiCubeBuf, pMat, cam.vp, isWhite ? [1.0, 0.96, 0.84, 1.0] : [1.0, 0.18, 0.14, 1.0], time, false);
      }

      // 5. Aircraft (full articulated jet in Chase view; nose cone in Cockpit view)
      const jetMat = M.mat4FromBasis(state.pos, cam.basis.right, cam.basis.up, cam.basis.forward);
      if (state.cameraMode === 'cockpit') {
        drawLit(jetBuf.cockpitNose, jetMat, cam.vp, cam.eye, true, false);
      } else {
        drawLit(jetBuf.body, jetMat, cam.vp, cam.eye, true, false);

        // Articulated ailerons (deflect differentially with roll input).
        const ailDefl = state.controlRoll * 0.42;
        const ailL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-3.65, 0.02, 2.18), M.mat4FromRotationX(-ailDefl)));
        const ailR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 3.65, 0.02, 2.18), M.mat4FromRotationX(ailDefl)));
        drawLit(jetBuf.aileron, ailL, cam.vp, cam.eye, true, false);
        drawLit(jetBuf.aileron, ailR, cam.vp, cam.eye, true, false);

        // Articulated elevators (deflect with pitch input).
        const elevDefl = -state.controlPitch * 0.40;
        const elevL = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(-2.1, 0.06, 5.18), M.mat4FromRotationX(elevDefl)));
        const elevR = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate( 2.1, 0.06, 5.18), M.mat4FromRotationX(elevDefl)));
        drawLit(jetBuf.elevator, elevL, cam.vp, cam.eye, true, false);
        drawLit(jetBuf.elevator, elevR, cam.vp, cam.eye, true, false);

        // Dorsal airbrake flap (pivots open when deployed).
        const brkMat = M.mat4Multiply(jetMat, M.mat4Multiply(M.mat4Translate(0, 0.72, 1.85), M.mat4FromRotationX(state.airbrakeDeploy * 0.72)));
        drawLit(jetBuf.airbrake, brkMat, cam.vp, cam.eye, true, false);

        // Retractable tricycle landing gear.
        if (state.gearDeploy > 0.05) {
          const gMat = M.mat4Multiply(jetMat, M.mat4FromBasis([0, (1 - state.gearDeploy) * 1.1, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [1, state.gearDeploy, 1]));
          drawLit(jetBuf.gear, gMat, cam.vp, cam.eye, true, false);
        }

        // Navigation & strobe lights.
        drawEmissive(jetBuf.navLights, jetMat, cam.vp, [1, 1, 1, 1], time, false);

        // Twin pulsing afterburner exhaust cones (scales cleanly with throttle; subtle at landing idle).
        if (state.throttle > 0.35 && state.fuel > 0 && !state.crashed) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          gl.depthMask(false);
          const ab = state.throttle > CFG.AIRCRAFT.afterburnerThreshold ? 1.35 : 0.72;
          const flicker = 0.88 + 0.24 * Math.sin(time * 48.0);
          const lenScale = (0.35 + state.throttle * 0.95) * ab * flicker;
          for (const side of [-1, 1]) {
            const bLocal = M.mat4FromBasis([side * 1.18, -0.05, 5.05], [1, 0, 0], [0, 1, 0], [0, 0, -1], [1.0, 1.0, lenScale]);
            const bMat = M.mat4Multiply(jetMat, bLocal);
            drawEmissive(jetBuf.burner, bMat, cam.vp, [1.0, 0.86, 0.65, 0.85], time, false);
          }
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      }

      // 6. Holographic Target Rings (active golden-cyan glow + upcoming teal gates)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for (let i = state.nextRing; i < CFG.RINGS.length; i++) {
        const ring = CFG.RINGS[i];
        const isNext = i === state.nextRing;
        const rBasis = M.basisFromEuler(ring.yaw, 0, 0);
        const rMat = M.mat4FromBasis(ring.pos, rBasis.right, rBasis.up, rBasis.forward, [ring.radius, ring.radius, ring.radius]);
        const tint = isNext ? [1.0, 0.84, 0.28, 0.92] : [0.22, 0.95, 0.90, 0.52];
        drawEmissive(ringBuf, rMat, cam.vp, tint, time, true);
      }

      // 7. Wingtip Vapor Trails (Chase view)
      if (state.cameraMode === 'chase' && trails) {
        const ribbon = trails.buildRibbonVertices(cam.eye);
        if (ribbon.length > 0) {
          gl.useProgram(trailProg);
          gl.bindBuffer(gl.ARRAY_BUFFER, trailVbo);
          gl.bufferData(gl.ARRAY_BUFFER, ribbon, gl.DYNAMIC_DRAW);
          const tPos = gl.getAttribLocation(trailProg, 'aPos');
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
