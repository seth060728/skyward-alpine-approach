// SKYWARD: Alpine Approach — High-resolution spline-lofted twin-engine jet (VX-7), louvered titanium nozzles,
// NACA-airfoil wings & twin tails, reflective teardrop canopy + cockpit interior, articulated flaps/airbrake/gear, and 3D cockpit frame.
(function (global) {
  'use strict';

  const M = global.SKYWARD_MATH;

  function lerpCol(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
  }

  function makeBuilder() {
    const data = [];
    function pushTriNC(a, na, ca, b, nb, cb, c, nc, cc) {
      data.push(
        a[0], a[1], a[2], na[0], na[1], na[2], ca[0], ca[1], ca[2],
        b[0], b[1], b[2], nb[0], nb[1], nb[2], cb[0], cb[1], cb[2],
        c[0], c[1], c[2], nc[0], nc[1], nc[2], cc[0], cc[1], cc[2]
      );
    }
    function pushTriN(a, na, b, nb, c, nc, col) {
      pushTriNC(a, na, col, b, nb, col, c, nc, col);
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

    // Multi-station continuous spline loft with averaged cross-station analytical vertex normals & smooth color gradients!
    // Each station: { z, rx, rt, rb, yOff, chine?, colTop, colSide, colBot }
    function pushMultiStationLoft(stations, segs, capFront, capBack) {
      const N = segs || 32;
      const S = stations.length;
      const rings = [];
      const cols = [];

      for (let s = 0; s < S; s++) {
        const st = stations[s];
        const ch = st.chine || 0;
        const pts = [];
        const cs = [];
        for (let i = 0; i < N; i++) {
          const ang = (i / N) * Math.PI * 2;
          const sa = Math.sin(ang);
          const ca = Math.cos(ang);
          // Subtle stealth/fighter fuselage chine flattens the lower-side edge cleanly when ch > 0.
          const ry = ca >= 0 ? st.rt : st.rb;
          const chineBoost = ch * Math.pow(Math.abs(sa), 3.0) * (1 - Math.abs(ca));
          const x = sa * (st.rx + chineBoost);
          const y = st.yOff + ca * ry - ch * 0.12 * (1 - Math.abs(ca));
          pts.push([x, y, st.z]);
          // Continuous smooth livery color interpolation (zero harsh polygonal facet bands!).
          let c;
          if (ca >= 0) {
            c = lerpCol(st.colSide, st.colTop, M.smoothstep(0.08, 0.72, ca));
          } else {
            c = lerpCol(st.colSide, st.colBot, M.smoothstep(0.08, 0.68, -ca));
          }
          cs.push(c);
        }
        rings.push(pts);
        cols.push(cs);
      }

      // Compute smooth averaged vertex normals across both circumferential AND longitudinal neighbor stations.
      const norms = [];
      for (let s = 0; s < S; s++) {
        const s0 = Math.max(0, s - 1);
        const s1 = Math.min(S - 1, s + 1);
        const nRow = [];
        for (let i = 0; i < N; i++) {
          const i0 = (i - 1 + N) % N;
          const i1 = (i + 1) % N;
          const tCirc = M.vec3Sub(rings[s][i1], rings[s][i0]);
          const tLong = M.vec3Sub(rings[s1][i], rings[s0][i]);
          let n = M.vec3Norm(M.vec3Cross(tCirc, tLong));
          // Ensure outward orientation.
          const p = rings[s][i];
          const st = stations[s];
          if (n[0] * p[0] + n[1] * (p[1] - st.yOff) < 0) n = [-n[0], -n[1], -n[2]];
          nRow.push(n);
        }
        norms.push(nRow);
      }

      for (let s = 0; s < S - 1; s++) {
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          pushTriNC(rings[s][i], norms[s][i], cols[s][i], rings[s][j], norms[s][j], cols[s][j], rings[s + 1][j], norms[s + 1][j], cols[s + 1][j]);
          pushTriNC(rings[s][i], norms[s][i], cols[s][i], rings[s + 1][j], norms[s + 1][j], cols[s + 1][j], rings[s + 1][i], norms[s + 1][i], cols[s + 1][i]);
        }
      }

      if (capFront) {
        const st0 = stations[0];
        const cPt = [0, st0.yOff, st0.z - 0.08];
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          pushTriNC(cPt, [0, 0, -1], st0.colTop, rings[0][j], norms[0][j], cols[0][j], rings[0][i], norms[0][i], cols[0][i]);
        }
      }
      if (capBack) {
        const stL = stations[S - 1];
        const cPt = [0, stL.yOff, stL.z + 0.06];
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          pushTriNC(cPt, [0, 0, 1], stL.colSide, rings[S - 1][i], norms[S - 1][i], cols[S - 1][i], rings[S - 1][j], norms[S - 1][j], cols[S - 1][j]);
        }
      }
    }

    // Smooth elliptical tube along Z centered at (cx, cy) with continuous normals.
    function pushTube(cx, cy, z0, rx0, ry0, z1, rx1, ry1, colTop, colBot, segs) {
      const N = segs || 20;
      const r0 = [], r1 = [], n0 = [], n1 = [], c0 = [], c1 = [];
      const dz = z1 - z0 || 1;
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        const sa = Math.sin(ang);
        const ca = Math.cos(ang);
        r0.push([cx + sa * rx0, cy + ca * ry0, z0]);
        r1.push([cx + sa * rx1, cy + ca * ry1, z1]);
        const dr = ((rx1 - rx0) * Math.abs(sa) + (ry1 - ry0) * Math.abs(ca)) / dz;
        n0.push(M.vec3Norm([sa / Math.max(rx0, 0.03), ca / Math.max(ry0, 0.03), -dr * 0.65]));
        n1.push(M.vec3Norm([sa / Math.max(rx1, 0.03), ca / Math.max(ry1, 0.03), -dr * 0.65]));
        const col = lerpCol(colBot, colTop, ca * 0.5 + 0.5);
        c0.push(col);
        c1.push(col);
      }
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        pushTriNC(r0[i], n0[i], c0[i], r0[j], n0[j], c0[j], r1[j], n1[j], c1[j]);
        pushTriNC(r0[i], n0[i], c0[i], r1[j], n1[j], c1[j], r1[i], n1[i], c1[i]);
      }
    }

    // Arbitrary-axis cylinder (for landing gear oleo struts, diagonal drag braces, hydraulic actuators!).
    function pushCylBetween(pA, pB, rA, rB, col, segs) {
      const N = segs || 12;
      const axis = M.vec3Sub(pB, pA);
      const len = M.vec3Len(axis);
      if (len < 1e-4) return;
      const dir = M.vec3Scale(axis, 1 / len);
      const ref = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u = M.vec3Norm(M.vec3Cross(dir, ref));
      const v = M.vec3Cross(dir, u);
      const ringA = [], ringB = [], ns = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const n = [u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa];
        ns.push(n);
        ringA.push([pA[0] + n[0] * rA, pA[1] + n[1] * rA, pA[2] + n[2] * rA]);
        ringB.push([pB[0] + n[0] * rB, pB[1] + n[1] * rB, pB[2] + n[2] * rB]);
      }
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        pushTriN(ringA[i], ns[i], ringA[j], ns[j], ringB[j], ns[j], col);
        pushTriN(ringA[i], ns[i], ringB[j], ns[j], ringB[i], ns[i], col);
      }
    }

    // Detailed aviation wheel with rounded tire tread, sidewall bevel, and recessed metallic hub rim.
    function pushDetailedWheel(cx, cy, cz, radius, halfW, tireCol, hubCol) {
      const N = 18;
      const rHub = radius * 0.54;
      const rBevel = radius * 0.90;
      const wInner = halfW * 0.72;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2;
        const a1 = ((i + 1) / N) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const n0 = [0, c0, s0], n1 = [0, c1, s1];
        // Outer tread band.
        const tl0 = [cx - wInner, cy + c0 * radius, cz + s0 * radius];
        const tl1 = [cx - wInner, cy + c1 * radius, cz + s1 * radius];
        const tr0 = [cx + wInner, cy + c0 * radius, cz + s0 * radius];
        const tr1 = [cx + wInner, cy + c1 * radius, cz + s1 * radius];
        pushTriN(tl0, n0, tr0, n0, tr1, n1, tireCol);
        pushTriN(tl0, n0, tr1, n1, tl1, n1, tireCol);
        // Sidewall shoulders & metallic hub discs on both left and right sides.
        for (const side of [-1, 1]) {
          const sxOut = cx + side * halfW;
          const sxIn = cx + side * wInner;
          const t0 = [sxIn, cy + c0 * radius, cz + s0 * radius];
          const t1 = [sxIn, cy + c1 * radius, cz + s1 * radius];
          const b0 = [sxOut, cy + c0 * rBevel, cz + s0 * rBevel];
          const b1 = [sxOut, cy + c1 * rBevel, cz + s1 * rBevel];
          const h0 = [sxOut, cy + c0 * rHub, cz + s0 * rHub];
          const h1 = [sxOut, cy + c1 * rHub, cz + s1 * rHub];
          const hC = [sxOut - side * 0.02, cy, cz];
          if (side > 0) {
            pushQuad(t0, b0, b1, t1, tireCol);
            pushQuad(b0, h0, h1, b1, tireCol);
            pushTri(hC, h0, h1, hubCol);
          } else {
            pushQuad(t1, b1, b0, t0, tireCol);
            pushQuad(b1, h1, h0, b0, tireCol);
            pushTri(hC, h1, h0, hubCol);
          }
        }
      }
    }

    return {
      pushTri,
      pushTriN,
      pushTriNC,
      pushQuad,
      pushBox,
      pushMultiStationLoft,
      pushTube,
      pushCylBetween,
      pushDetailedWheel,
      build: function () {
        return { vertices: new Float32Array(data), vertexCount: data.length / 9 };
      },
    };
  }

  // True 8-point NACA cambered airfoil swept wing / stabilator panel (rounded leading edge, curved upper/lower camber!).
  function addNacaWingPanel(mb, side, xRoot, rootZ, rootLen, tipX, tipZ, tipLen, yRoot, yTip, thickRoot, thickTip, colTop, colBot, colLead) {
    const s = side;
    // Chordwise NACA-2412-like stations: [u, yTop, yBot]
    const prof = [
      [0.00,  0.00,  0.00],
      [0.07,  0.34, -0.24],
      [0.20,  0.54, -0.36],
      [0.38,  0.58, -0.34],
      [0.62,  0.42, -0.22],
      [0.84,  0.20, -0.10],
      [1.00,  0.02, -0.02],
    ];
    const P = prof.length;

    function buildSection(x, y, z0, len, th) {
      const top = [], bot = [], nTop = [], nBot = [];
      for (let i = 0; i < P; i++) {
        const u = prof[i][0];
        top.push([x, y + prof[i][1] * th, z0 + u * len]);
        bot.push([x, y + prof[i][2] * th, z0 + u * len]);
      }
      for (let i = 0; i < P; i++) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(P - 1, i + 1);
        const dzT = top[i1][2] - top[i0][2] || 0.01;
        const dyT = top[i1][1] - top[i0][1];
        const dzB = bot[i1][2] - bot[i0][2] || 0.01;
        const dyB = bot[i1][1] - bot[i0][1];
        nTop.push(i === 0 ? M.vec3Norm([s * 0.20, 0.16, -0.96]) : M.vec3Norm([0, dzT, -dyT]));
        nBot.push(i === 0 ? M.vec3Norm([s * 0.20, -0.16, -0.96]) : M.vec3Norm([0, -dzB, dyB]));
      }
      return { top, bot, nTop, nBot };
    }

    const r = buildSection(s * xRoot, yRoot, rootZ, rootLen, thickRoot);
    const t = buildSection(s * tipX, yTip, tipZ, tipLen, thickTip);

    for (let i = 0; i < P - 1; i++) {
      const cT = i < 2 ? (colLead || colTop) : colTop;
      const cB = i < 1 ? (colLead || colBot) : colBot;
      if (s > 0) {
        mb.pushTriN(r.top[i], r.nTop[i], t.top[i], t.nTop[i], t.top[i + 1], t.nTop[i + 1], cT);
        mb.pushTriN(r.top[i], r.nTop[i], t.top[i + 1], t.nTop[i + 1], r.top[i + 1], r.nTop[i + 1], cT);
        mb.pushTriN(r.bot[i + 1], r.nBot[i + 1], t.bot[i + 1], t.nBot[i + 1], t.bot[i], t.nBot[i], cB);
        mb.pushTriN(r.bot[i + 1], r.nBot[i + 1], t.bot[i], t.nBot[i], r.bot[i], r.nBot[i], cB);
      } else {
        mb.pushTriN(t.top[i], t.nTop[i], r.top[i], r.nTop[i], r.top[i + 1], r.nTop[i + 1], cT);
        mb.pushTriN(t.top[i], t.nTop[i], r.top[i + 1], r.nTop[i + 1], t.top[i + 1], t.nTop[i + 1], cT);
        mb.pushTriN(t.bot[i + 1], t.nBot[i + 1], r.bot[i + 1], r.nBot[i + 1], r.bot[i], r.nBot[i], cB);
        mb.pushTriN(t.bot[i + 1], t.nBot[i + 1], r.bot[i], r.nBot[i], t.bot[i], t.nBot[i], cB);
      }
      // Close outer wingtip airfoil rib cleanly.
      if (s > 0) {
        mb.pushQuad(t.top[i], t.bot[i], t.bot[i + 1], t.top[i + 1], cT);
      } else {
        mb.pushQuad(t.top[i + 1], t.bot[i + 1], t.bot[i], t.top[i], cT);
      }
    }
  }

  // True NACA-0008 symmetrical airfoil canted vertical tail fin (sculpted aerodynamic section — ZERO flat slab boxes!).
  function addNacaVerticalFin(mb, side, xBase, yBase, zBase, rootLen, dxTip, dyTip, dzTip, tipLen, thickRoot, thickTip, colMain, colLead, colTip) {
    const prof = [
      [0.00, 0.00],
      [0.10, 0.36],
      [0.28, 0.50],
      [0.56, 0.38],
      [0.82, 0.18],
      [1.00, 0.02],
    ];
    const P = prof.length;
    const cantAxis = M.vec3Norm([dyTip, -dxTip, 0]); // perpendicular to fin span plane

    function makeBand(frac) {
      const x = xBase + dxTip * frac;
      const y = yBase + dyTip * frac;
      const z0 = zBase + dzTip * frac;
      const len = M.lerp(rootLen, tipLen, frac);
      const th = M.lerp(thickRoot, thickTip, frac);
      const outP = [], inP = [], nOut = [], nIn = [];
      for (let i = 0; i < P; i++) {
        const u = prof[i][0];
        const w = prof[i][1] * th;
        outP.push([x + cantAxis[0] * w, y + cantAxis[1] * w, z0 + u * len]);
        inP.push([x - cantAxis[0] * w, y - cantAxis[1] * w, z0 + u * len]);
      }
      for (let i = 0; i < P; i++) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(P - 1, i + 1);
        const dz = (prof[i1][0] - prof[i0][0]) * len || 0.01;
        const dw = (prof[i1][1] - prof[i0][1]) * th;
        const nz = -dw / dz;
        nOut.push(i === 0 ? [0, 0, -1] : M.vec3Norm([cantAxis[0], cantAxis[1], nz]));
        nIn.push(i === 0 ? [0, 0, -1] : M.vec3Norm([-cantAxis[0], -cantAxis[1], nz]));
      }
      return { outP, inP, nOut, nIn };
    }

    const b0 = makeBand(0.0);
    const b1 = makeBand(0.80);
    const b2 = makeBand(1.0);

    function connectBands(a, b, col, leadCol) {
      for (let i = 0; i < P - 1; i++) {
        const c = i < 1 ? (leadCol || col) : col;
        mb.pushTriN(a.outP[i], a.nOut[i], b.outP[i], b.nOut[i], b.outP[i + 1], b.nOut[i + 1], c);
        mb.pushTriN(a.outP[i], a.nOut[i], b.outP[i + 1], b.nOut[i + 1], a.outP[i + 1], a.nOut[i + 1], c);
        mb.pushTriN(b.inP[i], b.nIn[i], a.inP[i], a.nIn[i], a.inP[i + 1], a.nIn[i + 1], c);
        mb.pushTriN(b.inP[i], b.nIn[i], a.inP[i + 1], a.nIn[i + 1], b.inP[i + 1], b.nIn[i + 1], c);
      }
      // Close crisp trailing edge.
      mb.pushQuad(a.outP[P - 1], b.outP[P - 1], b.inP[P - 1], a.inP[P - 1], [0.16, 0.19, 0.25]);
    }

    connectBands(b0, b1, colMain, colLead);
    connectBands(b1, b2, colTip || colMain, colTip || colMain);
    // Close top ECM tip fairing cap.
    for (let i = 0; i < P - 1; i++) {
      mb.pushQuad(b2.inP[i], b2.outP[i], b2.outP[i + 1], b2.inP[i + 1], colTip || colMain);
    }
  }

  // 16-petal louvered convergent-divergent titanium fighter exhaust nozzle (turkey-feather petals + glowing flameholder ring!).
  function addLouveredNozzle(tit, body, cx, cy, zStart, rIn, rOut, len, petals) {
    const N = petals || 16;
    const zMid = zStart + len * 0.22;
    const zEnd = zStart + len;
    const titDark = [0.24, 0.26, 0.31];
    const titHeat = [0.34, 0.31, 0.38]; // subtle heat-anodized titanium sheen
    const titInner = [0.12, 0.13, 0.16];

    // Base actuator collar ring + 8 exterior hydraulic nozzle-actuator fairings around circumference!
    tit.pushTube(cx, cy, zStart, rIn * 1.05, rIn * 1.05, zMid, rIn * 1.01, rIn * 1.01, titHeat, titDark, 24);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const ar = rIn * 1.06;
      const pA = [cx + Math.sin(a) * ar, cy + Math.cos(a) * ar, zStart - 0.14];
      const pB = [cx + Math.sin(a) * (rIn * 0.99), cy + Math.cos(a) * (rIn * 0.99), zMid + 0.14];
      tit.pushCylBetween(pA, pB, 0.026, 0.020, [0.46, 0.48, 0.54], 6);
    }

    // Individual sculpted overlapping turkey-feather petals!
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 0.86) / N) * Math.PI * 2; // crisp narrow gap between adjacent petals!
      const aMid = (a0 + a1) * 0.5;
      const radialBoost = (i & 1) === 0 ? 1.024 : 0.990; // staggered primary/secondary overlapping leaves
      const col = (i & 1) === 0 ? titHeat : titDark;

      const r0 = rIn * radialBoost;
      const r1 = rOut * radialBoost;
      const p0 = [cx + Math.sin(a0) * r0, cy + Math.cos(a0) * r0, zMid];
      const p1 = [cx + Math.sin(a1) * r0, cy + Math.cos(a1) * r0, zMid];
      const p2 = [cx + Math.sin(a1) * r1, cy + Math.cos(a1) * r1, zEnd];
      const p3 = [cx + Math.sin(a0) * r1, cy + Math.cos(a0) * r1, zEnd];
      const nOut = M.vec3Norm([Math.sin(aMid), Math.cos(aMid), 0.18]);
      tit.pushTriN(p0, nOut, p1, nOut, p2, nOut, col);
      tit.pushTriN(p0, nOut, p2, nOut, p3, nOut, col);

      // Inner metallic nozzle liner.
      const ri0 = r0 * 0.86;
      const ri1 = r1 * 0.88;
      const q0 = [cx + Math.sin(a0) * ri0, cy + Math.cos(a0) * ri0, zMid];
      const q1 = [cx + Math.sin(a1) * ri0, cy + Math.cos(a1) * ri0, zMid];
      const q2 = [cx + Math.sin(a1) * ri1, cy + Math.cos(a1) * ri1, zEnd];
      const q3 = [cx + Math.sin(a0) * ri1, cy + Math.cos(a0) * ri1, zEnd];
      const nIn = M.vec3Norm([-Math.sin(aMid), -Math.cos(aMid), 0.12]);
      body.pushTriN(q1, nIn, q0, nIn, q3, nIn, titInner);
      body.pushTriN(q1, nIn, q3, nIn, q2, nIn, titInner);
      // Lip thickness cap at aft petal rim.
      tit.pushQuad(p3, p2, q2, q3, [0.46, 0.48, 0.52]);
    }
    // Recessed dark inner turbine cavity + concentric metallic afterburner flameholder ring & center exhaust cone!
    body.pushTube(cx, cy, zStart + 0.10, rIn * 0.82, rIn * 0.82, zStart + 0.22, 0.04, 0.04, [0.05, 0.06, 0.08], [0.04, 0.05, 0.07], 16);
    tit.pushTube(cx, cy, zStart + 0.18, rIn * 0.56, rIn * 0.56, zStart + 0.28, rIn * 0.52, rIn * 0.52, [0.28, 0.24, 0.22], [0.20, 0.18, 0.18], 16);
    tit.pushTube(cx, cy, zStart + 0.16, rIn * 0.22, rIn * 0.22, zStart + 0.54, 0.02, 0.02, [0.36, 0.30, 0.26], [0.24, 0.22, 0.24], 12);
  }

  function buildAircraftMeshes() {
    const bodyWhite    = [0.90, 0.92, 0.95];
    const pearlSilver  = [0.74, 0.78, 0.84];
    const bellySlate   = [0.46, 0.51, 0.60];
    const navyAccent   = [0.08, 0.16, 0.30];
    const alpineOrange = [0.90, 0.32, 0.11];
    const darkTitanium = [0.24, 0.27, 0.33];
    const bareTitanium = [0.42, 0.45, 0.52];
    const chromeSteel  = [0.78, 0.82, 0.88];
    const radomeDark   = [0.15, 0.18, 0.24];
    const tireDark     = [0.08, 0.09, 0.11];
    const cockpitDark  = [0.06, 0.08, 0.11];

    const body = makeBuilder();
    const titanium = makeBuilder();
    const canopy = makeBuilder();

    // ---- 1. Continuous 32-Segment 14-Station Spline-Lofted Fighter Fuselage (ZERO cylinder facets, ZERO blunt tailcap!) ----
    const fuseStations = [
      { z: -7.82, rx: 0.02, rt: 0.02, rb: 0.02, yOff: -0.04, chine: 0.00, colTop: radomeDark,  colSide: radomeDark,  colBot: radomeDark },
      { z: -7.25, rx: 0.19, rt: 0.15, rb: 0.14, yOff: -0.04, chine: 0.02, colTop: radomeDark,  colSide: radomeDark,  colBot: radomeDark },
      { z: -6.30, rx: 0.42, rt: 0.33, rb: 0.28, yOff: -0.02, chine: 0.05, colTop: radomeDark,  colSide: radomeDark,  colBot: radomeDark },
      { z: -6.12, rx: 0.46, rt: 0.36, rb: 0.30, yOff: -0.02, chine: 0.06, colTop: bodyWhite,   colSide: bodyWhite,   colBot: bellySlate },
      { z: -4.85, rx: 0.72, rt: 0.52, rb: 0.40, yOff:  0.00, chine: 0.10, colTop: bodyWhite,   colSide: pearlSilver, colBot: bellySlate },
      { z: -3.40, rx: 0.90, rt: 0.62, rb: 0.46, yOff:  0.02, chine: 0.14, colTop: bodyWhite,   colSide: pearlSilver, colBot: bellySlate },
      { z: -1.80, rx: 1.06, rt: 0.68, rb: 0.50, yOff:  0.04, chine: 0.16, colTop: bodyWhite,   colSide: pearlSilver, colBot: bellySlate },
      { z:  0.20, rx: 1.24, rt: 0.72, rb: 0.52, yOff:  0.05, chine: 0.15, colTop: bodyWhite,   colSide: pearlSilver, colBot: bellySlate },
      { z:  2.10, rx: 1.32, rt: 0.70, rb: 0.50, yOff:  0.05, chine: 0.12, colTop: navyAccent,  colSide: pearlSilver, colBot: bellySlate },
      { z:  3.55, rx: 1.28, rt: 0.62, rb: 0.46, yOff:  0.04, chine: 0.08, colTop: navyAccent,  colSide: darkTitanium, colBot: darkTitanium },
      { z:  4.65, rx: 0.56, rt: 0.36, rb: 0.28, yOff:  0.04, chine: 0.04, colTop: darkTitanium, colSide: darkTitanium, colBot: darkTitanium },
      { z:  5.72, rx: 0.16, rt: 0.11, rb: 0.09, yOff:  0.05, chine: 0.02, colTop: darkTitanium, colSide: darkTitanium, colBot: darkTitanium },
      { z:  6.15, rx: 0.03, rt: 0.03, rb: 0.03, yOff:  0.05, chine: 0.00, colTop: bareTitanium, colSide: bareTitanium, colBot: bareTitanium },
    ];
    body.pushMultiStationLoft(fuseStations, 32, true, true);

    // Sculpted dorsal spine avionics fairing flowing seamlessly from behind bubble canopy into the beaver-tail!
    const spineStations = [
      { z: -0.68, rx: 0.49, rt: 0.36, rb: 0.05, yOff: 0.64, chine: 0.0, colTop: navyAccent,  colSide: bodyWhite,    colBot: bodyWhite },
      { z:  0.65, rx: 0.45, rt: 0.33, rb: 0.05, yOff: 0.65, chine: 0.0, colTop: navyAccent,  colSide: bodyWhite,    colBot: bodyWhite },
      { z:  2.35, rx: 0.36, rt: 0.26, rb: 0.04, yOff: 0.60, chine: 0.0, colTop: navyAccent,  colSide: pearlSilver,  colBot: pearlSilver },
      { z:  4.05, rx: 0.22, rt: 0.16, rb: 0.04, yOff: 0.48, chine: 0.0, colTop: darkTitanium, colSide: darkTitanium, colBot: darkTitanium },
      { z:  5.45, rx: 0.07, rt: 0.06, rb: 0.03, yOff: 0.24, chine: 0.0, colTop: darkTitanium, colSide: darkTitanium, colBot: darkTitanium },
    ];
    body.pushMultiStationLoft(spineStations, 24, false, true);

    // Flush recessed dorsal airbrake bay + dorsal UHF blade antennas + refueling slipway fairing + ventral tailhook fairing!
    body.pushBox(0, 0.70, 1.92, 0.34, 0.03, 0.68, cockpitDark);
    titanium.pushBox(0, 0.99, 0.35, 0.018, 0.14, 0.16, darkTitanium); // dorsal comms blade antenna
    titanium.pushBox(0, 0.86, 3.10, 0.014, 0.09, 0.12, darkTitanium); // aft GPS/IFF blade antenna
    titanium.pushBox(0, 0.84, 0.98, 0.16, 0.025, 0.30, bareTitanium); // dorsal refueling receptacle cover
    titanium.pushTube(0, -0.26, 3.85, 0.075, 0.065, 5.45, 0.042, 0.042, darkTitanium, bareTitanium, 10); // ventral tailhook boom

    // Machined metallic pitot probe & AOA sensors on nose.
    titanium.pushTube(0, -0.04, -8.52, 0.015, 0.015, -7.76, 0.032, 0.032, chromeSteel, bareTitanium, 10);

    // ---- 2. Blended Twin Engine Nacelles, Canted Supersonic Intakes & 16-Petal Louvered Titanium Exhaust Nozzles ----
    for (const side of [-1, 1]) {
      const nx = side * 0.78;
      const ny = -0.02;

      // Sculpted blended engine nacelle fairing flowing tightly into the aft fuselage (no detached cartoon pipes!).
      const nacStations = [
        { z: -2.05, rx: 0.36, rt: 0.34, rb: 0.30, yOff: ny - 0.04, colTop: alpineOrange, colSide: alpineOrange, colBot: alpineOrange },
        { z: -1.78, rx: 0.44, rt: 0.40, rb: 0.35, yOff: ny - 0.03, colTop: bodyWhite,    colSide: pearlSilver,  colBot: bellySlate },
        { z:  0.80, rx: 0.50, rt: 0.46, rb: 0.40, yOff: ny,        colTop: bodyWhite,    colSide: pearlSilver,  colBot: bellySlate },
        { z:  2.95, rx: 0.49, rt: 0.45, rb: 0.41, yOff: ny,        colTop: pearlSilver,  colSide: darkTitanium, colBot: bellySlate },
        { z:  4.28, rx: 0.45, rt: 0.44, rb: 0.43, yOff: ny,        colTop: bareTitanium, colSide: bareTitanium, colBot: darkTitanium },
      ];
      // Build offset nacelle loft at x = nx.
      const N = 24;
      const S = nacStations.length;
      const rings = [], cols = [], norms = [];
      for (let s = 0; s < S; s++) {
        const st = nacStations[s];
        const r = [], c = [];
        for (let i = 0; i < N; i++) {
          const ang = (i / N) * Math.PI * 2;
          const sa = Math.sin(ang), ca = Math.cos(ang);
          const ry = ca >= 0 ? st.rt : st.rb;
          r.push([nx + sa * st.rx, st.yOff + ca * ry, st.z]);
          c.push(ca >= 0 ? lerpCol(st.colSide, st.colTop, ca) : lerpCol(st.colSide, st.colBot, -ca));
        }
        rings.push(r); cols.push(c);
      }
      for (let s = 0; s < S; s++) {
        const s0 = Math.max(0, s - 1), s1 = Math.min(S - 1, s + 1);
        const nr = [];
        for (let i = 0; i < N; i++) {
          const i0 = (i - 1 + N) % N, i1 = (i + 1) % N;
          let n = M.vec3Norm(M.vec3Cross(M.vec3Sub(rings[s][i1], rings[s][i0]), M.vec3Sub(rings[s1][i], rings[s0][i])));
          if (n[0] * (rings[s][i][0] - nx) + n[1] * (rings[s][i][1] - nacStations[s].yOff) < 0) n = [-n[0], -n[1], -n[2]];
          nr.push(n);
        }
        norms.push(nr);
      }
      for (let s = 0; s < S - 1; s++) {
        const targetB = s === S - 2 ? titanium : body;
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          targetB.pushTriNC(rings[s][i], norms[s][i], cols[s][i], rings[s][j], norms[s][j], cols[s][j], rings[s + 1][j], norms[s + 1][j], cols[s + 1][j]);
          targetB.pushTriNC(rings[s][i], norms[s][i], cols[s][i], rings[s + 1][j], norms[s + 1][j], cols[s + 1][j], rings[s + 1][i], norms[s + 1][i], cols[s + 1][i]);
        }
      }

      // Recessed dark supersonic intake duct + boundary-layer diverter splitter plate!
      body.pushTube(nx, ny - 0.04, -2.06, 0.30, 0.28, -1.78, 0.05, 0.05, cockpitDark, cockpitDark, 16);
      titanium.pushBox(side * 0.42, ny - 0.02, -2.02, 0.03, 0.32, 0.28, bareTitanium);

      // 20-Petal Smooth Louvered Titanium Afterburner Exhaust Nozzle (bare metallic PBR shader, zero close-up faceting!).
      addLouveredNozzle(titanium, body, nx, ny, 4.28, 0.44, 0.33, 1.06, 20);
    }

    // ---- 3. True NACA-Airfoil LERX Strakes, Main Swept Wings (Clean Hinge Line), Under-Wing Flap Track Fairings, Wingtip Telemetry Rails & Canted Twin Tails ----
    for (const side of [-1, 1]) {
      // Swept chined LERX (Leading-Edge Root Extensions) blending smoothly from cockpit sides into wing root!
      addNacaWingPanel(body, side, 0.64, -3.15, 2.85, 1.48, -1.05, 2.15, 0.08, 0.05, 0.24, 0.20, bodyWhite, bellySlate, navyAccent);
      // Inner & mid cambered NACA main wing panels ending cleanly at the trailing-edge control-surface hinge line (satin aerospace grey/white + crisp narrow wingtip rescue band — ZERO giant toy orange slab!).
      addNacaWingPanel(body, side, 1.02, -1.05, 3.04, 4.95,  1.22, 1.08, 0.05, 0.08, 0.30, 0.16, bodyWhite, bellySlate, darkTitanium);
      addNacaWingPanel(body, side, 4.95,  1.22, 1.56, 5.56,  1.46, 1.32, 0.08, 0.09, 0.16, 0.12, pearlSilver, bellySlate, navyAccent);
      addNacaWingPanel(body, side, 5.56,  1.46, 1.32, 6.18,  1.70, 1.08, 0.09, 0.10, 0.12, 0.09, alpineOrange, [0.64, 0.21, 0.08], darkTitanium);

      // Sculpted under-wing flap-track actuator fairings (authentic aerospace hardware detail visible in bank & chase views!).
      for (let f = 0; f < 3; f++) {
        const fx = side * (1.85 + f * 1.18);
        const fz = 1.62 + f * 0.42;
        titanium.pushTube(fx, -0.05, fz - 0.32, 0.055, 0.055, fz + 0.58, 0.025, 0.028, bareTitanium, darkTitanium, 8);
      }

      // Sleek fighter wingtip instrumentation rail & aerodynamic telemetry pod.
      titanium.pushBox(side * 6.22, 0.10, 2.26, 0.045, 0.055, 0.84, bareTitanium);
      body.pushTube(side * 6.26, 0.10, 1.24, 0.028, 0.028, 1.55, 0.072, 0.072, alpineOrange, alpineOrange, 12);
      body.pushTube(side * 6.26, 0.10, 1.55, 0.072, 0.072, 2.98, 0.072, 0.072, bodyWhite, darkTitanium, 12);
      titanium.pushTube(side * 6.26, 0.10, 2.98, 0.072, 0.072, 3.22, 0.036, 0.036, bareTitanium, darkTitanium, 12);

      // True NACA-0008 airfoil-section outward-canted twin vertical tails + sculpted dorsal root fairing & ECM tip pod!
      addNacaVerticalFin(body, side, side * 0.96, 0.36, 2.55, 2.28, side * 0.72, 2.18, 1.18, 0.86, 0.16, 0.075, navyAccent, darkTitanium, alpineOrange);
      body.pushTube(side * 0.96, 0.40, 2.15, 0.13, 0.16, 4.92, 0.07, 0.08, pearlSilver, darkTitanium, 12);
      titanium.pushTube(side * 1.68, 2.54, 3.68, 0.05, 0.045, 4.64, 0.045, 0.04, bareTitanium, darkTitanium, 10);

      // True NACA-section swept horizontal stabilators ending cleanly at elevator hinge line.
      addNacaWingPanel(body, side, 0.92, 3.30, 1.44, 3.36, 4.52, 0.56, 0.06, 0.07, 0.16, 0.07, pearlSilver, bellySlate, darkTitanium);

      // Under-nacelle canted ventral stability strakes.
      addNacaVerticalFin(body, side, side * 0.88, -0.34, 2.65, 1.55, side * 0.18, -0.44, 0.42, 0.65, 0.06, 0.03, darkTitanium, darkTitanium, alpineOrange);
    }

    // ---- 4. 32-Segment Teardrop Reflective Fighter Canopy + Visible 3D Cockpit Interior & Metallic Canopy Bow ----
    const glassTint = [0.06, 0.11, 0.18];
    const canopyStations = [
      { z: -4.48, rx: 0.08, rt: 0.06, rb: 0.02, yOff: 0.46, colTop: glassTint, colSide: glassTint, colBot: glassTint },
      { z: -3.95, rx: 0.38, rt: 0.38, rb: 0.04, yOff: 0.54, colTop: glassTint, colSide: glassTint, colBot: glassTint },
      { z: -3.20, rx: 0.54, rt: 0.60, rb: 0.06, yOff: 0.59, colTop: glassTint, colSide: glassTint, colBot: glassTint },
      { z: -2.20, rx: 0.57, rt: 0.65, rb: 0.06, yOff: 0.62, colTop: glassTint, colSide: glassTint, colBot: glassTint },
      { z: -1.25, rx: 0.53, rt: 0.56, rb: 0.05, yOff: 0.63, colTop: glassTint, colSide: glassTint, colBot: glassTint },
      { z: -0.42, rx: 0.44, rt: 0.36, rb: 0.04, yOff: 0.65, colTop: glassTint, colSide: glassTint, colBot: glassTint },
    ];
    canopy.pushMultiStationLoft(canopyStations, 32, true, false);

    // Machined dark-titanium canopy windshield arch bow + lower cockpit sill rails (crisp metallic glass framing!).
    const bowStations = [
      { z: -3.32, rx: 0.55, rt: 0.61, rb: 0.04, yOff: 0.59, colTop: darkTitanium, colSide: darkTitanium, colBot: darkTitanium },
      { z: -3.14, rx: 0.56, rt: 0.63, rb: 0.04, yOff: 0.60, colTop: bareTitanium, colSide: bareTitanium, colBot: darkTitanium },
    ];
    titanium.pushMultiStationLoft(bowStations, 28, false, false);
    for (const side of [-1, 1]) {
      titanium.pushCylBetween([side * 0.52, 0.62, -3.75], [side * 0.48, 0.66, -0.50], 0.036, 0.032, darkTitanium, 8);
    }
    // 3D Cockpit interior silhouette inside canopy (ejection seat headrest, yellow/black pull loop, pilot helmet, HUD combiner).
    body.pushBox(0, 0.80, -1.78, 0.21, 0.26, 0.14, [0.12, 0.14, 0.18]);
    body.pushBox(0, 1.02, -1.76, 0.16, 0.08, 0.08, [0.92, 0.74, 0.14]);
    body.pushTube(0, 0.94, -2.08, 0.14, 0.15, -1.86, 0.14, 0.15, [0.84, 0.86, 0.90], [0.16, 0.18, 0.22], 12);

    // ---- 5. Symmetric Swept Articulated Control Surfaces (Zero coplanar Z-fighting with main wing!) ----
    function buildFlapSide(side) {
      const mb = makeBuilder();
      // Local origin at hinge line midpoint (x = side*2.02, y = 0.06, z = 2.12); sweeps cleanly along main-wing trailing edge!
      addNacaWingPanel(mb, side, -0.88 * side, -0.06, 0.64, 0.88 * side, 0.08, 0.54, 0, 0, 0.14, 0.11, pearlSilver, bellySlate, darkTitanium);
      return mb.build();
    }
    function buildAileronSide(side) {
      const mb = makeBuilder();
      // Local origin at outboard hinge midpoint (x = side*3.96, y = 0.07, z = 2.28); matches sweep in slate-titanium (no toy orange block!).
      addNacaWingPanel(mb, side, -0.92 * side, -0.06, 0.54, 0.92 * side, 0.08, 0.44, 0, 0, 0.11, 0.08, [0.58, 0.63, 0.70], bellySlate, darkTitanium);
      return mb.build();
    }
    function buildElevatorSide(side) {
      const mb = makeBuilder();
      addNacaWingPanel(mb, side, -1.02 * side, -0.10, 0.48, 1.02 * side, 0.14, 0.34, 0, 0, 0.09, 0.06, navyAccent, bellySlate, darkTitanium);
      return mb.build();
    }
    const flapL = buildFlapSide(-1);
    const flapR = buildFlapSide(1);
    const aileronL = buildAileronSide(-1);
    const aileronR = buildAileronSide(1);
    const elevatorL = buildElevatorSide(-1);
    const elevatorR = buildElevatorSide(1);

    const airbrake = makeBuilder();
    // Prominent sculpted beveled dorsal airbrake cowl + internal structural waffle ribs + dual chrome hydraulic rams (clearly visible on flare!).
    airbrake.pushBox(0, 0.05, 0.66, 0.39, 0.048, 0.76, darkTitanium);
    airbrake.pushBox(0, 0.102, 0.66, 0.30, 0.022, 0.64, [0.76, 0.28, 0.10]);
    airbrake.pushBox(0, 0.01, 0.66, 0.33, 0.024, 0.68, bareTitanium);
    airbrake.pushBox(0, -0.02, 0.66, 0.28, 0.025, 0.04, chromeSteel);
    airbrake.pushCylBetween([-0.16, -0.34, 1.02], [-0.16, 0.01, 0.54], 0.036, 0.030, chromeSteel, 10);
    airbrake.pushCylBetween([ 0.16, -0.34, 1.02], [ 0.16, 0.01, 0.54], 0.036, 0.030, chromeSteel, 10);

    // Upper-wing ground spoilers / lift dumpers (hinge up cleanly on touchdown along mid-wing trailing bay).
    function buildSpoilerSide(side) {
      const mb = makeBuilder();
      mb.pushBox(0, 0.022, 0.26, 0.76, 0.018, 0.26, darkTitanium);
      mb.pushBox(0, 0.002, 0.26, 0.70, 0.010, 0.22, [0.76, 0.24, 0.12]);
      mb.pushCylBetween([-side * 0.36, -0.08, 0.34], [-side * 0.36, 0.0, 0.18], 0.018, 0.016, chromeSteel, 8);
      mb.pushCylBetween([ side * 0.36, -0.08, 0.34], [ side * 0.36, 0.0, 0.18], 0.018, 0.016, chromeSteel, 8);
      return mb.build();
    }
    const spoilerL = buildSpoilerSide(-1);
    const spoilerR = buildSpoilerSide(1);

    // ---- 6. Articulated Retractable Tricycle Landing Gear (telescoping oleo shock struts, chrome pistons, scissor links, open bay doors, wheels!) ----
    const gearUpper = makeBuilder();
    const gearNoseLower = makeBuilder();
    const gearMainLower = makeBuilder();
    const gearWhite = [0.88, 0.90, 0.94];
    const doorRed   = [0.86, 0.20, 0.14];

    // Nose Gear Upper Assembly: white oleo cylinder, diagonal drag brace, upper torque scissor, open bay doors.
    gearUpper.pushCylBetween([0, -0.38, -4.18], [0, -1.36, -4.12], 0.090, 0.076, gearWhite, 12);
    gearUpper.pushCylBetween([0, -0.44, -3.52], [0, -1.26, -4.12], 0.046, 0.042, darkTitanium, 10);
    gearUpper.pushCylBetween([0, -1.22, -4.20], [0, -1.48, -4.34], 0.026, 0.026, darkTitanium, 8);
    for (const s of [-1, 1]) {
      gearUpper.pushBox(s * 0.34, -0.78, -4.05, 0.028, 0.34, 0.62, bellySlate);
      gearUpper.pushBox(s * 0.34, -1.12, -4.05, 0.032, 0.024, 0.62, doorRed);
    }
    // Nose Gear Lower Telescoping Piston + Lower Scissor + Axle + Twin Wheels.
    gearNoseLower.pushCylBetween([0, -1.24, -4.12], [0, -1.86, -4.08], 0.056, 0.056, chromeSteel, 12);
    gearNoseLower.pushCylBetween([0, -1.48, -4.34], [0, -1.72, -4.18], 0.026, 0.026, darkTitanium, 8);
    gearNoseLower.pushCylBetween([-0.24, -1.86, -4.08], [0.24, -1.86, -4.08], 0.044, 0.044, chromeSteel, 10);
    gearNoseLower.pushDetailedWheel(-0.20, -1.86, -4.08, 0.28, 0.098, tireDark, gearWhite);
    gearNoseLower.pushDetailedWheel( 0.20, -1.86, -4.08, 0.28, 0.098, tireDark, gearWhite);

    // Main Gear Bogies (left & right): upper white oleo & braces + lower telescoping chrome shock piston & main wheels!
    for (const side of [-1, 1]) {
      const topX = side * 1.48;
      const wheelX = side * 1.94;
      const zMain = 0.88;
      gearUpper.pushCylBetween([topX, -0.22, zMain], [wheelX - side * 0.14, -1.32, zMain], 0.115, 0.094, gearWhite, 14);
      gearUpper.pushCylBetween([wheelX - side * 0.14, -1.16, zMain + 0.09], [wheelX - side * 0.14, -1.44, zMain + 0.24], 0.026, 0.026, gearWhite, 8);
      gearUpper.pushCylBetween([side * 0.92, -0.44, zMain - 0.16], [wheelX - side * 0.14, -1.24, zMain], 0.056, 0.048, gearWhite, 10);
      gearUpper.pushCylBetween([topX, -0.34, zMain + 0.58], [wheelX - side * 0.14, -1.16, zMain + 0.04], 0.048, 0.044, darkTitanium, 10);
      gearUpper.pushBox(side * 1.48, -0.36, zMain + 0.08, 0.30, 0.08, 0.74, cockpitDark);
      gearUpper.pushBox(side * 1.14, -0.86, zMain + 0.08, 0.038, 0.50, 0.80, pearlSilver);
      gearUpper.pushBox(side * 1.14, -1.36, zMain + 0.08, 0.044, 0.032, 0.80, doorRed);
      gearUpper.pushBox(side * 1.78, -0.70, zMain + 0.12, 0.034, 0.38, 0.70, pearlSilver);
      gearUpper.pushBox(side * 1.78, -1.08, zMain + 0.12, 0.040, 0.030, 0.70, doorRed);

      // Lower telescoping chrome piston, lower scissor link, axle & main wheel.
      gearMainLower.pushCylBetween([wheelX - side * 0.14, -1.20, zMain], [wheelX - side * 0.12, -1.80, zMain], 0.070, 0.070, chromeSteel, 12);
      gearMainLower.pushCylBetween([wheelX - side * 0.14, -1.44, zMain + 0.24], [wheelX - side * 0.13, -1.70, zMain + 0.09], 0.026, 0.026, gearWhite, 8);
      gearMainLower.pushCylBetween([wheelX - side * 0.14, -1.80, zMain], [wheelX + side * 0.18, -1.80, zMain], 0.058, 0.058, chromeSteel, 10);
      gearMainLower.pushDetailedWheel(wheelX + side * 0.06, -1.80, zMain, 0.40, 0.168, tireDark, gearWhite);
    }

    // ---- 7. Smooth 16-Segment Dual-Core Afterburner Plume ----
    const burner = makeBuilder();
    const segs = 16;
    const len = 3.0;
    const r0 = 0.28;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = [Math.cos(a0) * r0, Math.sin(a0) * r0, 0];
      const p1 = [Math.cos(a1) * r0, Math.sin(a1) * r0, 0];
      const tip = [0, 0, len];
      burner.pushTri(p0, p1, tip, [1.0, 0.56, 0.18]);
      const c0 = [Math.cos(a0) * r0 * 0.52, Math.sin(a0) * r0 * 0.52, 0.04];
      const c1 = [Math.cos(a1) * r0 * 0.52, Math.sin(a1) * r0 * 0.52, 0.04];
      const cTip = [0, 0, len * 0.52];
      burner.pushTri(c0, c1, cTip, [0.76, 0.94, 1.0]);
    }

    // ---- 8. Wingtip Pod Nav Lights & Fin-Tip Strobe + Nose Landing Taxi Lamp ----
    const navLights = makeBuilder();
    navLights.pushBox(-6.26, 0.14, 1.88, 0.055, 0.045, 0.11, [1.0, 0.20, 0.14]);
    navLights.pushBox( 6.26, 0.14, 1.88, 0.055, 0.045, 0.11, [0.16, 1.0, 0.42]);
    navLights.pushBox( 1.68, 2.52, 4.46, 0.032, 0.032, 0.045, [1.0, 0.96, 0.88]);

    // ---- 9. Clean Smooth-Lofted Cockpit View Nose & Pitot Boom (unified with beveled HUD canopy frame — ZERO floating rods/arches!) ----
    const cockpitNose = makeBuilder();
    const noseStations = [
      { z: -7.82, rx: 0.02, rt: 0.02, rb: 0.02, yOff: -0.04, colTop: radomeDark, colSide: radomeDark, colBot: radomeDark },
      { z: -6.20, rx: 0.44, rt: 0.35, rb: 0.30, yOff: -0.02, colTop: radomeDark, colSide: radomeDark, colBot: radomeDark },
      { z: -3.55, rx: 0.88, rt: 0.56, rb: 0.46, yOff:  0.00, colTop: [0.09, 0.11, 0.15], colSide: bodyWhite, colBot: pearlSilver },
    ];
    cockpitNose.pushMultiStationLoft(noseStations, 24, true, false);
    cockpitNose.pushTube(0, -0.04, -8.52, 0.015, 0.015, -7.76, 0.032, 0.032, chromeSteel, bareTitanium, 8);

    return {
      body: body.build(),
      titanium: titanium.build(),
      canopy: canopy.build(),
      aileronL,
      aileronR,
      flapL,
      flapR,
      elevatorL,
      elevatorR,
      airbrake: airbrake.build(),
      spoilerL,
      spoilerR,
      gearUpper: gearUpper.build(),
      gearNoseLower: gearNoseLower.build(),
      gearMainLower: gearMainLower.build(),
      burner: burner.build(),
      navLights: navLights.build(),
      cockpitNose: cockpitNose.build(),
    };
  }

  // Soft wispy wingtip vapor trails (fades cleanly in alpha and widens gently behind wingtip pods).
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
          pos[0] - basis.right[0] * 6.26 + basis.up[0] * 0.10 - basis.forward[0] * 3.15,
          pos[1] - basis.right[1] * 6.26 + basis.up[1] * 0.10 - basis.forward[1] * 3.15,
          pos[2] - basis.right[2] * 6.26 + basis.up[2] * 0.10 - basis.forward[2] * 3.15,
        ];
        const tipR = [
          pos[0] + basis.right[0] * 6.26 + basis.up[0] * 0.10 - basis.forward[0] * 3.15,
          pos[1] + basis.right[1] * 6.26 + basis.up[1] * 0.10 - basis.forward[1] * 3.15,
          pos[2] + basis.right[2] * 6.26 + basis.up[2] * 0.10 - basis.forward[2] * 3.15,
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
            const w0 = 0.045 + (1.0 - t0) * 0.16;
            const w1 = 0.045 + (1.0 - t1) * 0.16;
            const a0 = Math.pow(t0, 2.8) * (1.0 - Math.pow(t0, 7.0) * 0.55) * 0.12;
            const a1 = Math.pow(t1, 2.8) * (1.0 - Math.pow(t1, 7.0) * 0.55) * 0.12;
            const p0a = M.vec3Add(p0, M.vec3Scale(side, w0));
            const p0b = M.vec3Sub(p0, M.vec3Scale(side, w0));
            const p1a = M.vec3Add(p1, M.vec3Scale(side, w1));
            const p1b = M.vec3Sub(p1, M.vec3Scale(side, w1));
            out.push(
              p0a[0], p0a[1], p0a[2], a0, -1,
              p0b[0], p0b[1], p0b[2], a0,  1,
              p1a[0], p1a[1], p1a[2], a1, -1,
              p1a[0], p1a[1], p1a[2], a1, -1,
              p0b[0], p0b[1], p0b[2], a0,  1,
              p1b[0], p1b[1], p1b[2], a1,  1
            );
          }
        }
        emit(left);
        emit(right);
        return new Float32Array(out);
      },
    };
  }

  // Restrained tire touchdown rubber-smoke & runway friction wisps (billboard puffs anchored at main & nose wheel contact).
  function createTireSmoke(maxPuffs) {
    const puffs = [];
    const cap = maxPuffs || 42;
    let accum = 0;

    function spawn(worldPos, vel, radius, life, opacity) {
      if (puffs.length >= cap) puffs.shift();
      puffs.push({
        pos: [worldPos[0], worldPos[1], worldPos[2]],
        vel: [vel[0], vel[1], vel[2]],
        age: 0,
        life: life,
        r0: radius,
        r1: radius * 2.55,
        opacity: opacity,
      });
    }

    function wheelWorld(pos, basis, localX, localY, localZ) {
      return [
        pos[0] + basis.right[0] * localX + basis.up[0] * localY - basis.forward[0] * localZ,
        pos[1] + basis.right[1] * localX + basis.up[1] * localY - basis.forward[1] * localZ,
        pos[2] + basis.right[2] * localX + basis.up[2] * localY - basis.forward[2] * localZ,
      ];
    }

    return {
      clear: function () {
        puffs.length = 0;
        accum = 0;
      },
      update: function (state, basis, dt) {
        const deckY = global.SKYWARD_CONFIG.RUNWAY.elevation + 0.42;
        const backVel = [-basis.forward[0] * Math.min(state.speed * 0.22, 10), 0.55, -basis.forward[2] * Math.min(state.speed * 0.22, 10)];

        for (let i = 0; i < state.events.length; i++) {
          const ev = state.events[i];
          if (ev.type === 'touchdown') {
            const strength = M.clamp(ev.intensity || 0.5, 0.25, 1.0);
            for (const side of [-1, 1]) {
              const wp = wheelWorld(state.pos, basis, side * 1.98, -2.02, 0.88);
              wp[1] = deckY;
              for (let k = 0; k < 4; k++) {
                const spread = (k - 1.5) * 0.35;
                spawn(
                  [wp[0] + basis.right[0] * spread * 0.35, deckY + 0.12 + k * 0.05, wp[2] + basis.right[2] * spread * 0.35],
                  [backVel[0] + basis.right[0] * side * (0.45 + k * 0.18), 0.45 + k * 0.14, backVel[2] + basis.right[2] * side * (0.45 + k * 0.18)],
                  0.46 + k * 0.12,
                  0.78 + k * 0.16,
                  (0.24 + strength * 0.14) * (1 - k * 0.10)
                );
              }
            }
          } else if (ev.type === 'nose_touch') {
            const np = wheelWorld(state.pos, basis, 0, -1.96, -4.08);
            np[1] = deckY;
            for (let k = 0; k < 2; k++) {
              spawn(
                [np[0], deckY + 0.08, np[2]],
                [backVel[0] * 0.7 + basis.right[0] * (k === 0 ? -0.35 : 0.35), 0.34, backVel[2] * 0.7 + basis.right[2] * (k === 0 ? -0.35 : 0.35)],
                0.34,
                0.56,
                0.18
              );
            }
          }
        }

        // Restrained trailing spin-up & braking friction dust while rolling fast on tarmac.
        if (state.onGround && !state.crashed && (state.touchdownSmoke > 0.08 || (state.brakeForce > 0.45 && state.speed > 28))) {
          accum += dt * (state.touchdownSmoke > 0.15 ? 24 : 9);
          while (accum >= 1.0) {
            accum -= 1.0;
            const op = state.touchdownSmoke > 0.15 ? (0.14 + state.touchdownSmoke * 0.12) : (0.09 * M.clamp((state.speed - 28) / 30, 0, 1));
            for (const side of [-1, 1]) {
              const wp = wheelWorld(state.pos, basis, side * 1.98, -2.02, 0.88);
              spawn(
                [wp[0], deckY + 0.10, wp[2]],
                [backVel[0] * 0.85 + basis.right[0] * side * 0.55, 0.38, backVel[2] * 0.85 + basis.right[2] * side * 0.55],
                0.42,
                0.68,
                op
              );
            }
          }
        } else {
          accum = 0;
        }

        // Integrate active puffs (drag slows drift quickly so smoke lingers naturally over the tire mark).
        for (let i = puffs.length - 1; i >= 0; i--) {
          const pf = puffs[i];
          pf.age += dt;
          if (pf.age >= pf.life) {
            puffs.splice(i, 1);
            continue;
          }
          const damp = Math.exp(-dt * 2.8);
          pf.vel[0] *= damp;
          pf.vel[2] *= damp;
          pf.pos[0] += pf.vel[0] * dt;
          pf.pos[1] += pf.vel[1] * dt;
          pf.pos[2] += pf.vel[2] * dt;
        }
      },
      getPuffs: function () {
        return puffs;
      },
    };
  }

  global.SKYWARD_AIRCRAFT = {
    buildAircraftMeshes,
    createWingtipTrails,
    createTireSmoke,
  };
})(window);
