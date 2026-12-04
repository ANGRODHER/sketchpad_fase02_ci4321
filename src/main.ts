// Fase 2: tanque flotante futurista con árbol de escena jerárquico, movimiento completo y tres cámaras.
import './style.css';
import { mat3, mat4, vec3 } from 'gl-matrix';
import { ATTRIB, createFixedFunction, LIGHTING, TEXTURE_2D, TEXTURE_UNIT } from './vendor/ff/ff';
import {
  ARENA_LIMIT,
  BARREL_LENGTH,
  BARREL_PIVOT_Y,
  BARREL_RADIUS,
  BULLET_RADIUS,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CLEAR_COLOR,
  COLORS,
  DOME_RADIUS,
  ELEVATION_INITIAL_DEG,
  ELEVATION_MAX_DEG,
  ELEVATION_MIN_DEG,
  ELEVATION_SPEED_DEG,
  ENEMY_BARREL_LENGTH,
  ENEMY_BASE_HEIGHT,
  ENEMY_BASE_RADIUS,
  ENEMY_HEAD_RADIUS,
  ENEMY_POSITIONS,
  ENEMY_TURN_SPEED_DEG,
  FAR,
  FIRST_PERSON_PREVIEW_SKIP,
  FLOOR_REPEAT,
  FOV,
  GROUND_SIZE,
  HOVER_AMPLITUDE,
  HOVER_FREQUENCY,
  HOVER_HEIGHT,
  HULL_SIZE,
  NEAR,
  NORMAL_OFFSET_BYTES,
  NOSE_LENGTH,
  PREVIEW_POINTS_COUNT,
  PREVIEW_RADIUS,
  RING_COUNTER_SPIN,
  RING_INNER,
  RING_LAG,
  RING_OUTER,
  RING_RESPONSE,
  RING_THICKNESS,
  RING_TILT_MAX_DEG,
  RING_TILT_PER_SPEED_DEG,
  RING_TILT_PER_TURN_DEG,
  SIM_STEP,
  SKYBOX_SIZE,
  SKY_REPEAT,
  STRIDE_BYTES,
  TANK_COLORS,
  TANK_HALF_EXTENT,
  TANK_SPEED,
  TANK_START,
  TANK_TURN_SPEED_DEG,
  TARGET_POSITIONS,
  TARGET_RADIUS,
  THIRD_PERSON_DISTANCE,
  THIRD_PERSON_HEIGHT,
  THRUSTER_RADIUS,
  TOP_DOWN_HEIGHT,
  TURRET_HEIGHT,
  TURRET_RADIUS,
  TURRET_TURN_SPEED_DEG,
  UV_OFFSET_BYTES,
} from './constants';
import type { RGBA } from './constants';
import { createSphereData } from './spheres';
import { createCylinderData } from './cylinders';
import { createBoxData, createBillboardData, createSkyFaceData, createPlaneData, createQuadData, createTriangleRingData, createWedgeData } from './meshes';
import { Hud } from './hud';
import type { MeshData } from './meshes';
import { SceneNode, collectDrawables, updateWorldMatrices } from './scene';
import type { Material, Mesh } from './scene';
import {
  aabbFromCenter,
  bulletBox,
  createFlight,
  flightPosition,
  hitsTarget,
  intersectAABB,
  touchesGround,
  trajectoryPoints,
} from './physics';
import type { AABB, Flight, PowerLevel, Vec3 } from './physics';
import { loadImage, createTextureFromImage } from './textures';
import skyboxUrl from './textures/skybox_bright.png?url';
import tankTextureUrl from './textures/tank.png?url';
import evilTowerUrl from './textures/evil_tower.png?url';
import evilTower2Url from './textures/evil_tower2.png?url';
import evilRootsUrl from './textures/evil_roots.png?url';
import evilRoots2Url from './textures/evil_roots2.png?url';
import floorAlienUrl from './textures/floor_alien.png?url';
import corruptedFloorUrl from './textures/corruption.png';
import tree1Url from './textures/tree1.png?url';
import tree2Url from './textures/tree2.png?url';
import flowerGood1Url from './textures/flower_good1.png?url';
import flowerGood2Url from './textures/flower_good2.png?url';
import flowerGood3Url from './textures/flower_good3.png?url';
import flowerBad1Url from './textures/flower_bad1.png?url';
import flowerBad2Url from './textures/flower_bad2.png?url';
import flowerBad3Url from './textures/flower_bad3.png?url';

type FF = ReturnType<typeof createFixedFunction>;

const MAX_DT = 0.1; // segundos
const DEG = Math.PI / 180;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

// ---------------------------------------------------------------------------
// WebGL: contexto, mallas (VAO) y estado fijo
// ---------------------------------------------------------------------------

function getContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('WebGL2 is not available.');
  return gl;
}

/** Sube los datos de una malla y arma su VAO con posición, normal y UV en los slots de FF. */
function createMesh(gl: WebGL2RenderingContext, data: MeshData): Mesh {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(ATTRIB.POSITION);
  gl.vertexAttribPointer(ATTRIB.POSITION, 3, gl.FLOAT, false, STRIDE_BYTES, 0);
  gl.enableVertexAttribArray(ATTRIB.NORMAL);
  gl.vertexAttribPointer(ATTRIB.NORMAL, 3, gl.FLOAT, false, STRIDE_BYTES, NORMAL_OFFSET_BYTES);
  gl.enableVertexAttribArray(ATTRIB.UV);
  gl.vertexAttribPointer(ATTRIB.UV, 2, gl.FLOAT, false, STRIDE_BYTES, UV_OFFSET_BYTES);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, indexCount: data.indices.length };
}

function setupState(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement): void {
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(...CLEAR_COLOR);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
}

/** Proyección en perspectiva de la escena 3D (la interfaz usa su propia proyección ortográfica). */
const projection = mat4.perspective(mat4.create(), FOV, CANVAS_WIDTH / CANVAS_HEIGHT, NEAR, FAR);

function setupLighting(ff: FF): void {
  ff.setGlobalAmbient([0.3, 0.3, 0.35, 1]);
  ff.setLight(0, { position: [1, 1.5, 0.7, 0], diffuse: [1, 1, 1, 1] });
  ff.enableLight(0);
  ff.setProjectionMatrix(projection);
}

// ---------------------------------------------------------------------------
// Estado del juego
// ---------------------------------------------------------------------------

/** 0 = tercera persona, 1 = cenital, 2 = primera persona. La tecla C las recorre en ese orden. */
type CameraMode = 0 | 1 | 2;
const CAMERA_NAMES = ['TERCERA PERSONA', 'CENITAL', 'PRIMERA PERSONA'] as const;
const MAX_SCORE = TARGET_POSITIONS.length + ENEMY_POSITIONS.length;

/**
 * Estado del anillo triangular, en coordenadas locales del tanque. Se suaviza hacia un objetivo que depende
 * de la velocidad del tanque, así se retrasa al arrancar y vuelve solo al centro al frenar.
 */
const ring = { spin: 0, offsetX: 0, offsetZ: 0, tiltX: 0, tiltZ: 0 };
/** Velocidad del tanque en sus ejes locales (unidades/s) y de giro (radianes/s), medidas en moveTank. */
const tankMotion = { velLocalX: 0, velLocalZ: 0, yawRate: 0 };

const state = {
  tankX: TANK_START[0],
  tankZ: TANK_START[2],
  tankYaw: 0, // radianes; 0 = mirando hacia -Z
  turretYaw: 0, // relativo al casco
  elevationDeg: ELEVATION_INITIAL_DEG,
  powerLevel: 1 as PowerLevel,
  flight: null as Flight | null, // null = la bala reposa en la boca del cañón (disparo disponible)
  targetsAlive: TARGET_POSITIONS.map(() => true),
  enemiesAlive: ENEMY_POSITIONS.map(() => true),
  enemyYaw: ENEMY_POSITIONS.map(() => 0),
  score: 0, // objetivos y torretas destruidos; lo mostrará la interfaz 2D
  camera: 0 as CameraMode, // se conserva al reiniciar
  colorIndex: 0, // se conserva al reiniciar
  time: 0, // segundos de juego: anima la flotación y el anillo
};

function resetGame(): void {
  state.tankX = TANK_START[0];
  state.tankZ = TANK_START[2];
  state.tankYaw = 0;
  state.turretYaw = 0;
  state.elevationDeg = ELEVATION_INITIAL_DEG;
  state.powerLevel = 1;
  state.flight = null;
  state.targetsAlive = TARGET_POSITIONS.map(() => true);
  state.enemiesAlive = ENEMY_POSITIONS.map(() => true);
  state.enemyYaw = ENEMY_POSITIONS.map(() => 0);
  state.score = 0;
  Object.assign(ring, { spin: 0, offsetX: 0, offsetZ: 0, tiltX: 0, tiltZ: 0 });
  Object.assign(tankMotion, { velLocalX: 0, velLocalZ: 0, yawRate: 0 });
}

// ---------------------------------------------------------------------------
// Entrada: teclas sostenidas (keysDown) y pulsaciones de un frame (keysPressed), por KeyboardEvent.code
// ---------------------------------------------------------------------------

const keysDown = new Set<string>();
const keysPressed = new Set<string>();
const PREVENT_DEFAULT_KEYS = new Set(['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

function setupInput(): void {
  window.addEventListener('keydown', (e) => {
    if (PREVENT_DEFAULT_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return; // mantener una tecla cuenta como una pulsación
    keysDown.add(e.code);
    keysPressed.add(e.code);
  });
  window.addEventListener('keyup', (e) => keysDown.delete(e.code));
  // Si la ventana pierde el foco con una tecla presionada, el keyup nunca llega.
  window.addEventListener('blur', () => keysDown.clear());
}

/** Lo que el jugador quiere hacer en este frame, ya interpretado. */
const input = {
  move: 0, // W +1 avanza, S -1 retrocede
  turn: 0, // A +1 gira a la izquierda, D -1 a la derecha
  turretTurn: 0, // ← +1, → -1
  tilt: 0, // ↑ +1 sube el cañón, ↓ -1 lo baja
  fire: false,
  reset: false,
  selectPower: null as PowerLevel | null,
  cyclePower: false,
  nextCamera: false,
  nextColor: false,
};

const axis = (positive: string, negative: string) => (keysDown.has(positive) ? 1 : 0) - (keysDown.has(negative) ? 1 : 0);

function processInput(): void {
  input.move = axis('KeyW', 'KeyS');
  input.turn = axis('KeyA', 'KeyD');
  input.turretTurn = axis('ArrowLeft', 'ArrowRight');
  input.tilt = axis('ArrowUp', 'ArrowDown');
  input.fire = keysPressed.has('Space');
  input.reset = keysPressed.has('KeyR');
  input.cyclePower = keysPressed.has('KeyF');
  input.nextCamera = keysPressed.has('KeyC');
  input.nextColor = keysPressed.has('KeyV');
  if (keysPressed.has('Digit1') || keysPressed.has('Numpad1')) input.selectPower = 1;
  else if (keysPressed.has('Digit2') || keysPressed.has('Numpad2')) input.selectPower = 2;
  else if (keysPressed.has('Digit3') || keysPressed.has('Numpad3')) input.selectPower = 3;
  else input.selectPower = null;
  keysPressed.clear();
}

// ---------------------------------------------------------------------------
// Árbol de escena
// ---------------------------------------------------------------------------

interface World {
  root: SceneNode;
  tank: SceneNode; // raíz del tanque: posición, flotación y rumbo
  ring: SceneNode; // anillo triangular: desplazamiento, inclinación y giro por inercia
  turret: SceneNode; // gira con ← →
  barrelPivot: SceneNode; // sube y baja con ↑ ↓
  muzzle: SceneNode; // punta del cañón: origen del disparo y de la cámara en primera persona
  bullet: SceneNode;
  previewDots: SceneNode[];
  targets: SceneNode[];
  enemies: { root: SceneNode; head: SceneNode; barrelPivot: SceneNode }[];
  tankMaterial: Material;
  skybox: SceneNode;
  billboards: BillboardEntry[];
}

interface BillboardEntry {
  node: SceneNode;
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
}

interface BillboardSpec {
  x: number;
  z: number;
  texture: WebGLTexture;
  scaleX: number;
  scaleY: number;
}

interface Meshes {
  box: Mesh;
  wedge: Mesh;
  sphere: Mesh;
  cylinder: Mesh;
  plane: Mesh;
  ring: Mesh;
  skyFace: Mesh;
  billboard: Mesh;
}

interface Textures {
  sky: WebGLTexture;
  tank: WebGLTexture;
  floor1: WebGLTexture;
  corruption1: WebGLTexture;
  evilRoots: WebGLTexture;
  evilRoots2: WebGLTexture;
  evilTower: WebGLTexture;
  evilTower2: WebGLTexture;
  tree1: WebGLTexture;
  tree2: WebGLTexture;
  flowerGood1: WebGLTexture;
  flowerGood2: WebGLTexture;
  flowerGood3: WebGLTexture;
  flowerBad1: WebGLTexture;
  flowerBad2: WebGLTexture;
  flowerBad3: WebGLTexture;
}

const lit = (color: RGBA): Material => ({ color, texture: null, lit: true });
const glow = (color: RGBA): Material => ({ color, texture: null, lit: false });

/** Crea un nodo con malla y una transformación local fija (la escala solo afecta a la malla, no a sus hermanos). */
function part(name: string, mesh: Mesh, material: Material, build: (m: mat4) => void): SceneNode {
  const node = new SceneNode(name, mesh, material);
  build(node.local);
  return node;
}

function buildSkybox(skyFaceMesh: Mesh, skyTexture: WebGLTexture): SceneNode {
  const skyMat: Material = { color: [1, 1, 1, 1], texture: skyTexture, lit: false };
  // Orden: +X, -X, +Y, -Y, +Z, -Z
  const rotations: readonly ((m: mat4) => void)[] = [
    (m) => mat4.rotateY(m, m, -Math.PI / 2), // +X
    (m) => mat4.rotateY(m, m, Math.PI / 2),  // -X
    (m) => mat4.rotateX(m, m, Math.PI / 2),  // +Y
    (m) => mat4.rotateX(m, m, -Math.PI / 2), // -Y
    () => {},                               // -Z base
    (m) => mat4.rotateY(m, m, Math.PI),     // +Z
  ];

  const skybox = new SceneNode('skybox');
  rotations.forEach((rot, idx) => {
    const face = new SceneNode(`sky-cara-${idx}`, skyFaceMesh, skyMat);
    mat4.scale(face.local, face.local, [SKYBOX_SIZE, SKYBOX_SIZE, SKYBOX_SIZE]);
    rot(face.local);
    skybox.add(face);
  });
  return skybox;
}

function buildTank(meshes: Meshes, tankMaterial: Material) {
  const dark = lit(COLORS.DARK_METAL);
  const glowMat = glow(COLORS.GLOW);
  const [hw, hh, hl] = HULL_SIZE;

  // Casco: caja + blindaje inclinado (cuña triangular) + propulsores circulares debajo.
  const hull = new SceneNode('casco').add(
    part('casco-malla', meshes.box, tankMaterial, (m) => mat4.scale(m, m, HULL_SIZE)),
    part('nariz', meshes.wedge, tankMaterial, (m) => {
      mat4.translate(m, m, [0, -hh / 2, -hl / 2]);
      mat4.scale(m, m, [hw, hh, NOSE_LENGTH]);
    }),
  );
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      hull.add(
        part('propulsor', meshes.cylinder, glowMat, (m) => {
          mat4.translate(m, m, [x * hw * 0.32, -hh / 2, z * hl * 0.32]);
          mat4.rotateX(m, m, -Math.PI / 2); // el eje del cilindro (-Z) pasa a apuntar hacia abajo
          mat4.scale(m, m, [THRUSTER_RADIUS, THRUSTER_RADIUS, 0.08]);
        }),
      );
    }
  }

  // Anillo triangular horizontal: su matriz local se recalcula cada frame según el movimiento del tanque.
  const ring = new SceneNode('anillo').add(
    new SceneNode('anillo-malla', meshes.ring, glow(COLORS.RING)),
  );

  // Cañón: pivote (elevación) -> tubo, boca y punta.
  const muzzle = new SceneNode('punta');
  mat4.translate(muzzle.local, muzzle.local, [0, 0, -BARREL_LENGTH]);
  const barrelPivot = new SceneNode('pivote-cañon').add(
    part('tubo', meshes.cylinder, dark, (m) => mat4.scale(m, m, [BARREL_RADIUS, BARREL_RADIUS, BARREL_LENGTH])),
    part('boca', meshes.cylinder, glowMat, (m) => {
      mat4.translate(m, m, [0, 0, -BARREL_LENGTH + 0.12]);
      mat4.scale(m, m, [BARREL_RADIUS * 1.5, BARREL_RADIUS * 1.5, 0.12]);
    }),
    muzzle,
  );

  // Torreta: base cilíndrica + cúpula + cañón. Su matriz local (giro) se recalcula cada frame.
  const turret = new SceneNode('torreta').add(
    part('torreta-base', meshes.cylinder, tankMaterial, (m) => {
      mat4.rotateX(m, m, Math.PI / 2); // eje del cilindro hacia arriba
      mat4.scale(m, m, [TURRET_RADIUS, TURRET_RADIUS, TURRET_HEIGHT]);
    }),
    part('cupula', meshes.sphere, tankMaterial, (m) => {
      mat4.translate(m, m, [0, TURRET_HEIGHT, 0.05]);
      mat4.scale(m, m, [DOME_RADIUS, DOME_RADIUS * 0.6, DOME_RADIUS]);
    }),
    barrelPivot,
  );

  const tank = new SceneNode('tanque').add(hull, ring, turret);
  return { tank, ring, turret, barrelPivot, muzzle };
}

function buildEnemy(meshes: Meshes, textures: Textures, position: readonly [number, number, number], index: number) {
  const baseTex = index % 2 === 0 ? textures.evilRoots : textures.evilRoots2;
  const bodyTex = index % 2 === 0 ? textures.evilTower : textures.evilTower2;

  // Color blanco [1, 1, 1, 1] con lit: true para que la luz ilumine la textura sin oscurecerla en exceso
  const baseMat: Material = { color: [1, 1, 1, 1], texture: baseTex, lit: true, uvRepeat: [6, 3] };
  const bodyMat: Material = { color: [1, 1, 1, 1], texture: bodyTex, lit: true, uvRepeat: [4, 4] };
  const dark = lit(COLORS.DARK_METAL);
  const glowMat = glow(COLORS.ENEMY_GLOW);

  const barrelPivot = new SceneNode('enemigo-pivote');
  mat4.translate(barrelPivot.local, barrelPivot.local, [0, 0.1, 0]);
  barrelPivot.add(
    part('enemigo-tubo', meshes.cylinder, dark, (m) => mat4.scale(m, m, [0.1, 0.1, ENEMY_BARREL_LENGTH])),
    part('enemigo-boca', meshes.cylinder, glowMat, (m) => {
      mat4.translate(m, m, [0, 0, -ENEMY_BARREL_LENGTH + 0.1]);
      mat4.scale(m, m, [0.14, 0.14, 0.1]);
    }),
  );
  const head = new SceneNode('enemigo-cabeza').add(
    part('enemigo-cabeza-malla', meshes.sphere, bodyMat, (m) =>
      mat4.scale(m, m, [ENEMY_HEAD_RADIUS, ENEMY_HEAD_RADIUS * 0.8, ENEMY_HEAD_RADIUS]),
    ),
    part('enemigo-ojo', meshes.sphere, glowMat, (m) => {
      mat4.translate(m, m, [0, 0.15, -ENEMY_HEAD_RADIUS * 0.85]);
      mat4.scale(m, m, [0.12, 0.08, 0.08]);
    }),
    barrelPivot,
  );
  const root = new SceneNode('torreta-enemiga').add(
    part('enemigo-base', meshes.cylinder, baseMat, (m) => {
      mat4.rotateX(m, m, Math.PI / 2);
      mat4.scale(m, m, [ENEMY_BASE_RADIUS, ENEMY_BASE_RADIUS, ENEMY_BASE_HEIGHT]);
    }),
    part('enemigo-franja', meshes.cylinder, glowMat, (m) => {
      mat4.translate(m, m, [0, ENEMY_BASE_HEIGHT * 0.6, 0]);
      mat4.rotateX(m, m, Math.PI / 2);
      mat4.scale(m, m, [ENEMY_BASE_RADIUS * 1.04, ENEMY_BASE_RADIUS * 1.04, 0.08]);
    }),
    head,
  );
  mat4.fromTranslation(root.local, position);
  mat4.fromTranslation(head.local, [0, ENEMY_BASE_HEIGHT + ENEMY_HEAD_RADIUS * 0.6, 0]);
  return { root, head, barrelPivot };
}

function buildWorld(meshes: Meshes, textures: Textures): World {
  const root = new SceneNode('mundo');

  const skybox = buildSkybox(meshes.skyFace, textures.sky);
  root.add(skybox);

  const floorMat: Material = {
  color: [1, 1, 1, 1],
  texture: textures.floor1 ?? null,
  lit: false,
  uvRepeat: [FLOOR_REPEAT, FLOOR_REPEAT],
  };

  root.add(new SceneNode('suelo', meshes.plane, floorMat));
  const grid = new SceneNode('cuadricula');
  const gridMat = glow([0.2, 0.45, 0.6, 1]);
  for (let c = -GROUND_SIZE / 2; c <= GROUND_SIZE / 2; c += 4) {
    grid.add(
      part('linea-x', meshes.box, gridMat, (m) => {
        mat4.translate(m, m, [0, 0.005, c]);
        mat4.scale(m, m, [GROUND_SIZE, 0.01, 0.05]);
      }),
      part('linea-z', meshes.box, gridMat, (m) => {
        mat4.translate(m, m, [c, 0.005, 0]);
        mat4.scale(m, m, [0.05, 0.01, GROUND_SIZE]);
      }),
    );
  }
  root.add(grid);

  const billboards: BillboardEntry[] = [];

  const billboardSpecs: BillboardSpec[] = [
    // Árboles
    { x: 6, z: 6, texture: textures.tree1, scaleX: 2.2, scaleY: 3.0 },
    { x: -10, z: 8, texture: textures.tree2, scaleX: 2.4, scaleY: 3.2 },
    { x: 12, z: -11, texture: textures.tree2, scaleX: 2.1, scaleY: 2.9 },
    { x: -13, z: -9, texture: textures.tree1, scaleX: 2.3, scaleY: 3.1 },

    // Flores (más bajas y compactas que los árboles)
    { x: 3, z: 9, texture: textures.flowerGood1, scaleX: 1.0, scaleY: 1.0 },
    { x: -5, z: 5, texture: textures.flowerGood2, scaleX: 1.0, scaleY: 1.0 },
    { x: 8, z: 2, texture: textures.flowerGood3, scaleX: 1.0, scaleY: 1.0 },
    { x: -8, z: -3, texture: textures.flowerBad1, scaleX: 1.0, scaleY: 1.0 },
    { x: 4, z: -8, texture: textures.flowerBad2, scaleX: 1.0, scaleY: 1.0 },
    { x: -3, z: -12, texture: textures.flowerBad3, scaleX: 1.0, scaleY: 1.0 },
  ];

  billboardSpecs.forEach((spec, idx) => {
    const mat: Material = {
      color: [1, 1, 1, 1],
      texture: spec.texture,
      lit: false,
      transparent: true,
    };
    const node = part(`billboard-${idx}`, meshes.billboard, mat, (m) => {
      mat4.translate(m, m, [spec.x, 0.01, spec.z]);
      mat4.scale(m, m, [spec.scaleX, spec.scaleY, 1]);
    });
    root.add(node);
    billboards.push({
      node,
      x: spec.x,
      z: spec.z,
      scaleX: spec.scaleX,
      scaleY: spec.scaleY,
    });
  });

  const transitionMat: Material = {
  color: [1, 1, 1, 1],
  texture: textures.corruption1 ?? null,
  lit: false,
  };

  for (const [idx, pos] of ENEMY_POSITIONS.entries()) {
    const transitionPatch = part(`transicion-torre-${idx}`, meshes.box, transitionMat, (m) => {
      mat4.translate(m, m, [pos[0], 0.008, pos[2]]);
      mat4.rotateY(m, m, Math.PI);
      mat4.scale(m, m, [4.5, 0.01, 4.5]);
    });
    root.add(transitionPatch);
  }

  const tankMaterial: Material = {
  color: TANK_COLORS[0],
  texture: textures.tank,
  lit: true,
  uvRepeat: [2, 2],
  transparent: true,
  };
  
  const tankParts = buildTank(meshes, tankMaterial);
  root.add(tankParts.tank);

  const enemies = ENEMY_POSITIONS.map((p, i) => buildEnemy(meshes, textures, p, i));
  root.add(...enemies.map((e) => e.root));

  const targets = TARGET_POSITIONS.map((p) =>
    part('objetivo', meshes.sphere, lit(COLORS.TARGET), (m) => {
      mat4.translate(m, m, p);
      mat4.scale(m, m, [TARGET_RADIUS, TARGET_RADIUS, TARGET_RADIUS]);
    }),
  );
  root.add(...targets);

  // La bala y la vista previa cuelgan de la raíz: su matriz local ya está en coordenadas de mundo.
  const bullet = new SceneNode('bala', meshes.sphere, glow(COLORS.BULLET));
  const previewDots = Array.from(
    { length: PREVIEW_POINTS_COUNT },
    () => new SceneNode('trayectoria', meshes.sphere, lit(COLORS.PREVIEW)),
  );
  root.add(bullet, ...previewDots);

  return { root, skybox, billboards, ...tankParts, bullet, previewDots, targets, enemies, tankMaterial };
}

// ---------------------------------------------------------------------------
// Simulación
// ---------------------------------------------------------------------------

/** Caja de colisión de cada torreta enemiga (su base cilíndrica envuelta en una AABB). */
const enemyBoxes: AABB[] = ENEMY_POSITIONS.map((p) =>
  aabbFromCenter([p[0], p[1] + ENEMY_BASE_HEIGHT / 2, p[2]], [ENEMY_BASE_RADIUS, ENEMY_BASE_HEIGHT / 2, ENEMY_BASE_RADIUS]),
);
const aliveEnemyBoxes = () => enemyBoxes.filter((_, i) => state.enemiesAlive[i]);

/** Vector "hacia adelante" (-Z local) para un rumbo en radianes. */
const forwardOf = (yaw: number): Vec3 => [-Math.sin(yaw), 0, -Math.cos(yaw)];

/** Diferencia angular en (-π, π]: para girar siempre por el camino más corto. */
function angleDelta(from: number, to: number): number {
  let d = (to - from) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

function moveTank(dt: number): void {
  const startX = state.tankX;
  const startZ = state.tankZ;
  const yawRate = input.turn * TANK_TURN_SPEED_DEG * DEG;
  state.tankYaw += yawRate * dt;
  const f = forwardOf(state.tankYaw);
  state.tankX += f[0] * input.move * TANK_SPEED * dt;
  state.tankZ += f[2] * input.move * TANK_SPEED * dt;

  // Colisión con las torretas enemigas: la AABB del tanque es alta en y para que el empuje sea siempre en x o z.
  for (const box of aliveEnemyBoxes()) {
    const tankBox = aabbFromCenter([state.tankX, 0, state.tankZ], [TANK_HALF_EXTENT, 10, TANK_HALF_EXTENT]);
    const [hit, push] = intersectAABB(tankBox, box);
    if (hit) {
      state.tankX += push[0];
      state.tankZ += push[2];
    }
  }
  state.tankX = clamp(state.tankX, -ARENA_LIMIT, ARENA_LIMIT);
  state.tankZ = clamp(state.tankZ, -ARENA_LIMIT, ARENA_LIMIT);

  // Velocidad real (incluye choques y bordes), pasada del mundo a los ejes locales del tanque: rotación por -yaw.
  if (dt > 0) {
    const vx = (state.tankX - startX) / dt;
    const vz = (state.tankZ - startZ) / dt;
    const c = Math.cos(state.tankYaw);
    const s = Math.sin(state.tankYaw);
    tankMotion.velLocalX = c * vx - s * vz;
    tankMotion.velLocalZ = s * vx + c * vz; // negativa al avanzar (el frente es -Z)
    tankMotion.yawRate = yawRate;
  }
}

/**
 * Inercia del anillo. Objetivos: desplazamiento opuesto a la velocidad local, inclinación opuesta al empuje
 * y giro opuesto al del tanque. El desplazamiento y la inclinación se acercan a su objetivo con un suavizado
 * exponencial (independiente de los FPS); sin movimiento el objetivo es 0 y el anillo vuelve al centro.
 */
function updateRing(dt: number): void {
  ring.spin -= RING_COUNTER_SPIN * tankMotion.yawRate * dt;
  const k = 1 - Math.exp(-RING_RESPONSE * dt);
  const maxTilt = RING_TILT_MAX_DEG * DEG;
  const targetX = -tankMotion.velLocalX * RING_LAG;
  const targetZ = -tankMotion.velLocalZ * RING_LAG;
  // Al avanzar (-Z) el frente del anillo se levanta; al girar se inclina hacia afuera de la curva.
  const targetTiltX = clamp(-tankMotion.velLocalZ * RING_TILT_PER_SPEED_DEG * DEG, -maxTilt, maxTilt);
  const targetTiltZ = clamp(
    (-tankMotion.yawRate / DEG) * RING_TILT_PER_TURN_DEG * DEG + tankMotion.velLocalX * RING_TILT_PER_SPEED_DEG * DEG,
    -maxTilt,
    maxTilt,
  );
  ring.offsetX += (targetX - ring.offsetX) * k;
  ring.offsetZ += (targetZ - ring.offsetZ) * k;
  ring.tiltX += (targetTiltX - ring.tiltX) * k;
  ring.tiltZ += (targetTiltZ - ring.tiltZ) * k;
}

function applyInput(dt: number): void {
  if (input.reset) {
    resetGame();
    return;
  }
  if (input.nextCamera) state.camera = ((state.camera + 1) % 3) as CameraMode;
  if (input.nextColor) state.colorIndex = (state.colorIndex + 1) % TANK_COLORS.length;
  if (input.selectPower !== null) state.powerLevel = input.selectPower;
  if (input.cyclePower) state.powerLevel = ((state.powerLevel % 3) + 1) as PowerLevel;

  moveTank(dt);
  updateRing(dt);
  state.turretYaw += input.turretTurn * TURRET_TURN_SPEED_DEG * DEG * dt;
  state.elevationDeg = clamp(
    state.elevationDeg + input.tilt * ELEVATION_SPEED_DEG * dt,
    ELEVATION_MIN_DEG,
    ELEVATION_MAX_DEG,
  );
}

/** Las torretas enemigas giran hacia el tanque con una velocidad máxima. */
function aimEnemies(dt: number): void {
  ENEMY_POSITIONS.forEach((p, i) => {
    const desired = Math.atan2(-(state.tankX - p[0]), -(state.tankZ - p[2]));
    const step = ENEMY_TURN_SPEED_DEG * DEG * dt;
    state.enemyYaw[i] += clamp(angleDelta(state.enemyYaw[i], desired), -step, step);
  });
}

/** Origen y dirección del disparo, leídos de la matriz de mundo de la punta del cañón. */
function muzzleRay(world: World, origin: Vec3, direction: Vec3): void {
  const m = world.muzzle.world;
  const dir = vec3.normalize(vec3.create(), [-m[8], -m[9], -m[10]]); // -Z local en coordenadas de mundo
  direction[0] = dir[0];
  direction[1] = dir[1];
  direction[2] = dir[2];
  origin[0] = m[12] + dir[0] * BULLET_RADIUS;
  origin[1] = m[13] + dir[1] * BULLET_RADIUS;
  origin[2] = m[14] + dir[2] * BULLET_RADIUS;
}

let accumulator = 0;
const ballPosition: Vec3 = [0, 0, 0];

function stepProjectile(world: World): void {
  const flight = state.flight;
  if (flight === null) return;
  flight.time += SIM_STEP;
  flightPosition(flight, ballPosition);

  for (let i = 0; i < TARGET_POSITIONS.length; i++) {
    if (state.targetsAlive[i] && hitsTarget(ballPosition, TARGET_POSITIONS[i])) {
      state.targetsAlive[i] = false;
      state.score++;
      state.flight = null;
      return;
    }
  }
  const box = bulletBox(ballPosition);
  for (let i = 0; i < ENEMY_POSITIONS.length; i++) {
    if (!state.enemiesAlive[i]) continue;
    const head = world.enemies[i].head.world;
    const headHit = hitsTarget(ballPosition, [head[12], head[13], head[14]]);
    if (headHit || intersectAABB(box, enemyBoxes[i])[0]) {
      state.enemiesAlive[i] = false;
      state.score++;
      state.flight = null;
      return;
    }
  }
  const out = Math.abs(ballPosition[0]) > GROUND_SIZE || Math.abs(ballPosition[2]) > GROUND_SIZE;
  if (touchesGround(ballPosition) || out) state.flight = null;
}

/** Matrices locales que dependen del estado. El orden de cada una es traslación, rotación, escala. */
function updateLocalTransforms(world: World): void {
  const hover = HOVER_HEIGHT + HOVER_AMPLITUDE * Math.sin(2 * Math.PI * HOVER_FREQUENCY * state.time);
  const t = world.tank.local;
  mat4.fromTranslation(t, [state.tankX, hover, state.tankZ]);
  mat4.rotateY(t, t, state.tankYaw);

  // Anillo: traslación (retraso por inercia), inclinaciones y al final el giro sobre su eje vertical.
  const r = world.ring.local;
  mat4.fromTranslation(r, [ring.offsetX, 0, ring.offsetZ]);
  mat4.rotateX(r, r, ring.tiltX);
  mat4.rotateZ(r, r, ring.tiltZ);
  mat4.rotateY(r, r, ring.spin);

  const tu = world.turret.local;
  mat4.fromTranslation(tu, [0, HULL_SIZE[1] / 2, 0]);
  mat4.rotateY(tu, tu, state.turretYaw);

  const bp = world.barrelPivot.local;
  mat4.fromTranslation(bp, [0, BARREL_PIVOT_Y, -0.05]);
  mat4.rotateX(bp, bp, state.elevationDeg * DEG);

  world.tankMaterial.color = TANK_COLORS[state.colorIndex];

  world.enemies.forEach((enemy, i) => {
    enemy.root.visible = state.enemiesAlive[i];
    const h = enemy.head.local;
    mat4.fromTranslation(h, [0, ENEMY_BASE_HEIGHT + ENEMY_HEAD_RADIUS * 0.6, 0]);
    mat4.rotateY(h, h, state.enemyYaw[i]);
    // El cañón enemigo se inclina hacia la altura del tanque según la distancia.
    const p = ENEMY_POSITIONS[i];
    const distance = Math.hypot(state.tankX - p[0], state.tankZ - p[2]);
    const pitch = Math.atan2(HOVER_HEIGHT - (ENEMY_BASE_HEIGHT + 0.4), distance);
    const b = enemy.barrelPivot.local;
    mat4.fromTranslation(b, [0, 0.1, 0]);
    mat4.rotateX(b, b, pitch);
  });
  world.targets.forEach((target, i) => (target.visible = state.targetsAlive[i]));
}

/** La bala y los puntos de la trayectoria dependen de la punta del cañón ya actualizada. */
function updateProjectileTransforms(world: World): void {
  const b = world.bullet.local;
  if (state.flight !== null) {
    mat4.fromTranslation(b, flightPosition(state.flight, ballPosition));
    world.bullet.visible = true;
  } else {
    mat4.translate(b, world.muzzle.world, [0, 0, -BULLET_RADIUS]);
    world.bullet.visible = state.camera !== 2; // en primera persona taparía la vista
  }
  mat4.scale(b, b, [BULLET_RADIUS, BULLET_RADIUS, BULLET_RADIUS]);

  let points = state.flight === null ? previewPoints(world) : [];
  if (state.camera === 2) {
    // En primera persona los puntos pegados a la cámara se verían enormes: se omiten los del primer tramo.
    const m = world.muzzle.world;
    points = points.filter((p) => Math.hypot(p[0] - m[12], p[1] - m[13], p[2] - m[14]) > FIRST_PERSON_PREVIEW_SKIP);
  }
  world.previewDots.forEach((dot, i) => {
    dot.visible = i < points.length;
    if (!dot.visible) return;
    mat4.fromTranslation(dot.local, points[i]);
    mat4.scale(dot.local, dot.local, [PREVIEW_RADIUS, PREVIEW_RADIUS, PREVIEW_RADIUS]);
  });
}

function previewPoints(world: World): Vec3[] {
  const origin: Vec3 = [0, 0, 0];
  const direction: Vec3 = [0, 0, 0];
  muzzleRay(world, origin, direction);
  return trajectoryPoints(createFlight(origin, direction, state.powerLevel), PREVIEW_POINTS_COUNT, aliveEnemyBoxes());
}

function update(dt: number, world: World): void {
  state.time += dt;
  applyInput(dt);
  aimEnemies(dt);
  updateLocalTransforms(world);
  updateWorldMatrices(world.root); // la punta del cañón ya tiene su posición de este frame

  if (input.fire && state.flight === null) {
    const origin: Vec3 = [0, 0, 0];
    const direction: Vec3 = [0, 0, 0];
    muzzleRay(world, origin, direction);
    state.flight = createFlight(origin, direction, state.powerLevel);
  }
  accumulator += dt;
  while (accumulator >= SIM_STEP) {
    accumulator -= SIM_STEP;
    stepProjectile(world);
  }
  updateProjectileTransforms(world);
  updateWorldMatrices(world.root);
}

// ---------------------------------------------------------------------------
// Cámaras
// ---------------------------------------------------------------------------

const view = mat4.create();

function updateCamera(ff: FF, world: World): void {
  const x = state.tankX;
  const z = state.tankZ;
  if (state.camera === 0) {
    // Tercera persona: detrás del tanque, en la dirección en la que apunta la torreta.
    const f = forwardOf(state.tankYaw + state.turretYaw);
    const eye: Vec3 = [x - f[0] * THIRD_PERSON_DISTANCE, THIRD_PERSON_HEIGHT, z - f[2] * THIRD_PERSON_DISTANCE];
    const center: Vec3 = [x + f[0] * 2, HOVER_HEIGHT + 0.5, z + f[2] * 2];
    mat4.lookAt(view, eye, center, [0, 1, 0]);
  } else if (state.camera === 1) {
    // Vista cenital: encima del tanque mirando hacia abajo, con el norte (-Z) siempre arriba de la pantalla.
    mat4.lookAt(view, [x, TOP_DOWN_HEIGHT, z], [x, 0, z], [0, 0, -1]);
  } else {
    // Primera persona: desde la punta del cañón, mirando a lo largo del tubo. "Arriba" es el +Y del cañón.
    const m = world.muzzle.world;
    const eye: Vec3 = [m[12], m[13], m[14]];
    const center: Vec3 = [eye[0] - m[8], eye[1] - m[9], eye[2] - m[10]];
    mat4.lookAt(view, eye, center, [m[4], m[5], m[6]]);
  }
  ff.setViewMatrix(view);
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

const normalMatrix = mat3.create();
const drawList: SceneNode[] = [];
const texMatrix = mat3.create();

const skyDrawList: SceneNode[] = [];

function renderSkybox(gl: WebGL2RenderingContext, ff: FF, skybox: SceneNode): void {
  // Centra el skybox en la posición actual del tanque (o de la cámara) para no acercarse a sus bordes.
  mat4.fromTranslation(skybox.local, [state.tankX, 0, state.tankZ]);
  updateWorldMatrices(skybox);

  gl.depthMask(false);
  ff.disable(LIGHTING);
  ff.enable(TEXTURE_2D);
  ff.setTextureMatrix(mat3.create());
  // console.log(ff.getState().matrices.texture);
  gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);

  for (const node of collectDrawables(skybox, skyDrawList)) {
    const material = node.material!;
    gl.bindTexture(gl.TEXTURE_2D, material.texture);
    ff.setColor(material.color);
    ff.setModelMatrix(node.world);
    ff.setNormalMatrix(mat3.normalFromMat4(normalMatrix, node.world));
    gl.bindVertexArray(node.mesh!.vao);
    ff.drawElements(gl.TRIANGLES, node.mesh!.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  gl.bindVertexArray(null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ff.disable(TEXTURE_2D);
  gl.depthMask(true);
}

const opaqueList: SceneNode[] = [];
const billboardList: SceneNode[] = [];

/** Coordenada z del nodo en espacio de cámara: más negativa = más lejos. */
function viewDepth(node: SceneNode): number {
  const w = node.world;
  return view[2] * w[12] + view[6] * w[13] + view[10] * w[14] + view[14];
}

/** Dibuja un nodo con su material (textura, iluminación, transparencia y repetición de UV). */
function drawNode(gl: WebGL2RenderingContext, ff: FF, node: SceneNode): void {
  const material = node.material!;
  if (material.texture) {
    ff.enable(TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, material.texture);
  } else {
    ff.disable(TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  if (material.lit) {
    ff.enable(LIGHTING);
    ff.setMaterial({ ambient: material.color, diffuse: material.color });
  } else {
    ff.disable(LIGHTING);
    ff.setColor(material.color);
  }
  if (material.transparent) {
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  } else {
    gl.disable(gl.BLEND);
  }

  if (material.uvRepeat) {
    mat3.fromScaling(texMatrix, material.uvRepeat);
    ff.setTextureMatrix(texMatrix);
  } else {
    ff.setTextureMatrix(mat3.identity(texMatrix));
  }

  ff.setModelMatrix(node.world);
  ff.setNormalMatrix(mat3.normalFromMat4(normalMatrix, node.world));
  gl.bindVertexArray(node.mesh!.vao);
  ff.drawElements(gl.TRIANGLES, node.mesh!.indexCount, gl.UNSIGNED_SHORT, 0);
}

function render(gl: WebGL2RenderingContext, ff: FF, world: World, hud: Hud): void {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  updateCamera(ff, world);

  renderSkybox(gl, ff, world.skybox);

  ff.setTextureMatrix(mat3.create());
  gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);

  // Orienta los billboards hacia el tanque. Se hace una vez por cuadro, antes de dibujar.
  for (const b of world.billboards) {
    const dx = state.tankX - b.x;
    const dz = state.tankZ - b.z;
    const yaw = Math.atan2(dx, dz);

    mat4.identity(b.node.local);
    mat4.translate(b.node.local, b.node.local, [b.x, 0.01, b.z]);
    mat4.rotateY(b.node.local, b.node.local, yaw);
    mat4.scale(b.node.local, b.node.local, [b.scaleX, b.scaleY, 1]);
    updateWorldMatrices(b.node);
  }

  // Separa los billboards del resto. El shader de FF no descarta píxeles por alfa, así que
  // los píxeles transparentes del PNG igual escriben en el depth buffer y tapan lo que se
  // dibuje después. Por eso: 1) todo lo demás primero, 2) billboards al final.
  opaqueList.length = 0;
  billboardList.length = 0;
  for (const node of collectDrawables(world.root, drawList)) {
    (node.name.startsWith('billboard-') ? billboardList : opaqueList).push(node);
  }

  // 1. Objetos normales: con escritura de profundidad.
  gl.enable(gl.CULL_FACE);
  for (const node of opaqueList) drawNode(gl, ff, node);

  // 2. Billboards: de atrás hacia adelante (según la cámara), con mezcla alfa y SIN escribir
  //    profundidad. Siguen haciendo depth test, así que un objeto delante los tapa bien.
  billboardList.sort((a, b) => viewDepth(a) - viewDepth(b));
  gl.disable(gl.CULL_FACE);
  gl.depthMask(false);
  for (const node of billboardList) drawNode(gl, ff, node);
  gl.depthMask(true);
  gl.enable(gl.CULL_FACE);
  gl.disable(gl.BLEND);

  gl.bindVertexArray(null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ff.disable(TEXTURE_2D);


  // 3. Interfaz 2D encima
  hud.update({
    cameraName: CAMERA_NAMES[state.camera],
    score: state.score,
    maxScore: MAX_SCORE,
    powerLevel: state.powerLevel,
    showCrosshair: state.camera === 2,
  });
  hud.render(ff, projection);
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

async function run(canvas: HTMLCanvasElement): Promise<void> {
  const gl = getContext(canvas);
  const ff = createFixedFunction(gl, { debug: true });
  setupState(gl, canvas);
  setupLighting(ff);
  setupInput();

  const skyImage = await loadImage(skyboxUrl);  // Carga de skybox
  const tankImage = await loadImage(tankTextureUrl);  // Carga de textura del tanque
  const [evilTowerImg, evilTower2Img, evilRootsImg, evilRoots2Img] = await Promise.all([  // Carga de texturas de enemigos
  loadImage(evilTowerUrl),
  loadImage(evilTower2Url),
  loadImage(evilRootsUrl),
  loadImage(evilRoots2Url),
  ]);
  const [floor1Img, transitionImg] = await Promise.all([  // Carga de texturas de suelos
  loadImage(floorAlienUrl),
  loadImage(corruptedFloorUrl),
  ]);
  const [tree1Img, tree2Img, flowerGood1Img, flowerGood2Img, flowerGood3Img, flowerBad1Img, flowerBad2Img, flowerBad3Img] = await Promise.all([ // Carga de texturas de árboles y flores
  loadImage(tree1Url),
  loadImage(tree2Url),
  loadImage(flowerGood1Url),
  loadImage(flowerGood2Url),
  loadImage(flowerGood3Url),
  loadImage(flowerBad1Url),
  loadImage(flowerBad2Url),
  loadImage(flowerBad3Url),
  ]);

  const textures: Textures = {
    sky: createTextureFromImage(gl, skyImage, { nearest: true, flipY: false, repeat: true }),
    tank: createTextureFromImage(gl, tankImage, { nearest: true, repeat: true, flipY: false }),
    evilTower: createTextureFromImage(gl, evilTowerImg, { nearest: true, repeat: true, flipY: false }),
    evilTower2: createTextureFromImage(gl, evilTower2Img, { nearest: true, repeat: true, flipY: false }),
    evilRoots: createTextureFromImage(gl, evilRootsImg, { nearest: true, repeat: true, flipY: false }),
    evilRoots2: createTextureFromImage(gl, evilRoots2Img, { nearest: true, repeat: true, flipY: false }),
    floor1: createTextureFromImage(gl, floor1Img, { nearest: true, repeat: true, flipY: false }),
    corruption1: createTextureFromImage(gl, transitionImg, { nearest: true, repeat: true, flipY: false }),
    tree1: createTextureFromImage(gl, tree1Img, { nearest: true, flipY: true, repeat: false }),
    tree2: createTextureFromImage(gl, tree2Img, { nearest: true, flipY: true, repeat: false }),
    flowerGood1: createTextureFromImage(gl, flowerGood1Img, { nearest: true, flipY: true, repeat: false }),
    flowerGood2: createTextureFromImage(gl, flowerGood2Img, { nearest: true, flipY: true, repeat: false }),
    flowerGood3: createTextureFromImage(gl, flowerGood3Img, { nearest: true, flipY: true, repeat: false }),
    flowerBad1: createTextureFromImage(gl, flowerBad1Img, { nearest: true, flipY: true, repeat: false }),
    flowerBad2: createTextureFromImage(gl, flowerBad2Img, { nearest: true, flipY: true, repeat: false }),
    flowerBad3: createTextureFromImage(gl, flowerBad3Img, { nearest: true, flipY: true, repeat: false }),
  };

  const meshes: Meshes = {
    box: createMesh(gl, createBoxData()),
    wedge: createMesh(gl, createWedgeData()),
    sphere: createMesh(gl, createSphereData(1, 24, 24)),
    cylinder: createMesh(gl, createCylinderData(24)),
    plane: createMesh(gl, createPlaneData(GROUND_SIZE)),
    ring: createMesh(gl, createTriangleRingData(RING_OUTER, RING_INNER, RING_THICKNESS)),
    skyFace: createMesh(gl, createSkyFaceData(SKY_REPEAT)),
    billboard: createMesh(gl, createBillboardData()),
  };
  const world = buildWorld(meshes, textures);
  const hud = new Hud(gl, createMesh(gl, createQuadData(false)));

  let last: number | null = null;
  function frame(now: number): void {
    if (last === null) last = now;
    const dt = Math.min((now - last) / 1000, MAX_DT);
    last = now;
    processInput();
    update(dt, world);
    render(gl, ff, world, hud);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

const canvas = document.createElement('canvas');
document.getElementById('stage')!.append(canvas);
void run(canvas);