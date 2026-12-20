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

      // 3-stop golden-hour alpine sky: cobalt zenith -> teal-violet mid -> warm amber-gold horizon.
      vec3 colZenith = vec3(0.08, 0.17, 0.37);
      vec3 colMid = vec3(0.27, 0.31, 0.52);
      vec3 colHorizon = vec3(0.96, 0.58, 0.30);
      vec3 colBelow = vec3(0.14, 0.18, 0.28);

      vec3 sky = mix(colHorizon, colMid, smoothstep(0.0, 0.28, max(h, 0.0)));
      sky = mix(sky, colZenith, smoothstep(0.22, 0.78, max(h, 0.0)));
      if (h < 0.0) {
        sky = mix(colHorizon * 0.72, colBelow, smoothstep(0.0, -0.22, h));
      }

      // Warm Mie solar scattering + crisp sun disc.
      sky += vec3(1.0, 0.62, 0.28) * pow(sunDot, 5.0) * 0.42;
      sky += vec3(1.0, 0.84, 0.54) * pow(sunDot, 48.0) * 0.85;
      float disc = smoothstep(0.9986, 0.99945, sunDot);
      sky = mix(sky, vec3(1.0, 0.97, 0.86), disc);

      // Layered high-altitude sunset clouds.
      if (dir.y > 0.025) {
        vec2 uv = dir.xz / (dir.y + 0.16) * 0.85 + vec2(uTime * 0.004, -uTime * 0.002);
        float c = fbm(uv * 1.45);
        float cloud = smoothstep(0.49, 0.76, c) * smoothstep(0.025, 0.18, dir.y) * (1.0 - smoothstep(0.55, 0.92, dir.y));
        vec3 cloudLit = mix(vec3(0.58, 0.44, 0.54), vec3(1.0, 0.76, 0.46), pow(sunDot, 1.5) * 0.85 + 0.15);
        sky = mix(sky, cloudLit, cloud * 0.62);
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
        p = p * 2.13 + vec2(11.7, 5.3);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);

      vec3 baseCol = vColor;
      // Per-pixel procedural alpine rock strata, snow drifts, conifer moss & micro-bump shading.
      if (uIsTerrain > 0.5) {
        vec2 wp = vWorldPos.xz;
        float nCoarse = tFbm(wp * 0.011);
        float nFine = tFbm(wp * 0.055 + vec2(vWorldPos.y * 0.03, -vWorldPos.y * 0.02));
        float strata = sin(vWorldPos.y * 0.24 + nCoarse * 4.5 + wp.x * 0.008) * 0.5 + 0.5;

        // Subtle multi-scale rock strata normal perturbation (crisp cliffs without grid stippling).
        float bumpX = (tFbm(wp * 0.028 + vec2(0.8, 0.0)) - tFbm(wp * 0.028 - vec2(0.8, 0.0)));
        float bumpZ = (tFbm(wp * 0.028 + vec2(0.0, 0.8)) - tFbm(wp * 0.028 - vec2(0.0, 0.8)));
        float rockMask = clamp(1.0 - smoothstep(0.62, 0.86, N.y), 0.0, 1.0);
        N = normalize(N + vec3(bumpX, 0.0, bumpZ) * (0.10 + rockMask * 0.20));

        // Smooth per-pixel biome blending eliminates low-res vertex color mosaic bands.
        vec3 forestCol = mix(vec3(0.11, 0.23, 0.16), vec3(0.20, 0.33, 0.19), nCoarse * 0.55 + nFine * 0.45);
        vec3 rockCol = mix(vec3(0.22, 0.24, 0.29), vec3(0.38, 0.37, 0.42), strata * 0.65 + nCoarse * 0.35);
        vec3 snowCol = mix(vec3(0.84, 0.88, 0.96), vec3(0.98, 0.97, 0.96), nCoarse);

        float snowLine = smoothstep(92.0 + nCoarse * 38.0, 142.0 + nCoarse * 32.0, vWorldPos.y) * smoothstep(0.42, 0.72, N.y);
        float cliffMix = smoothstep(0.84, 0.58, N.y);
        vec3 procCol = mix(forestCol, rockCol, cliffMix);
        procCol = mix(procCol, snowCol, clamp(snowLine + smoothstep(160.0, 230.0, vWorldPos.y) * 0.55, 0.0, 1.0));

        // Preserve coastal runway terrace meadow while giving alpine slopes rich per-pixel detail.
        float aboveTerrace = smoothstep(16.5, 28.0, vWorldPos.y);
        baseCol = mix(baseCol * (0.93 + nFine * 0.14), procCol, aboveTerrace * 0.85 + cliffMix * 0.55);

        // Subtle crevice shading + white coastal surf band.
        baseCol *= 0.92 + 0.14 * nCoarse;
        float shore = (1.0 - smoothstep(0.0, 2.8, abs(vWorldPos.y - 0.4))) * smoothstep(-1.0, 0.1, vWorldPos.y);
        baseCol = mix(baseCol, vec3(0.94, 0.95, 0.98), shore * 0.58);
      }

      float ndl = max(dot(N, L), 0.0);
      vec3 sunCol = vec3(1.12, 0.85, 0.58);
      vec3 skyAmb = mix(vec3(0.24, 0.28, 0.44), vec3(0.50, 0.52, 0.68), N.y * 0.5 + 0.5);
      vec3 lit = baseCol * (skyAmb * 0.78 + sunCol * ndl * 1.12);

      // Metallic specular + warm golden rim lighting (separates aircraft cleanly over dark terrain/asphalt).
      vec3 H = normalize(L + V);
      float specPow = uSpecular > 0.5 ? 36.0 : 18.0;
      float specAmt = uSpecular > 0.5 ? 0.58 : (uIsTerrain > 0.5 && vWorldPos.y > 120.0 ? 0.24 : 0.06);
      lit += sunCol * pow(max(dot(N, H), 0.0), specPow) * specAmt;
      if (uSpecular > 0.5) {
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);
        lit += vec3(1.0, 0.78, 0.48) * rim * 0.45;
      }

      // Height-aware golden-violet atmospheric haze (crisp foreground, cohesive alpine depth).
      float dist = length(uCamPos - vWorldPos);
      float fogDensity = uIsTerrain > 0.5 ? 0.00044 : 0.00024;
      float fog = 1.0 - exp(-dist * fogDensity);
      fog *= mix(1.0, 0.74, clamp(vWorldPos.y / 300.0, 0.0, 1.0));
      float sunAlign = pow(max(dot(-V, L), 0.0), 2.6);
      vec3 fogCol = mix(vec3(0.46, 0.44, 0.62), vec3(0.96, 0.65, 0.38), sunAlign * 0.82);
      vec3 finalCol = mix(lit, fogCol, clamp(fog, 0.0, 0.86));

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  const WATER_VS = `
    attribute vec3 aPos;
    uniform mat4 uVP;
    varying vec3 vWorldPos;
    void main() {
      vWorldPos = aPos;
      gl_Position = uVP * vec4(aPos, 1.0);
    }
  `;

  const WATER_FS = `
    precision highp float;
    varying vec3 vWorldPos;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform float uTime;

    void main() {
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec2 p = vWorldPos.xz;

      // Multi-directional animated fjord ripples.
      float w1 = sin(p.x * 0.065 + p.y * 0.032 + uTime * 1.45);
      float w2 = cos(p.x * 0.041 - p.y * 0.088 + uTime * 1.95);
      float w3 = sin((p.x + p.y) * 0.14 - uTime * 2.4) * 0.45;
      vec3 N = normalize(vec3((w1 + w3) * 0.042, 1.0, (w2 - w3) * 0.042));

      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
      vec3 deepWater = vec3(0.04, 0.14, 0.24);
      vec3 reflectSky = mix(vec3(0.28, 0.34, 0.54), vec3(0.96, 0.62, 0.32), pow(max(dot(reflect(-V, N), L), 0.0), 1.8));
      vec3 col = mix(deepWater, reflectSky, clamp(0.18 + fresnel * 0.82, 0.0, 0.96));

      // Golden sunset glitter path across the bay.
      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), 160.0) * 1.9 + pow(max(dot(N, H), 0.0), 22.0) * 0.32;
      col += vec3(1.0, 0.80, 0.45) * spec;

      float dist = length(uCamPos - vWorldPos);
      float fog = 1.0 - exp(-dist * 0.00046);
      float sunAlign = pow(max(dot(-V, L), 0.0), 3.0);
      vec3 fogCol = mix(vec3(0.45, 0.43, 0.58), vec3(0.95, 0.64, 0.38), sunAlign * 0.78);
      col = mix(col, fogCol, clamp(fog, 0.0, 0.88));

      gl_FragColor = vec4(col, 0.96);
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

    // Water expanse quad at y = 0 covering the fjord and horizon.
    const waterVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, waterVbo);
    const e = 4600;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -e, 0, -e,  e, 0, -e,  e, 0, e,
      -e, 0, -e,  e, 0,  e, -e, 0, e,
    ]), gl.STATIC_DRAW);

    // Dynamic wingtip contrail VBO.
    const trailVbo = gl.createBuffer();

    // Build and upload world + aircraft geometry.
    const terrainBuf = uploadStaticMesh(gl, TERRAIN.buildTerrainMesh(), true);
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

      // 2. Opaque Terrain, Forest, and Runway Complex
      drawLit(terrainBuf, identityMat, cam.vp, cam.eye, false, true);
      drawLit(forestBuf, identityMat, cam.vp, cam.eye, false, false);
      drawLit(rwySolidBuf, identityMat, cam.vp, cam.eye, false, false);

      // 3. Fjord Bay Water Surface
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(waterProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, waterVbo);
      const wPos = gl.getAttribLocation(waterProg, 'aPos');
      gl.enableVertexAttribArray(wPos);
      gl.vertexAttribPointer(wPos, 3, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(waterProg, 'uVP'), false, cam.vp);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uCamPos'), cam.eye);
      gl.uniform3fv(gl.getUniformLocation(waterProg, 'uSunDir'), CFG.SUN_DIR);
      gl.uniform1f(gl.getUniformLocation(waterProg, 'uTime'), time);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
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
