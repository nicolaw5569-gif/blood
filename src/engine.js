// Ядро движка: камера, ввод, игровой цикл и список объектов сцены.
import {
  deg2rad, clamp, matCompose, matIdentity, matLookAt, matMultiply, matPerspective, vecSub, extractFrustumPlanes, sphereVisible,
} from './math.js';
import { Renderer } from './renderer.js';

export class Engine {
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
