// Крошечная математическая библиотека движка: векторы и матрицы (column-major, как в WebGL).
// Все функции работают с обычными массивами [...], матрицы — Float32Array(16) или Array(16).

export const deg2rad = (d) => (d * Math.PI) / 180;
export const rad2deg = (r) => (r * 180) / Math.PI;
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Vec3 ----------
export function vecAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function vecScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
export function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function vecLength(a) { return Math.hypot(a[0], a[1], a[2]); }
export function vecNormalize(a) {
  const len = vecLength(a);
  if (len < 1e-8) return [0, 0, 0];
  return [a[0] / len, a[1] / len, a[2] / len];
}

// ---------- Mat4 (column-major: элемент [row + col*4]) ----------
export function matIdentity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

/** Возвращает a * b — матрица, которая сначала применяет b, затем a. */
export function matMultiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

export function matPerspective(fovYRad, aspect, near, far) {
  const f = 1 / Math.tan(fovYRad / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function matOrthographic(left, right, bottom, top, near, far) {
  const out = matIdentity();
  out[0] = 2 / (right - left);
  out[5] = 2 / (top - bottom);
  out[10] = -2 / (far - near);
  out[12] = -(right + left) / (right - left);
  out[13] = -(top + bottom) / (top - bottom);
  out[14] = -(far + near) / (far - near);
  return out;
}

/** Камера смотрит из `eye` в `center`, верх — `up`. */
export function matLookAt(eye, center, up) {
  const z = vecNormalize(vecSub(eye, center)); // назад
  const x = vecNormalize(vecCross(up, z)); // вправо
  const y = vecCross(z, x); // вверх
  const out = matIdentity();
  out[0] = x[0]; out[4] = x[1]; out[8] = x[2];
  out[1] = y[0]; out[5] = y[1]; out[9] = y[2];
  out[2] = z[0]; out[6] = z[1]; out[10] = z[2];
  out[12] = -vecDot(x, eye);
  out[13] = -vecDot(y, eye);
  out[14] = -vecDot(z, eye);
  return out;
}

export function matTranslation(x, y, z) {
  const out = matIdentity();
  out[12] = x; out[13] = y; out[14] = z;
  return out;
}

export function matRotationX(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = matIdentity();
  out[5] = c; out[6] = s; out[9] = -s; out[10] = c;
  return out;
}

export function matRotationY(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = matIdentity();
  out[0] = c; out[2] = -s; out[8] = s; out[10] = c;
  return out;
}

export function matRotationZ(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = matIdentity();
  out[0] = c; out[1] = s; out[4] = -s; out[5] = c;
  return out;
}

export function matScaling(sx, sy, sz) {
  const out = matIdentity();
  out[0] = sx; out[5] = sy; out[10] = sz;
  return out;
}

/**
 * Удобный конструктор модельной матрицы: T * Rx * Ry * Rz * S.
 * rotation — эйлеровы углы в радианах [rx, ry, rz], scale — [sx, sy, sz].
 */
export function matCompose(position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const t = matTranslation(position[0], position[1], position[2]);
  const r = matMultiply(
    matRotationX(rotation[0]),
    matMultiply(matRotationY(rotation[1]), matRotationZ(rotation[2])),
  );
  const s = matScaling(scale[0], scale[1], scale[2]);
  return matMultiply(t, matMultiply(r, s));
}

// ---------- Версии без аллокаций (Into) — для горячего цикла на слабых телефонах ----------
export function matMultiplyInto(out, a, b) {
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

export function matTranslationInto(out, x, y, z) {
  out.fill(0);
  out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
  out[12] = x; out[13] = y; out[14] = z;
  return out;
}

export function matRotationXInto(out, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  out.fill(0);
  out[0] = 1; out[5] = c; out[6] = s; out[9] = -s; out[10] = c; out[15] = 1;
  return out;
}

export function matRotationYInto(out, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  out.fill(0);
  out[0] = c; out[2] = -s; out[5] = 1; out[8] = s; out[10] = c; out[15] = 1;
  return out;
}

export function matRotationZInto(out, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  out.fill(0);
  out[0] = c; out[1] = s; out[4] = -s; out[5] = c; out[10] = 1; out[15] = 1;
  return out;
}

export function matScalingInto(out, sx, sy, sz) {
  out.fill(0);
  out[0] = sx; out[5] = sy; out[10] = sz; out[15] = 1;
  return out;
}

// ---------- Отсечение по фрустуму (не рисовать то, что не видно) ----------
/** Плоскости фрустума из матрицы view*proj (column-major). Точка внутри: a·x+b·y+c·z+d >= 0. */
export function extractFrustumPlanes(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r3 = row(3);
  const planes = [];
  for (let i = 0; i < 3; i++) {
    const r = row(i);
    for (const sign of [1, -1]) {
      const p = [r3[0] + sign * r[0], r3[1] + sign * r[1], r3[2] + sign * r[2], r3[3] + sign * r[3]];
      const len = Math.hypot(p[0], p[1], p[2]) || 1;
      planes.push([p[0] / len, p[1] / len, p[2] / len, p[3] / len]);
    }
  }
  return planes;
}

/** Видна ли сфера (center, radius) хотя бы частично? */
export function sphereVisible(planes, center, radius) {
  for (const [a, b, c, d] of planes) {
    if (a * center[0] + b * center[1] + c * center[2] + d < -radius) return false;
  }
  return true;
}

/** Трёхмерная (верхняя левая 3×3) часть матрицы как массив из 9 элементов, column-major. */
export function mat3FromMat4(m) {
  return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
}

/** Нормали должны идти через inverse-transpose верхней части модельной матрицы при непропорциональном масштабе. */
export function matNormalMatrix(m) {
  const a = mat3FromMat4(m); // column-major 3x3
  // Элементы как a[col*3+row]
  const a00 = a[0], a10 = a[1], a20 = a[2];
  const a01 = a[3], a11 = a[4], a21 = a[5];
  const a02 = a[6], a12 = a[7], a22 = a[8];
  const det = a00 * (a11 * a22 - a12 * a21) - a01 * (a10 * a22 - a12 * a20) + a02 * (a10 * a21 - a11 * a20);
  if (Math.abs(det) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const inv = 1 / det;
  // inverse (в той же раскладке), затем транспонируем => normal matrix = transpose(inverse)
  const invTransposed = [
    (a11 * a22 - a12 * a21) * inv, (a10 * a22 - a12 * a20) * -inv, (a10 * a21 - a11 * a20) * inv,
    (a01 * a22 - a02 * a21) * -inv, (a00 * a22 - a02 * a20) * inv, (a00 * a21 - a01 * a20) * -inv,
    (a01 * a12 - a02 * a11) * inv, (a00 * a12 - a02 * a10) * -inv, (a00 * a11 - a01 * a10) * inv,
  ];
  // invTransposed выше уже записан в построчном порядке транспонированной матрицы;
  // приводим к column-major для uniformMatrix3fv.
  return [
    invTransposed[0], invTransposed[3], invTransposed[6],
    invTransposed[1], invTransposed[4], invTransposed[7],
    invTransposed[2], invTransposed[5], invTransposed[8],
  ];
}

/** Кратчайшая разница углов to-from в диапазоне [-π, π] — для плавных поворотов. */
export function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Интерполяция углов кратчайшим путём (t от 0 до 1). */
export function angleLerp(from, to, t) {
  return from + shortestAngleDelta(from, to) * t;
}

export function transformPoint(m, v) {
  const x = v[0], y = v[1], z = v[2];
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  const invW = w !== 0 ? 1 / w : 1;
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) * invW,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) * invW,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) * invW,
  ];
}
