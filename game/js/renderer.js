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
    uniform float uSpecular;
    uniform float uIsTerrain;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float tNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float tFbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * tNoise(p);
        p = p * 2.11 + vec2(11.7, 5.3);
        a *= 0.5;
      }
      return v;
    }
    // Triplanar world-space noise eliminates vertical mud-stretching on steep canyon cliffs.
    float triNoise(vec3 p, vec3 w, float freq) {
      return tNoise(p.zy * freq) * w.x + tNoise(p.xz * freq) * w.y + tNoise(p.xy * freq) * w.z;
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
      float rockMask = 0.0;

      // Per-pixel 3D rock strata, tectonic fault offsets, vertical cliff fractures, slope vegetation, and snow line.
      if (uIsTerrain > 0.5) {
        vec3 p = vWorldPos;
        vec2 wp = p.xz;
        ridgeBoost = vColor.r;
        float islandMask = vColor.g;
        cavityAO = vColor.b;

        vec3 tw = abs(geoN);
        tw = tw / (tw.x + tw.y + tw.z + 0.001);

        float detailFade = 1.0 - smoothstep(420.0, 2600.0, dist);
        float nCoarse = tFbm(wp * 0.0085 + vec2(1.4, -2.1));
        float triMed = triNoise(p, tw, 0.038);
        float triFine = triNoise(p + vec3(7.3, -4.1, 2.9), tw, 0.125);
        float triMicro = triNoise(p - vec3(3.1, 8.7, 5.4), tw, 0.31) * detailFade;

        // Geological fault blocks shift horizontal strata vertically across cliff faces.
        float faultField = tNoise(wp * 0.0042 + vec2(3.7, -1.9));
        float faultStep = floor(faultField * 5.0) * 7.2 + smoothstep(0.42, 0.58, fract(faultField * 5.0)) * 5.4;
        float strataCoord = (p.y + faultStep + nCoarse * 20.0) * 0.135;
        float s1 = fract(strataCoord);
        float s2 = fract(strataCoord * 2.85 + triMed * 0.45);
        float strataShelf = smoothstep(0.0, 0.15, s1) * (1.0 - smoothstep(0.76, 0.96, s1));
        float strataBand = strataShelf * 0.65 + smoothstep(0.08, 0.45, s2) * 0.35;

        // Vertical basalt fractures & eroded joint cracks running down cliff faces.
        float hAxisA = p.x * 0.74 + p.z * 0.67;
        float hAxisB = -p.x * 0.67 + p.z * 0.74;
        float crA = 1.0 - abs(tNoise(vec2(hAxisA * 0.052 + nCoarse * 1.4, p.y * 0.013)) * 2.0 - 1.0);
        float crB = 1.0 - abs(tNoise(vec2(hAxisB * 0.068 - nCoarse * 1.2, p.y * 0.017 + 3.1)) * 2.0 - 1.0);
        float cracks = pow(max(crA, crB), 4.8) * (0.45 + 0.55 * detailFade);

        // 3D micro-normal perturbation: horizontal strata ledges catch sunlight on top & cast shadow below.
        rockMask = smoothstep(0.84, 0.46, geoN.y);
        float ledgeSlope = (smoothstep(0.68, 0.94, s1) - smoothstep(0.02, 0.20, s1)) * 0.44 +
                           (smoothstep(0.72, 0.95, s2) - 0.5) * 0.18;
        float eps = 1.8;
        float bx = triNoise(p + vec3(eps, 0.0, 0.0), tw, 0.052) - triNoise(p - vec3(eps, 0.0, 0.0), tw, 0.052);
        float bz = triNoise(p + vec3(0.0, 0.0, eps), tw, 0.052) - triNoise(p - vec3(0.0, 0.0, eps), tw, 0.052);
        float crackGrad = (crA - crB) * cracks * 0.38;
        float bumpAmt = (0.14 + rockMask * 0.46) * (0.35 + 0.65 * detailFade);
        vec3 perturb = vec3(bx * 1.35 + crackGrad, ledgeSlope * rockMask * 0.85, bz * 1.35 - crackGrad) * bumpAmt;
        N = normalize(geoN + perturb);

        // Effective slope blends geometric slope with perturbed strata ledges so snow catches on horizontal shelves.
        float effNy = mix(geoN.y, N.y, 0.44);

        // Steep alpine rock palette: cool slate-basalt + weathered granite + selective mineral strata seams.
        vec3 darkBasalt = vec3(0.10, 0.12, 0.19);
        vec3 midGranite = vec3(0.24, 0.27, 0.34);
        vec3 warmStrata = vec3(0.40, 0.33, 0.28);
        vec3 rockCol = mix(darkBasalt, midGranite, strataBand * 0.68 + triMed * 0.32);
        float ochreBand = smoothstep(0.70, 0.92, sin(strataCoord * 4.2 + faultField * 6.0) * 0.5 + 0.5);
        rockCol = mix(rockCol, warmStrata, ochreBand * 0.22 * (0.4 + 0.6 * triFine));
        rockCol *= 0.80 + 0.36 * triFine + 0.16 * (triMicro - 0.5);
        rockCol *= 1.0 - cracks * 0.56;

        // Gentle/mid slopes: dappled boreal conifer carpet & alpine heather/scree.
        float canopyClump = tNoise(wp * 0.088 + vec2(nCoarse * 2.0, -nCoarse * 1.5));
        vec3 spruceDark = vec3(0.055, 0.145, 0.115);
        vec3 pineMid = vec3(0.115, 0.25, 0.15);
        vec3 mossSun = vec3(0.24, 0.33, 0.155);
        vec3 forestCol = mix(spruceDark, pineMid, canopyClump * 0.65 + triMed * 0.35);
        forestCol = mix(forestCol, mossSun, smoothstep(0.52, 0.86, nCoarse) * 0.58);
        forestCol *= 0.82 + 0.34 * triFine;

        // High-altitude rocky scree transition above treeline (y = 66..106m).
        float screeMix = smoothstep(64.0 + nCoarse * 20.0, 104.0 + nCoarse * 16.0, p.y);
        vec3 screeCol = mix(vec3(0.22, 0.24, 0.30), vec3(0.36, 0.36, 0.40), triMed);
        vec3 vegCol = mix(forestCol, screeCol, screeMix);

        // Slope-based rock vs vegetation blend (steep cliffs stay jagged exposed rock).
        float cliffMix = smoothstep(0.76, 0.48, effNy + (triMed - 0.5) * 0.12);
        vec3 slopeCol = mix(vegCol, rockCol, cliffMix);

        // Mottled snow line: snow settles on upper ridges, ledges & gullies while steep rock ribs break through.
        float gullySnowBias = (0.5 - ridgeBoost) * 44.0;
        float snowLineAlt = 76.0 + nCoarse * 36.0 - gullySnowBias;
        float snowSlope = smoothstep(0.42, 0.68, effNy + (triMed - 0.48) * 0.20);
        float snowBand = smoothstep(snowLineAlt - 18.0, snowLineAlt + 30.0, p.y) * snowSlope;
        float summitSnow = smoothstep(134.0 + nCoarse * 24.0, 198.0, p.y) * smoothstep(0.30, 0.56, effNy);
        snowAmt = clamp(max(snowBand, summitSnow) * (0.72 + 0.42 * triFine), 0.0, 1.0);
        // Dust upper horizontal strata ledges with crisp snow streaks.
        float ledgeSnow = smoothstep(82.0, 148.0, p.y) * smoothstep(0.62, 0.88, s1) * smoothstep(0.28, 0.56, geoN.y) * 0.62;
        snowAmt = clamp(max(snowAmt, ledgeSnow), 0.0, 1.0);
        vec3 snowCol = mix(vec3(0.78, 0.86, 0.98), vec3(1.0, 0.97, 0.92), triMed * 0.55 + ridgeBoost * 0.45);
        slopeCol = mix(slopeCol, snowCol, snowAmt);

        // Wet dark coastal basalt near water level (y < 4.5m); organic foam is handled by water shader.
        float wetShore = 1.0 - smoothstep(0.6, 5.2, p.y + (triMed - 0.5) * 2.2);
        vec3 wetRock = mix(vec3(0.10, 0.12, 0.16), vec3(0.24, 0.24, 0.23), smoothstep(0.68, 0.92, geoN.y));
        slopeCol = mix(slopeCol, wetRock, wetShore * 0.82);

        // Textured coastal alpine meadow & rocky turf around the runway island.
        float turfPatch = tNoise(wp * 0.055 + vec2(3.1, -1.7));
        vec3 meadowCol = mix(vec3(0.15, 0.28, 0.16), vec3(0.29, 0.40, 0.20), turfPatch * 0.62 + triFine * 0.38);
        meadowCol = mix(meadowCol, vec3(0.30, 0.29, 0.26), smoothstep(0.72, 0.92, triMed) * 0.32);
        baseCol = mix(slopeCol, meadowCol, islandMask);

        // Ridge-line sharpening: bright exposed wind-scoured crests & deep valley crevices.
        float ridgeHi = smoothstep(0.54, 0.86, ridgeBoost);
        baseCol *= 0.88 + ridgeHi * 0.22;
        cavityAO *= 1.0 - cracks * 0.34;
      }

      // High-contrast golden-hour directional sunlight (warm gold) vs cool violet-indigo shadow faces.
      float ndl = max(dot(N, L), 0.0);
      vec3 sunCol = vec3(1.56, 0.98, 0.48);
      vec3 coolShadow = mix(vec3(0.11, 0.12, 0.32), vec3(0.28, 0.31, 0.58), N.y * 0.5 + 0.5);
      vec3 warmBounce = vec3(0.22, 0.14, 0.11) * max(dot(N, vec3(-L.x, 0.22, -L.z)), 0.0) * 0.30;
      float shadowLift = uIsTerrain > 0.5 ? (0.74 + snowAmt * 0.32) : 1.12;
      vec3 lit = baseCol * (coolShadow * cavityAO * shadowLift + warmBounce + sunCol * ndl * (0.95 + ridgeBoost * 0.24));

      // Specular highlights: metallic aircraft glint, icy snow sparkle, and subtle wet coastal sheen.
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float specPow = uSpecular > 0.5 ? 38.0 : (snowAmt > 0.4 ? 26.0 : 20.0);
      float specAmt = uSpecular > 0.5 ? 0.62 : (uIsTerrain > 0.5 ? (snowAmt * 0.28 + (1.0 - smoothstep(0.5, 4.0, vWorldPos.y)) * 0.22 + rockMask * 0.05) : 0.08);
      lit += sunCol * pow(ndh, specPow) * specAmt;
      if (uSpecular > 0.5) {
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);
        lit += vec3(1.0, 0.78, 0.48) * rim * 0.48;
      } else if (uIsTerrain > 0.5) {
        // Warm golden grazing rim along sunlit ridge silhouettes.
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2) * smoothstep(0.15, 0.8, ndl) * smoothstep(0.5, 0.85, ridgeBoost);
        lit += vec3(1.0, 0.72, 0.40) * rim * 0.22;
      }

      // Layered atmospheric fog: low golden-lavender fjord valley mist + distant mountain silhouette haze.
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.4);
      vec3 fogCool = vec3(0.32, 0.34, 0.55);
      vec3 fogWarm = vec3(0.98, 0.60, 0.30);
      vec3 fogCol = mix(fogCool, fogWarm, sunAlign * 0.84);

      float baseDens = uIsTerrain > 0.5 ? 0.00038 : 0.00024;
      float distFog = 1.0 - exp(-dist * baseDens);
      // Low valley mist hugs canyon bottoms (y < 90m) while mountain crests pierce cleanly above.
      float heightFactor = exp(-max(vWorldPos.y, 0.0) * 0.0115);
      float valleyMist = (1.0 - exp(-dist * 0.00046)) * heightFactor * (uIsTerrain > 0.5 ? 0.54 : 0.24);
      float totalFog = clamp(max(distFog * mix(1.0, 0.72, clamp(vWorldPos.y / 380.0, 0.0, 1.0)), valleyMist), 0.0, 0.90);

      vec3 valleyCol = mix(vec3(0.45, 0.44, 0.65), vec3(1.0, 0.72, 0.44), sunAlign * 0.78);
      vec3 mixFogCol = mix(fogCol, valleyCol, clamp(valleyMist * 1.4, 0.0, 0.65));
      vec3 finalCol = mix(lit, mixFogCol, totalFog);
      finalCol = mix(finalCol, acesTone(finalCol * 1.06), 0.65);

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  const WATER_VS = `
    attribute vec3 aPos;
    attribute float aDepth;
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    varying float vDepth;
    void main() {
      vWorldPos = aPos;
      vDepth = aDepth;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const WATER_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    varying float vDepth;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform float uTime;

    float wHash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float wNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x),
        mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float wFbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * wNoise(p);
        p = p * 2.15 + vec2(13.1, 7.7);
        a *= 0.5;
      }
      return v;
    }
    vec3 acesTone(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec2 p = vWorldPos.xz;
      float dist = length(uCamPos - vWorldPos);
      float detailFade = 1.0 - smoothstep(260.0, 1900.0, dist);

      // Multi-scale fjord swells + fBm capillary ripple normal perturbation.
      float t = uTime;
      float w1 = sin(p.x * 0.068 + p.y * 0.034 + t * 1.45);
      float w2 = cos(p.x * 0.044 - p.y * 0.092 + t * 1.85);
      float w3 = sin(p.x * 0.165 - p.y * 0.125 - t * 2.55) * 0.55;
      float w4 = cos((p.x + p.y * 1.3) * 0.29 + t * 3.1) * 0.35 * detailFade;

      vec2 ripUV = p * 0.19 + vec2(t * 0.38, -t * 0.26);
      float rx = (wNoise(ripUV + vec2(0.35, 0.0)) - wNoise(ripUV - vec2(0.35, 0.0))) * 0.9 * detailFade;
      float rz = (wNoise(ripUV + vec2(0.0, 0.35)) - wNoise(ripUV - vec2(0.0, 0.35))) * 0.9 * detailFade;
      vec2 ripUV2 = p * 0.46 + vec2(-t * 0.55, t * 0.42);
      float rx2 = (wNoise(ripUV2 + vec2(0.3, 0.0)) - wNoise(ripUV2 - vec2(0.3, 0.0))) * 0.55 * detailFade;
      float rz2 = (wNoise(ripUV2 + vec2(0.0, 0.3)) - wNoise(ripUV2 - vec2(0.0, 0.3))) * 0.55 * detailFade;

      vec3 N = normalize(vec3(
        (w1 + w3 + w4) * 0.065 + rx * 0.16 + rx2 * 0.12,
        1.0,
        (w2 - w3 + w4) * 0.065 + rz * 0.16 + rz2 * 0.12
      ));

      // Shallow-to-deep glacial fjord bathymetry gradient (noise-perturbed for organic coves).
      float foamTex = wFbm(p * 0.088 + vec2(t * 0.14, -t * 0.11));
      float depth = max(vDepth + (foamTex - 0.5) * 3.2, 0.0);
      vec3 shallowCol = vec3(0.14, 0.46, 0.44);
      vec3 midCol = vec3(0.05, 0.24, 0.32);
      vec3 deepCol = vec3(0.025, 0.095, 0.19);
      vec3 waterBase = mix(shallowCol, midCol, smoothstep(0.6, 8.5, depth));
      waterBase = mix(waterBase, deepCol, smoothstep(6.5, 24.0, depth));

      // Fresnel reflection of golden-hour sky & cool cobalt zenith.
      float ndv = max(dot(N, V), 0.0);
      float fresnel = pow(1.0 - ndv, 3.6);
      vec3 R = reflect(-V, N);
      float sunRefl = max(dot(R, L), 0.0);
      vec3 skyRefl = mix(vec3(0.18, 0.26, 0.48), vec3(0.98, 0.58, 0.28), pow(sunRefl, 1.7));
      // Subtle canyon wall reflection darkening near steep shores.
      float wallShade = smoothstep(0.0, 14.0, depth);
      vec3 col = mix(waterBase, skyRefl * (0.72 + 0.28 * wallShade), clamp(0.14 + fresnel * 0.80, 0.0, 0.93));

      // Sparkling golden sun reflection path broken crisply by wave ripples.
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float sparkle = pow(ndh, 300.0) * 3.8 + pow(ndh, 52.0) * 0.72 + pow(ndh, 14.0) * 0.16;
      col += vec3(1.0, 0.80, 0.44) * sparkle;

      // Organic breaking shoreline foam & animated lapping surf bands.
      float shoreEdge = (1.0 - smoothstep(0.0, 3.4 + foamTex * 2.4, depth)) * smoothstep(-0.8, 0.4, vDepth);
      float waveRing = sin(depth * 1.75 - t * 2.4 + foamTex * 5.6) * 0.5 + 0.5;
      float surfLines = pow(waveRing, 4.5) * (1.0 - smoothstep(1.2, 10.5, depth)) * smoothstep(0.30, 0.72, foamTex);
      float foamAmt = clamp(shoreEdge * (0.62 + 0.38 * smoothstep(0.24, 0.68, foamTex)) + surfLines * 0.68, 0.0, 0.94);
      vec3 foamCol = mix(vec3(0.78, 0.86, 0.95), vec3(1.0, 0.94, 0.86), pow(max(dot(-V, L), 0.0), 1.5) * 0.55 + 0.38);
      col = mix(col, foamCol, foamAmt);

      // Matching atmospheric distance haze.
      float fog = 1.0 - exp(-dist * 0.00043);
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.5);
      vec3 fogCol = mix(vec3(0.34, 0.36, 0.56), vec3(0.98, 0.62, 0.32), sunAlign * 0.82);
      col = mix(col, fogCol, clamp(fog, 0.0, 0.88));
      col = mix(col, acesTone(col * 1.05), 0.62);

      // Soft shoreline feathering prevents hard polygonal cut lines where water meets rock.
      float shoreAlpha = mix(0.66, 0.97, smoothstep(0.0, 2.5, depth));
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

    // Build and upload world + aircraft geometry.
    const terrainBuf = uploadStaticMesh(gl, TERRAIN.buildTerrainMesh(), true);
    const farMtnBuf = uploadStaticMesh(gl, TERRAIN.buildFarMountainsMesh(), false);
    const waterBuf = uploadStaticMesh(gl, TERRAIN.buildWaterMesh(), true);
    const rwyData = TERRAIN.buildRunwayComplex();
    const rwySolidBuf = uploadStaticMesh(gl, rwyData.solidMesh, false);
    const rwyEmissiveBuf = uploadStaticMesh(gl, rwyData.emissiveMesh, false);
    const forestBuf = uploadStaticMesh(gl, TERRAIN.buildForestMesh(), false);
    const ringBuf = uploadStaticMesh(gl, TERRAIN.buildRingMesh(), false);
    const papiCubeBuf = uploadStaticMesh(gl, TERRAIN.buildUnitCube([1, 1, 1]), false);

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

      // 2. Opaque Terrain, Far Alpine Ranges, Conifer Forest, and Runway Complex
      drawLit(farMtnBuf, identityMat, cam.vp, cam.eye, false, true);
      drawLit(terrainBuf, identityMat, cam.vp, cam.eye, false, true);
      drawLit(forestBuf, identityMat, cam.vp, cam.eye, false, false);
      drawLit(rwySolidBuf, identityMat, cam.vp, cam.eye, false, false);

      // 3. Bathymetry-Aware Fjord Bay Water Surface (ripples, golden glitter, shore foam)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(waterProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, waterBuf.vbo);
      const wPos = gl.getAttribLocation(waterProg, 'aPos');
      const wDepth = gl.getAttribLocation(waterProg, 'aDepth');
      gl.enableVertexAttribArray(wPos);
      gl.vertexAttribPointer(wPos, 3, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(wDepth);
      gl.vertexAttribPointer(wDepth, 1, gl.FLOAT, false, 16, 12);
      gl.uniformMatrix4fv(gl.getUniformLocation(waterProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uCamPos'), cam.eye);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform1f(gl.getUniformLocation(waterProg, 'uTime'), time);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, waterBuf.ibo);
      gl.drawElements(gl.TRIANGLES, waterBuf.indexCount, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);

      // 4. Illuminated Runway Lights + Dynamic Glideslope PAPI
      drawEmissive(rwyEmissiveBuf, identityMat, cam.vp, [1, 1, 1, 1], time, false);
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
