// Texturas procedurales: cada función llena un arreglo RGBA en código 
// y createTexture lo sube a la GPU. La fila 0 del arreglo es v = 0 (abajo), como lee WebGL sin UNPACK_FLIP_Y.
import { mat4, vec3 } from 'gl-matrix';

export interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface TextureOptions {
  repeat?: boolean; // REPEAT en lugar de CLAMP_TO_EDGE
  nearest?: boolean; // filtro NEAREST sin mipmaps (fuente de pixeles)
}

export function createTexture(gl: WebGL2RenderingContext, pixels: Pixels, options: TextureOptions = {}): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pixels.width, pixels.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels.data);
  const wrap = options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (options.nearest) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  } else {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

export interface ImageTextureOptions extends TextureOptions {
  flipY?: boolean;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`No se pudo cargar la textura: ${src}`));
    img.src = src;
  });
}

export function createTextureFromImage(gl: WebGL2RenderingContext, image: TexImageSource, options: ImageTextureOptions = {}): WebGLTexture {
  const texture = gl.createTexture()!;
  const prevFlipY = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, options.flipY ?? false);

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

  const wrap = options.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);

  if (options.nearest) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  } else {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, prevFlipY);
  return texture;
}

// ---------------------------------------------------------------------------
// Utilidades: ruido de valor con semilla, repetible (tileable) para que las texturas no tengan costuras.
// ---------------------------------------------------------------------------

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function hash3(x: number, y: number, z: number, seed: number): number {
  return hash2(x + Math.imul(z, 1597334677), y, seed);
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);

/** Ruido de valor 2D que se repite cada period celdas. */
function noise2(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const w = (v: number) => ((v % period) + period) % period;
  const a = hash2(w(x0), w(y0), seed);
  const b = hash2(w(x0 + 1), w(y0), seed);
  const c = hash2(w(x0), w(y0 + 1), seed);
  const d = hash2(w(x0 + 1), w(y0 + 1), seed);
  return mix(mix(a, b, fx), mix(c, d, fx), fy);
}

/** Suma de octavas de noise2. u, v en [0, 1); el resultado se repite en ambos ejes. */
function fbm2(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(u * period, v * period, period, seed + i);
    total += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / total;
}

function noise3(x: number, y: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const fz = smooth(z - z0);
  const c = (dx: number, dy: number, dz: number) => hash3(x0 + dx, y0 + dy, z0 + dz, seed);
  const a = mix(mix(c(0, 0, 0), c(1, 0, 0), fx), mix(c(0, 1, 0), c(1, 1, 0), fx), fy);
  const b = mix(mix(c(0, 0, 1), c(1, 0, 1), fx), mix(c(0, 1, 1), c(1, 1, 1), fx), fy);
  return mix(a, b, fz);
}

function fbm3(x: number, y: number, z: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * f, y * f, z * f, seed + i);
    total += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / total;
}

/** Crea un arreglo y lo llena llamando a shade(u, v, x, y) por pixel. shade devuelve RGBA en [0, 1]. */
function generate(
  width: number,
  height: number,
  shade: (u: number, v: number, x: number, y: number) => readonly [number, number, number, number],
): Pixels {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = shade((x + 0.5) / width, (y + 0.5) / height, x, y);
      const i = (y * width + x) * 4;
      data[i] = Math.round(clamp01(c[0]) * 255);
      data[i + 1] = Math.round(clamp01(c[1]) * 255);
      data[i + 2] = Math.round(clamp01(c[2]) * 255);
      data[i + 3] = Math.round(clamp01(c[3]) * 255);
    }
  }
  return { width, height, data };
}

// ---------------------------------------------------------------------------
// Texturas de la escena
// ---------------------------------------------------------------------------

/** Pasto con manchas de tierra. Se repite sin costuras. */
export function grassPixels(): Pixels {
  return generate(256, 256, (u, v) => {
    const n = fbm2(u, v, 8, 5, 11);
    const patch = fbm2(u, v, 3, 3, 23);
    const blade = hash2(Math.floor(u * 256), Math.floor(v * 256), 7);
    const g = 0.75 + 0.5 * n + (blade - 0.5) * 0.25;
    let r = 0.22 * g;
    let gg = 0.42 * g;
    let b = 0.14 * g;
    const dirt = clamp01((patch - 0.58) * 6);
    r = mix(r, 0.42 * g, dirt);
    gg = mix(gg, 0.33 * g, dirt);
    b = mix(b, 0.2 * g, dirt);
    return [r, gg, b, 1];
  });
}

/** Caja de madera: marco, tablas horizontales, travesaño diagonal y veta. */
export function cratePixels(): Pixels {
  const size = 256;
  const frame = 26;
  return generate(size, size, (u, v, x, y) => {
    const grain = fbm2(u * 0.25, v * 4, 8, 4, 31);
    let shade = 0.8 + 0.35 * (grain - 0.5);
    const inFrame = x < frame || y < frame || x >= size - frame || y >= size - frame;
    const diagonal = Math.abs(x - y) < frame * 0.7;
    if (!inFrame && !diagonal) {
      // Tablas horizontales separadas por una ranura oscura.
      const plank = Math.floor((y - frame) / ((size - 2 * frame) / 4));
      shade *= 0.85 + 0.1 * hash2(plank, 0, 5);
      if ((y - frame) % ((size - 2 * frame) / 4) < 3) shade *= 0.45;
    } else {
      shade *= 1.08;
    }
    // Clavos en las esquinas del marco.
    const nail = [frame / 2, size - frame / 2].some((cx) =>
      [frame / 2, size - frame / 2].some((cy) => (x - cx) ** 2 + (y - cy) ** 2 < 16),
    );
    if (nail) return [0.25, 0.25, 0.27, 1];
    // Borde oscuro entre marco y tablas.
    const edge = (x >= frame - 2 && x < frame + 1) || (y >= frame - 2 && y < frame + 1) ||
      (x >= size - frame - 1 && x < size - frame + 2) || (y >= size - frame - 1 && y < size - frame + 2);
    if (edge) shade *= 0.55;
    return [0.62 * shade, 0.43 * shade, 0.22 * shade, 1];
  });
}

/** Ladrillos rojizos con mortero gris. Se repite sin costuras (4 hileras de 4 ladrillos). */
export function brickPixels(): Pixels {
  const size = 256;
  const rowH = size / 8;
  const brickW = size / 4;
  const mortar = 4;
  return generate(size, size, (u, v, x, y) => {
    const row = Math.floor(y / rowH);
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    const bx = (x + offset) % size;
    const col = Math.floor(bx / brickW);
    const inMortar = y % rowH < mortar || bx % brickW < mortar;
    const n = fbm2(u, v, 16, 3, 41);
    if (inMortar) {
      const m = 0.6 + 0.2 * n;
      return [m, m, m * 0.95, 1];
    }
    const tone = 0.75 + 0.3 * hash2(col, row, 3) + 0.25 * (n - 0.5);
    return [0.62 * tone, 0.28 * tone, 0.2 * tone, 1];
  });
}

/** Camuflaje claro en tonos grises: el color del tanque (tecla V) lo tiñe por modulación (GL_MODULATE). */
export function camoPixels(): Pixels {
  return generate(256, 256, (u, v) => {
    const a = fbm2(u, v, 4, 4, 51);
    const b = fbm2(u, v, 4, 4, 77);
    let s = 1.0;
    if (a > 0.55) s = 0.72;
    if (b > 0.58) s = 0.55;
    s *= 0.92 + 0.12 * fbm2(u, v, 32, 2, 13);
    return [s, s, s, 1];
  });
}

/** Oruga: eslabones oscuros que se repiten a lo largo de v. */
export function trackPixels(): Pixels {
  return generate(64, 64, (u, _v, _x, y) => {
    const link = y % 16 < 3 ? 0.35 : 0.75;
    const rim = u < 0.1 || u > 0.9 ? 0.6 : 1;
    const s = link * rim * (0.9 + 0.2 * hash2(Math.floor(u * 64), y, 9));
    return [0.2 * s, 0.2 * s, 0.2 * s, 1];
  });
}

/** Objetivo: franjas rojas y blancas por latitud, como un globo de práctica. */
export function targetPixels(): Pixels {
  return generate(128, 128, (_u, v) => {
    const band = Math.floor(v * 8) % 2 === 0;
    return band ? [0.95, 0.25, 0.15, 1] : [0.97, 0.95, 0.9, 1];
  });
}

/** Arbusto: hojas circulares sobre fondo transparente (alfa 0). Sirve para el billboard cilíndrico. */
export function bushPixels(): Pixels {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  // Fondo: verde oscuro transparente, para que el filtrado no oscurezca los bordes.
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 40;
    data[i * 4 + 1] = 80;
    data[i * 4 + 2] = 30;
    data[i * 4 + 3] = 0;
  }
  // Hojas: círculos dentro de una media elipse apoyada en v = 0. Las de atrás (primeras) son más oscuras.
  const leaves = 420;
  for (let k = 0; k < leaves; k++) {
    const t = k / leaves;
    const angle = hash2(k, 1, 91) * Math.PI;
    const dist = Math.sqrt(hash2(k, 2, 91));
    const cx = size / 2 + Math.cos(angle) * dist * size * 0.46;
    const cy = 4 + Math.sin(angle) * dist * size * 0.8;
    const radius = 3 + hash2(k, 3, 91) * 5;
    const light = 0.45 + 0.55 * t + 0.15 * (hash2(k, 4, 91) - 0.5);
    for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(size - 1, Math.ceil(cy + radius)); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(size - 1, Math.ceil(cx + radius)); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d > radius) continue;
        const rim = d > radius - 1.2 ? 0.75 : 1; // borde de la hoja un poco más oscuro
        const i = (y * size + x) * 4;
        data[i] = Math.round(255 * clamp01(0.2 * light * rim));
        data[i + 1] = Math.round(255 * clamp01(0.55 * light * rim));
        data[i + 2] = Math.round(255 * clamp01(0.16 * light * rim));
        data[i + 3] = 255;
      }
    }
  }
  return { width: size, height: size, data };
}

// ---------------------------------------------------------------------------
// Skybox: 6 caras. Cada texel se convierte en la dirección de mundo que ve, así las caras empatan sin costuras.
// ---------------------------------------------------------------------------

/** Rotación de cada cara del skybox. La cara base está en z = -0.5 y mira al centro. Orden: frente, derecha, atrás, izquierda, arriba, abajo. */
export function skyFaceRotations(): mat4[] {
  const r = (fn: (m: mat4) => void) => {
    const m = mat4.create();
    fn(m);
    return m;
  };
  return [
    r(() => {}),
    r((m) => mat4.fromYRotation(m, -Math.PI / 2)),
    r((m) => mat4.fromYRotation(m, Math.PI)),
    r((m) => mat4.fromYRotation(m, Math.PI / 2)),
    r((m) => mat4.fromXRotation(m, Math.PI / 2)),
    r((m) => mat4.fromXRotation(m, -Math.PI / 2)),
  ];
}

/** Color del cielo en una dirección: degradado horizonte-cenit, sol y nubes de ruido 3D. */
function skyColor(d: vec3, sun: vec3): readonly [number, number, number, number] {
  const y = d[1];
  if (y < 0) {
    // Bajo el horizonte: neblina que se oscurece (normalmente lo tapa el suelo).
    const t = clamp01(-y * 3);
    return [mix(0.78, 0.45, t), mix(0.84, 0.52, t), mix(0.88, 0.45, t), 1];
  }
  const t = Math.pow(y, 0.6);
  let r = mix(0.8, 0.3, t);
  let g = mix(0.88, 0.55, t);
  let b = mix(0.97, 0.92, t);
  // Sol: disco y halo alrededor de la dirección de la luz.
  const cosSun = vec3.dot(d, sun);
  const glow = Math.pow(clamp01(cosSun), 64) * 0.5 + (cosSun > 0.9985 ? 1 : 0);
  r += glow;
  g += glow * 0.95;
  b += glow * 0.8;
  // Nubes: se proyectan sobre un plano alto para que se aplanen hacia el horizonte.
  const k = 1 / (y + 0.15);
  const n = fbm3(d[0] * k * 1.5, 0.3, d[2] * k * 1.5, 5, 61);
  const cloud = clamp01((n - 0.5) * 3.5) * clamp01(y * 6);
  r = mix(r, 0.97, cloud);
  g = mix(g, 0.97, cloud);
  b = mix(b, 0.98, cloud);
  return [r, g, b, 1];
}

/** Texturas de las 6 caras, en el orden de skyFaceRotations. */
export function skyPixels(sunDirection: readonly [number, number, number]): Pixels[] {
  const sun = vec3.normalize(vec3.create(), sunDirection);
  const size = 256;
  const local = vec3.create();
  const dir = vec3.create();
  return skyFaceRotations().map((rotation) =>
    generate(size, size, (u, v) => {
      vec3.set(local, u - 0.5, v - 0.5, -0.5);
      vec3.transformMat4(dir, local, rotation);
      vec3.normalize(dir, dir);
      return skyColor(dir, sun);
    }),
  );
}

// ---------------------------------------------------------------------------
// Texturas de la interfaz
// ---------------------------------------------------------------------------

/** Rectángulo blanco con esquinas redondeadas y borde suave. El color del nodo lo tiñe y le da transparencia. */
export function panelPixels(): Pixels {
  const size = 64;
  const radius = 14;
  return generate(size, size, (_u, _v, x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    const cx = Math.min(Math.max(px, radius), size - radius);
    const cy = Math.min(Math.max(py, radius), size - radius);
    const d = Math.hypot(px - cx, py - cy);
    const alpha = clamp01(radius - d);
    const border = d > radius - 3 ? 1 : 0.85; // borde un poco más claro
    return [border, border, border, alpha];
  });
}

/** Mira: anillo, cruz con hueco central y punto. Blanca con contorno oscuro para verse sobre cualquier fondo. */
export function crosshairPixels(): Pixels {
  const size = 64;
  const c = size / 2;
  return generate(size, size, (_u, _v, x, y) => {
    const px = x + 0.5 - c;
    const py = y + 0.5 - c;
    const d = Math.hypot(px, py);
    const ring = Math.abs(d - 20) < 1.5;
    const lineX = Math.abs(py) < 1.5 && Math.abs(px) > 8 && Math.abs(px) < 30;
    const lineY = Math.abs(px) < 1.5 && Math.abs(py) > 8 && Math.abs(py) < 30;
    const dot = d < 2.5;
    if (ring || lineX || lineY || dot) return [1, 1, 1, 1];
    const outline = Math.abs(d - 20) < 3 || (Math.abs(py) < 3 && Math.abs(px) > 6.5 && Math.abs(px) < 31.5) ||
      (Math.abs(px) < 3 && Math.abs(py) > 6.5 && Math.abs(py) < 31.5) || d < 4;
    return outline ? [0, 0, 0, 0.55] : [0, 0, 0, 0];
  });
}

/** Barra del indicador de fuerza: degradado vertical con borde. El color del nodo dice si está encendida. */
export function barPixels(): Pixels {
  const w = 32;
  const h = 64;
  return generate(w, h, (_u, v, x, y) => {
    if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) return [0.15, 0.15, 0.15, 1];
    const s = 0.7 + 0.3 * v;
    return [s, s, s, 1];
  });
}