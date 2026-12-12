/**
 * Mira assistida do arremesso (pura): o servidor usa-a para decidir, o cliente para desenhar a linha no chão.
 * Direcção livre (360°) a partir de para onde se olha; se houver um inimigo no cone, à vista e ao alcance,
 * aponta para a posição ACTUAL dele. O objecto voa a direito (não persegue ninguém).
 */
import { ITEMS, THROW_AIM_ASSIST_DEG, type ItemKind } from "./combat";
import { segmentRectHit, type RectLike } from "./projectile";
import { angleTo } from "./sim";

export interface AimCandidate {
  id: string;
  x: number;
  z: number;
}

export interface ThrowAim {
  /** direcção final (radianos, atan2(dx, dz)) */
  dir: number;
  /** o alvo escolhido pela ajuda, ou null (vai para onde se olha) */
  targetId: string | null;
}

/** Há uma parede entre os dois pontos? (os obstáculos que param os objectos atirados) */
export function lineBlocked(x0: number, z0: number, x1: number, z1: number, obstacles: readonly RectLike[]): boolean {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minZ = Math.min(z0, z1);
  const maxZ = Math.max(z0, z1);
  for (const o of obstacles) {
    // fora da caixa do segmento: nem vale a pena
    if (o.x + o.width / 2 < minX || o.x - o.width / 2 > maxX || o.z + o.depth / 2 < minZ || o.z - o.depth / 2 > maxZ) continue;
    if (segmentRectHit(x0, z0, x1, z1, o)) return true;
  }
  return false;
}

/**
 * from: quem atira; dir: para onde olha (ou a direcção que o cliente mandou); kind: o objecto;
 * enemies: só os que podem ser alvo (sem colegas, sem quem está fora).
 */
export function throwAim(
  from: { x: number; z: number },
  dir: number,
  kind: ItemKind,
  enemies: Iterable<AimCandidate>,
  obstacles: readonly RectLike[],
): ThrowAim {
  return aimAssist(from, dir, ITEMS[kind].thrown.range, enemies, obstacles);
}

/** A mesma ajuda com outro alcance (as armas de fogo usam-na com o alcance do tiro). */
export function aimAssist(
  from: { x: number; z: number },
  dir: number,
  maxRange: number,
  enemies: Iterable<AimCandidate>,
  obstacles: readonly RectLike[],
): ThrowAim {
  let best: AimCandidate | null = null;
  let bestD = maxRange;
  for (const e of enemies) {
    const d = Math.hypot(e.x - from.x, e.z - from.z);
    if (d > bestD || d < 1e-3) continue;
    if (angleTo(dir, from.x, from.z, e.x, e.z) > THROW_AIM_ASSIST_DEG) continue;
    if (lineBlocked(from.x, from.z, e.x, e.z, obstacles)) continue;
    bestD = d;
    best = e;
  }
  if (!best) return { dir, targetId: null };
  return { dir: Math.atan2(best.x - from.x, best.z - from.z), targetId: best.id };
}

/** Margem para manter uma diagonal: largar W e D quase ao mesmo tempo não a deve perder. */
export const DIAGONAL_GRACE_MS = 120;

/**
 * Direcção de mira a partir das teclas/joystick, a cada tick do cliente: se se passou de uma diagonal para uma recta
 * e logo a seguir se largou tudo (dentro de DIAGONAL_GRACE_MS), fica a diagonal.
 * state é guardado pelo cliente entre ticks.
 */
export interface AimTracker {
  dir: number;
  /** última diagonal e quando foi deixada */
  diagDir: number | null;
  diagLeftAt: number;
  wasDiag: boolean;
}

export function newAimTracker(dir = 0): AimTracker {
  return { dir, diagDir: null, diagLeftAt: -Infinity, wasDiag: false };
}

export function trackAim(t: AimTracker, dx: number, dz: number, now: number): number {
  const moving = Math.abs(dx) > 1e-3 || Math.abs(dz) > 1e-3;
  if (!moving) {
    // largou tudo pouco depois de sair da diagonal: volta a ela
    if (t.diagDir !== null && now - t.diagLeftAt <= DIAGONAL_GRACE_MS) t.dir = t.diagDir;
    t.diagDir = null;
    t.wasDiag = false;
    return t.dir;
  }
  const diag = Math.abs(dx) > 0.3 && Math.abs(dz) > 0.3;
  const d = Math.atan2(dx, dz);
  if (t.wasDiag && !diag) {
    t.diagDir = t.dir;
    t.diagLeftAt = now;
  } else if (diag) {
    t.diagDir = null;
  }
  t.wasDiag = diag;
  t.dir = d;
  return t.dir;
}
