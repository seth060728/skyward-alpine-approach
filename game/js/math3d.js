// SKYWARD: Alpine Approach — Lightweight 3D vector, matrix, and aircraft basis math.
(function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function wrapAngle(a) {
    let r = a;
    while (r > Math.PI) r -= Math.PI * 2;
    while (r < -Math.PI) r += Math.PI * 2;
    return r;
  }

  function vec3Sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function vec3Add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function vec3Scale(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
  }

  function vec3Dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function vec3Cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }

  function vec3Len(a) {
    return Math.hypot(a[0], a[1], a[2]);
  }

  function vec3Norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  // Compute world-space right, up, forward unit vectors from aviation yaw (0 = -Z, +CW toward +X),
  // pitch (+nose up), and roll (+right wing down).
  function basisFromEuler(yaw, pitch, roll) {
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const sp = Math.sin(pitch);
    const cp = Math.cos(pitch);
    const sr = Math.sin(roll);
    const cr = Math.cos(roll);

    const forward = [sy * cp, sp, -cy * cp];
    const right0 = [cy, 0, sy];
    const up0 = [-sy * sp, cp, cy * sp];

    const right = [
      right0[0] * cr - up0[0] * sr,
      right0[1] * cr - up0[1] * sr,
      right0[2] * cr - up0[2] * sr,
    ];
    const up = [
      right0[0] * sr + up0[0] * cr,
      right0[1] * sr + up0[1] * cr,
      right0[2] * sr + up0[2] * cr,
    ];
    return { right, up, forward };
  }

  function mat4Identity() {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4];
      const b1 = b[c * 4 + 1];
      const b2 = b[c * 4 + 2];
      const b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);
    const m = new Float32Array(16);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) * nf;
    m[11] = -1;
    m[14] = 2 * far * near * nf;
    return m;
  }

  function mat4LookAt(eye, target, upHint) {
    const f = vec3Norm(vec3Sub(target, eye));
    const s = vec3Norm(vec3Cross(f, upHint));
    const u = vec3Cross(s, f);
    const m = new Float32Array(16);
    m[0] = s[0];  m[4] = s[1];  m[8]  = s[2];  m[12] = -vec3Dot(s, eye);
    m[1] = u[0];  m[5] = u[1];  m[9]  = u[2];  m[13] = -vec3Dot(u, eye);
    m[2] = -f[0]; m[6] = -f[1]; m[10] = -f[2]; m[14] = vec3Dot(f, eye);
    m[15] = 1;
    return m;
  }

  // Model matrix from world position + right/up/forward basis (local -Z = forward).
  function mat4FromBasis(pos, right, up, forward, scale) {
    const sx = scale ? scale[0] : 1;
    const sy = scale ? scale[1] : 1;
    const sz = scale ? scale[2] : 1;
    const m = new Float32Array(16);
    m[0] = right[0] * sx;    m[1] = right[1] * sx;    m[2] = right[2] * sx;
    m[4] = up[0] * sy;       m[5] = up[1] * sy;       m[6] = up[2] * sy;
    m[8] = -forward[0] * sz; m[9] = -forward[1] * sz; m[10] = -forward[2] * sz;
    m[12] = pos[0];          m[13] = pos[1];          m[14] = pos[2];
    m[15] = 1;
    return m;
  }

  function mat4FromRotationX(rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const m = mat4Identity();
    m[5] = c;  m[6] = s;
    m[9] = -s; m[10] = c;
    return m;
  }

  function mat4FromRotationY(rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const m = mat4Identity();
    m[0] = c; m[2] = -s;
    m[8] = s; m[10] = c;
    return m;
  }

  function mat4Translate(x, y, z) {
    const m = mat4Identity();
    m[12] = x; m[13] = y; m[14] = z;
    return m;
  }

  // Project a 3D world position into screen pixel coords (returns {x, y, visible, ndcZ}).
  function projectToScreen(vpMat, worldPos, width, height) {
    const x = worldPos[0];
    const y = worldPos[1];
    const z = worldPos[2];
    const cx = vpMat[0] * x + vpMat[4] * y + vpMat[8]  * z + vpMat[12];
    const cy = vpMat[1] * x + vpMat[5] * y + vpMat[9]  * z + vpMat[13];
    const cz = vpMat[2] * x + vpMat[6] * y + vpMat[10] * z + vpMat[14];
    const cw = vpMat[3] * x + vpMat[7] * y + vpMat[11] * z + vpMat[15];
    if (cw <= 0.1) {
      return { x: width * 0.5, y: height * 0.5, visible: false, behind: true, ndcZ: 2 };
    }
    const nx = cx / cw;
    const ny = cy / cw;
    const nz = cz / cw;
    return {
      x: (nx * 0.5 + 0.5) * width,
      y: (0.5 - ny * 0.5) * height,
      visible: nx >= -1.15 && nx <= 1.15 && ny >= -1.15 && ny <= 1.15 && nz >= -1 && nz <= 1,
      behind: false,
      ndcX: nx,
      ndcY: ny,
      ndcZ: nz,
    };
  }

  global.SKYWARD_MATH = {
    clamp,
    lerp,
    smoothstep,
    wrapAngle,
    vec3Sub,
    vec3Add,
    vec3Scale,
    vec3Dot,
    vec3Cross,
    vec3Len,
    vec3Norm,
    basisFromEuler,
    mat4Identity,
    mat4Multiply,
    mat4Perspective,
    mat4LookAt,
    mat4FromBasis,
    mat4FromRotationX,
    mat4FromRotationY,
    mat4Translate,
    projectToScreen,
  };
})(window);
