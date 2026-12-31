// Точка входа: создаёт движок, строит три демо-сцены и вешает UI на панель.
import { Engine } from './engine.js';
import {
  createCube, createPlane, createSphere, createCylinder, createCone,
  createTorus, createPyramid, circlePoints, gridLineSegments,
} from './meshes.js';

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

const scenes = { city: sceneCity, primitives: scenePrimitives, solar: sceneSolar };
const titles = {
  city: 'Ночной город',
  primitives: 'Все примитивы',
  solar: 'Солнечная система',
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
loadScene('city');

const panel = document.getElementById('panel');
document.getElementById('toggle-panel').addEventListener('click', (e) => {
  panel.hidden = !panel.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
});

document.querySelectorAll('[data-scene]').forEach((btn) => {
  btn.addEventListener('click', () => loadScene(btn.dataset.scene));
});
document.getElementById('opt-rotate').addEventListener('change', (e) => { engine.options.autoRotate = e.target.checked; });
document.getElementById('opt-wireframe').addEventListener('change', (e) => { engine.options.wireframe = e.target.checked; });
document.getElementById('opt-textures').addEventListener('change', (e) => { engine.options.useTextures = e.target.checked; });
document.getElementById('opt-lines').addEventListener('change', (e) => { engine.options.showLines = e.target.checked; });
document.getElementById('opt-pause').addEventListener('change', (e) => { engine.paused = e.target.checked; });
document.getElementById('speed').addEventListener('input', (e) => { engine.speed = parseFloat(e.target.value); });
document.getElementById('fov').addEventListener('input', (e) => { engine.camera.fov = parseFloat(e.target.value); });

engine.onAction = (code) => {
  if (code === 'Digit1') loadScene('city');
  if (code === 'Digit2') loadScene('primitives');
  if (code === 'Digit3') loadScene('solar');
  if (code === 'Space') {
    engine.paused = !engine.paused;
    document.getElementById('opt-pause').checked = engine.paused;
  }
};

const statsEl = document.getElementById('stats');
let frameCounter = 0;
engine.onStats = (fps, triangles, objects) => {
  if (++frameCounter % 12 !== 0) return;
  statsEl.textContent = `${fps} FPS · ${(triangles / 1000).toFixed(1)}k треугольников · ${objects} объектов`;
};

engine.start();
