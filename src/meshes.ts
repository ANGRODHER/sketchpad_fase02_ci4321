// Generadores de mallas con formato intercalado: x, y, z, nx, ny, nz, u, v (8 floats por vértice).
// Todas las mallas son de tamaño unitario: el tamaño real se da con scale en la matriz del nodo.

export interface MeshData {
  vertices: Float32Array;
  indices: Uint16Array;
}

type V3 = readonly [number, number, number];
type V2 = readonly [number, number];

/**
 * Constructor de mallas con caras planas. addTri y addQuad reciben la normal hacia afuera y
 * ordenan los vértices para que el triángulo quede antihorario visto desde afuera (necesario para CULL_FACE).
 */
class MeshBuilder {
  private vertices: number[] = [];
  private indices: number[] = [];

  private vertex(p: V3, n: V3, uv: V2): number {
    this.vertices.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]);
    return this.vertices.length / 8 - 1;
  }

  /** Producto cruz (b - a) x (c - a) comparado con la normal: si apunta al revés se invierte el orden. */
  private isCounterClockwise(a: V3, b: V3, c: V3, n: V3): boolean {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    return cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0;
  }

  addTri(a: V3, b: V3, c: V3, n: V3, uvA: V2, uvB: V2, uvC: V2): void {
    const ia = this.vertex(a, n, uvA);
    const ib = this.vertex(b, n, uvB);
    const ic = this.vertex(c, n, uvC);
    if (this.isCounterClockwise(a, b, c, n)) this.indices.push(ia, ib, ic);
    else this.indices.push(ia, ic, ib);
  }

  /** Cuadrilátero a-b-c-d en orden de recorrido, con UV (0,0) (1,0) (1,1) (0,1). */
  addQuad(a: V3, b: V3, c: V3, d: V3, n: V3): void {
    const ia = this.vertex(a, n, [0, 0]);
    const ib = this.vertex(b, n, [1, 0]);
    const ic = this.vertex(c, n, [1, 1]);
    const id = this.vertex(d, n, [0, 1]);
    if (this.isCounterClockwise(a, b, c, n)) this.indices.push(ia, ib, ic, ia, ic, id);
    else this.indices.push(ia, ic, ib, ia, id, ic);
  }

  build(): MeshData {
    return { vertices: new Float32Array(this.vertices), indices: new Uint16Array(this.indices) };
  }
}

/** Cubo unitario centrado en el origen (de -0.5 a 0.5). 4 vértices por cara para tener normales y UV propias. */
export function createBoxData(): MeshData {
  const b = new MeshBuilder();
  const h = 0.5;
  b.addQuad([-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h], [0, 0, 1]); // +Z
  b.addQuad([h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h], [0, 0, -1]); // -Z
  b.addQuad([h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h], [1, 0, 0]); // +X
  b.addQuad([-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h], [-1, 0, 0]); // -X
  b.addQuad([-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h], [0, 1, 0]); // +Y
  b.addQuad([-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h], [0, -1, 0]); // -Y
  return b.build();
}

/**
 * Cuña (prisma triangular) unitaria: el triángulo de la sección está en el plano yz con vértices
 * (y=0, z=0), (y=0, z=-1) y (y=1, z=0); se extiende en x de -0.5 a 0.5. Es el blindaje frontal inclinado.
 */
export function createWedgeData(): MeshData {
  const b = new MeshBuilder();
  const h = 0.5;
  const s = Math.SQRT1_2;
  // Tapas triangulares a los lados.
  for (const x of [-h, h]) {
    b.addTri([x, 0, 0], [x, 0, -1], [x, 1, 0], [Math.sign(x), 0, 0], [1, 0], [0, 0], [1, 1]);
  }
  b.addQuad([-h, 0, 0], [h, 0, 0], [h, 0, -1], [-h, 0, -1], [0, -1, 0]); // fondo
  b.addQuad([-h, 0, 0], [h, 0, 0], [h, 1, 0], [-h, 1, 0], [0, 0, 1]); // trasera (pegada al casco)
  b.addQuad([-h, 0, -1], [h, 0, -1], [h, 1, 0], [-h, 1, 0], [0, s, -s]); // rampa
  return b.build();
}

/** Cuadrado unitario en el plano xy con normal +Z. center = true lo centra; si no, va de 0 a 1 (HUD). */
export function createQuadData(center: boolean): MeshData {
  const b = new MeshBuilder();
  const o = center ? -0.5 : 0;
  b.addQuad([o, o, 0], [o + 1, o, 0], [o + 1, o + 1, 0], [o, o + 1, 0], [0, 0, 1]);
  return b.build();
}

/** Billboard: cuadrado de ancho 1 y alto 1 con la base en y = 0, centrado en x, normal +Z. */
export function createBillboardData(): MeshData {
  const b = new MeshBuilder();
  const a: V3 = [-0.5, 0, 0];
  const pB: V3 = [0.5, 0, 0];
  const c: V3 = [0.5, 1, 0];
  const d: V3 = [-0.5, 1, 0];
  const n: V3 = [0, 0, 1];

  // Dos triángulos con UV de (0, 0) a (1, 1)
  b.addTri(a, pB, c, n, [0, 0], [1, 0], [1, 1]);
  b.addTri(a, c, d, n, [0, 0], [1, 1], [0, 1]);
  return b.build();
}

/** Plano horizontal de size x size centrado en el origen, normal +Y. Las UV van de 0 a 1: la repetición se da con la matriz de textura. */
export function createPlaneData(size: number): MeshData {
  const b = new MeshBuilder();
  const h = size / 2;
  b.addQuad([-h, 0, h], [h, 0, h], [h, 0, -h], [-h, 0, -h], [0, 1, 0]);
  return b.build();
}

/** Cara del skybox: cuadrado en z = -0.5 que mira hacia el centro (+Z). Las 6 caras se obtienen rotándolo. */
export function createSkyFaceData(repeat: number): MeshData {
  const b = new MeshBuilder();
  const a: V3 = [-0.5, -0.5, -0.5];
  const pB: V3 = [0.5, -0.5, -0.5];
  const c: V3 = [0.5, 0.5, -0.5];
  const d: V3 = [-0.5, 0.5, -0.5];
  const n: V3 = [0, 0, 1];
  // Si usas addQuad fijo (0..1), puedes armar dos triángulos con addTri pasando uvA..uvC escalados por `repeat`.
  b.addTri(a, pB, c, n, [0, 0], [repeat, 0], [repeat, repeat]);
  b.addTri(a, c, d, n, [0, 0], [repeat, repeat], [0, repeat]);
  return b.build();
}

/**
 * Anillo triangular (el "anillo de Saturno" del tanque): un triángulo hueco y plano en el plano xz,
 * con un poco de grosor en y. outer = radio del triángulo exterior, inner = del interior (radio = distancia del centro a un vértice).
 */
export function createTriangleRingData(outer: number, inner: number, thickness: number): MeshData {
  const b = new MeshBuilder();
  const h = thickness / 2;
  const corner = (r: number, k: number, y: number): V3 => {
    const a = Math.PI / 2 + (k * 2 * Math.PI) / 3;
    return [r * Math.cos(a), y, -r * Math.sin(a)];
  };
  for (let k = 0; k < 3; k++) {
    const n = (k + 1) % 3;
    // Caras de arriba y de abajo: un trapecio por lado del triángulo.
    b.addQuad(corner(outer, k, h), corner(outer, n, h), corner(inner, n, h), corner(inner, k, h), [0, 1, 0]);
    b.addQuad(corner(outer, k, -h), corner(outer, n, -h), corner(inner, n, -h), corner(inner, k, -h), [0, -1, 0]);
    // Normal del lado: perpendicular al lado, hacia afuera (dirección al punto medio del lado).
    const mid = corner(1, k, 0);
    const midN = corner(1, n, 0);
    const len = Math.hypot(mid[0] + midN[0], mid[2] + midN[2]);
    const out: V3 = [(mid[0] + midN[0]) / len, 0, (mid[2] + midN[2]) / len];
    const inward: V3 = [-out[0], 0, -out[2]];
    b.addQuad(corner(outer, k, -h), corner(outer, n, -h), corner(outer, n, h), corner(outer, k, h), out);
    b.addQuad(corner(inner, k, -h), corner(inner, n, -h), corner(inner, n, h), corner(inner, k, h), inward);
  }
  return b.build();
}