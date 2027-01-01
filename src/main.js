// Точка входа: создаёт движок, строит три демо-сцены и вешает UI на панель.
import { Engine } from './engine.js';
import {
  createCube, createPlane, createSphere, createCylinder, createCone,
  createTorus, createPyramid, circlePoints, gridLineSegments,
} from './meshes.js';
import { matMultiply, matTranslation, matRotationX, matRotationY, matRotationZ, matScaling, clamp, angleLerp, shortestAngleDelta,
  matMultiplyInto, matTranslationInto, matRotationXInto, matRotationYInto, matRotationZInto, matScalingInto } from './math.js';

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
