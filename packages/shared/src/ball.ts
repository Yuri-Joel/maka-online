/**
 * Bola do Campo do Bairro (Golf 2): física 2D simples no servidor, só para diversão (não conta para nada).
 * Círculo que ressalta nas paredes, nos limites e nos jogadores (quem lhe toca chuta-a), com atrito.
 */
import type { Bounds, Obstacle } from "./constants";
import { PLAYER_BODY_RADIUS } from "./sim";
import type { BallDef, Point } from "./maps/types";

export const BALL_RADIUS = 0.22;
/** velocidade que um jogador dá à bola ao tocar-lhe (m/s) e o máximo */
export const BALL_KICK_SPEED = 7;
export const BALL_MAX_SPEED = 12;
/** atrito: fracção da velocidade que se perde por segundo (exponencial) */
export const BALL_FRICTION_PER_S = 1.6;
/** ressalto: fracção da velocidade que fica depois de bater */
export const BALL_RESTITUTION = 0.7;
/** o estado da sala só leva a posição 10 vezes por segundo */
export const BALL_SYNC_HZ = 10;
/** parada fora do campo durante isto: volta ao meio (ms) */
export const BALL_RESET_IDLE_MS = 20_000;

export interface BallState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** tempo parada fora do campo (ms) */
  idleOutMs: number;
}

export function newBall(def: BallDef): BallState {
  return { x: def.start.x, z: def.start.z, vx: 0, vz: 0, idleOutMs: 0 };
}

/** Jogadores que tocam na bola: posição e (opcional) a velocidade com que vêm. */
export interface BallKicker extends Point {
  vx?: number;
  vz?: number;
}

/** Um passo da física (dt em segundos). Puro: muda só `ball`. */
export function stepBall(
  ball: BallState,
  def: BallDef,
  dt: number,
  kickers: readonly BallKicker[],
  obstacles: readonly Obstacle[],
  bounds: Bounds,
): void {
  // jogadores: quem lhe toca empurra-a para fora de si, com a força de um chuto (mais a velocidade dele)
  const reach = PLAYER_BODY_RADIUS + BALL_RADIUS;
  for (const k of kickers) {
    const dx = ball.x - k.x;
    const dz = ball.z - k.z;
    const d = Math.hypot(dx, dz);
    if (d >= reach) continue;
    const nx = d > 1e-6 ? dx / d : 1;
    const nz = d > 1e-6 ? dz / d : 0;
    ball.x = k.x + nx * reach;
    ball.z = k.z + nz * reach;
    const along = (k.vx ?? 0) * nx + (k.vz ?? 0) * nz;
    const speed = Math.max(BALL_KICK_SPEED, along * 1.6);
    // só muda se a bola não estiver já a afastar-se mais depressa
    if (ball.vx * nx + ball.vz * nz < speed) {
      ball.vx = nx * speed;
      ball.vz = nz * speed;
    }
  }
  const sp = Math.hypot(ball.vx, ball.vz);
  if (sp > BALL_MAX_SPEED) {
    ball.vx *= BALL_MAX_SPEED / sp;
    ball.vz *= BALL_MAX_SPEED / sp;
  }

  // anda em 2 sub-passos (a 12 m/s são 30 cm por tick)
  for (let s = 0; s < 2; s++) {
    ball.x += (ball.vx * dt) / 2;
    ball.z += (ball.vz * dt) / 2;
    // paredes: empurra para fora pelo lado com menos sobreposição e inverte essa velocidade
    for (const o of obstacles) {
      const hw = o.width / 2 + BALL_RADIUS;
      const hd = o.depth / 2 + BALL_RADIUS;
      const px = hw - Math.abs(ball.x - o.x);
      const pz = hd - Math.abs(ball.z - o.z);
      if (px <= 0 || pz <= 0) continue;
      if (px < pz) {
        ball.x = o.x + Math.sign(ball.x - o.x || 1) * hw;
        ball.vx = -ball.vx * BALL_RESTITUTION;
      } else {
        ball.z = o.z + Math.sign(ball.z - o.z || 1) * hd;
        ball.vz = -ball.vz * BALL_RESTITUTION;
      }
    }
    if (ball.x < bounds.minX + BALL_RADIUS || ball.x > bounds.maxX - BALL_RADIUS) {
      ball.x = Math.min(bounds.maxX - BALL_RADIUS, Math.max(bounds.minX + BALL_RADIUS, ball.x));
      ball.vx = -ball.vx * BALL_RESTITUTION;
    }
    if (ball.z < bounds.minZ + BALL_RADIUS || ball.z > bounds.maxZ - BALL_RADIUS) {
      ball.z = Math.min(bounds.maxZ - BALL_RADIUS, Math.max(bounds.minZ + BALL_RADIUS, ball.z));
      ball.vz = -ball.vz * BALL_RESTITUTION;
    }
  }

  const damp = Math.exp(-BALL_FRICTION_PER_S * dt);
  ball.vx *= damp;
  ball.vz *= damp;
  if (Math.hypot(ball.vx, ball.vz) < 0.05) {
    ball.vx = 0;
    ball.vz = 0;
  }

  // esquecida fora do campo: volta ao meio
  const h = def.home;
  const inside = Math.abs(ball.x - h.x) * 2 <= h.width && Math.abs(ball.z - h.z) * 2 <= h.depth;
  ball.idleOutMs = !inside && ball.vx === 0 && ball.vz === 0 ? ball.idleOutMs + dt * 1000 : 0;
  if (ball.idleOutMs >= BALL_RESET_IDLE_MS) Object.assign(ball, newBall(def));
}
