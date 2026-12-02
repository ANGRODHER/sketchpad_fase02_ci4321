// Árbol de escena n-ario. Cada nodo guarda su transformación LOCAL (relativa al padre) y su matriz de
// MUNDO, que se calcula recorriendo el árbol con una pila: mundo(hijo) = mundo(padre) * local(hijo).
// El orden importa: en local se escribe primero la traslación, luego la rotación y al final la escala.
import { mat4 } from 'gl-matrix';

export type RGBA = readonly [number, number, number, number];

export interface Mesh {
  vao: WebGLVertexArrayObject;
  indexCount: number;
}

export interface Material {
  color: RGBA; // color del material (con iluminación) o color plano (sin iluminación); modula la textura
  texture: WebGLTexture | null;
  lit: boolean; // false: se dibuja sin iluminación (cielo, arbustos, interfaz)
  /** Rectángulo de la textura [u0, v0, u1, v1] o repetición [su, sv]. Se aplica con la matriz de textura. */
  uvRect?: readonly [number, number, number, number];
  uvRepeat?: readonly [number, number];
  transparent?: boolean; // se dibuja al final, con mezcla alfa y de atrás hacia adelante
}

export class SceneNode {
  readonly local = mat4.create();
  readonly world = mat4.create();
  readonly children: SceneNode[] = [];
  parent: SceneNode | null = null;
  visible = true; // false oculta el nodo y todo su subárbol

  constructor(
    readonly name: string,
    public mesh: Mesh | null = null,
    public material: Material | null = null,
  ) {}

  add(...children: SceneNode[]): this {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
    return this;
  }
}

/** Recorre el árbol en profundidad con una pila explícita y actualiza la matriz de mundo de cada nodo. */
export function updateWorldMatrices(root: SceneNode): void {
  const stack: SceneNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.parent) mat4.multiply(node.world, node.parent.world, node.local);
    else mat4.copy(node.world, node.local);
    // Los hijos se apilan después de calcular al padre, así siempre leen una matriz ya actualizada.
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
}

/** Lista, en orden de recorrido, los nodos visibles que tienen malla. Un nodo oculto corta su subárbol. */
export function collectDrawables(root: SceneNode, out: SceneNode[]): SceneNode[] {
  out.length = 0;
  const stack: SceneNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (!node.visible) continue;
    if (node.mesh && node.material) out.push(node);
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  return out;
}

/** Posición de mundo del nodo (la columna de traslación de su matriz de mundo). */
export function worldPosition(node: SceneNode, out: [number, number, number]): [number, number, number] {
  out[0] = node.world[12];
  out[1] = node.world[13];
  out[2] = node.world[14];
  return out;
}