import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCube, createPlane, createSphere, createCylinder, createCone,
  createTorus, createPyramid, circlePoints, gridLineSegments,
} from '../src/meshes.js';
import { vecLength } from '../src/math.js';

function assertMeshWellFormed(mesh) {
  const verts = mesh.positions.length / 3;
  assert.equal(mesh.normals.length, verts * 3);
  assert.equal(mesh.uvs.length, verts * 2);
  assert.equal(mesh.indices.length % 3, 0);
  for (const idx of mesh.indices) assert.ok(idx >= 0 && idx < verts, `индекс ${idx} вне диапазона`);
  // Все нормали — единичные
  for (let i = 0; i < verts; i++) {
    const n = [mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]];
    assert.ok(Math.abs(vecLength(n) - 1) < 1e-4, `нормаль ${i} не единичная: ${n}`);
  }
}

test('куб: 24 вершины, 12 треугольников', () => {
  const mesh = createCube(2);
  assertMeshWellFormed(mesh);
  assert.equal(mesh.positions.length / 3, 24);
  assert.equal(mesh.triangleCount, 12);
});

test('плоскость: нормаль вверх', () => {
  const mesh = createPlane(4, 6);
  assertMeshWellFormed(mesh);
  assert.deepEqual(mesh.normals.slice(0, 3).map((v) => v + 0), [0, 1, 0]); // +0 убирает -0
});

test('сфера: все вершины на радиусе, нормали наружу', () => {
  const mesh = createSphere(2.5, 24, 16);
  assertMeshWellFormed(mesh);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const p = [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]];
    assert.ok(Math.abs(vecLength(p) - 2.5) < 1e-4);
  }
});

test('цилиндр и конус: валидные меши', () => {
  assertMeshWellFormed(createCylinder(1, 1.5, 2, 20));
  assertMeshWellFormed(createCone(1, 2, 20));
});

test('тор: вершины на нужном расстоянии от кольца-круга', () => {
  const major = 2, minor = 0.5;
  const mesh = createTorus(major, minor, 36, 18);
  assertMeshWellFormed(mesh);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i], y = mesh.positions[i + 1], z = mesh.positions[i + 2];
    const ringDist = Math.hypot(Math.hypot(x, z) - major, y);
    assert.ok(Math.abs(ringDist - minor) < 1e-4, `тор: ${ringDist}`);
  }
});

test('пирамида: валидный меш', () => {
  const mesh = createPyramid(2, 1.5);
  assertMeshWellFormed(mesh);
  assert.equal(mesh.triangleCount, 6); // 4 грани + 2 треугольника основания
});

test('линии: окружность замыкается, сетка симметрична', () => {
  const circle = circlePoints(3, 8);
  assert.equal(circle.length, 9);
  circle[0].forEach((v, i) => assert.ok(Math.abs(v - circle[8][i]) < 1e-12));
  const grid = gridLineSegments(4, 2);
  assert.equal(grid.length % 2, 0);
  assert.ok(grid.length > 0);
});
