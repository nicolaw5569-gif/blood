"use strict";
/* BLOOD 3D Engine — автосборка из src/*.js (android/bundle.mjs). Не редактировать вручную. */

/* ===== src/math.js ===== */
// Крошечная математическая библиотека движка: векторы и матрицы (column-major, как в WebGL).
// Все функции работают с обычными массивами [...], матрицы — Float32Array(16) или Array(16).

const deg2rad = (d) => (d * Math.PI) / 180;
const rad2deg = (r) => (r * 180) / Math.PI;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Vec3 ----------
function vecAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vecScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function vecLength(a) { return Math.hypot(a[0], a[1], a[2]); }
function vecNormalize(a) {
  const len = vecLength(a);
  if (len < 1e-8) return [0, 0, 0];
  return [a[0] / len, a[1] / len, a[2] / len];
}

// ---------- Mat4 (column-major: элемент [row + col*4]) ----------
function matIdentity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

/** Возвращает a * b — матрица, которая сначала применяет b, затем a. */
function matMultiply(a, b) {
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

function matPerspective(fovYRad, aspect, near, far) {
  const f = 1 / Math.tan(fovYRad / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function matOrthographic(left, right, bottom, top, near, far) {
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
function matLookAt(eye, center, up) {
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

function matTranslation(x, y, z) {
  const out = matIdentity();
  out[12] = x; out[13] = y; out[14] = z;
  return out;
}

function matRotationX(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = matIdentity();
  out[5] = c; out[6] = s; out[9] = -s; out[10] = c;
  return out;
}

function matRotationY(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = matIdentity();
  out[0] = c; out[2] = -s; out[8] = s; out[10] = c;
  return out;
}

function matRotationZ(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = matIdentity();
  out[0] = c; out[1] = s; out[4] = -s; out[5] = c;
  return out;
}

function matScaling(sx, sy, sz) {
  const out = matIdentity();
  out[0] = sx; out[5] = sy; out[10] = sz;
  return out;
}

/**
 * Удобный конструктор модельной матрицы: T * Rx * Ry * Rz * S.
 * rotation — эйлеровы углы в радианах [rx, ry, rz], scale — [sx, sy, sz].
 */
function matCompose(position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const t = matTranslation(position[0], position[1], position[2]);
  const r = matMultiply(
    matRotationX(rotation[0]),
    matMultiply(matRotationY(rotation[1]), matRotationZ(rotation[2])),
  );
  const s = matScaling(scale[0], scale[1], scale[2]);
  return matMultiply(t, matMultiply(r, s));
}

// ---------- Версии без аллокаций (Into) — для горячего цикла на слабых телефонах ----------
function matMultiplyInto(out, a, b) {
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function matTranslationInto(out, x, y, z) {
  out.fill(0);
  out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
  out[12] = x; out[13] = y; out[14] = z;
  return out;
}

function matRotationXInto(out, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  out.fill(0);
  out[0] = 1; out[5] = c; out[6] = s; out[9] = -s; out[10] = c; out[15] = 1;
  return out;
}

function matRotationYInto(out, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  out.fill(0);
  out[0] = c; out[2] = -s; out[5] = 1; out[8] = s; out[10] = c; out[15] = 1;
  return out;
}

function matRotationZInto(out, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  out.fill(0);
  out[0] = c; out[1] = s; out[4] = -s; out[5] = c; out[10] = 1; out[15] = 1;
  return out;
}

function matScalingInto(out, sx, sy, sz) {
  out.fill(0);
  out[0] = sx; out[5] = sy; out[10] = sz; out[15] = 1;
  return out;
}

// ---------- Отсечение по фрустуму (не рисовать то, что не видно) ----------
/** Плоскости фрустума из матрицы view*proj (column-major). Точка внутри: a·x+b·y+c·z+d >= 0. */
function extractFrustumPlanes(m) {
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
function sphereVisible(planes, center, radius) {
  for (const [a, b, c, d] of planes) {
    if (a * center[0] + b * center[1] + c * center[2] + d < -radius) return false;
  }
  return true;
}

/** Трёхмерная (верхняя левая 3×3) часть матрицы как массив из 9 элементов, column-major. */
function mat3FromMat4(m) {
  return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
}

/** Нормали должны идти через inverse-transpose верхней части модельной матрицы при непропорциональном масштабе. */
function matNormalMatrix(m) {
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
function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Интерполяция углов кратчайшим путём (t от 0 до 1). */
function angleLerp(from, to, t) {
  return from + shortestAngleDelta(from, to) * t;
}

function transformPoint(m, v) {
  const x = v[0], y = v[1], z = v[2];
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  const invW = w !== 0 ? 1 / w : 1;
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) * invW,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) * invW,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) * invW,
  ];
}


/* ===== src/meshes.js ===== */
// Генераторы примитивов. Каждый меш: { positions, normals, uvs, indices }
// (раздельные массивы; рендерер сам сплетает их в interleaved-буфер).


class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.indices = [];
  }

  vertex(pos, normal, uv) {
    this.positions.push(pos[0], pos[1], pos[2]);
    this.normals.push(normal[0], normal[1], normal[2]);
    this.uvs.push(uv[0], uv[1]);
    return this.positions.length / 3 - 1;
  }

  /** Четырёхугольник a-b-c-d (против часовой стрелки снаружи) с плоской нормалью. */
  quad(a, b, c, d, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const n = vecNormalize(vecCross(vecSub(b, a), vecSub(d, a)));
    const base = this.vertex(a, n, uvs[0]);
    this.vertex(b, n, uvs[1]);
    this.vertex(c, n, uvs[2]);
    this.vertex(d, n, uvs[3]);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Треугольник с плоской нормалью. */
  triangle(a, b, c, uvs = [[0.5, 1], [0, 0], [1, 0]]) {
    const n = vecNormalize(vecCross(vecSub(b, a), vecSub(c, a)));
    const base = this.vertex(a, n, uvs[0]);
    this.vertex(b, n, uvs[1]);
    this.vertex(c, n, uvs[2]);
    this.indices.push(base, base + 1, base + 2);
  }

  build() {
    return {
      positions: this.positions,
      normals: this.normals,
      uvs: this.uvs,
      indices: this.indices,
      triangleCount: this.indices.length / 3,
    };
  }
}

/** Куб размера `size` с центром в начале координат. */
function createCube(size = 1) {
  const s = size / 2;
  const b = new MeshBuilder();
  // +Z, -Z, +X, -X, +Y, -Y — winding против часовой стрелки снаружи
  b.quad([-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s]);
  b.quad([s, -s, -s], [-s, -s, -s], [-s, s, -s], [s, s, -s]);
  b.quad([s, -s, s], [s, -s, -s], [s, s, -s], [s, s, s]);
  b.quad([-s, -s, -s], [-s, -s, s], [-s, s, s], [-s, s, -s]);
  b.quad([-s, s, s], [s, s, s], [s, s, -s], [-s, s, -s]);
  b.quad([-s, -s, -s], [s, -s, -s], [s, -s, s], [-s, -s, s]);
  return b.build();
}

/** Плоскость XZ (нормаль +Y) шириной/глубиной `w`×`d`; uv повторяется `repeat` раз. */
function createPlane(w = 1, d = 1, repeat = 1) {
  const b = new MeshBuilder();
  const r = repeat;
  b.quad(
    [-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2], [-w / 2, 0, -d / 2],
    [[0, 0], [r, 0], [r, r], [0, r]],
  );
  return b.build();
}

function createSphere(radius = 1, widthSeg = 32, heightSeg = 24) {
  const b = new MeshBuilder();
  for (let iy = 0; iy <= heightSeg; iy++) {
    const v = iy / heightSeg;
    const phi = v * Math.PI; // от верхнего полюса
    for (let ix = 0; ix <= widthSeg; ix++) {
      const u = ix / widthSeg;
      const theta = u * Math.PI * 2;
      const x = -Math.cos(theta) * Math.sin(phi);
      const y = Math.cos(phi);
      const z = Math.sin(theta) * Math.sin(phi);
      const pos = [x * radius, y * radius, z * radius];
      b.vertex(pos, vecNormalize(pos), [u, 1 - v]);
    }
  }
  for (let iy = 0; iy < heightSeg; iy++) {
    for (let ix = 0; ix < widthSeg; ix++) {
      const a = iy * (widthSeg + 1) + ix;
      const c = a + widthSeg + 1;
      b.indices.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  return b.build();
}

/** Цилиндр вдоль Y; при topRadius=0 получается конус. */
function createCylinder(topRadius = 1, bottomRadius = 1, height = 2, radialSeg = 32) {
  const b = new MeshBuilder();
  const ht = height / 2;
  // Боковая поверхность (гладкие нормали)
  for (let i = 0; i <= radialSeg; i++) {
    const t = (i / radialSeg) * Math.PI * 2;
    const cos = Math.cos(t), sin = Math.sin(t);
    const slope = (bottomRadius - topRadius) / height;
    const n = vecNormalize([cos, slope, sin]);
    b.vertex([cos * topRadius, ht, sin * topRadius], n, [i / radialSeg, 1]);
    b.vertex([cos * bottomRadius, -ht, sin * bottomRadius], n, [i / radialSeg, 0]);
  }
  for (let i = 0; i < radialSeg; i++) {
    const a = i * 2;
    b.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  // Верхняя крышка
  if (topRadius > 0) {
    const base = b.vertex([0, ht, 0], [0, 1, 0], [0.5, 0.5]);
    const ringStart = b.positions.length / 3;
    for (let i = 0; i <= radialSeg; i++) {
      const t = (i / radialSeg) * Math.PI * 2;
      b.vertex([Math.cos(t) * topRadius, ht, Math.sin(t) * topRadius], [0, 1, 0],
        [0.5 + Math.cos(t) * 0.5, 0.5 + Math.sin(t) * 0.5]);
    }
    for (let i = 0; i < radialSeg; i++) b.indices.push(base, ringStart + i, ringStart + i + 1);
  }
  // Нижняя крышка
  if (bottomRadius > 0) {
    const base = b.vertex([0, -ht, 0], [0, -1, 0], [0.5, 0.5]);
    const ringStart = b.positions.length / 3;
    for (let i = 0; i <= radialSeg; i++) {
      const t = (i / radialSeg) * Math.PI * 2;
      b.vertex([Math.cos(t) * bottomRadius, -ht, Math.sin(t) * bottomRadius], [0, -1, 0],
        [0.5 + Math.cos(t) * 0.5, 0.5 + Math.sin(t) * 0.5]);
    }
    for (let i = 0; i < radialSeg; i++) b.indices.push(base, ringStart + i + 1, ringStart + i);
  }
  return b.build();
}

function createCone(radius = 1, height = 2, radialSeg = 32) {
  return createCylinder(0, radius, height, radialSeg);
}

function createTorus(majorRadius = 1, minorRadius = 0.35, radialSeg = 48, tubularSeg = 24) {
  const b = new MeshBuilder();
  for (let j = 0; j <= tubularSeg; j++) {
    const v = (j / tubularSeg) * Math.PI * 2; // вокруг трубки
    const ringR = majorRadius + Math.cos(v) * minorRadius;
    const y = Math.sin(v) * minorRadius;
    for (let i = 0; i <= radialSeg; i++) {
      const u = (i / radialSeg) * Math.PI * 2; // вокруг главного кольца
      const cosU = Math.cos(u), sinU = Math.sin(u);
      const x = cosU * ringR;
      const z = sinU * ringR;
      const pos = [x, y, z];
      const center = [cosU * majorRadius, 0, sinU * majorRadius];
      const n = vecNormalize(vecSub(pos, center));
      b.vertex(pos, n, [u / (Math.PI * 2), v / (Math.PI * 2)]);
    }
  }
  for (let j = 0; j < tubularSeg; j++) {
    for (let i = 0; i < radialSeg; i++) {
      const a = j * (radialSeg + 1) + i;
      const c = a + radialSeg + 1;
      b.indices.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  return b.build();
}

/** Квадратная пирамида: основание `base`×`base`, высота `height`, центр основания в y=-h/2. */
function createPyramid(base = 1, height = 1) {
  const b = new MeshBuilder();
  const s = base / 2, h = height / 2;
  const apex = [0, h, 0];
  const c0 = [-s, -h, s], c1 = [s, -h, s], c2 = [s, -h, -s], c3 = [-s, -h, -s];
  b.triangle(c0, c1, apex);
  b.triangle(c1, c2, apex);
  b.triangle(c2, c3, apex);
  b.triangle(c3, c0, apex);
  b.quad(c0, c3, c2, c1); // основание (нормаль вниз)
  return b.build();
}

/** Точки окружности в плоскости XZ — для линий-орбит и вспомогательной сетки. */
function circlePoints(radius, segments = 96, y = 0) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    pts.push([Math.cos(t) * radius, y, Math.sin(t) * radius]);
  }
  return pts;
}

/** Сегменты сетки пола: пары точек [-size..size] с шагом `step` в плоскостях X и Z. */
function gridLineSegments(size = 20, step = 2) {
  const lines = [];
  for (let v = -size; v <= size; v += step) {
    lines.push([-size, 0, v], [size, 0, v]);
    lines.push([v, 0, -size], [v, 0, size]);
  }
  return lines;
}


/* ===== src/renderer.js ===== */
// WebGL-рендерер движка: шейдеры, буферы мешей, текстуры, освещение (forward, без теней).


const VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUV;
uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMatrix;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUV;
void main() {
  vec4 worldPos = uModel * vec4(aPosition, 1.0);
  vWorldPos = worldPos.xyz;
  vNormal = uNormalMatrix * aNormal;
  vUV = aUV;
  gl_Position = uViewProj * worldPos;
}`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUV;

uniform vec3 uColor;
uniform vec3 uEmissive;
uniform sampler2D uTexture;
uniform float uUseTexture;
uniform float uShininess;
uniform float uSpecular;
uniform vec3 uCameraPos;

uniform vec3 uDirLightDir;
uniform vec3 uDirLightColor;
uniform vec3 uPointLightPos[2];
uniform vec3 uPointLightColor[2];

uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 tex = uUseTexture > 0.5 ? texture2D(uTexture, vUV).rgb : vec3(1.0);
  vec3 base = uColor * tex;

  // Рассеянный свет
  vec3 light = vec3(0.22);

  // Направленный источник: diffuse + блик
  vec3 L = normalize(-uDirLightDir);
  float diff = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), uShininess) * uSpecular;
  light += uDirLightColor * diff;
  vec3 specularAccum = uDirLightColor * spec;

  // Точечные источники (2 шт.): diffuse + блик с затуханием по расстоянию
  for (int i = 0; i < 2; i++) {
    vec3 toLight = uPointLightPos[i] - vWorldPos;
    float dist = length(toLight);
    vec3 Lp = toLight / max(dist, 0.001);
    float att = 1.0 / (1.0 + 0.12 * dist + 0.045 * dist * dist);
    float d = max(dot(N, Lp), 0.0);
    vec3 Hp = normalize(Lp + V);
    float s = pow(max(dot(N, Hp), 0.0), uShininess) * uSpecular;
    light += uPointLightColor[i] * d * att;
    specularAccum += uPointLightColor[i] * s * att;
  }

  vec3 color = base * light + specularAccum * tex + base * uEmissive;

  // Линейный туман по расстоянию до камеры
  float fogFactor = smoothstep(uFogNear, uFogFar, length(uCameraPos - vWorldPos));
  color = mix(color, uFogColor, fogFactor);

  gl_FragColor = vec4(color, 1.0);
}`;

const LINE_VERTEX_SHADER = `
attribute vec3 aPosition;
uniform mat4 uModel;
uniform mat4 uViewProj;
void main() {
  gl_Position = uViewProj * uModel * vec4(aPosition, 1.0);
}`;

const LINE_FRAGMENT_SHADER = `
precision mediump float;
uniform vec3 uColor;
void main() { gl_FragColor = vec4(uColor, 1.0); }`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Ошибка компиляции шейдера: ${log}`);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Ошибка линковки шейдера: ${gl.getProgramInfoLog(program)}`);
  }
  return program;
}

/** Материал по умолчанию; поля: color, emissive, texture, useTexture, shininess, specular. */
const defaultMaterial = {
  color: [1, 1, 1],
  emissive: [0, 0, 0],
  texture: null,
  useTexture: false,
  shininess: 32,
  specular: 0.35,
};

class Renderer {
  constructor(canvas) {
    // Сенсорное устройство (телефон) — без MSAA и с низким энергопотреблением:
    // на Mali-G57 MP1 сглаживание и full-HD буфер съедают большую часть кадра
    const coarse = typeof window !== 'undefined' && window.matchMedia
      && window.matchMedia('(pointer: coarse)').matches;
    const gl = canvas.getContext('webgl', {
      antialias: !coarse, alpha: false, powerPreference: coarse ? 'low-power' : 'default',
    }) || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL не поддерживается в этом браузере.');
    this.gl = gl;
    this.canvas = canvas;

    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.05, 0.07, 0.13, 1);

    this.litProgram = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    this.lineProgram = createProgram(gl, LINE_VERTEX_SHADER, LINE_FRAGMENT_SHADER);
    this.litLoc = this.#locations(this.litProgram, ['aPosition', 'aNormal', 'aUV'],
      ['uModel', 'uViewProj', 'uNormalMatrix', 'uColor', 'uEmissive', 'uTexture', 'uUseTexture',
       'uShininess', 'uSpecular', 'uCameraPos', 'uDirLightDir', 'uDirLightColor',
       'uPointLightPos[0]', 'uPointLightColor[0]', 'uFogColor', 'uFogNear', 'uFogFar']);
    this.lineLoc = this.#locations(this.lineProgram, ['aPosition'], ['uModel', 'uViewProj', 'uColor']);
  }

  #locations(program, attribs, uniforms) {
    const gl = this.gl;
    const loc = { attrib: {}, uniform: {} };
    for (const name of attribs) loc.attrib[name] = gl.getAttribLocation(program, name);
    for (const name of uniforms) loc.uniform[name] = gl.getUniformLocation(program, name);
    return loc;
  }

  setSize(width, height) {
    this.canvas.width = Math.max(1, Math.round(width));
    this.canvas.height = Math.max(1, Math.round(height));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  clear([r, g, b]) {
    const gl = this.gl;
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /**
   * Загружает меш {positions, normals, uvs, indices} в GPU-буферы.
   * Помимо треугольников строит рёбра для каркасного (wireframe) режима.
   */
  createMesh(mesh) {
    const gl = this.gl;
    const { positions, normals, uvs, indices } = mesh;
    const vertexCount = positions.length / 3;
    const interleaved = new Float32Array(vertexCount * 8);
    for (let i = 0; i < vertexCount; i++) {
      interleaved[i * 8 + 0] = positions[i * 3];
      interleaved[i * 8 + 1] = positions[i * 3 + 1];
      interleaved[i * 8 + 2] = positions[i * 3 + 2];
      interleaved[i * 8 + 3] = normals[i * 3];
      interleaved[i * 8 + 4] = normals[i * 3 + 1];
      interleaved[i * 8 + 5] = normals[i * 3 + 2];
      interleaved[i * 8 + 6] = uvs[i * 2];
      interleaved[i * 8 + 7] = uvs[i * 2 + 1];
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    // Рёбра треугольников без дублей — для wireframe
    const edges = new Set();
    const edgeVerts = [];
    for (let i = 0; i < indices.length; i += 3) {
      const tri = [indices[i], indices[i + 1], indices[i + 2]];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (!edges.has(key)) { edges.add(key); edgeVerts.push(a, b); }
      }
    }
    const wireIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(edgeVerts), gl.STATIC_DRAW);

    let boundRadius = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const len = Math.hypot(positions[i], positions[i + 1], positions[i + 2]);
      if (len > boundRadius) boundRadius = len;
    }
    return { vbo, ibo, wireIbo, indexCount: indices.length, wireIndexCount: edgeVerts.length, triangleCount: indices.length / 3, boundRadius };
  }

  /** Линии из массива точек [[x,y,z], ...]; mode: 'loop' | 'lines' | 'strip'. */
  createLineMesh(points, mode = 'lines') {
    const gl = this.gl;
    const flat = new Float32Array(points.flat());
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, flat, gl.STATIC_DRAW);
    return { vbo, count: points.length, mode };
  }

  createTextureFromCanvas(canvas) {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  /** Генерируемые текстуры — никаких внешних картинок не нужно. */
  checkerTexture(cells = 8, colorA = '#2b3446', colorB = '#46536e', size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cell = size / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? colorA : colorB;
        ctx.fillRect(x * cell, y * cell, cell + 1, cell + 1);
      }
    }
    return this.createTextureFromCanvas(canvas);
  }

  stripedTexture(colorA = '#3a4763', colorB = '#232c41', size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = colorA; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = colorB;
    for (let x = 0; x < size; x += 32) ctx.fillRect(x, 0, 14, size);
    return this.createTextureFromCanvas(canvas);
  }

  /** Общие uniform-ы кадра (камера, свет, туман) — ставятся один раз, а не на каждый объект. */
  beginFrame(cameraPos, lights, fog = {}) {
    const gl = this.gl;
    const uni = this.litLoc.uniform;
    gl.useProgram(this.litProgram);
    gl.uniform3fv(uni.uCameraPos, cameraPos);
    gl.uniform3fv(uni.uDirLightDir, lights.dirDir);
    gl.uniform3fv(uni.uDirLightColor, lights.dirColor);
    const pointPos = [[0, -100, 0], [0, -100, 0]];
    const pointColor = [[0, 0, 0], [0, 0, 0]];
    (lights.points || []).slice(0, 2).forEach((p, i) => { pointPos[i] = p.pos; pointColor[i] = p.color; });
    gl.uniform3fv(uni['uPointLightPos[0]'], pointPos.flat());
    gl.uniform3fv(uni['uPointLightColor[0]'], pointColor.flat());
    gl.uniform3fv(uni.uFogColor, fog.color || [0.05, 0.07, 0.13]);
    gl.uniform1f(uni.uFogNear, fog.near !== undefined ? fog.near : 25);
    gl.uniform1f(uni.uFogFar, fog.far !== undefined ? fog.far : 90);
  }

  /**
   * Рисует меш освещённым материалом.
   * lights: { dirDir, dirColor, points: [{pos, color}, ...] } (не больше 2 точечных —
   * именно столько зашито в шейдер).
   */
  drawMesh(handle, model, material, viewProj, cameraPos, lights, options = {}) {
    const gl = this.gl;
    const m = {
      color: material.color || [1, 1, 1],
      emissive: material.emissive || [0, 0, 0],
      texture: material.texture || null,
      useTexture: !!material.useTexture,
      shininess: material.shininess !== undefined ? material.shininess : 32,
      specular: material.specular !== undefined ? material.specular : 0.35,
    };
    const attic = this.litLoc.attrib, uni = this.litLoc.uniform;

    gl.useProgram(this.litProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, handle.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, handle.ibo);

    const stride = 8 * Float32Array.BYTES_PER_ELEMENT;
    gl.enableVertexAttribArray(attic.aPosition);
    gl.vertexAttribPointer(attic.aPosition, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(attic.aNormal);
    gl.vertexAttribPointer(attic.aNormal, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(attic.aUV);
    gl.vertexAttribPointer(attic.aUV, 2, gl.FLOAT, false, stride, 6 * 4);

    gl.uniformMatrix4fv(uni.uModel, false, model);
    gl.uniformMatrix4fv(uni.uViewProj, false, viewProj);
    gl.uniformMatrix3fv(uni.uNormalMatrix, false, matNormalMatrix(model));
    gl.uniform3fv(uni.uColor, m.color);
    gl.uniform3fv(uni.uEmissive, m.emissive);
    gl.uniform1f(uni.uShininess, m.shininess);
    gl.uniform1f(uni.uSpecular, m.specular);

    gl.uniform1i(uni.uTexture, 0);
    const useTexture = options.useTextures !== false && m.useTexture && m.texture;
    gl.uniform1f(uni.uUseTexture, useTexture ? 1 : 0);
    if (useTexture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, m.texture);
    }


    gl.drawElements(gl.TRIANGLES, handle.indexCount, gl.UNSIGNED_SHORT, 0);

    if (options.wireframe) {
      this.#drawWireframe(handle, model, viewProj, options.wireColor || [1, 1, 1]);
    }
    return handle.triangleCount;
  }

  #drawWireframe(handle, model, viewProj, color) {
    const gl = this.gl;
    const attic = this.litLoc.attrib, uni = this.litLoc.uniform;
    gl.bindBuffer(gl.ARRAY_BUFFER, handle.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, handle.wireIbo);
    gl.enableVertexAttribArray(attic.aPosition);
    gl.vertexAttribPointer(attic.aPosition, 3, gl.FLOAT, false, 8 * 4, 0);
    gl.disableVertexAttribArray(attic.aNormal);
    gl.disableVertexAttribArray(attic.aUV);
    gl.useProgram(this.lineProgram);
    const lAttic = this.lineLoc.attrib, lUni = this.lineLoc.uniform;
    gl.enableVertexAttribArray(lAttic.aPosition);
    gl.vertexAttribPointer(lAttic.aPosition, 3, gl.FLOAT, false, 8 * 4, 0);
    gl.uniformMatrix4fv(lUni.uModel, false, model);
    gl.uniformMatrix4fv(lUni.uViewProj, false, viewProj);
    gl.uniform3fv(lUni.uColor, color);
    gl.drawElements(gl.LINES, handle.wireIndexCount, gl.UNSIGNED_SHORT, 0);
    gl.disableVertexAttribArray(lAttic.aPosition);
  }

  /** Рисует линии (орбиты, сетку) плоским цветом. */
  drawLines(handle, model, viewProj, color) {
    const gl = this.gl;
    const attic = this.lineLoc.attrib, uni = this.lineLoc.uniform;
    gl.useProgram(this.lineProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, handle.vbo);
    gl.enableVertexAttribArray(attic.aPosition);
    gl.vertexAttribPointer(attic.aPosition, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(uni.uModel, false, model);
    gl.uniformMatrix4fv(uni.uViewProj, false, viewProj);
    gl.uniform3fv(uni.uColor, color);
    const mode = handle.mode === 'loop' ? gl.LINE_LOOP : handle.mode === 'strip' ? gl.LINE_STRIP : gl.LINES;
    gl.drawArrays(mode, 0, handle.count);
    gl.disableVertexAttribArray(attic.aPosition);
  }
}


/* ===== src/engine.js ===== */
// Ядро движка: камера, ввод, игровой цикл и список объектов сцены.



class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);

    this.camera = {
      target: [0, 1, 0],
      yaw: 0.85,        // радианы, вокруг Y
      pitch: 0.42,      // радианы над горизонтом
      distance: 13,
      fov: 60,          // градусы
      near: 0.1,
      far: 500,
      clamp: null,        // [[minX,minY,minZ],[maxX,maxY,maxZ]] — ограничение позиции камеры (комнаты)
      keyboardMove: true, // WASD двигает цель камеры (отключается в виде от третьего лица)
    };

    this.objects = [];      // { mesh, material, position, rotation, scale, visible, update }
    this.lineObjects = [];  // { mesh, model, color, visible }
    this.lights = {
      dirDir: [-0.45, -1, -0.35],
      dirColor: [0.95, 0.97, 1.0],
      points: [{ pos: [0, 6, 0], color: [1, 0.85, 0.6] }],
    };
    this.background = [0.05, 0.07, 0.13];
    this.fog = { near: 30, far: 110 };

    this.options = { wireframe: false, useTextures: true, showLines: true, autoRotate: true };
    this.speed = 1;
    this.paused = false;
    this.time = 0;
    this.onStats = null;   // колбэк (fps, triangles, objects)
    this.onAction = null;  // колбэк(action) для клавиш 1/2/3 и пробела

    // Адаптивное разрешение: на слабых телефонах (Tecno Spark Go 2 и подобных)
    // рендер в полный DPR душит Mali-G57 MP1 — масштаб подбирается по FPS автоматически
    this.isCoarsePointer = typeof window !== 'undefined' && window.matchMedia
      && window.matchMedia('(pointer: coarse)').matches;
    this.qualityMode = 'auto'; // auto | low | high
    this.renderScale = this.isCoarsePointer ? 0.75 : 1;
    this._qMin = 0.45;
    this._qMax = this.isCoarsePointer ? 0.85 : 1;
    this._qFrames = 0;
    this._qTime = 0;

    this._keys = new Set();
    this._dragging = null; // 'orbit' | 'pan'
    this._lastPointer = [0, 0];
    this._fps = 0;

    this.#bindInput();
    this.resize();
  }

  addObject(object) {
    const obj = {
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
      material: {}, visible: true, update: null, ...object,
    };
    this.objects.push(obj);
    return obj;
  }

  addLines(points, { mode = 'lines', color = [0.5, 0.6, 0.8], model = null, visible = true } = {}) {
    const line = {
      mesh: this.renderer.createLineMesh(points, mode),
      model: model || matIdentity(),
      color, visible,
    };
    this.lineObjects.push(line);
    return line;
  }

  setCamera({ target, yaw, pitch, distance, fov } = {}) {
    Object.assign(this.camera, {
      ...(target ? { target } : {}),
      ...(yaw !== undefined ? { yaw } : {}),
      ...(pitch !== undefined ? { pitch } : {}),
      ...(distance !== undefined ? { distance } : {}),
      ...(fov !== undefined ? { fov } : {}),
    });
  }

  cameraPosition() {
    const { target, yaw, pitch, distance, clamp: box } = this.camera;
    const cp = Math.cos(pitch);
    const pos = [
      target[0] + distance * cp * Math.sin(yaw),
      target[1] + distance * Math.sin(pitch),
      target[2] + distance * cp * Math.cos(yaw),
    ];
    if (box) {
      for (let i = 0; i < 3; i++) pos[i] = clamp(pos[i], box[0][i], box[1][i]);
    }
    return pos;
  }

  resize() {
    const dprCap = this.isCoarsePointer ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap) * this.renderScale;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w * dpr, h * dpr);
  }

  setRenderScale(scale) {
    const clamped = Math.min(this._qMax, Math.max(this._qMin, scale));
    if (Math.abs(clamped - this.renderScale) < 0.01) return;
    this.renderScale = clamped;
    this.resize();
  }

  /** 'low' — для слабых телефонов (потолок 65%), 'auto' — как выше, 'high' — всегда 100%. */
  setQualityMode(mode) {
    this.qualityMode = mode;
    if (mode === 'low') {
      this._qMin = 0.4; this._qMax = 0.65;
      this.setRenderScale(0.6);
    } else if (mode === 'high') {
      this._qMin = 1; this._qMax = 1;
      this.setRenderScale(1);
    } else {
      this._qMin = 0.45;
      this._qMax = this.isCoarsePointer ? 0.85 : 1;
      if (this.renderScale > this._qMax) this.setRenderScale(this._qMax);
    }
  }

  _adjustQuality(rawDt) {
    if (this.qualityMode === 'high') return;
    this._qFrames++;
    this._qTime += rawDt;
    if (this._qTime < 1.5) return;
    const fps = this._qFrames / this._qTime;
    this._qFrames = 0;
    this._qTime = 0;
    if (fps < 48) this.setRenderScale(this.renderScale * 0.85);
    else if (fps > 68) this.setRenderScale(this.renderScale * 1.08);
  }

  #bindInput() {
    const canvas = this.canvas;
    // Несколько указателей сразу: один палец — вращение, два — pinch-зум (телефоны)
    const pointers = new Map();
    let pinchDist = 0;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a[0] - b[0], a[1] - b[1]);
        this._dragging = 'pinch';
      } else if (pointers.size === 1) {
        this._dragging = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
        this._lastPointer = [e.clientX, e.clientY];
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this._dragging === 'pinch' && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinchDist > 0 && d > 0) {
          this.camera.distance = clamp(this.camera.distance * (pinchDist / d), 2, 80);
        }
        pinchDist = d;
        return;
      }
      if (!this._dragging || pointers.size !== 1) return;
      const dx = e.clientX - this._lastPointer[0];
      const dy = e.clientY - this._lastPointer[1];
      this._lastPointer = [e.clientX, e.clientY];
      if (this._dragging === 'orbit') {
        this.camera.yaw -= dx * 0.005;
        this.camera.pitch = clamp(this.camera.pitch + dy * 0.005, -1.45, 1.45);
      } else {
        // Панорама: двигаем цель в плоскости камеры
        const scale = this.camera.distance * 0.0016;
        const fwd = this.#cameraForward();
        const right = [Math.cos(this.camera.yaw), 0, -Math.sin(this.camera.yaw)];
        const move = [
          (-dx * right[0] + dy * fwd[0]) * scale,
          (-dy * (fwd[1] * 0.4)) * scale,
          (-dx * right[2] + dy * fwd[2]) * scale,
        ];
        this.camera.target = this.camera.target.map((v, i) => v + move[i]);
      }
    });
    const endPointer = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (pointers.size === 0) {
        this._dragging = null;
      } else if (pointers.size === 1) {
        // После pinch оставшийся палец продолжает вращение без рывка
        this._dragging = 'orbit';
        this._lastPointer = [...pointers.values()][0];
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.camera.distance = clamp(this.camera.distance * (e.deltaY > 0 ? 1.1 : 0.9), 2, 80);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      this._keys.add(e.code);
      if (['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Space'].includes(e.code)) {
        if (this.onAction) this.onAction(e.code);
        if (e.code === 'Space') e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this._keys.delete(e.code));
    window.addEventListener('resize', () => this.resize());
  }

  #cameraForward() {
    const pos = this.cameraPosition();
    return vecSub(this.camera.target, pos).map((v, i) => v / (this.camera.distance || 1));
  }

  #updateKeyboard(dt) {
    if (this.camera.keyboardMove === false) return;
    const k = this._keys;
    if (!k.size) return;
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 18 : 7) * dt;
    const yaw = this.camera.yaw;
    const forward = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const move = [0, 0, 0];
    const apply = (dir, s) => { move[0] += dir[0] * s; move[1] += dir[1] * s; move[2] += dir[2] * s; };
    if (k.has('KeyW') || k.has('ArrowUp')) apply(forward, speed);
    if (k.has('KeyS') || k.has('ArrowDown')) apply(forward, -speed);
    if (k.has('KeyA') || k.has('ArrowLeft')) apply(right, -speed);
    if (k.has('KeyD') || k.has('ArrowRight')) apply(right, speed);
    if (k.has('KeyE')) move[1] += speed;
    if (k.has('KeyQ')) move[1] -= speed;
    this.camera.target = this.camera.target.map((v, i) => v + move[i]);
  }

  /** Один кадр: обновляет объекты, камеру и рисует сцену. Возвращает число треугольников. */
  frame(dt) {
    this.#updateKeyboard(dt);
    if (this.options.autoRotate && !this._dragging) {
      this.camera.yaw += dt * 0.18; // dt уже умножен на скорость в игровом цикле
    }

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const viewProj = matPerspective(deg2rad(this.camera.fov), aspect, this.camera.near, this.camera.far);
    const view = matLookAt(this.cameraPosition(), this.camera.target, [0, 1, 0]);
    const viewProjection = matMultiply(viewProj, view);
    const camPos = this.cameraPosition();

    this.renderer.clear(this.background);
    this.renderer.beginFrame(camPos, this.lights, {
      color: this.background, near: this.fog.near, far: this.fog.far,
    });
    const frustum = extractFrustumPlanes(viewProjection);
    let triangles = 0;
    for (const obj of this.objects) {
      if (obj.update) obj.update(obj, this.time, dt);
      if (obj.visible === false) continue;
      // getMatrix позволяет собирать иерархические модели (персонажи) без compose
      const model = obj.getMatrix ? obj.getMatrix(obj) : matCompose(obj.position, obj.rotation, obj.scale);
      // Отсечение по фрустуму: центр сферы — трансляция модели, радиус — с учётом масштаба
      const boundR = obj.mesh.boundRadius || 1;
      const maxScale = Math.max(
        Math.hypot(model[0], model[1], model[2]),
        Math.hypot(model[4], model[5], model[6]),
        Math.hypot(model[8], model[9], model[10]),
      );
      if (!sphereVisible(frustum, [model[12], model[13], model[14]], boundR * maxScale)) continue;
      triangles += this.renderer.drawMesh(obj.mesh, model, obj.material, viewProjection, camPos, this.lights, {
        wireframe: this.options.wireframe,
        useTextures: this.options.useTextures,
        fogColor: this.background,
        fogNear: this.fog.near,
        fogFar: this.fog.far,
      });
    }
    if (this.options.showLines) {
      for (const line of this.lineObjects) {
        if (line.visible === false) continue;
        this.renderer.drawLines(line.mesh, line.model, viewProjection, line.color);
      }
    }
    return triangles;
  }

  start() {
    let last = performance.now();
    const loop = (now) => {
      const rawDt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!this.paused) {
        this._adjustQuality(rawDt);
        this.time += rawDt * this.speed;
        const triangles = this.frame(rawDt * this.speed);
        this._fps = this._fps * 0.9 + (1 / Math.max(rawDt, 1e-4)) * 0.1;
        if (this.onStats) this.onStats(Math.round(this._fps), triangles, this.objects.filter((o) => o.visible !== false).length);
      }
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() { cancelAnimationFrame(this._raf); }
}


/* ===== src/main.js ===== */
// Точка входа: создаёт движок, строит три демо-сцены и вешает UI на панель.




const canvas = document.getElementById('glcanvas');
let engine;
try {
  engine = new Engine(canvas);
} catch (err) {
  document.getElementById('error').hidden = false;
  document.getElementById('error-text').textContent = err.message;
  throw err;
}
const renderer = engine.renderer;

// Ввод для сцены «Комната»: виртуальный джойстик + клавиши (десктоп)
const playerInput = { x: 0, y: 0 };
const pressedKeys = new Set();
window.addEventListener('keydown', (e) => pressedKeys.add(e.code));
window.addEventListener('keyup', (e) => pressedKeys.delete(e.code));
window.addEventListener('blur', () => pressedKeys.clear());
const joystickEl = document.getElementById('joystick');
const joystickKnobEl = document.getElementById('joystick-knob');
const lookHintEl = document.getElementById('look-hint');
let currentScene = '';
let hintTimer = null;
let autoRotatePref = true;
let roomPlayerRef = null; // герой сцены «Комната» — для взгляда NPC

// --- Текстуры генерируются кодом, внешних картинок не требуется ---
const groundTexture = renderer.checkerTexture(8, '#26304a', '#39496e');
const accentTexture = renderer.checkerTexture(6, '#e8eefc', '#9fb4d8');
const stripeTexture = renderer.stripedTexture('#f4f6fb', '#b9c6e2');

function buildingTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8fa3c4';
  ctx.fillRect(0, 0, 256, 256);
  // Сетка "окон": часть светится, часть тёмная
  let seed = 42;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = rand() > 0.45 ? '#ffd98a' : '#2c3a57';
      ctx.fillRect(10 + x * 30, 10 + y * 24, 18, 13);
    }
  }
  return renderer.createTextureFromCanvas(c);
}
const buildingsTexture = buildingTexture();

// Деревянный пол: доски вдоль глубины (canvas-столбцы ложатся вдоль V), стыки со сдвигом
function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  const shades = ['#c9b394', '#bda888', '#d3bd9e', '#c2ab8a', '#d8c5a6', '#cdbb9c'];
  const rand = seededRandom(99);
  const cols = 5;
  const pw = 512 / cols;
  for (let i = 0; i < cols; i++) {
    ctx.fillStyle = shades[i % shades.length];
    ctx.fillRect(i * pw, 0, pw + 1, 512);
    // волокна древесины
    ctx.strokeStyle = 'rgba(95, 72, 45, 0.16)';
    ctx.lineWidth = 1;
    for (let g = 0; g < 7; g++) {
      const gx = i * pw + 6 + rand() * (pw - 12);
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx + (rand() - 0.5) * 8, 512); ctx.stroke();
    }
    // стыки досок со сдвигом
    ctx.strokeStyle = 'rgba(80, 62, 40, 0.55)';
    ctx.lineWidth = 2;
    let y = rand() * 120;
    while (y < 512) { ctx.beginPath(); ctx.moveTo(i * pw, y); ctx.lineTo((i + 1) * pw, y); ctx.stroke(); y += 140 + rand() * 140; }
    // тёмный шов между досками
    ctx.fillStyle = 'rgba(75, 58, 38, 0.7)';
    ctx.fillRect(i * pw - 1, 0, 2, 512);
  }
  return renderer.createTextureFromCanvas(c);
}
const roomFloorTexture = floorTexture();

// Стена-линейка как на скриншотах: горизонтальные риски каждые 10 см и числа у правого края
function heightChartTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d');
  const W = 1024, H = 512;
  const yOf = (cm) => H - (cm / 360) * H;
  ctx.fillStyle = '#f3efe4';
  ctx.fillRect(0, 0, W, H);
  for (let cm = 0; cm <= 360; cm += 10) {
    const major = cm % 50 === 0;
    ctx.strokeStyle = `rgba(52, 54, 60, ${major ? 0.85 : 0.42})`;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(0, yOf(cm)); ctx.lineTo(W, yOf(cm)); ctx.stroke();
  }
  // колонка чисел справа
  ctx.fillStyle = '#f3efe4';
  ctx.fillRect(W * 0.865, yOf(252), W * 0.135, yOf(0) - yOf(252));
  ctx.strokeStyle = 'rgba(52, 54, 60, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W * 0.865, yOf(252)); ctx.lineTo(W * 0.865, yOf(0)); ctx.stroke();
  ctx.fillStyle = '#23252b';
  ctx.font = '700 25px Arial, sans-serif';
  ctx.textAlign = 'center';
  for (let cm = 20; cm <= 230; cm += 10) ctx.fillText(String(cm), W * 0.932, yOf(cm) + 8);
  return renderer.createTextureFromCanvas(c);
}
const heightChartTextureInstance = heightChartTexture();

// --- Кэш GPU-мешей: геометрия создаётся один раз и переиспользуется объектами ---
const meshCache = new Map();
function getMesh(key, factory) {
  if (!meshCache.has(key)) meshCache.set(key, renderer.createMesh(factory()));
  return meshCache.get(key);
}
const cubeMesh = () => getMesh('cube', () => createCube(1));
const sphereMesh = () => getMesh('sphere', () => createSphere(1, 36, 26));
const cylinderMesh = () => getMesh('cylinder', () => createCylinder(1, 1, 1, 36));
const coneMesh = () => getMesh('cone', () => createCone(1, 1, 36));
const torusMesh = () => getMesh('torus', () => createTorus(1, 0.32, 56, 28));
const pyramidMesh = () => getMesh('pyramid', () => createPyramid(1, 1));
// Бюджетные варианты для тел персонажей: в 4 раза меньше треугольников, на экране неотличимо
const sphLowMesh = () => getMesh('sphere-low', () => createSphere(1, 18, 12));
const cylLowMesh = () => getMesh('cylinder-low', () => createCylinder(1, 1, 1, 16));

const mat = (color, opts = {}) => ({ color, ...opts });

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function resetScene() {
  engine.objects = [];
  engine.lineObjects = [];
}

// ---------------- Сцена 1: ночной город ----------------
function sceneCity() {
  resetScene();
  engine.background = [0.04, 0.06, 0.12];
  engine.fog = { near: 28, far: 95 };
  engine.lights = {
    dirDir: [-0.4, -1, -0.3],
    dirColor: [0.55, 0.65, 0.9],
    points: [{ pos: [0, 4.4, 0], color: [1.0, 0.62, 0.25] }],
  };
  engine.setCamera({ target: [0, 1.6, 0], yaw: 0.85, pitch: 0.38, distance: 15 });

  engine.addObject({
    mesh: getMesh('ground-city', () => createPlane(64, 64, 16)),
    material: mat([0.9, 0.95, 1.1], { texture: groundTexture, useTexture: true, specular: 0.08 }),
    position: [0, 0, 0],
  });
  engine.addLines(gridLineSegments(18, 3), { color: [0.25, 0.45, 0.75] });

  const rand = seededRandom(1337);
  const tints = [[1, 1, 1], [0.8, 0.9, 1.15], [1.05, 0.9, 0.75], [0.75, 1.05, 0.95]];
  for (let gx = -3; gx <= 3; gx++) {
    for (let gz = -3; gz <= 3; gz++) {
      const x = gx * 4.2 + (rand() - 0.5) * 1.6;
      const z = gz * 4.2 + (rand() - 0.5) * 1.6;
      if (Math.hypot(x, z) < 4.6) continue; // площадь в центре
      const h = 1.6 + rand() * 6.5;
      const w = 1.6 + rand() * 1.4;
      engine.addObject({
        mesh: cubeMesh(),
        material: mat(tints[Math.floor(rand() * tints.length)], {
          texture: buildingsTexture, useTexture: true, emissive: [0.10, 0.08, 0.03], specular: 0.15,
        }),
        position: [x, h / 2, z],
        scale: [w, h, w],
      });
    }
  }

  // Центральный монумент: постамент, колонна, светящаяся сфера и вращающееся кольцо
  engine.addObject({
    mesh: cylinderMesh(),
    material: mat([0.55, 0.6, 0.7], { texture: stripeTexture, useTexture: true }),
    position: [0, 0.35, 0], scale: [1.9, 0.7, 1.9],
  });
  engine.addObject({
    mesh: cylinderMesh(),
    material: mat([0.65, 0.7, 0.8], { specular: 0.5 }),
    position: [0, 1.8, 0], scale: [0.38, 2.2, 0.38],
  });
  const orb = engine.addObject({
    mesh: sphereMesh(),
    material: mat([1, 0.62, 0.2], { emissive: [0.85, 0.42, 0.08], shininess: 60, specular: 0.6 }),
    position: [0, 4.4, 0], scale: [0.95, 0.95, 0.95],
    update: (o, t) => {
      o.rotation[1] = t * 0.7;
      engine.lights.points[0].pos = o.position;
    },
  });
  void orb;
  engine.addObject({
    mesh: torusMesh(),
    material: mat([1, 0.75, 0.3], { emissive: [0.35, 0.18, 0.02], specular: 0.8, shininess: 80 }),
    position: [0, 4.4, 0], scale: [1.7, 1.7, 1.7],
    update: (o, t) => { o.rotation = [t * 0.9, t * 0.5, 0.3]; },
  });

  // Деревья: ствол + конус
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand() * 0.4;
    const r = 4.8 + rand() * 1.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    engine.addObject({ mesh: cylinderMesh(), material: mat([0.42, 0.28, 0.16]), position: [x, 0.5, z], scale: [0.14, 1, 0.14] });
    engine.addObject({ mesh: coneMesh(), material: mat([0.16, 0.55, 0.3], { specular: 0.1 }), position: [x, 1.9, z], scale: [0.85, 1.9, 0.85] });
  }
}

// ---------------- Сцена 2: все примитивы ----------------
function scenePrimitives() {
  resetScene();
  engine.background = [0.07, 0.08, 0.16];
  engine.fog = { near: 26, far: 90 };
  engine.lights = {
    dirDir: [-0.5, -1, -0.4],
    dirColor: [0.9, 0.95, 1.0],
    points: [
      { pos: [5, 3, 0], color: [1.0, 0.55, 0.25] },
      { pos: [-5, 3, 0], color: [0.3, 0.65, 1.0] },
    ],
  };
  engine.setCamera({ target: [0, 1.7, 0], yaw: 0.6, pitch: 0.42, distance: 12 });

  engine.addObject({
    mesh: getMesh('ground-prim', () => createPlane(36, 36, 9)),
    material: mat([0.85, 0.9, 1.05], { texture: groundTexture, useTexture: true, specular: 0.1 }),
  });
  engine.addLines(circlePoints(4.4, 96, 0.02), { mode: 'strip', color: [0.45, 0.7, 1.0] });

  const items = [
    { mesh: cubeMesh(), color: [1, 0.5, 0.2], texture: accentTexture, spin: (o, t) => { o.rotation = [t * 0.4, t * 0.8, 0]; } },
    { mesh: sphereMesh(), color: [0.3, 0.6, 1], texture: stripeTexture, spin: (o, t) => { o.rotation = [0, t * 0.9, t * 0.25]; } },
    { mesh: cylinderMesh(), color: [0.3, 0.9, 0.45], spin: (o, t) => { o.rotation = [t * 0.3, 0, t * 0.6]; } },
    { mesh: coneMesh(), color: [0.75, 0.45, 1], texture: accentTexture, spin: (o, t) => { o.rotation = [0, -t * 1.1, 0.35]; } },
    { mesh: torusMesh(), color: [1, 0.35, 0.65], spin: (o, t) => { o.rotation = [t * 0.7, t * 0.9, 0]; } },
    { mesh: pyramidMesh(), color: [1, 0.8, 0.2], texture: stripeTexture, spin: (o, t) => { o.rotation = [0, t * 0.7, 0]; } },
  ];

  items.forEach((item, i) => {
    const a = (i / items.length) * Math.PI * 2;
    const x = Math.cos(a) * 4.4, z = Math.sin(a) * 4.4;
    engine.addObject({
      mesh: cylinderMesh(),
      material: mat([0.4, 0.45, 0.58], { texture: stripeTexture, useTexture: true }),
      position: [x, 0.45, z], scale: [0.85, 0.9, 0.85],
    });
    engine.addObject({
      mesh: item.mesh,
      material: mat(item.color, { texture: item.texture || null, useTexture: !!item.texture, shininess: 48, specular: 0.55 }),
      position: [x, 2.1, z], scale: [1.15, 1.15, 1.15],
      update: item.spin,
    });
  });

  // Центральное большое тор-кольцо и орбитальные точечные источники света
  engine.addObject({
    mesh: torusMesh(),
    material: mat([0.85, 0.9, 1], { emissive: [0.08, 0.1, 0.16], specular: 0.9, shininess: 90 }),
    position: [0, 2.1, 0], scale: [1.35, 1.35, 1.35],
    update: (o, t) => {
      o.rotation = [Math.PI / 2.4 + Math.sin(t * 0.5) * 0.35, t * 0.55, 0];
      engine.lights.points[0].pos = [Math.cos(t * 0.9) * 5.5, 3.2, Math.sin(t * 0.9) * 5.5];
      engine.lights.points[1].pos = [Math.cos(t * 0.9 + Math.PI) * 5.5, 3.2, Math.sin(t * 0.9 + Math.PI) * 5.5];
    },
  });
}

// ---------------- Сцена 3: Солнечная система ----------------
function sceneSolar() {
  resetScene();
  engine.background = [0.015, 0.02, 0.05];
  engine.fog = { near: 55, far: 180 };
  engine.lights = {
    dirDir: [-0.3, -1, -0.2],
    dirColor: [0.22, 0.26, 0.38],
    points: [{ pos: [0, 0, 0], color: [1.0, 0.72, 0.38] }],
  };
  engine.setCamera({ target: [0, 0, 0], yaw: 0.7, pitch: 0.52, distance: 19 });

  engine.addObject({
    mesh: sphereMesh(),
    material: mat([1, 0.6, 0.16], { emissive: [0.9, 0.42, 0.06], shininess: 24, specular: 0.2 }),
    scale: [1.6, 1.6, 1.6],
    update: (o, t) => { o.rotation[1] = t * 0.25; },
  });

  const planets = [
    { orbit: 3.0, size: 0.32, speed: 1.5, color: [0.85, 0.5, 0.35], phase: 0.4 },
    { orbit: 4.3, size: 0.5, speed: 1.0, color: [0.35, 0.75, 0.95], texture: stripeTexture, phase: 2.2, moon: true },
    { orbit: 5.9, size: 0.42, speed: 0.75, color: [0.95, 0.65, 0.3], phase: 4.1 },
    { orbit: 7.6, size: 0.85, speed: 0.5, color: [0.9, 0.75, 0.5], phase: 1.1, ring: true },
    { orbit: 10.2, size: 0.66, speed: 0.34, color: [0.45, 0.6, 1.0], phase: 5.3 },
    { orbit: 12.6, size: 0.38, speed: 0.24, color: [0.55, 0.85, 0.9], phase: 3.0 },
  ];

  for (const p of planets) {
    engine.addLines(circlePoints(p.orbit, 128, 0), { mode: 'strip', color: [0.35, 0.55, 0.85] });
    const orbitPos = (t) => {
      const a = p.phase + t * p.speed;
      return [Math.cos(a) * p.orbit, Math.sin(a * 0.7 + p.phase) * 0.22, Math.sin(a) * p.orbit];
    };
    engine.addObject({
      mesh: sphereMesh(),
      material: mat(p.color, { texture: p.texture || null, useTexture: !!p.texture, shininess: 36, specular: 0.4 }),
      position: orbitPos(0), scale: [p.size, p.size, p.size],
      update: (o, t) => { o.position = orbitPos(t); o.rotation[1] = t * 1.4; },
    });
    if (p.moon) {
      engine.addObject({
        mesh: sphereMesh(),
        material: mat([0.8, 0.82, 0.85], { specular: 0.2 }),
        scale: [0.16, 0.16, 0.16],
        update: (o, t) => {
          const c = orbitPos(t);
          const a = t * 2.4;
          o.position = [c[0] + Math.cos(a) * 0.85, c[1] + 0.25, c[2] + Math.sin(a) * 0.85];
        },
      });
    }
    if (p.ring) {
      engine.addObject({
        mesh: torusMesh(),
        material: mat([0.9, 0.8, 0.62], { texture: accentTexture, useTexture: true, specular: 0.3 }),
        scale: [p.size * 1.9, p.size * 0.45, p.size * 1.9],
        update: (o, t) => { o.position = orbitPos(t); o.rotation = [0.32, t * 0.8, 0.12]; },
      });
    }
  }

  // Пояс астероидов: 36 мелких кубиков на близких орбитах
  const rand = seededRandom(777);
  for (let i = 0; i < 36; i++) {
    const orbit = 8.9 + rand() * 1.6;
    const phase = rand() * Math.PI * 2;
    const speed = 0.42 + rand() * 0.12;
    const s = 0.08 + rand() * 0.16;
    const spin = rand() * 2;
    engine.addObject({
      mesh: cubeMesh(),
      material: mat([0.62, 0.58, 0.55], { specular: 0.1 }),
      scale: [s, s, s],
      update: (o, t) => {
        const a = phase + t * speed;
        o.position = [Math.cos(a) * orbit, Math.sin(a * 3 + phase) * 0.25, Math.sin(a) * orbit];
        o.rotation = [t * spin, t * spin * 0.7, 0];
      },
    });
  }

  // Звёзды: далёкие светящиеся сферы вокруг сцены
  const starRand = seededRandom(2024);
  for (let i = 0; i < 42; i++) {
    const theta = starRand() * Math.PI * 2;
    const phi = Math.acos(starRand() * 2 - 1);
    const r = 65 + starRand() * 20;
    engine.addObject({
      mesh: sphereMesh(),
      material: mat([1, 1, 1], { emissive: [0.85, 0.87, 0.95] }),
      position: [
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.7,
        r * Math.sin(phi) * Math.sin(theta),
      ],
      scale: [0.22, 0.22, 0.22],
    });
  }
}

// ---------------- Персонажи: составные низкополигональные модели ----------------
// Части тела — отдельные объекты движка; их матрицы каждый кадр собираются
// цепочкой родитель→поворот→сустав→масштаб (см. chainMatrix). Корпус (torso)
// добавляется первым: его update двигает состояние персонажа до расчёта матриц остальных частей.
// Scratch-матрицы цепочки: результат потребляется drawMesh синхронно (uniform копирует данные),
// поэтому переиспользование буферов безопасно и убирает сотни аллокаций за кадр на слабых телефонах.
const _chainA = new Float32Array(16);
const _chainB = new Float32Array(16);
const _chainStep = new Float32Array(16);

function computeHumanoidRoot(h) {
  matScalingInto(_chainB, h.scale, h.scale, h.scale);
  matRotationYInto(_chainA, h.yaw);
  matMultiplyInto(_chainStep, _chainA, _chainB);
  matTranslationInto(_chainB, h.pos[0], h.pos[1], h.pos[2]);
  matMultiplyInto(h._root, _chainB, _chainStep);
}

function chainMatrix(h, steps) {
  _chainA.set(h._root);
  for (const s of steps) {
    if (s.t) matTranslationInto(_chainStep, s.t[0], s.t[1], s.t[2]);
    else if (s.rx !== undefined) matRotationXInto(_chainStep, s.rx);
    else if (s.ry !== undefined) matRotationYInto(_chainStep, s.ry);
    else if (s.rz !== undefined) matRotationZInto(_chainStep, s.rz);
    else if (s.s) matScalingInto(_chainStep, s.s[0], s.s[1], s.s[2]);
    matMultiplyInto(_chainB, _chainA, _chainStep);
    _chainA.set(_chainB);
  }
  return _chainA;
}

function createHumanoid(opts) {
  const female = opts.bodyType === 'female';
  const h = {
    pos: [...opts.position],
    yaw: opts.yaw || 0,
    scale: opts.scale || 1,
    walkPhase: 0,
    speedNow: 0,
    time: 0,
    seed: opts.seed || 0,
    headYaw: 0,
    armMode: opts.armMode || 'walk', // walk | crossed | hip
    bareArms: !!opts.bareArms,
    bareForearms: !!opts.bareForearms,
    skirt: !!opts.skirt,
    dress: !!opts.dress,
    headTrack: !!opts.headTrack,
    hairStyle: opts.hairStyle || 'short', // short | bun | bob | long | ponytail
    onStep: null,
    _root: new Float32Array(16),
  };
  const c = opts.colors;
  const skinM = mat(c.skin, { specular: 0.25, shininess: 24 });
  const topM = mat(c.top, { texture: c.topTexture || null, useTexture: !!c.topTexture, specular: 0.15 });
  const bottomM = mat(c.bottom, { specular: 0.12 });
  const dressM = mat(c.dress || c.bottom, { specular: 0.2 });
  const hairM = mat(c.hair, { specular: 0.3, shininess: 40 });
  const shoeM = mat(c.shoes, { specular: 0.5, shininess: 60 });
  const darkM = mat([0.08, 0.07, 0.07], { specular: 0.1 });
  const legM = (h.skirt || h.dress) ? skinM : bottomM;
  const armM = h.bareArms ? skinM : topM;
  const foreM = (h.bareArms || h.bareForearms) ? skinM : topM;
  const shoulderX = female ? 0.225 : 0.25;
  const hipX = female ? 0.1 : 0.095;
  const torsoSX = female ? 0.19 : 0.21;

  const dynamics = () => {
    const amp = clamp(h.speedNow / 2.4, 0, 1);
    return {
      amp,
      swing: Math.sin(h.walkPhase),
      bob: Math.abs(Math.sin(h.walkPhase)) * 0.04 * amp + Math.sin(h.time * 1.5 + h.seed) * 0.008,
    };
  };
  const add = (mesh, material, stepsFn) =>
    engine.addObject({ mesh, material, getMatrix: () => chainMatrix(h, stepsFn()) });

  // Корпус — первым (в его update состояние персонажа обновляется на шаг вперёд)
  engine.addObject({
    mesh: cylLowMesh(),
    material: topM,
    update: (o, t, dt) => {
      h.time = t;
      if (h.headTrack && roomPlayerRef) {
        const dx = roomPlayerRef.pos[0] - h.pos[0];
        const dz = roomPlayerRef.pos[2] - h.pos[2];
        h.headYaw = clamp(shortestAngleDelta(h.yaw, Math.atan2(dx, dz)), -0.65, 0.65);
      } else {
        h.headYaw = Math.sin(t * 0.45 + h.seed) * 0.14;
      }
      if (h.onStep) h.onStep(dt, t);
      computeHumanoidRoot(h);
    },
    getMatrix: () => {
      const d = dynamics();
      return chainMatrix(h, [
        { t: [0, 1.27 + d.bob, 0] }, { rx: 0.06 * d.amp }, { s: [torsoSX, 0.56, female ? 0.125 : 0.135] },
      ]);
    },
  });
  // Грудь/плечевой пояс — объём сверху корпуса
  add(sphLowMesh(), topM, () => {
    const d = dynamics();
    return [{ t: [0, 1.44 + d.bob, 0] }, { s: [torsoSX * 0.98, 0.13, 0.125] }];
  });

  // Тень-пятно на полу (в движке нет shadow-map, имитируем контактную тень)
  engine.addObject({
    mesh: cylLowMesh(),
    material: mat([0.14, 0.13, 0.12], { specular: 0 }),
    getMatrix: () => matMultiply(
      matTranslation(h.pos[0], 0.012, h.pos[2]),
      matMultiply(matRotationY(-0.6), matScaling(0.55 * h.scale, 0.018, 0.34 * h.scale)),
    ),
  });

  // Таз, юбка и платье
  add(cubeMesh(), h.dress ? dressM : bottomM, () => {
    const d = dynamics();
    return [{ t: [0, 0.97 + d.bob, 0] }, { s: female ? [0.36, 0.24, 0.24] : [0.34, 0.24, 0.22] }];
  });
  if (h.skirt && !h.dress) {
    add(getMesh('skirt', () => createCylinder(0.19, 0.27, 0.5, 24)), bottomM,
      () => { const d = dynamics(); return [{ t: [0, 0.8 + d.bob, 0] }, { s: [1, 1, 1] }]; });
  }
  if (h.dress) {
    add(getMesh('dress', () => createCylinder(0.17, 0.3, 0.78, 24)), dressM,
      () => { const d = dynamics(); return [{ t: [0, 0.7 + d.bob, 0] }, { s: [1, 1, 1] }]; });
  }

  // Ноги: бедро + голень с коленом, обувь
  for (const side of [-1, 1]) {
    const thighSteps = (d) => [
      { t: [side * hipX, 0.92 + d.bob, 0] },
      { rx: -side * d.swing * 0.55 * d.amp },
    ];
    // Колено сгибается, когда нога проносится вперёд (пик — в середине переноса)
    const kneeBend = (d) => d.amp * 0.9 * Math.pow(
      Math.max(0, -Math.cos(h.walkPhase + (side > 0 ? Math.PI : 0))), 1.5);
    add(cylLowMesh(), legM, () => {
      const d = dynamics();
      return [...thighSteps(d), { t: [0, -0.22, 0] }, { s: [0.075, 0.44, 0.082] }];
    });
    add(cylLowMesh(), legM, () => {
      const d = dynamics();
      return [...thighSteps(d), { t: [0, -0.44, 0] }, { rx: kneeBend(d) }, { t: [0, -0.21, 0] }, { s: [0.062, 0.42, 0.068] }];
    });
    add(cubeMesh(), shoeM, () => {
      const d = dynamics();
      return [...thighSteps(d), { t: [0, -0.44, 0] }, { rx: kneeBend(d) }, { t: [0, -0.44, 0.045] }, { s: [0.095, 0.07, 0.25] }];
    });
  }

  // Руки: плечо + предплечье с локтем, кисть; позы — ходьба / скрещены / в бок
  for (const side of [-1, 1]) {
    const armPose = (d) => {
      let p1, r1, p2, r2;
      const idle = Math.sin(h.time * 1.1 + h.seed + (side > 0 ? 0 : 1.3)) * 0.04;
      if (h.armMode === 'crossed') { p1 = -0.35; r1 = -side * 0.28; p2 = -1.25; r2 = -side * 1.15; }
      else if (h.armMode === 'hip' && side > 0) { p1 = -0.15; r1 = 0.75; p2 = -0.95; r2 = -0.35; }
      else {
        p1 = side * d.swing * 0.45 * d.amp + idle;
        r1 = -side * 0.1;
        p2 = -0.28 - 0.25 * d.amp - Math.abs(d.swing) * 0.15 * d.amp; // локоть слегка согнут вперёд
        r2 = 0;
      }
      return { p1, r1, p2, r2 };
    };
    const shoulderSteps = (d) => {
      const a = armPose(d);
      return [{ t: [side * shoulderX, 1.47 + d.bob, 0] }, { rz: a.r1 }, { rx: a.p1 }];
    };
    const elbowSteps = (d) => {
      const a = armPose(d);
      return [...shoulderSteps(d), { t: [0, -0.3, 0] }, { rz: a.r2 }, { rx: a.p2 }];
    };
    add(sphLowMesh(), armM, () => { const d = dynamics(); return [...shoulderSteps(d), { s: [0.075, 0.075, 0.075] }]; });
    add(cylLowMesh(), armM, () => { const d = dynamics(); return [...shoulderSteps(d), { t: [0, -0.15, 0] }, { s: [0.06, 0.3, 0.06] }]; });
    add(cylLowMesh(), foreM, () => { const d = dynamics(); return [...elbowSteps(d), { t: [0, -0.14, 0] }, { s: [0.05, 0.28, 0.05] }]; });
    add(sphLowMesh(), skinM, () => { const d = dynamics(); return [...elbowSteps(d), { t: [0, -0.3, 0] }, { s: [0.048, 0.06, 0.052] }]; });
  }

  // Шея, уши, голова с лицом (глаза, брови, нос, рот) и волосами
  add(cylLowMesh(), skinM, () => { const d = dynamics(); return [{ t: [0, 1.53 + d.bob, 0] }, { s: [0.05, 0.1, 0.05] }]; });
  const headSteps = (local) => {
    const d = dynamics();
    return [{ t: [0, 1.63 + d.bob, 0] }, { ry: h.headYaw }, { t: local }];
  };
  add(sphLowMesh(), skinM, () => [...headSteps([0, 0, 0]), { s: [0.115, 0.14, 0.125] }]);
  for (const side of [-1, 1]) {
    add(sphLowMesh(), skinM, () => [...headSteps([side * 0.115, 0, 0]), { s: [0.025, 0.035, 0.02] }]);
    add(cubeMesh(), darkM, () => [...headSteps([side * 0.045, 0.015, 0.112]), { s: [0.02, 0.028, 0.012] }]);
    add(cubeMesh(), hairM, () => [...headSteps([side * 0.045, 0.052, 0.108]), { s: [0.038, 0.009, 0.012] }]);
  }
  add(cubeMesh(), skinM, () => [...headSteps([0, -0.018, 0.122]), { s: [0.018, 0.032, 0.02] }]);
  add(cubeMesh(), darkM, () => [...headSteps([0, -0.078, 0.104]), { s: [0.036, 0.009, 0.012] }]);

  if (h.hairStyle === 'bob') {
    add(sphLowMesh(), hairM, () => [...headSteps([0, -0.01, -0.022]), { s: [0.132, 0.135, 0.137] }]);
    add(cubeMesh(), hairM, () => [...headSteps([0, -0.16, -0.105]), { s: [0.2, 0.3, 0.06] }]);
  } else if (h.hairStyle === 'long') {
    add(sphLowMesh(), hairM, () => [...headSteps([0, 0.01, -0.025]), { s: [0.128, 0.132, 0.134] }]);
    add(cubeMesh(), hairM, () => [...headSteps([0, -0.17, -0.11]), { s: [0.2, 0.38, 0.07] }]);
  } else if (h.hairStyle === 'ponytail') {
    add(sphLowMesh(), hairM, () => [...headSteps([0, 0.035, -0.02]), { s: [0.124, 0.117, 0.13] }]);
    add(sphLowMesh(), hairM, () => [...headSteps([0, 0.1, -0.115]), { s: [0.05, 0.05, 0.05] }]);
    add(cylLowMesh(), hairM, () => [...headSteps([0, 0.08, -0.13]), { rx: 0.4 }, { t: [0, -0.17, 0] }, { s: [0.036, 0.34, 0.036] }]);
  } else {
    add(sphLowMesh(), hairM, () => [...headSteps([0, 0.035, -0.02]), { s: [0.124, 0.117, 0.13] }]);
    if (h.hairStyle === 'bun') {
      add(sphLowMesh(), hairM, () => [...headSteps([0, 0.13, -0.115]), { s: [0.058, 0.058, 0.058] }]);
    }
  }
  return h;
}

// ---------------- Сцена 4: комната, персонаж от третьего лица ----------------
function sceneRoom() {
  resetScene();
  engine.background = [0.8, 0.77, 0.71];
  engine.fog = { near: 18, far: 42 };
  engine.lights = {
    dirDir: [-0.45, -1, -0.3],
    dirColor: [1.0, 0.97, 0.9],
    points: [{ pos: [0, 3.1, 0.5], color: [0.45, 0.43, 0.4] }],
  };
  engine.camera.clamp = [[-5.9, 0.25, -4.95], [5.9, 3.3, 4.95]];
  engine.camera.keyboardMove = false;
  engine.setCamera({ target: [0, 1.35, 1.3], yaw: 0, pitch: 0.34, distance: 4.4, fov: 60 });

  const W = 12.4, D = 10.4, H = 3.6;
  engine.addObject({
    mesh: getMesh('room-floor', () => createPlane(W, D, 3)),
    material: mat([1, 1, 1], { texture: roomFloorTexture, useTexture: true, shininess: 55, specular: 0.3 }),
    position: [0, 0, 0],
  });
  // Стена-линейка сзади (ростомер), остальные стены и потолок — однотонные
  engine.addObject({
    mesh: getMesh('room-wall-chart', () => createPlane(W, H, 1)),
    material: mat([1, 1, 1], { texture: heightChartTextureInstance, useTexture: true, specular: 0.05 }),
    position: [0, H / 2, -D / 2 + 0.01], rotation: [Math.PI / 2, 0, 0],
  });
  const wallMat = (c) => mat(c, { specular: 0.05 });
  engine.addObject({ mesh: cubeMesh(), material: wallMat([0.88, 0.85, 0.8]), position: [-W / 2 - 0.07, H / 2, 0], scale: [0.15, H, D] });
  engine.addObject({ mesh: cubeMesh(), material: wallMat([0.83, 0.8, 0.75]), position: [W / 2 + 0.07, H / 2, 0], scale: [0.15, H, D] });
  engine.addObject({ mesh: cubeMesh(), material: wallMat([0.86, 0.83, 0.78]), position: [0, H / 2, D / 2 + 0.07], scale: [W, H, 0.15] });
  engine.addObject({
    mesh: getMesh('room-ceiling', () => createPlane(W, D, 1)),
    material: wallMat([0.92, 0.9, 0.86]), position: [0, H, 0], rotation: [Math.PI, 0, 0],
  });
  // Плинтусы
  const baseM = wallMat([0.95, 0.94, 0.92]);
  engine.addObject({ mesh: cubeMesh(), material: baseM, position: [0, 0.07, -D / 2 + 0.04], scale: [W, 0.14, 0.04] });
  engine.addObject({ mesh: cubeMesh(), material: baseM, position: [-W / 2 + 0.04, 0.07, 0], scale: [0.04, 0.14, D] });
  engine.addObject({ mesh: cubeMesh(), material: baseM, position: [W / 2 - 0.04, 0.07, 0], scale: [0.04, 0.14, D] });

  const npcs = [];
  const player = createHumanoid({
    position: [0, 0, 1.3], yaw: Math.PI, seed: 0, hairStyle: 'short', bodyType: 'male',
    colors: {
      skin: [0.9, 0.68, 0.55], hair: [0.23, 0.14, 0.08],
      top: [0.13, 0.22, 0.45], bottom: [0.16, 0.23, 0.38], shoes: [0.12, 0.1, 0.09],
    },
  });

  roomPlayerRef = player;

  // Ходьба игрока: джойстик/клавиши задают направление относительно камеры,
  // персонаж плавно разворачивается, камера следует сзади и смотрит на героя
  player.onStep = (dt) => {
    let ix = playerInput.x, iy = playerInput.y;
    if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) iy -= 1;
    if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) iy += 1;
    if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) ix -= 1;
    if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) ix += 1;
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    const mag = Math.min(1, Math.hypot(ix, iy));

    const camYaw = engine.camera.yaw;
    const fwd = [-Math.sin(camYaw), -Math.cos(camYaw)]; // на земле, от камеры
    const right = [Math.cos(camYaw), -Math.sin(camYaw)];
    const dir = [fwd[0] * -iy + right[0] * ix, fwd[1] * -iy + right[1] * ix];

    if (mag > 0.08) {
      const desiredYaw = Math.atan2(dir[0], dir[1]);
      player.yaw = angleLerp(player.yaw, desiredYaw, Math.min(1, dt * 10));
      engine.camera.yaw = angleLerp(engine.camera.yaw, player.yaw + Math.PI, Math.min(1, dt * 2.2));
    }
    const targetSpeed = 2.6 * mag;
    player.speedNow += (targetSpeed - player.speedNow) * Math.min(1, dt * 8);
    if (player.speedNow > 0.02) {
      player.pos[0] = clamp(player.pos[0] + Math.sin(player.yaw) * player.speedNow * dt, -5.65, 5.65);
      player.pos[2] = clamp(player.pos[2] + Math.cos(player.yaw) * player.speedNow * dt, -4.65, 4.65);
      player.walkPhase += player.speedNow * dt * 3.4;
    }
    // Не даём пройти сквозь NPC
    for (const npc of npcs) {
      const dx = player.pos[0] - npc.pos[0], dz = player.pos[2] - npc.pos[2];
      const d = Math.hypot(dx, dz), min = 0.62;
      if (d < min && d > 1e-4) {
        player.pos[0] = npc.pos[0] + (dx / d) * min;
        player.pos[2] = npc.pos[2] + (dz / d) * min;
      }
    }
    // Камера следует за героем
    const k = 1 - Math.exp(-12 * dt);
    engine.camera.target = engine.camera.target.map((v, i) =>
      v + ([player.pos[0], 1.35 * player.scale, player.pos[2]][i] - v) * k);
  };

  // NPC у стены с ростомером — позы и внешность как на референсе, модели процедурные
  const stripeShirt = renderer.stripedTexture('#93303f', '#221016');
  npcs.push(createHumanoid({
    position: [-3.4, 0, -3.7], yaw: 0.15, seed: 1.7, armMode: 'crossed', skirt: true, hairStyle: 'bun', bodyType: 'female', headTrack: true,
    colors: {
      skin: [0.93, 0.72, 0.58], hair: [0.32, 0.16, 0.08],
      top: [1, 1, 1], topTexture: stripeShirt, bottom: [0.16, 0.2, 0.17], shoes: [0.05, 0.05, 0.05],
    },
  }));
  npcs.push(createHumanoid({
    position: [0.85, 0, -3.75], yaw: -0.1, seed: 4.2, scale: 0.93, hairStyle: 'bob', bodyType: 'female', bareForearms: true, headTrack: true,
    colors: {
      skin: [0.88, 0.66, 0.53], hair: [0.06, 0.05, 0.06],
      top: [0.78, 0.1, 0.12], bottom: [0.2, 0.38, 0.62], shoes: [0.9, 0.9, 0.9],
    },
  }));
  npcs.push(createHumanoid({
    position: [2.55, 0, -3.65], yaw: -0.25, seed: 7.9, scale: 1.07, armMode: 'hip', bareArms: true, hairStyle: 'long', bodyType: 'female', headTrack: true,
    colors: {
      skin: [0.92, 0.7, 0.56], hair: [0.82, 0.82, 0.85],
      top: [0.93, 0.92, 0.88], bottom: [0.25, 0.42, 0.68], shoes: [0.1, 0.25, 0.8],
    },
  }));
  // Мужчина в куртке у левой стены и женщина в платье с хвостом у правой
  npcs.push(createHumanoid({
    position: [-4.7, 0, -1.2], yaw: 1.13, seed: 3.1, armMode: 'crossed', bodyType: 'male', headTrack: true, hairStyle: 'ponytail',
    colors: {
      skin: [0.86, 0.64, 0.5], hair: [0.08, 0.07, 0.07],
      top: [0.16, 0.17, 0.2], bottom: [0.13, 0.2, 0.34], shoes: [0.07, 0.07, 0.08],
    },
  }));
  npcs.push(createHumanoid({
    position: [4.7, 0, -0.6], yaw: -1.24, seed: 5.6, bodyType: 'female', bareForearms: true, dress: true, headTrack: true, hairStyle: 'ponytail',
    colors: {
      skin: [0.91, 0.7, 0.56], hair: [0.3, 0.15, 0.07],
      top: [0.52, 0.16, 0.34], dress: [0.55, 0.18, 0.36], bottom: [0.55, 0.18, 0.36], shoes: [0.35, 0.1, 0.16],
    },
  }));
}

const scenes = { city: sceneCity, primitives: scenePrimitives, solar: sceneSolar, room: sceneRoom };
const titles = {
  city: 'Ночной город',
  primitives: 'Все примитивы',
  solar: 'Солнечная система',
  room: 'Комната — от третьего лица',
};

function loadScene(name) {
  scenes[name]();
  const panel = document.getElementById('panel');
document.getElementById('toggle-panel').addEventListener('click', (e) => {
  panel.hidden = !panel.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
});

document.querySelectorAll('[data-scene]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.scene === name);
  });
  document.getElementById('scene-title').textContent = titles[name];
}

// --- UI ---
// Стартуем сразу в комнате от третьего лица (как мобильный игровой экран)
loadScene('room');

const panel = document.getElementById('panel');
document.getElementById('toggle-panel').addEventListener('click', (e) => {
  panel.hidden = !panel.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
});

document.querySelectorAll('[data-scene]').forEach((btn) => {
  btn.addEventListener('click', () => loadScene(btn.dataset.scene));
});
document.getElementById('opt-rotate').addEventListener('change', (e) => {
  autoRotatePref = e.target.checked;
  engine.options.autoRotate = autoRotatePref;
});
document.getElementById('opt-wireframe').addEventListener('change', (e) => { engine.options.wireframe = e.target.checked; });
document.getElementById('opt-textures').addEventListener('change', (e) => { engine.options.useTextures = e.target.checked; });
document.getElementById('opt-lines').addEventListener('change', (e) => { engine.options.showLines = e.target.checked; });
document.getElementById('opt-pause').addEventListener('change', (e) => { engine.paused = e.target.checked; });
const lowPowerEl = document.getElementById('opt-lowpower');
if (engine.isCoarsePointer) {
  lowPowerEl.checked = true;
  engine.setQualityMode('low');
}
lowPowerEl.addEventListener('change', (e) => {
  engine.setQualityMode(e.target.checked ? 'low' : 'auto');
});
document.getElementById('speed').addEventListener('input', (e) => { engine.speed = parseFloat(e.target.value); });
document.getElementById('fov').addEventListener('input', (e) => { engine.camera.fov = parseFloat(e.target.value); });

// Виртуальный джойстик: тянем ручку в круге слева внизу, герой идёт в ту сторону
{
  let joyPointerId = null;
  let joyCenter = [0, 0];
  const JOY_MAX = 44;
  const setJoystick = (e) => {
    let dx = e.clientX - joyCenter[0];
    let dy = e.clientY - joyCenter[1];
    const len = Math.hypot(dx, dy);
    if (len > JOY_MAX) { dx = (dx / len) * JOY_MAX; dy = (dy / len) * JOY_MAX; }
    joystickKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    const dead = len < 6 ? 0 : 1;
    playerInput.x = (dx / JOY_MAX) * dead;
    playerInput.y = (dy / JOY_MAX) * dead;
  };
  joystickEl.addEventListener('pointerdown', (e) => {
    joyPointerId = e.pointerId;
    joystickEl.setPointerCapture(e.pointerId);
    const r = joystickEl.getBoundingClientRect();
    joyCenter = [r.left + r.width / 2, r.top + r.height / 2];
    setJoystick(e);
    e.preventDefault();
  });
  joystickEl.addEventListener('pointermove', (e) => {
    if (e.pointerId === joyPointerId) setJoystick(e);
  });
  const resetJoystick = (e) => {
    if (e.pointerId !== joyPointerId) return;
    joyPointerId = null;
    playerInput.x = 0; playerInput.y = 0;
    joystickKnobEl.style.transform = '';
  };
  joystickEl.addEventListener('pointerup', resetJoystick);
  joystickEl.addEventListener('pointercancel', resetJoystick);
}

// Подсказка «проведи по экрану справа» гаснет при первом вращении камеры
canvas.addEventListener('pointerdown', () => {
  if (currentScene === 'room') lookHintEl.classList.add('faded');
});

engine.onAction = (code) => {
  if (code === 'Digit1') loadScene('city');
  if (code === 'Digit2') loadScene('primitives');
  if (code === 'Digit3') loadScene('solar');
  if (code === 'Digit4') loadScene('room');
  if (code === 'Space') {
    engine.paused = !engine.paused;
    document.getElementById('opt-pause').checked = engine.paused;
  }
};

const statsEl = document.getElementById('stats');
let frameCounter = 0;
engine.onStats = (fps, triangles, objects) => {
  if (++frameCounter % 12 !== 0) return;
  statsEl.textContent = `${fps} FPS · ${(triangles / 1000).toFixed(1)}k треугольников · ${objects} объектов · рендер ${Math.round(engine.renderScale * 100)}%`;
};

engine.start();

