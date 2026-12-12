/**
 * Geometria dos projécteis (pura, testada): colisão varrida, para um objecto rápido nunca atravessar
 * um jogador ou uma parede entre dois ticks (a 20 m/s anda 1 m por tick).
 */
import { SHIELD_ARC_DEG } from "./combat";
import { angleTo } from "./sim";

/**
 * Primeiro instante t ∈ [0, 1] em que o segmento (x0,z0)→(x1,z1) toca o círculo (cx, cz, r); null se não toca.
 * Se já começa dentro do círculo, devolve 0.
 */
export function segmentCircleT(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  cx: number,
  cz: number,
  r: number,
): number | null {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const fx = x0 - cx;
  const fz = z0 - cz;
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  if (a < 1e-12) return null;
  const b = 2 * (fx * dx + fz * dz);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

export interface RectLike {
  x: number;
  z: number;
  width: number;
  depth: number;
}

/**
 * Primeiro instante t ∈ [0, 1] em que o segmento entra no rectângulo (alargado de pad), e a normal da face
 * em que entra (para o ressalto). null se não entra. Se já começa dentro, t = 0 e a normal aponta para trás.
 */
export function segmentRectHit(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  r: RectLike,
  pad = 0,
): { t: number; nx: number; nz: number } | null {
  const minX = r.x - r.width / 2 - pad;
  const maxX = r.x + r.width / 2 + pad;
  const minZ = r.z - r.depth / 2 - pad;
  const maxZ = r.z + r.depth / 2 + pad;
  const dx = x1 - x0;
  const dz = z1 - z0;
  if (x0 >= minX && x0 <= maxX && z0 >= minZ && z0 <= maxZ) {
    const len = Math.hypot(dx, dz) || 1;
    return { t: 0, nx: -dx / len, nz: -dz / len };
  }
  let tEnter = 0;
  let tExit = 1;
  let nx = 0;
  let nz = 0;
  // eixo X
  if (Math.abs(dx) < 1e-12) {
    if (x0 < minX || x0 > maxX) return null;
  } else {
    let t1 = (minX - x0) / dx;
    let t2 = (maxX - x0) / dx;
    let n = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      n = 1;
    }
    if (t1 > tEnter) {
      tEnter = t1;
      nx = n;
      nz = 0;
    }
    tExit = Math.min(tExit, t2);
    if (tEnter > tExit) return null;
  }
  // eixo Z
  if (Math.abs(dz) < 1e-12) {
    if (z0 < minZ || z0 > maxZ) return null;
  } else {
    let t1 = (minZ - z0) / dz;
    let t2 = (maxZ - z0) / dz;
    let n = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      n = 1;
    }
    if (t1 > tEnter) {
      tEnter = t1;
      nx = 0;
      nz = n;
    }
    tExit = Math.min(tExit, t2);
    if (tEnter > tExit) return null;
  }
  return { t: tEnter, nx, nz };
}

/**
 * Um escudo levantado por quem está em (hx, hz) a olhar para hdir apanha o que vem de (fx, fz)?
 * Só de frente: dentro de SHIELD_ARC_DEG (120°, ±60°).
 */
export function shieldCovers(hx: number, hz: number, hdir: number, fx: number, fz: number): boolean {
  return angleTo(hdir, hx, hz, fx, fz) <= SHIELD_ARC_DEG / 2;
}
