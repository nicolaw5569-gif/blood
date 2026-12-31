// Генераторы примитивов. Каждый меш: { positions, normals, uvs, indices }
// (раздельные массивы; рендерер сам сплетает их в interleaved-буфер).
import { vecCross, vecSub, vecNormalize } from './math.js';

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
export function createCube(size = 1) {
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
export function createPlane(w = 1, d = 1, repeat = 1) {
  const b = new MeshBuilder();
  const r = repeat;
  b.quad(
    [-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2], [-w / 2, 0, -d / 2],
    [[0, 0], [r, 0], [r, r], [0, r]],
  );
  return b.build();
}

export function createSphere(radius = 1, widthSeg = 32, heightSeg = 24) {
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
export function createCylinder(topRadius = 1, bottomRadius = 1, height = 2, radialSeg = 32) {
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

export function createCone(radius = 1, height = 2, radialSeg = 32) {
  return createCylinder(0, radius, height, radialSeg);
}

export function createTorus(majorRadius = 1, minorRadius = 0.35, radialSeg = 48, tubularSeg = 24) {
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
export function createPyramid(base = 1, height = 1) {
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
export function circlePoints(radius, segments = 96, y = 0) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    pts.push([Math.cos(t) * radius, y, Math.sin(t) * radius]);
  }
  return pts;
}

/** Сегменты сетки пола: пары точек [-size..size] с шагом `step` в плоскостях X и Z. */
export function gridLineSegments(size = 20, step = 2) {
  const lines = [];
  for (let v = -size; v <= size; v += step) {
    lines.push([-size, 0, v], [size, 0, v]);
    lines.push([v, 0, -size], [v, 0, size]);
  }
  return lines;
}
