// WebGL-рендерер движка: шейдеры, буферы мешей, текстуры, освещение (forward, без теней).
import { matNormalMatrix } from './math.js';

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
export const defaultMaterial = {
  color: [1, 1, 1],
  emissive: [0, 0, 0],
  texture: null,
  useTexture: false,
  shininess: 32,
  specular: 0.35,
};

export class Renderer {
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
