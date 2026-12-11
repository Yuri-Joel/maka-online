/**
 * Simulação pura (sem I/O). O game-server corre-a com autoridade, e o cliente pode usá-la para prever o movimento.
 * Não mudar o comportamento sem actualizar os testes: a previsão do cliente depende de ser idêntica.
 */
import {
  MAP_BOUNDS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  WATER_QUEUE_OBSTACLES,
  type Bounds,
  type Obstacle,
} from "./constants";

export interface Vec2 {
  x: number;
  z: number;
}

/** Limita o vector a comprimento ≤ 1 (o joystick na diagonal não anda mais depressa). */
export function normalizeMove(dx: number, dz: number): Vec2 {
  if (!Number.isFinite(dx) || !Number.isFinite(dz)) return { x: 0, z: 0 };
  const len = Math.hypot(dx, dz);
  if (len > 1) return { x: dx / len, z: dz / len };
  return { x: dx, z: dz };
}

export function clampToBounds(p: Vec2, radius: number, b: Bounds = MAP_BOUNDS): Vec2 {
  return {
    x: Math.min(b.maxX - radius, Math.max(b.minX + radius, p.x)),
    z: Math.min(b.maxZ - radius, Math.max(b.minZ + radius, p.z)),
  };
}

/** Empurra um círculo para fora de um rectângulo (AABB). Devolve a posição corrigida. */
export function pushOutOfRect(p: Vec2, radius: number, o: Obstacle): Vec2 {
  const hw = o.width / 2;
  const hd = o.depth / 2;
  const cx = Math.max(o.x - hw, Math.min(p.x, o.x + hw));
  const cz = Math.max(o.z - hd, Math.min(p.z, o.z + hd));
  const ox = p.x - cx;
  const oz = p.z - cz;
  const d2 = ox * ox + oz * oz;

  if (d2 >= radius * radius) return p; // sem colisão

  if (d2 > 1e-12) {
    // centro fora do rectângulo: empurra ao longo da normal
    const d = Math.sqrt(d2);
    const k = (radius - d) / d;
    return { x: p.x + ox * k, z: p.z + oz * k };
  }

  // centro dentro do rectângulo: sai pelo lado mais próximo
  const left = p.x - (o.x - hw);
  const right = o.x + hw - p.x;
  const back = p.z - (o.z - hd);
  const front = o.z + hd - p.z;
  const m = Math.min(left, right, back, front);
  if (m === left) return { x: o.x - hw - radius, z: p.z };
  if (m === right) return { x: o.x + hw + radius, z: p.z };
  if (m === back) return { x: p.x, z: o.z - hd - radius };
  return { x: p.x, z: o.z + hd + radius };
}

export function collidesWithAny(p: Vec2, radius: number, obstacles: readonly Obstacle[]): boolean {
  return obstacles.some((o) => {
    const cx = Math.max(o.x - o.width / 2, Math.min(p.x, o.x + o.width / 2));
    const cz = Math.max(o.z - o.depth / 2, Math.min(p.z, o.z + o.depth / 2));
    return (p.x - cx) ** 2 + (p.z - cz) ** 2 < radius * radius - 1e-9;
  });
}

export interface MoveOptions {
  dt: number;
  speed?: number;
  radius?: number;
  obstacles?: readonly Obstacle[];
  bounds?: Bounds;
}

/**
 * Um passo de movimento. Move por eixo (X e depois Z) e resolve a colisão a cada eixo,
 * o que deixa o jogador deslizar ao longo das paredes em vez de ficar preso.
 * O passo máximo por tick (4,5 m/s × 0,05 s = 0,225 m) é menor do que o raio, por isso não atravessa paredes.
 */
export function stepMovement(pos: Vec2, dx: number, dz: number, opts: MoveOptions): Vec2 {
  const speed = opts.speed ?? PLAYER_SPEED;
  const radius = opts.radius ?? PLAYER_RADIUS;
  const obstacles = opts.obstacles ?? WATER_QUEUE_OBSTACLES;
  const bounds = opts.bounds ?? MAP_BOUNDS;
  const m = normalizeMove(dx, dz);

  // parado também: quem está dentro de um obstáculo (nasceu lá, foi empurrado) sai
  let p: Vec2 = resolveCollisions(clampToBounds(pos, radius, bounds), radius, obstacles, bounds);
  p = stepAxis(p, "x", m.x * speed * opts.dt, m.z, radius, obstacles, bounds);
  p = stepAxis(p, "z", m.z * speed * opts.dt, m.x, radius, obstacles, bounds);
  return p;
}

/** Iterações da resolução da colisão por passo. */
const COLLISION_ITERATIONS = 3;

/**
 * Círculo contra todos os rectângulos: cada um empurra para fora pela normal do ponto mais perto
 * (o que arredonda as esquinas: soma de Minkowski). Repete até não haver sobreposição, no máximo 3 vezes.
 */
export function resolveCollisions(p: Vec2, radius: number, obstacles: readonly Obstacle[], bounds: Bounds): Vec2 {
  let q = p;
  for (let it = 0; it < COLLISION_ITERATIONS; it++) {
    let moved = false;
    for (const o of obstacles) {
      // só os que estão perto (o raio do obstáculo mais o do jogador)
      if (Math.abs(q.x - o.x) > o.width / 2 + radius || Math.abs(q.z - o.z) > o.depth / 2 + radius) continue;
      const r = pushOutOfRect(q, radius, o);
      if (r !== q) {
        q = r;
        moved = true;
      }
    }
    q = clampToBounds(q, radius, bounds);
    if (!moved) break;
  }
  return q;
}

/** Quanto se pode desviar para contornar uma esquina (a ponta da parede que bloqueia, no máximo). */
const CORNER_ASSIST = 0.4;

/**
 * Move num eixo e resolve a colisão (deslizando ao longo das paredes). Se o que bloqueia é só a ponta de uma
 * parede (uma esquina a menos de 0,4 m do lado livre), desvia de lado para contornar, em vez de ficar preso.
 * Só ajuda quando o jogador vai quase a direito nesse eixo. Se mesmo assim ficar sobreposto (fenda mais estreita
 * do que o corpo), não anda neste eixo: nunca acaba dentro de uma parede.
 */
function stepAxis(
  p: Vec2,
  axis: "x" | "z",
  amount: number,
  otherInput: number,
  radius: number,
  obstacles: readonly Obstacle[],
  bounds: Bounds,
): Vec2 {
  if (Math.abs(amount) < 1e-9) return p;
  const moved = (from: Vec2, d: number): Vec2 => {
    const target = axis === "x" ? { x: from.x + d, z: from.z } : { x: from.x, z: from.z + d };
    const q = resolveCollisions(target, radius, obstacles, bounds);
    return collidesWithAny(q, radius, obstacles) ? from : q;
  };
  const q = moved(p, amount);
  const progress = axis === "x" ? q.x - p.x : q.z - p.z;
  if (Math.abs(progress) >= Math.abs(amount) * 0.6 || Math.abs(otherInput) > 0.35) return q;

  // quem bloqueia, e para que lado se contorna mais depressa
  const ahead = axis === "x" ? { x: p.x + amount, z: p.z } : { x: p.x, z: p.z + amount };
  let side = 0;
  let shift = 0;
  for (const o of obstacles) {
    if (!collidesWithAny(ahead, radius, [o])) continue;
    const c = axis === "x" ? p.z : p.x;
    const center = axis === "x" ? o.z : o.x;
    const half = (axis === "x" ? o.depth : o.width) / 2;
    const toMin = center - half - radius - c; // negativo
    const toMax = center + half + radius - c; // positivo
    const s = Math.abs(toMin) < Math.abs(toMax) ? toMin : toMax;
    if (Math.abs(s) > CORNER_ASSIST) return q; // parede a sério: não há esquina para contornar
    const sign = Math.sign(s);
    if (side !== 0 && sign !== side) return q; // esquinas dos dois lados: é um beco estreito
    side = sign;
    shift = Math.max(shift, Math.abs(s));
  }
  if (side === 0) return q;
  // desvia de lado (no máximo o que andaria neste tick) e tenta outra vez
  const step = Math.min(shift + 1e-3, Math.abs(amount));
  const nudged = axis === "x" ? { x: p.x, z: p.z + side * step } : { x: p.x + side * step, z: p.z };
  const r = resolveCollisions(nudged, radius, obstacles, bounds);
  if (collidesWithAny(r, radius, obstacles)) return q;
  return moved(r, amount * 0.5);
}

/** Raio do corpo para a colisão entre jogadores (dois corpos ficam a pelo menos 2 × isto). */
export const PLAYER_BODY_RADIUS = 0.4;

/**
 * Afasta dois corpos sobrepostos, metade para cada lado. Devolve as novas posições.
 * Exactamente em cima um do outro: separa ao longo de X (determinístico, igual nos dois lados).
 */
export function separatePair(a: Vec2, b: Vec2, minDist = PLAYER_BODY_RADIUS * 2): [Vec2, Vec2] {
  let dx = b.x - a.x;
  let dz = b.z - a.z;
  let d = Math.hypot(dx, dz);
  if (d >= minDist) return [a, b];
  if (d < 1e-6) {
    dx = 1;
    dz = 0;
    d = 1e-6;
  } else {
    dx /= d;
    dz /= d;
  }
  const push = (minDist - d) / 2;
  return [
    { x: a.x - dx * push, z: a.z - dz * push },
    { x: b.x + dx * push, z: b.z + dz * push },
  ];
}

/**
 * Empurra p para fora dos círculos dos outros corpos (o cliente usa-o na previsão: os outros não se mexem
 * do ponto de vista do jogador local, por isso é ele que sai).
 */
export function pushOutOfBodies(p: Vec2, others: readonly Vec2[], minDist = PLAYER_BODY_RADIUS * 2): Vec2 {
  let q = p;
  for (const o of others) {
    const dx = q.x - o.x;
    const dz = q.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d >= minDist) continue;
    if (d < 1e-6) q = { x: o.x + minDist, z: q.z };
    else q = { x: o.x + (dx / d) * minDist, z: o.z + (dz / d) * minDist };
  }
  return q;
}

/** Direcção em radianos; mantém a anterior quando parado. 0 = +Z. */
export function facing(dx: number, dz: number, prevDir: number): number {
  const m = normalizeMove(dx, dz);
  if (Math.hypot(m.x, m.z) < 0.05) return prevDir;
  return Math.atan2(m.x, m.z);
}

export function isMoving(dx: number, dz: number): boolean {
  const m = normalizeMove(dx, dz);
  return Math.hypot(m.x, m.z) >= 0.05;
}

/** Ângulo (em graus) entre a direcção dir e o vector de (fromX, fromZ) até (toX, toZ). */
export function angleTo(dir: number, fromX: number, fromZ: number, toX: number, toZ: number): number {
  const a = Math.atan2(toX - fromX, toZ - fromZ);
  let d = Math.abs(a - dir) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return (d * 180) / Math.PI;
}

/** O ponto (tx, tz) está dentro do cone de alcance range e abertura arcDeg à frente de quem está em (x, z) a olhar para dir? */
export function inCone(x: number, z: number, dir: number, tx: number, tz: number, range: number, arcDeg: number): boolean {
  const dist = Math.hypot(tx - x, tz - z);
  if (dist > range) return false;
  if (dist < 0.3) return true; // colados: conta sempre
  return angleTo(dir, x, z, tx, tz) <= arcDeg / 2;
}
