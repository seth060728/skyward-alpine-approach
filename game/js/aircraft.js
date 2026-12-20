// SKYWARD: Alpine Approach — Procedural hard-surface twin-engine jet (VX-7) and contrail builder.
(function (global) {
  'use strict';

  const M = global.SKYWARD_MATH;

  function makeBuilder() {
    const data = [];
    function pushTri(a, b, c, col) {
      const n = M.vec3Norm(M.vec3Cross(M.vec3Sub(b, a), M.vec3Sub(c, a)));
      data.push(
        a[0], a[1], a[2], n[0], n[1], n[2], col[0], col[1], col[2],
        b[0], b[1], b[2], n[0], n[1], n[2], col[0], col[1], col[2],
        c[0], c[1], c[2], n[0], n[1], n[2], col[0], col[1], col[2]
      );
    }
    function pushQuad(a, b, c, d, col) {
      pushTri(a, b, c, col);
      pushTri(a, c, d, col);
    }
    // Symmetric swept panel (x >= 0 mirrored to -x if mirror === true).
    function pushBox(cx, cy, cz, hx, hy, hz, col) {
      const x0 = cx - hx, x1 = cx + hx;
      const y0 = cy - hy, y1 = cy + hy;
      const z0 = cz - hz, z1 = cz + hz;
      const p000 = [x0, y0, z0], p100 = [x1, y0, z0], p110 = [x1, y1, z0], p010 = [x0, y1, z0];
      const p001 = [x0, y0, z1], p101 = [x1, y0, z1], p111 = [x1, y1, z1], p011 = [x0, y1, z1];
      pushQuad(p010, p110, p111, p011, col);
      pushQuad(p001, p101, p100, p000, col);
      pushQuad(p001, p101, p111, p011, col);
      pushQuad(p100, p000, p010, p110, col);
      pushQuad(p101, p100, p110, p111, col);
      pushQuad(p000, p001, p011, p010, col);
    }
    // Extruded ring loft connecting two 6-sided fuselage cross sections along Z (-Z = nose).
    function pushLoftRing(z0, rx0, ryTop0, ryBot0, z1, rx1, ryTop1, ryBot1, colTop, colSide, colBot) {
      function ring(z, rx, rt, rb) {
        return [
          [0, rt, z],
          [rx * 0.78, rt * 0.62, z],
          [rx, -rb * 0.15, z],
          [rx * 0.62, -rb, z],
          [-rx * 0.62, -rb, z],
          [-rx, -rb * 0.15, z],
          [-rx * 0.78, rt * 0.62, z],
        ];
      }
      const r0 = ring(z0, rx0, ryTop0, ryBot0);
      const r1 = ring(z1, rx1, ryTop1, ryBot1);
      const colors = [colTop, colSide, colSide, colBot, colSide, colSide, colTop];
      for (let i = 0; i < r0.length; i++) {
        const j = (i + 1) % r0.length;
        pushQuad(r0[i], r0[j], r1[j], r1[i], colors[i]);
      }
    }
    return {
      pushTri,
      pushQuad,
      pushBox,
      pushLoftRing,
      build: function () {
        return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
      },
    };
  }

  // Build swept 3D foil panel (wing/stabilizer/fin) with thickness.
  function addSweptWing(mb, side, rootZ, rootLen, tipX, tipZ, tipLen, yRoot, yTip, thick, colTop, colTip) {
    const s = side; // +1 right, -1 left
    const r0 = [s * 0.85, yRoot, rootZ];
    const r1 = [s * 0.85, yRoot, rootZ + rootLen];
    const t0 = [s * tipX, yTip, tipZ];
    const t1 = [s * tipX, yTip, tipZ + tipLen];
    const r0b = [r0[0], r0[1] - thick, r0[2]];
    const r1b = [r1[0], r1[1] - thick * 0.5, r1[2]];
    const t0b = [t0[0], t0[1] - thick * 0.55, t0[2]];
    const t1b = [t1[0], t1[1] - thick * 0.3, t1[2]];

    if (s > 0) {
      mb.pushQuad(r0, t0, t1, r1, colTop);
      mb.pushQuad(r1b, t1b, t0b, r0b, [colTop[0] * 0.78, colTop[1] * 0.78, colTop[2] * 0.82]);
      mb.pushQuad(r0b, t0b, t0, r0, colTop);
      mb.pushQuad(r1, t1, t1b, r1b, [0.22, 0.25, 0.30]);
      mb.pushQuad(t0, t0b, t1b, t1, colTip);
    } else {
      mb.pushQuad(t0, r0, r1, t1, colTop);
      mb.pushQuad(t1b, r1b, r0b, t0b, [colTop[0] * 0.78, colTop[1] * 0.78, colTop[2] * 0.82]);
      mb.pushQuad(t0b, r0b, r0, t0, colTop);
      mb.pushQuad(t1, r1, r1b, t1b, [0.22, 0.25, 0.30]);
      mb.pushQuad(t0b, t0, t1, t1b, colTip);
    }
  }

  // Build articulated airframe meshes (fuselage, control surfaces, gear, afterburner, nav lights).
  function buildAircraftMeshes() {
    const white = [0.96, 0.97, 0.99];
    const silver = [0.85, 0.88, 0.93];
    const cobalt = [0.14, 0.36, 0.66];
    const orange = [0.98, 0.38, 0.14];
    const canopy = [0.10, 0.24, 0.38];
    const metalDark = [0.26, 0.30, 0.36];
    const tireDark = [0.10, 0.11, 0.13];

    // 1. Main static airframe (high-contrast alpine white/cobalt/orange livery).
    const body = makeBuilder();
    // Nose cone -> cockpit -> center body -> aft twin-engine tail
    body.pushLoftRing(-7.2, 0.05, 0.04, 0.04, -5.2, 0.56, 0.44, 0.40, orange, white, silver);
    body.pushLoftRing(-5.2, 0.56, 0.44, 0.40, -2.8, 0.95, 0.72, 0.56, white, white, silver);
    body.pushLoftRing(-2.8, 0.95, 0.72, 0.56,  1.6, 1.10, 0.78, 0.62, white, silver, silver);
    body.pushLoftRing( 1.6, 1.10, 0.78, 0.62,  4.8, 0.82, 0.56, 0.48, cobalt, white, metalDark);
    body.pushLoftRing( 4.8, 0.82, 0.56, 0.48,  6.1, 0.36, 0.24, 0.22, metalDark, metalDark, metalDark);

    // Bubble glass cockpit canopy (tinted dark glass over forward fuselage).
    body.pushLoftRing(-4.4, 0.26, 0.48, -0.35, -3.1, 0.58, 1.18, -0.45, canopy, canopy, canopy);
    body.pushLoftRing(-3.1, 0.58, 1.18, -0.45, -0.9, 0.54, 1.16, -0.48, canopy, canopy, canopy);
    body.pushLoftRing(-0.9, 0.54, 1.16, -0.48,  0.6, 0.22, 0.76, -0.42, cobalt, canopy, canopy);

    // Twin side engine nacelles + high-vis orange intake lips + dark exhaust nozzles.
    for (const side of [-1, 1]) {
      const nx = side * 1.18;
      body.pushBox(nx, -0.05, 1.8, 0.42, 0.42, 2.8, silver);
      body.pushBox(nx, -0.05, -1.05, 0.45, 0.45, 0.14, orange);
      body.pushBox(nx, -0.05, -1.15, 0.32, 0.32, 0.08, [0.06, 0.08, 0.11]);
      body.pushBox(nx, -0.05, 4.72, 0.36, 0.36, 0.38, metalDark);
    }

    // Swept main wings (metallic white + non-overlapping high-vis orange wingtip & canted winglet).
    for (const side of [-1, 1]) {
      addSweptWing(body, side, -1.0, 3.6, 5.15, 1.25, 1.65, -0.02, 0.06, 0.22, white, orange);
      // Separate outboard orange wingtip section (x = 5.15..6.25, zero Z-fighting with main wing).
      const s = side;
      const in0 = [s * 5.15, 0.06, 1.25], in1 = [s * 5.15, 0.06, 2.90];
      const out0 = [s * 6.25, 0.11, 1.68], out1 = [s * 6.25, 0.11, 3.02];
      const in0b = [s * 5.15, -0.06, 1.25], in1b = [s * 5.15, -0.02, 2.90];
      const out0b = [s * 6.25, 0.02, 1.68], out1b = [s * 6.25, 0.05, 3.02];
      if (s > 0) {
        body.pushQuad(in0, out0, out1, in1, orange);
        body.pushQuad(in1b, out1b, out0b, in0b, [0.76, 0.28, 0.10]);
        body.pushQuad(in0b, out0b, out0, in0, orange);
        body.pushQuad(out0, out0b, out1b, out1, orange);
      } else {
        body.pushQuad(out0, in0, in1, out1, orange);
        body.pushQuad(out1b, in1b, in0b, out0b, [0.76, 0.28, 0.10]);
        body.pushQuad(out0b, in0b, in0, out0, orange);
        body.pushQuad(out0b, out0, out1, out1b, orange);
      }
      // Wingtip canted vertical winglet.
      const wx = side * 6.22;
      body.pushBox(wx, 0.46, 2.35, 0.06, 0.42, 0.62, orange);
      // Twin canted vertical tail stabilizers (single-pass thick slabs to avoid double-sided Z-fighting).
      const fx = side * 1.18;
      body.pushBox(fx + side * 0.35, 1.48, 4.15, 0.07, 1.05, 1.02, cobalt);
      body.pushBox(fx + side * 0.35, 2.54, 4.35, 0.08, 0.14, 0.85, orange);
      // Horizontal tailplanes (crisp white/cobalt).
      addSweptWing(body, side, 3.3, 1.85, 3.15, 4.5, 0.95, 0.06, 0.08, 0.14, white, cobalt);
    }

    // 2. Movable aileron (single unit mirrored left/right in renderer).
    const aileron = makeBuilder();
    aileron.pushBox(0, 0, 0.32, 1.25, 0.06, 0.34, orange);

    // 3. Movable elevator panel.
    const elevator = makeBuilder();
    elevator.pushBox(0, 0, 0.28, 0.95, 0.05, 0.30, cobalt);

    // 4. Dorsal airbrake panel (pivots up on B).
    const airbrake = makeBuilder();
    airbrake.pushBox(0, 0.06, 0.75, 0.62, 0.07, 0.78, orange);

    // 5. Retractable tricycle landing gear (nose + main struts & tires).
    const gear = makeBuilder();
    // Nose gear strut & wheel
    gear.pushBox(0, -1.10, -4.1, 0.08, 0.72, 0.08, silver);
    gear.pushBox(0, -1.78, -4.1, 0.14, 0.28, 0.28, tireDark);
    // Left & right main gear struts & wheels
    for (const side of [-1, 1]) {
      gear.pushBox(side * 1.55, -1.05, 0.85, 0.09, 0.75, 0.09, silver);
      gear.pushBox(side * 1.65, -1.76, 0.85, 0.18, 0.32, 0.32, tireDark);
    }

    // 6. Emissive afterburner cone (outer amber + inner cyan-white core).
    const burner = makeBuilder();
    const segs = 10;
    const len = 3.2;
    const r0 = 0.34;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = [Math.cos(a0) * r0, Math.sin(a0) * r0, 0];
      const p1 = [Math.cos(a1) * r0, Math.sin(a1) * r0, 0];
      const tip = [0, 0, len];
      burner.pushTri(p0, p1, tip, [1.0, 0.62, 0.20]);
      // Inner hot blue-white core
      const c0 = [Math.cos(a0) * r0 * 0.56, Math.sin(a0) * r0 * 0.56, 0.05];
      const c1 = [Math.cos(a1) * r0 * 0.56, Math.sin(a1) * r0 * 0.56, 0.05];
      const cTip = [0, 0, len * 0.55];
      burner.pushTri(c0, c1, cTip, [0.72, 0.94, 1.0]);
    }

    // 7. Navigation lights (port red, starboard green, tail white strobe).
    const navLights = makeBuilder();
    navLights.pushBox(-6.28, 0.14, 2.15, 0.16, 0.14, 0.16, [1.0, 0.18, 0.14]);
    navLights.pushBox( 6.28, 0.14, 2.15, 0.16, 0.14, 0.16, [0.16, 1.0, 0.42]);
    navLights.pushBox( 0.0,  0.34, 6.22, 0.14, 0.14, 0.14, [1.0, 0.98, 0.92]);

    // 8. Cockpit view nose cone & canopy framing visible ahead of pilot windscreen.
    const cockpitNose = makeBuilder();
    cockpitNose.pushLoftRing(-7.2, 0.05, 0.04, 0.04, -5.0, 0.58, 0.44, 0.40, orange, white, silver);
    cockpitNose.pushLoftRing(-5.0, 0.58, 0.44, 0.40, -3.5, 0.85, 0.62, 0.50, [0.12, 0.16, 0.22], white, silver);
    // Pitot probe on nose tip.
    cockpitNose.pushBox(0, 0.04, -7.6, 0.025, 0.025, 0.45, silver);

    return {
      body: body.build(),
      aileron: aileron.build(),
      elevator: elevator.build(),
      airbrake: airbrake.build(),
      gear: gear.build(),
      burner: burner.build(),
      navLights: navLights.build(),
      cockpitNose: cockpitNose.build(),
    };
  }

  // Wingtip ribbon trail buffer (stores two rolling arrays of world positions).
  function createWingtipTrails(maxPoints) {
    const left = [];
    const right = [];
    return {
      maxPoints: maxPoints || 44,
      left,
      right,
      clear: function () {
        left.length = 0;
        right.length = 0;
      },
      push: function (pos, basis, active) {
        if (!active) {
          if (left.length > 0) left.shift();
          if (right.length > 0) right.shift();
          return;
        }
        const tipL = [
          pos[0] - basis.right[0] * 6.25 + basis.up[0] * 0.18 - basis.forward[0] * 2.25,
          pos[1] - basis.right[1] * 6.25 + basis.up[1] * 0.18 - basis.forward[1] * 2.25,
          pos[2] - basis.right[2] * 6.25 + basis.up[2] * 0.18 - basis.forward[2] * 2.25,
        ];
        const tipR = [
          pos[0] + basis.right[0] * 6.25 + basis.up[0] * 0.18 - basis.forward[0] * 2.25,
          pos[1] + basis.right[1] * 6.25 + basis.up[1] * 0.18 - basis.forward[1] * 2.25,
          pos[2] + basis.right[2] * 6.25 + basis.up[2] * 0.18 - basis.forward[2] * 2.25,
        ];
        left.push(tipL);
        right.push(tipR);
        if (left.length > this.maxPoints) left.shift();
        if (right.length > this.maxPoints) right.shift();
      },
      // Build triangle strip vertex array (pos3, alpha1) for both wingtip trails.
      buildRibbonVertices: function (camPos) {
        const out = [];
        function emit(pts) {
          if (pts.length < 2) return;
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const t0 = i / (pts.length - 1);
            const t1 = (i + 1) / (pts.length - 1);
            const seg = M.vec3Sub(p1, p0);
            const view = M.vec3Sub(camPos, p0);
            const side = M.vec3Norm(M.vec3Cross(seg, view));
            const w0 = 0.025 + t0 * 0.095;
            const w1 = 0.025 + t1 * 0.095;
            const a0 = t0 * t0 * 0.30;
            const a1 = t1 * t1 * 0.30;
            const p0a = M.vec3Add(p0, M.vec3Scale(side, w0));
            const p0b = M.vec3Sub(p0, M.vec3Scale(side, w0));
            const p1a = M.vec3Add(p1, M.vec3Scale(side, w1));
            const p1b = M.vec3Sub(p1, M.vec3Scale(side, w1));
            out.push(
              p0a[0], p0a[1], p0a[2], a0,
              p0b[0], p0b[1], p0b[2], a0,
              p1a[0], p1a[1], p1a[2], a1,
              p1a[0], p1a[1], p1a[2], a1,
              p0b[0], p0b[1], p0b[2], a0,
              p1b[0], p1b[1], p1b[2], a1
            );
          }
        }
        emit(left);
        emit(right);
        return new Float32Array(out);
      },
    };
  }

  global.SKYWARD_AIRCRAFT = {
    buildAircraftMeshes,
    createWingtipTrails,
  };
})(window);
