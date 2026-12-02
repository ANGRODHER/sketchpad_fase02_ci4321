// Física del proyectil (tiro parabólico) y colisiones: esfera contra esfera y cajas alineadas a los ejes (AABB).
import { BULLET_RADIUS, GRAVITY, GROUND_Y, LAUNCH_SPEEDS, TARGET_RADIUS } from './constants';

export type Vec3 = [number, number, number];
export type PowerLevel = 1 | 2 | 3;

/** Un disparo en el aire. time = segundos transcurridos desde que salió del cañón. */
export interface Flight {
  origin: Vec3;
  velocity: Vec3;
  time: number;
}

/** Crea el disparo: sale desde origin en la dirección unitaria del cañón con la rapidez del nivel de fuerza. */
export function createFlight(origin: Vec3, direction: Vec3, powerLevel: PowerLevel): Flight {
  const speed = LAUNCH_SPEEDS[powerLevel - 1];
  return {
    origin: [...origin],
    velocity: [direction[0] * speed, direction[1] * speed, direction[2] * speed],
    time: 0,
  };
}

/** Escribe en out la posición del centro de la bala en el instante t: p(t) = p0 + v t - g t² / 2 (solo en y). */
export function positionAt(flight: Flight, t: number, out: Vec3): Vec3 {
  out[0] = flight.origin[0] + flight.velocity[0] * t;
  out[1] = flight.origin[1] + flight.velocity[1] * t - 0.5 * GRAVITY * t * t;
  out[2] = flight.origin[2] + flight.velocity[2] * t;
  return out;
}

export function flightPosition(flight: Flight, out: Vec3): Vec3 {
  return positionAt(flight, flight.time, out);
}

/** Hay acierto cuando la distancia entre centros es menor que la suma de los radios. */
export function hitsTarget(position: Vec3, target: readonly [number, number, number]): boolean {
  const dx = position[0] - target[0];
  const dy = position[1] - target[1];
  const dz = position[2] - target[2];
  const reach = TARGET_RADIUS + BULLET_RADIUS;
  return dx * dx + dy * dy + dz * dz < reach * reach;
}

/** La bala toca el suelo cuando su centro baja a un radio de altura sobre él. */
export function touchesGround(position: Vec3): boolean {
  return position[1] <= GROUND_Y + BULLET_RADIUS;
}

// ---------------------------------------------------------------------------
// AABB: caja alineada a los ejes, descrita por sus esquinas mínima y máxima.
// ---------------------------------------------------------------------------

export interface AABB {
  min: Vec3;
  max: Vec3;
}

export function aabbFromCenter(center: readonly number[], half: readonly number[]): AABB {
  return {
    min: [center[0] - half[0], center[1] - half[1], center[2] - half[2]],
    max: [center[0] + half[0], center[1] + half[1], center[2] + half[2]],
  };
}

/**
 * Colisión AABB contra AABB. Dos cajas se tocan si se solapan en los TRES ejes a la vez.
 * Devuelve la tupla (hay colisión, vector de separación). El vector es el desplazamiento más corto
 * que hay que sumarle a la caja a para sacarla de b: se toma el eje con menor solapamiento y
 * el signo según de qué lado de b está el centro de a. Si no hay colisión, el vector es (0, 0, 0).
 */
export function intersectAABB(a: AABB, b: AABB): [boolean, Vec3] {
  const push: Vec3 = [0, 0, 0];
  let smallest = Infinity;
  let axis = -1;
  let sign = 1;
  for (let i = 0; i < 3; i++) {
    const overlap = Math.min(a.max[i], b.max[i]) - Math.max(a.min[i], b.min[i]);
    if (overlap <= 0) return [false, push]; // separadas en este eje: no hay colisión
    if (overlap < smallest) {
      smallest = overlap;
      axis = i;
      const centerA = (a.min[i] + a.max[i]) / 2;
      const centerB = (b.min[i] + b.max[i]) / 2;
      sign = centerA < centerB ? -1 : 1;
    }
  }
  push[axis] = sign * smallest;
  return [true, push];
}

/** Caja de la bala (el cubo que envuelve a la esfera) en una posición. */
export function bulletBox(position: Vec3): AABB {
  return aabbFromCenter(position, [BULLET_RADIUS, BULLET_RADIUS, BULLET_RADIUS]);
}

/** Puntos de la parábola para la vista previa. Se detiene en el suelo o al chocar con un obstáculo. */
export function trajectoryPoints(flight: Flight, count: number, obstacles: readonly AABB[]): Vec3[] {
  // Tiempo hasta el suelo: raíz positiva de y0 + vy t - g t² / 2 = GROUND_Y.
  const a = 0.5 * GRAVITY;
  const b = -flight.velocity[1];
  const c = GROUND_Y - flight.origin[1];
  const discriminant = b * b - 4 * a * c;
  const totalTime = discriminant >= 0 ? (-b + Math.sqrt(discriminant)) / (2 * a) : 2;

  const points: Vec3[] = [];
  for (let i = 1; i <= count; i++) {
    const p = positionAt(flight, (i / count) * totalTime, [0, 0, 0]);
    if (p[1] < GROUND_Y) break;
    if (obstacles.some((box) => intersectAABB(bulletBox(p), box)[0])) break;
    points.push(p);
  }
  return points;
}