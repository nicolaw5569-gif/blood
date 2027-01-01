import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  vecAdd, vecSub, vecCross, vecDot, vecLength, vecNormalize,
  matIdentity, matMultiply, matPerspective, matLookAt, matCompose, transformPoint,
  deg2rad, shortestAngleDelta, angleLerp, matMultiplyInto, matTranslationInto,
  matRotationYInto, extractFrustumPlanes, sphereVisible, matScalingInto,
} from '../src/math.js';

const approx = (a, b, eps = 1e-5) => Math.abs(a - b) < eps;
function assertVecNear(actual, expected, eps = 1e-5) {
  assert.equal(actual.length, expected.length);
  actual.forEach((v, i) => assert.ok(approx(v, expected[i], eps), `${v} ≈ ${expected[i]}`));
}

test('векторы: add/sub/dot/cross', () => {
  assert.deepEqual(vecAdd([1, 2, 3], [4, 5, 6]), [5, 7, 9]);
  assert.deepEqual(vecSub([4, 5, 6], [1, 2, 3]), [3, 3, 3]);
  assert.equal(vecDot([1, 2, 3], [4, 5, 6]), 32);
  assert.deepEqual(vecCross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  assert.deepEqual(vecCross([0, 1, 0], [1, 0, 0]), [0, 0, -1]);
});

test('векторы: длина и нормализация', () => {
  assert.equal(vecLength([3, 4, 0]), 5);
  assertVecNear(vecNormalize([0, 3, 0]), [0, 1, 0]);
  assert.deepEqual(vecNormalize([0, 0, 0]), [0, 0, 0]); // нулевой вектор не падает в NaN
});

test('матрицы: identity не меняет точку', () => {
  assertVecNear(transformPoint(matIdentity(), [1, 2, 3]), [1, 2, 3]);
});

test('матрицы: compose = перенос + поворот + масштаб', () => {
  // Поворот на 90° вокруг Y: точка +X уходит в -Z; затем масштаб и перенос
  const m = matCompose([10, 0, 0], [0, Math.PI / 2, 0], [2, 2, 2]);
  assertVecNear(transformPoint(m, [1, 0, 0]), [10, 0, -2]);
  const moved = matCompose([1, 2, 3]);
  assertVecNear(transformPoint(moved, [0, 0, 0]), [1, 2, 3]);
});

test('матрицы: умножение согласованно с transformPoint', () => {
  const a = matCompose([1, 0, 0], [0.3, 0.5, 0], [1, 1, 1]);
  const b = matCompose([0, 2, 0], [0, 0, 0.2], [2, 1, 1]);
  const p = [0.5, -1, 2];
  assertVecNear(transformPoint(matMultiply(a, b), p), transformPoint(a, transformPoint(b, p)));
});

test('камера: lookAt ставит мир перед камерой', () => {
  const view = matLookAt([0, 0, 5], [0, 0, 0], [0, 1, 0]);
  assertVecNear(transformPoint(view, [0, 0, 0]), [0, 0, -5]);
});

test('углы: кратчайшая разница и интерполяция через границу ±π', () => {
  assert.ok(Math.abs(shortestAngleDelta(0.1, Math.PI * 2 - 0.1) - (-0.2)) < 1e-9);
  assert.ok(Math.abs(shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1) - 0.2) < 1e-9);
  assert.ok(Math.abs(angleLerp(0, Math.PI / 2, 0.5) - Math.PI / 4) < 1e-9);
  // Поворот через 180° не идёт длинным путём в обратную сторону
  assert.ok(Math.abs(shortestAngleDelta(0, Math.PI) - Math.PI) < 1e-9);
});

test('Into-версии матриц совпадают с обычными и не аллоцируют', () => {
  const a = matCompose([1, 2, 3], [0.2, 0.9, 0], [1, 1, 1]);
  const b = matCompose([0, 1, 0], [0, 0, 0.3], [2, 1, 0.5]);
  const out = new Float32Array(16);
  matMultiplyInto(out, a, b);
  assertVecNear(Array.from(out), Array.from(matMultiply(a, b)));
  const tr = new Float32Array(16);
  matTranslationInto(tr, 5, 6, 7);
  assertVecNear(transformPoint(tr, [0, 0, 0]), [5, 6, 7]);
  const rot = new Float32Array(16);
  matRotationYInto(rot, Math.PI / 2);
  assertVecNear(transformPoint(rot, [1, 0, 0]), [0, 0, -1]);
  const sc = new Float32Array(16);
  matScalingInto(sc, 2, 3, 4);
  assertVecNear(transformPoint(sc, [1, 1, 1]), [2, 3, 4]);
});

test('фрустум: точка перед камерой видна, позади и далеко — нет', () => {
  const viewProj = matMultiply(matPerspective(deg2rad(60), 1, 0.1, 100), matIdentity());
  const planes = extractFrustumPlanes(viewProj);
  assert.ok(sphereVisible(planes, [0, 0, -5], 0.5));       // перед камерой
  assert.ok(!sphereVisible(planes, [0, 0, 5], 0.5));        // позади
  assert.ok(!sphereVisible(planes, [0, 0, -500], 1));       // за far
  assert.ok(!sphereVisible(planes, [50, 0, -5], 0.5));      // сбоку вне кадра
  assert.ok(sphereVisible(planes, [0, 0, -5], 50));         // большая сфера пересекает кадр
});

test('перспектива: центр экрана не смещается, ближняя плоскость корректна', () => {
  const proj = matPerspective(deg2rad(60), 16 / 9, 0.1, 100);
  assertVecNear(transformPoint(proj, [0, 0, -0.1]), [0, 0, -1]);
  assertVecNear(transformPoint(proj, [0, 0, -100]), [0, 0, 1]);
});
