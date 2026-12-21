// SKYWARD: Alpine Approach — Smooth-lofted twin-engine jet (VX-7), reflective glass canopy, and vapor trail builder.
(function (global) {
  'use strict';

  const M = global.SKYWARD_MATH;

  function makeBuilder() {
    const data = [];
    function pushTriN(a, na, b, nb, c, nc, col) {
      data.push(
        a[0], a[1], a[2], na[0], na[1], na[2], col[0], col[1], col[2],
        b[0], b[1], b[2], nb[0], nb[1], nb[2], col[0], col[1], col[2],
        c[0], c[1], c[2], nc[0], nc[1], nc[2], col[0], col[1], col[2]
      );
    }
    function pushTri(a, b, c, col) {
      const n = M.vec3Norm(M.vec3Cross(M.vec3Sub(b, a), M.vec3Sub(c, a)));
      pushTriN(a, n, b, n, c, n, col);
    }
    function pushQuad(a, b, c, d, col) {
      pushTri(a, b, c, col);
      pushTri(a, c, d, col);
    }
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

    // Smooth 16-segment elliptical loft ring with analytical continuous vertex normals (zero boxy facets).
    function pushSmoothLoft(z0, rx0, rt0, rb0, yOff0, z1, rx1, rt1, rb1, yOff1, colTop, colSide, colBot, segs) {
      const N = segs || 16;
      const r0 = [], r1 = [], n0 = [], n1 = [];
      const dz = z1 - z0 || 1;
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        const sa = Math.sin(ang);
        const ca = Math.cos(ang);
        const ry0 = ca >= 0 ? rt0 : rb0;
        const ry1 = ca >= 0 ? rt1 : rb1;
        r0.push([sa * rx0, yOff0 + ca * ry0, z0]);
        r1.push([sa * rx1, yOff1 + ca * ry1, z1]);
        const dr = ((rx1 - rx0) * Math.abs(sa) + (ry1 - ry0) * Math.abs(ca)) / dz;
        n0.push(M.vec3Norm([sa / Math.max(rx0, 0.04), ca / Math.max(ry0, 0.04), -dr * 0.65]));
        n1.push(M.vec3Norm([sa / Math.max(rx1, 0.04), ca / Math.max(ry1, 0.04), -dr * 0.65]));
      }
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const ca = Math.cos(((i + 0.5) / N) * Math.PI * 2);
        const col = ca > 0.32 ? colTop : (ca < -0.32 ? colBot : colSide);
        pushTriN(r0[i], n0[i], r0[j], n0[j], r1[j], n1[j], col);
        pushTriN(r0[i], n0[i], r1[j], n1[j], r1[i], n1[i], col);
      }
    }

    // Smooth elliptical tube along Z centered at (cx, cy) — used for contoured engine nacelles and nozzles.
    function pushTube(cx, cy, z0, rx0, ry0, z1, rx1, ry1, colTop, colBot, segs) {
      const N = segs || 14;
      const r0 = [], r1 = [], n0 = [], n1 = [];
      const dz = z1 - z0 || 1;
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        const sa = Math.sin(ang);
        const ca = Math.cos(ang);
        r0.push([cx + sa * rx0, cy + ca * ry0, z0]);
        r1.push([cx + sa * rx1, cy + ca * ry1, z1]);
        const dr = ((rx1 - rx0) * Math.abs(sa) + (ry1 - ry0) * Math.abs(ca)) / dz;
        n0.push(M.vec3Norm([sa / Math.max(rx0, 0.04), ca / Math.max(ry0, 0.04), -dr * 0.55]));
        n1.push(M.vec3Norm([sa / Math.max(rx1, 0.04), ca / Math.max(ry1, 0.04), -dr * 0.55]));
      }
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const ca = Math.cos(((i + 0.5) / N) * Math.PI * 2);
        const col = ca >= -0.15 ? colTop : colBot;
        pushTriN(r0[i], n0[i], r0[j], n0[j], r1[j], n1[j], col);
        pushTriN(r0[i], n0[i], r1[j], n1[j], r1[i], n1[i], col);
      }
    }

    // Smooth wheel cylinder along X axle.
    function pushWheel(cx, cy, cz, radius, halfW, col) {
      const N = 12;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2;
        const a1 = ((i + 1) / N) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const l0 = [cx - halfW, cy + c0 * radius, cz + s0 * radius];
        const l1 = [cx - halfW, cy + c1 * radius, cz + s1 * radius];
        const r0 = [cx + halfW, cy + c0 * radius, cz + s0 * radius];
        const r1 = [cx + halfW, cy + c1 * radius, cz + s1 * radius];
        const n0 = [0, c0, s0], n1 = [0, c1, s1];
        pushTriN(l0, n0, r0, n0, r1, n1, col);
        pushTriN(l0, n0, r1, n1, l1, n1, col);
        pushTri([cx - halfW, cy, cz], l1, l0, [col[0] * 1.4, col[1] * 1.4, col[2] * 1.45]);
        pushTri([cx + halfW, cy, cz], r0, r1, [col[0] * 1.4, col[1] * 1.4, col[2] * 1.45]);
      }
    }

    return {
      pushTri,
      pushTriN,
      pushQuad,
      pushBox,
      pushSmoothLoft,
      pushTube,
      pushWheel,
      build: function () {
        return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
      },
    };
  }

  // Swept 3D cambered airfoil panel with smooth upper/lower normals and tapered tip.
  function addSweptAirfoil(mb, side, xRoot, rootZ, rootLen, tipX, tipZ, tipLen, yRoot, yTip, thickRoot, thickTip, colTop, colBot, colLead) {
    const s = side;
    const midFrac = 0.34;
    function spanStation(x, y, z0, len, th) {
      return {
        le: [x, y - th * 0.14, z0],
        topMid: [x, y + th * 0.56, z0 + len * midFrac],
        botMid: [x, y - th * 0.44, z0 + len * midFrac],
        te: [x, y - th * 0.08, z0 + len],
      };
    }
    const r = spanStation(s * xRoot, yRoot, rootZ, rootLen, thickRoot);
    const t = spanStation(s * tipX, yTip, tipZ, tipLen, thickTip);
    const nUpF = M.vec3Norm([0, 0.96, -0.26]);
    const nUpA = M.vec3Norm([0, 0.98, 0.16]);
    const nDnF = M.vec3Norm([0, -0.96, -0.22]);
    const nDnA = M.vec3Norm([0, -0.98, 0.15]);
    const nLE = M.vec3Norm([s * 0.25, 0.0, -0.96]);

    function quadN(a, na, b, nb, c, nc, d, nd, col) {
      mb.pushTriN(a, na, b, nb, c, nc, col);
      mb.pushTriN(a, na, c, nc, d, nd, col);
    }

    if (s > 0) {
      quadN(r.le, nLE, t.le, nLE, t.topMid, nUpF, r.topMid, nUpF, colLead || colTop);
      quadN(r.topMid, nUpF, t.topMid, nUpF, t.te, nUpA, r.te, nUpA, colTop);
      quadN(r.botMid, nDnF, t.botMid, nDnF, t.le, nLE, r.le, nLE, colBot);
      quadN(r.te, nDnA, t.te, nDnA, t.botMid, nDnF, r.botMid, nDnF, colBot);
      mb.pushTri(t.le, t.botMid, t.topMid, colTop);
      mb.pushTri(t.topMid, t.botMid, t.te, colTop);
    } else {
      quadN(t.le, nLE, r.le, nLE, r.topMid, nUpF, t.topMid, nUpF, colLead || colTop);
      quadN(t.topMid, nUpF, r.topMid, nUpF, r.te, nUpA, t.te, nUpA, colTop);
      quadN(t.botMid, nDnF, r.botMid, nDnF, r.le, nLE, t.le, nLE, colBot);
      quadN(t.te, nDnA, r.te, nDnA, r.botMid, nDnF, t.botMid, nDnF, colBot);
      mb.pushTri(t.le, t.topMid, t.botMid, colTop);
      mb.pushTri(t.topMid, t.te, t.botMid, colTop);
    }
  }

  // Swept canted fin/winglet trapezoid with aerodynamic taper.
  function addCantedFin(mb, xBase, yBase, zBase, rootLen, dxTip, dyTip, dzTip, tipLen, halfThick, colMain, colTip) {
    const r0 = [xBase, yBase, zBase];
    const r1 = [xBase, yBase, zBase + rootLen];
    const m0 = [xBase + dxTip * 0.84, yBase + dyTip * 0.84, zBase + dzTip * 0.84];
    const m1 = [xBase + dxTip * 0.84, yBase + dyTip * 0.84, zBase + dzTip * 0.84 + M.lerp(rootLen, tipLen, 0.84)];
    const t0 = [xBase + dxTip, yBase + dyTip, zBase + dzTip];
    const t1 = [xBase + dxTip, yBase + dyTip, zBase + dzTip + tipLen];
    const off = [halfThick, 0, 0];
    function add(p, k) { return [p[0] + off[0] * k, p[1], p[2]]; }

    function slab(a0, a1, b0, b1, col) {
      mb.pushQuad(add(a0, 1), add(b0, 1), add(b1, 1), add(a1, 1), col);
      mb.pushQuad(add(b0, -1), add(a0, -1), add(a1, -1), add(b1, -1), col);
      mb.pushQuad(add(a0, -1), add(b0, -1), add(b0, 1), add(a0, 1), col);
      mb.pushQuad(add(a1, 1), add(b1, 1), add(b1, -1), add(a1, -1), [0.18, 0.21, 0.27]);
    }
    slab(r0, r1, m0, m1, colMain);
    slab(m0, m1, t0, t1, colTip || colMain);
    mb.pushQuad(add(t0, -1), add(t1, -1), add(t1, 1), add(t0, 1), colTip || colMain);
  }

  function buildAircraftMeshes() {
    const bodyWhite = [0.91, 0.93, 0.96];
    const pearlSilver = [0.76, 0.80, 0.86];
    const bellySlate = [0.50, 0.55, 0.64];
    const navyAccent = [0.11, 0.24, 0.44];
    const alpineOrange = [0.92, 0.34, 0.12];
    const darkTitanium = [0.22, 0.25, 0.31];
    const nozzleSteel = [0.14, 0.16, 0.20];
    const radomeDark = [0.18, 0.21, 0.27];
    const tireDark = [0.09, 0.10, 0.12];

    const body = makeBuilder();

    // 1. Sleek 24-segment continuous-normal fuselage loft (zero cylinder faceting even up close!).
    body.pushSmoothLoft(-7.55, 0.03, 0.03, 0.03, -0.02, -6.10, 0.34, 0.27, 0.24, -0.02, radomeDark, radomeDark, radomeDark, 24);
    body.pushSmoothLoft(-6.10, 0.34, 0.27, 0.24, -0.02, -4.65, 0.64, 0.48, 0.38,  0.00, bodyWhite, bodyWhite, bellySlate, 24);
    body.pushSmoothLoft(-4.65, 0.64, 0.48, 0.38,  0.00, -2.60, 0.94, 0.66, 0.50,  0.02, bodyWhite, pearlSilver, bellySlate, 24);
    body.pushSmoothLoft(-2.60, 0.94, 0.66, 0.50,  0.02,  1.45, 1.08, 0.72, 0.55,  0.03, bodyWhite, pearlSilver, bellySlate, 24);
    body.pushSmoothLoft( 1.45, 1.08, 0.72, 0.55,  0.03,  4.45, 0.82, 0.56, 0.44,  0.02, navyAccent, bodyWhite, darkTitanium, 24);
    body.pushSmoothLoft( 4.45, 0.82, 0.56, 0.44,  0.02,  6.25, 0.24, 0.16, 0.15,  0.02, darkTitanium, darkTitanium, nozzleSteel, 24);

    // Smooth blended dorsal spine fairing behind the bubble canopy.
    body.pushSmoothLoft(-0.55, 0.48, 0.32, 0.06, 0.64,  2.20, 0.34, 0.24, 0.05, 0.58, navyAccent, bodyWhite, bodyWhite, 18);
    body.pushSmoothLoft( 2.20, 0.34, 0.24, 0.05, 0.58,  4.85, 0.12, 0.09, 0.04, 0.42, navyAccent, darkTitanium, darkTitanium, 18);

    // Pitot boom on nose tip.
    body.pushTube(0, -0.02, -8.18, 0.018, 0.018, -7.45, 0.032, 0.032, pearlSilver, darkTitanium, 8);

    // Contoured cylindrical twin engine nacelles + dark recessed intakes + metallic turkey-feather nozzles.
    for (const side of [-1, 1]) {
      const nx = side * 1.12;
      const ny = -0.04;
      body.pushTube(nx, ny, -1.25, 0.40, 0.38, -0.95, 0.44, 0.42, alpineOrange, alpineOrange, 14);
      body.pushTube(nx, ny, -0.95, 0.44, 0.42,  2.85, 0.45, 0.43, pearlSilver, bellySlate, 14);
      body.pushTube(nx, ny,  2.85, 0.45, 0.43,  4.58, 0.39, 0.38, darkTitanium, darkTitanium, 14);
      body.pushTube(nx, ny,  4.58, 0.39, 0.38,  5.24, 0.29, 0.29, nozzleSteel, nozzleSteel, 14);
      // Recessed dark intake throat plug + inner exhaust cavity disc.
      body.pushTube(nx, ny, -1.28, 0.31, 0.29, -1.16, 0.04, 0.04, [0.04, 0.05, 0.07], [0.04, 0.05, 0.07], 12);
      body.pushTube(nx, ny,  5.18, 0.24, 0.24,  5.26, 0.03, 0.03, [0.06, 0.07, 0.09], [0.06, 0.07, 0.09], 12);
    }

    // Blended leading-edge wing-root strakes (LERX) + swept cambered main wings + sleek raked winglets + canted twin tails.
    for (const side of [-1, 1]) {
      addSweptAirfoil(body, side, 0.72, -2.55, 2.50, 1.55, -0.95, 1.85, 0.04, 0.02, 0.22, 0.18, bodyWhite, bellySlate, navyAccent);
      addSweptAirfoil(body, side, 0.92, -0.92, 3.35, 5.20,  1.28, 1.48, 0.02, 0.08, 0.26, 0.14, bodyWhite, bellySlate, pearlSilver);
      addSweptAirfoil(body, side, 5.20,  1.28, 1.48, 6.26,  1.72, 1.12, 0.08, 0.12, 0.14, 0.08, alpineOrange, [0.68, 0.24, 0.09], alpineOrange);

      // Sleek swept canted wingtip winglet (never a blocky brick!).
      addCantedFin(body, side * 6.22, 0.10, 1.72, 1.10, side * 0.28, 0.72, 0.52, 0.42, 0.035, alpineOrange, alpineOrange);

      // Raked outward-canted twin vertical tail fins (fighter-grade alpine silhouette).
      addCantedFin(body, side * 1.16, 0.30, 3.05, 2.05, side * 0.78, 2.15, 1.15, 0.88, 0.055, navyAccent, alpineOrange);

      // Swept cambered horizontal stabilators.
      addSweptAirfoil(body, side, 0.86, 3.32, 1.78, 3.22, 4.46, 0.86, 0.08, 0.10, 0.15, 0.07, pearlSilver, bellySlate, navyAccent);
    }

    // 2. Separate glossy reflective bubble canopy glass mesh (24-seg smooth dome with Fresnel sunset sky reflection).
    const canopy = makeBuilder();
    const glassTint = [0.05, 0.12, 0.22];
    canopy.pushSmoothLoft(-4.35, 0.12, 0.10, 0.04, 0.46, -3.35, 0.52, 0.56, 0.08, 0.58, glassTint, glassTint, glassTint, 24);
    canopy.pushSmoothLoft(-3.35, 0.52, 0.56, 0.08, 0.58, -1.55, 0.56, 0.62, 0.08, 0.62, glassTint, glassTint, glassTint, 24);
    canopy.pushSmoothLoft(-1.55, 0.56, 0.62, 0.08, 0.62, -0.30, 0.42, 0.36, 0.06, 0.64, glassTint, glassTint, glassTint, 24);
    // Canopy metallic arch frame bow inside body mesh for realism.
    body.pushSmoothLoft(-3.22, 0.54, 0.58, 0.06, 0.58, -3.10, 0.55, 0.59, 0.06, 0.59, darkTitanium, darkTitanium, darkTitanium, 24);

    // 3. Articulated control surfaces (sleek flush dorsal airbrake only protrudes when deployed!).
    const aileron = makeBuilder();
    aileron.pushBox(0, 0, 0.28, 1.24, 0.045, 0.30, alpineOrange);

    const elevator = makeBuilder();
    elevator.pushBox(0, 0, 0.24, 0.94, 0.04, 0.26, navyAccent);

    const airbrake = makeBuilder();
    airbrake.pushBox(0, 0.02, 0.62, 0.44, 0.032, 0.66, darkTitanium);
    airbrake.pushBox(0, 0.055, 0.62, 0.36, 0.015, 0.58, navyAccent);

    // 4. Retractable tricycle landing gear (wide-stance main bogies & visible tires during flare/approach).
    const gear = makeBuilder();
    gear.pushBox(0, -1.08, -4.05, 0.08, 0.78, 0.08, pearlSilver);
    gear.pushBox(0, -0.84, -3.86, 0.055, 0.48, 0.055, darkTitanium);
    gear.pushWheel(0, -1.92, -4.05, 0.32, 0.14, tireDark);
    for (const side of [-1, 1]) {
      gear.pushBox(side * 1.88, -1.08, 0.92, 0.095, 0.80, 0.095, pearlSilver);
      gear.pushBox(side * 1.56, -0.82, 0.92, 0.065, 0.48, 0.065, darkTitanium);
      gear.pushWheel(side * 2.04, -1.92, 0.92, 0.38, 0.18, tireDark);
    }

    // 5. Smooth 16-segment dual-core afterburner plume (used only at high throttle / afterburner).
    const burner = makeBuilder();
    const segs = 16;
    const len = 3.0;
    const r0 = 0.27;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = [Math.cos(a0) * r0, Math.sin(a0) * r0, 0];
      const p1 = [Math.cos(a1) * r0, Math.sin(a1) * r0, 0];
      const tip = [0, 0, len];
      burner.pushTri(p0, p1, tip, [1.0, 0.56, 0.18]);
      const c0 = [Math.cos(a0) * r0 * 0.55, Math.sin(a0) * r0 * 0.55, 0.04];
      const c1 = [Math.cos(a1) * r0 * 0.55, Math.sin(a1) * r0 * 0.55, 0.04];
      const cTip = [0, 0, len * 0.52];
      burner.pushTri(c0, c1, cTip, [0.76, 0.94, 1.0]);
    }

    // 6. Compact aerodynamic wingtip nav lights (tiny fin-tip strobe replaces distracting white tailcone cube!).
    const navLights = makeBuilder();
    navLights.pushBox(-6.34, 0.14, 2.08, 0.06, 0.05, 0.10, [1.0, 0.22, 0.14]);
    navLights.pushBox( 6.34, 0.14, 2.08, 0.06, 0.05, 0.10, [0.18, 1.0, 0.44]);
    navLights.pushBox( 1.94, 2.46, 4.98, 0.035, 0.035, 0.045, [1.0, 0.96, 0.88]);

    // 7. Smooth-lofted cockpit nose visible ahead of pilot glareshield.
    const cockpitNose = makeBuilder();
    cockpitNose.pushSmoothLoft(-7.55, 0.03, 0.03, 0.03, -0.02, -5.80, 0.42, 0.34, 0.30, -0.02, radomeDark, radomeDark, radomeDark, 16);
    cockpitNose.pushSmoothLoft(-5.80, 0.42, 0.34, 0.30, -0.02, -3.55, 0.84, 0.58, 0.46,  0.00, [0.10, 0.13, 0.19], bodyWhite, pearlSilver, 16);
    cockpitNose.pushTube(0, -0.02, -8.18, 0.018, 0.018, -7.45, 0.032, 0.032, pearlSilver, darkTitanium, 8);

    return {
      body: body.build(),
      canopy: canopy.build(),
      aileron: aileron.build(),
      elevator: elevator.build(),
      airbrake: airbrake.build(),
      gear: gear.build(),
      burner: burner.build(),
      navLights: navLights.build(),
      cockpitNose: cockpitNose.build(),
    };
  }

  // Soft wispy wingtip vapor trails (fades cleanly in alpha and widens gently behind wingtips).
  function createWingtipTrails(maxPoints) {
    const left = [];
    const right = [];
    return {
      maxPoints: maxPoints || 42,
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
          pos[0] - basis.right[0] * 6.32 + basis.up[0] * 0.22 - basis.forward[0] * 2.15,
          pos[1] - basis.right[1] * 6.32 + basis.up[1] * 0.22 - basis.forward[1] * 2.15,
          pos[2] - basis.right[2] * 6.32 + basis.up[2] * 0.22 - basis.forward[2] * 2.15,
        ];
        const tipR = [
          pos[0] + basis.right[0] * 6.32 + basis.up[0] * 0.22 - basis.forward[0] * 2.15,
          pos[1] + basis.right[1] * 6.32 + basis.up[1] * 0.22 - basis.forward[1] * 2.15,
          pos[2] + basis.right[2] * 6.32 + basis.up[2] * 0.22 - basis.forward[2] * 2.15,
        ];
        left.push(tipL);
        right.push(tipR);
        if (left.length > this.maxPoints) left.shift();
        if (right.length > this.maxPoints) right.shift();
      },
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
            const w0 = 0.03 + (1.0 - t0) * 0.10;
            const w1 = 0.03 + (1.0 - t1) * 0.10;
            const a0 = Math.pow(t0, 3.2) * (1.0 - Math.pow(t0, 8.0) * 0.40) * 0.16;
            const a1 = Math.pow(t1, 3.2) * (1.0 - Math.pow(t1, 8.0) * 0.40) * 0.16;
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
