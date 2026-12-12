/**
 * Figurantes do bairro e a confusão aos 100% de MAKA (regras e números em packages/shared/src/crowd.ts).
 * Os figurantes são Players (npc = true, bot = true) com 40 de vida que nunca saem do jogo: KO, ficam no chão
 * 15 s (com estrelas no cliente) e levantam-se onde caíram, a fugir. Decidem a 10 Hz e enfiam inputs na fila,
 * como os bots e a polícia, por isso usam o mesmo motor de golpes e arremessos.
 * - calm: andam pelas ruas (grafo do mapa); perto de uma luta ficam a ver de longe; se levam, fogem e chamam MAKA.
 * - brawler: apanha uma arma ou coisa para atirar perto e ataca quem estiver mais perto (jogador ou figurante).
 * - thrower: arranja pedras/garrafas e atira de 6 a 10 m, com ±12° de erro.
 * - runner: foge para uma borda do mapa, longe das lutas, e fica lá escondido.
 */
import {
  CROWD_CALM_HEAT,
  HEAT_MAX,
  ITEMS,
  ITEM_PICKUP_RANGE,
  MAX_FIGHTING_NPCS,
  MAX_FIGHTING_NPCS_LOW,
  NPC_AI_HZ,
  NPC_FIGHT_RANGE,
  NPC_FLEE_MS,
  NPC_GETUP_MS,
  NPC_HP,
  NPC_REPLACE_MS,
  NPC_THROW_DIST,
  NPC_THROW_ERROR_DEG,
  SPECTATE_RANGE,
  SPECTATOR_RING,
  assignRoles,
  encodeLook,
  randomAvatar,
  spawnGrid,
  throwRange,
  type InputMessage,
  type ItemKind,
  type MapDef,
  type NpcRole,
  type Point,
} from "@maka/shared";
import type { EntityMap } from "./ambient";
import { Player, type WeaponDrop } from "./StreetState";
import { enqueueInput, newRuntime, type World } from "./sim";

/** velocidade a andar (fracção da do jogador) e a correr */
const WALK = 0.35;
const RUN = 1;
/** lutas recentes (para os espectadores e os fujões) */
const FIGHT_MEMORY_MS = 4000;

interface NpcBrain {
  seq: number;
  dx: number;
  dz: number;
  punch: boolean;
  block: boolean;
  use: boolean;
  throwCharge: number | null;
  /** grafo das ruas: vai de a para b */
  a: number;
  b: number;
  off: number;
  pace: number;
  pauseUntil: number;
  fleeUntil: number;
  hide: Point | null;
  nextAttackAt: number;
  lastX: number;
  lastZ: number;
  stuckMs: number;
  sidestepUntil: number;
  sidestepDir: number;
}

export interface Crowd {
  map: MapDef;
  brains: Map<string, NpcBrain>;
  adjacency: number[][];
  nextThinkMs: number;
  rand: () => number;
  /** algum jogador com gráficos baixos: menos figurantes a lutar */
  lowQuality: boolean;
  /** aos 100% de MAKA, até acalmar */
  chaos: boolean;
  fights: Array<{ x: number; z: number; until: number }>;
  /** presos: saem do mapa a esta hora */
  removeAt: Map<string, number>;
  /** quando entra um figurante novo no lugar de um preso */
  replaceAt: number[];
  seq: number;
}

export function createCrowd(world: World, map: MapDef, count: number, rand: () => number = Math.random): Crowd {
  const crowd: Crowd = {
    map,
    brains: new Map(),
    adjacency: map.walkGraph.nodes.map(() => []),
    nextThinkMs: 0,
    rand,
    lowQuality: false,
    chaos: false,
    fights: [],
    removeAt: new Map(),
    replaceAt: [],
    seq: 0,
  };
  for (const [a, b] of map.walkGraph.edges) {
    crowd.adjacency[a]!.push(b);
    crowd.adjacency[b]!.push(a);
  }
  if (map.walkGraph.edges.length === 0) return crowd;
  for (let i = 0; i < count; i++) spawnNpc(world, crowd);
  return crowd;
}

function spawnNpc(world: World, crowd: Crowd) {
  const { nodes, edges } = crowd.map.walkGraph;
  const [a, b] = edges[Math.floor(crowd.rand() * edges.length)]!;
  const A = nodes[a]!;
  const B = nodes[b]!;
  const s = crowd.rand();
  const id = `npc:${++crowd.seq}`;
  const p = new Player();
  p.id = id;
  p.name = "Figurante";
  p.npc = true;
  p.npcRole = crowd.chaos ? "runner" : "calm";
  p.bot = true;
  p.team = crowd.rand() < 0.5 ? "red" : "blue"; // só por ser obrigatório: não conta para nada
  p.look = encodeLook(randomAvatar(30, crowd.rand));
  p.hp = NPC_HP;
  p.lives = 1;
  p.x = A.x + (B.x - A.x) * s;
  p.z = A.z + (B.z - A.z) * s;
  (world.players as unknown as { set(id: string, p: Player): void }).set(id, p);
  const rt = newRuntime("");
  rt.maxHp = NPC_HP;
  rt.infiniteLives = true;
  rt.alwaysGetUp = true;
  rt.respawnDelayMs = NPC_GETUP_MS;
  rt.aimErrorDeg = NPC_THROW_ERROR_DEG;
  world.runtime.set(id, rt);
  crowd.brains.set(id, {
    seq: 0,
    dx: 0,
    dz: 0,
    punch: false,
    block: false,
    use: false,
    throwCharge: null,
    a,
    b,
    off: (crowd.rand() * 2 - 1) * 1.1,
    pace: 0.8 + crowd.rand() * 0.4,
    pauseUntil: 0,
    fleeUntil: 0,
    hide: null,
    nextAttackAt: 0,
    lastX: p.x,
    lastZ: p.z,
    stuckMs: 0,
    sidestepUntil: 0,
    sidestepDir: 1,
  });
}

function removeNpc(world: World, crowd: Crowd, id: string) {
  (world.players as unknown as { delete(id: string): void }).delete(id);
  world.runtime.delete(id);
  crowd.brains.delete(id);
}

/**
 * Um tick. Correr depois do tickWorld (lê world.events) e antes de os eventos serem limpos.
 * heat: o MAKA de agora; policeActive: há polícia na rua.
 */
export function tickCrowd(world: World, crowd: Crowd, drops: EntityMap<WeaponDrop>, heat: number, policeActive: boolean): void {
  const now = world.nowMs;

  // lutas deste tick (para os espectadores) e figurantes que levaram
  for (const ev of world.events) {
    crowd.fights.push({ x: ev.x, z: ev.z, until: now + FIGHT_MEMORY_MS });
    const t = world.players.get(ev.targetId);
    if (!t?.npc) continue;
    const b = crowd.brains.get(ev.targetId);
    if (!b) continue;
    if (!crowd.chaos && ev.damage > 0) b.fleeUntil = now + NPC_FLEE_MS;
    // KO: levanta-se a fugir
    if (ev.lifeLost) {
      t.npcRole = crowd.chaos ? "runner" : "calm";
      b.fleeUntil = now + NPC_GETUP_MS + NPC_FLEE_MS;
      b.hide = null;
    }
  }
  crowd.fights = crowd.fights.filter((f) => f.until > now);
  if (crowd.fights.length > 30) crowd.fights.splice(0, crowd.fights.length - 30);

  // 100%: cada um escolhe o papel; calmo outra vez quando o MAKA desce e a polícia já tratou do assunto
  if (!crowd.chaos && heat >= HEAT_MAX) startChaos(world, crowd);
  else if (crowd.chaos && heat < CROWD_CALM_HEAT && !policeActive) {
    crowd.chaos = false;
    for (const id of crowd.brains.keys()) {
      const p = world.players.get(id);
      if (p) p.npcRole = "calm";
      crowd.brains.get(id)!.hide = null;
    }
  }

  // presos pela polícia: saem do mapa e entra outro mais tarde
  for (const id of crowd.brains.keys()) {
    const p = world.players.get(id);
    if (p?.arrested && !crowd.removeAt.has(id)) crowd.removeAt.set(id, now + 4000);
  }
  for (const [id, at] of crowd.removeAt) {
    if (now < at) continue;
    crowd.removeAt.delete(id);
    removeNpc(world, crowd, id);
    crowd.replaceAt.push(now + NPC_REPLACE_MS);
  }
  crowd.replaceAt = crowd.replaceAt.filter((at) => {
    if (now < at) return true;
    spawnNpc(world, crowd);
    return false;
  });

  const think = now >= crowd.nextThinkMs;
  if (think) crowd.nextThinkMs = now + 1000 / NPC_AI_HZ;
  for (const [id, b] of crowd.brains) {
    const p = world.players.get(id);
    const rt = world.runtime.get(id);
    if (!p || !rt) continue;
    if (think) decide(world, crowd, drops, p, rt.action !== null || now < rt.downUntil || now < rt.stunnedUntil, b);
    const input: InputMessage = {
      seq: ++b.seq,
      dx: b.dx,
      dz: b.dz,
      punch: b.punch,
      grab: false,
      block: b.block,
      use: b.use,
      fire: false,
      swap: false,
      drop: false,
      ...(b.throwCharge !== null ? { throw: b.throwCharge } : {}),
    };
    b.punch = false;
    b.use = false;
    b.throwCharge = null;
    enqueueInput(p, rt, input);
  }
}

function startChaos(world: World, crowd: Crowd) {
  crowd.chaos = true;
  const ids = [...crowd.brains.keys()];
  const roles = assignRoles(ids.length, crowd.lowQuality ? MAX_FIGHTING_NPCS_LOW : MAX_FIGHTING_NPCS, crowd.rand);
  ids.forEach((id, i) => {
    const p = world.players.get(id);
    const rt = world.runtime.get(id);
    if (!p) return;
    // quem está no chão levanta-se a fugir
    p.npcRole = rt && world.nowMs < rt.downUntil ? "runner" : roles[i]!;
    crowd.brains.get(id)!.hide = null;
  });
}

function decide(world: World, crowd: Crowd, drops: EntityMap<WeaponDrop>, p: Player, busy: boolean, b: NpcBrain) {
  const now = world.nowMs;
  b.block = false;
  if (p.out || busy) {
    b.dx = 0;
    b.dz = 0;
    return;
  }
  const role = p.npcRole as NpcRole;
  if (role === "brawler") return brawl(world, crowd, drops, p, b, now);
  if (role === "thrower") return throwFromAfar(world, drops, p, b, now);
  if (role === "runner" || now < b.fleeUntil) return runAway(crowd, p, b, now);
  return wander(crowd, p, b, now);
}

// ── calmo: anda pelas ruas, vê as lutas de longe ─────────────────────────

function wander(crowd: Crowd, p: Player, b: NpcBrain, now: number) {
  // luta perto: vai ver, mas de longe
  const fight = nearest(crowd.fights, p, SPECTATE_RANGE);
  if (fight) {
    const d = Math.hypot(fight.x - p.x, fight.z - p.z);
    if (d < SPECTATOR_RING[0] - 1.5) {
      // perto demais: afasta-se
      steer(b, p, p.x * 2 - fight.x, p.z * 2 - fight.z, now, RUN * 0.6);
    } else if (d > SPECTATOR_RING[1]) {
      steer(b, p, fight.x, fight.z, now, WALK * b.pace);
    } else {
      faceTo(b, p, fight.x, fight.z);
    }
    return;
  }
  if (now < b.pauseUntil) {
    b.dx = 0;
    b.dz = 0;
    return;
  }
  const nodes = crowd.map.walkGraph.nodes;
  const A = nodes[b.a]!;
  const B = nodes[b.b]!;
  const len = Math.hypot(B.x - A.x, B.z - A.z) || 1;
  // ponto do outro lado da rua, com o afastamento lateral
  const tx = B.x - ((B.z - A.z) / len) * b.off;
  const tz = B.z + ((B.x - A.x) / len) * b.off;
  if (Math.hypot(tx - p.x, tz - p.z) < 1.2) {
    const options = crowd.adjacency[b.b]!.filter((n) => n !== b.a);
    const pool = options.length ? options : crowd.adjacency[b.b]!;
    b.a = b.b;
    b.b = pool[Math.floor(crowd.rand() * pool.length)]!;
    b.off = (crowd.rand() * 2 - 1) * 1.1;
    if (crowd.rand() < 0.3) b.pauseUntil = now + 1000 + crowd.rand() * 3000;
    return;
  }
  steer(b, p, tx, tz, now, WALK * b.pace);
}

// ── fujão: corre para longe das lutas e esconde-se numa borda ────────────

function runAway(crowd: Crowd, p: Player, b: NpcBrain, now: number) {
  if (!b.hide) b.hide = hideSpot(crowd, p);
  if (Math.hypot(b.hide.x - p.x, b.hide.z - p.z) < 1) {
    b.dx = 0;
    b.dz = 0;
    return;
  }
  steer(b, p, b.hide.x, b.hide.z, now, RUN * b.pace);
}

/** Um ponto livre perto de uma borda do mapa, do lado contrário às lutas. */
function hideSpot(crowd: Crowd, p: Player): Point {
  // esconderijos do mapa (becos, barracas, atrás das chatas): o mais longe das lutas e não muito longe
  const spots = crowd.map.hideSpots;
  if (spots?.length) {
    let bestSpot: Point = spots[0]!;
    let bestS = -Infinity;
    for (const h of spots) {
      let fightD = 40;
      for (const f of crowd.fights) fightD = Math.min(fightD, Math.hypot(f.x - h.x, f.z - h.z));
      // espalha um pouco (não vão todos para o mesmo)
      const s = fightD - Math.hypot(h.x - p.x, h.z - p.z) * 0.3 + crowd.rand() * 6;
      if (s > bestS) {
        bestS = s;
        bestSpot = h;
      }
    }
    return { x: bestSpot.x + (crowd.rand() - 0.5) * 0.4, z: bestSpot.z + (crowd.rand() - 0.5) * 0.4 };
  }
  const grid = spawnGrid(crowd.map);
  const bnd = crowd.map.bounds;
  let best: Point = { x: p.x, z: p.z };
  let bestScore = -Infinity;
  for (let i = 0; i < 40; i++) {
    const q = grid[Math.floor(crowd.rand() * grid.length)]!;
    const edge = Math.min(q.x - bnd.minX, bnd.maxX - q.x, q.z - bnd.minZ, bnd.maxZ - q.z);
    let fightD = 40;
    for (const f of crowd.fights) fightD = Math.min(fightD, Math.hypot(f.x - q.x, f.z - q.z));
    const score = fightD - edge * 0.8 - Math.hypot(q.x - p.x, q.z - p.z) * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }
  return best;
}

// ── brigão: apanha uma arma e ataca quem estiver mais perto ──────────────

function brawl(world: World, crowd: Crowd, drops: EntityMap<WeaponDrop>, p: Player, b: NpcBrain, now: number) {
  const target = nearestOther(world, p, NPC_FIGHT_RANGE);
  // sem nada na mão: vai buscar o que estiver perto (se o alvo não estiver colado)
  if (!p.weapon && (!target || target.d > 3)) {
    const item = nearestDrop(drops, p, 6, () => true);
    if (item) return goPickUp(b, p, item, now);
  }
  if (!target) {
    // ninguém perto: vai para a luta mais perto (ou fica)
    const fight = nearest(crowd.fights, p, 40);
    if (fight) return steer(b, p, fight.x, fight.z, now, RUN * 0.7);
    b.dx = 0;
    b.dz = 0;
    return;
  }
  const t = target.p;
  const reach = p.weapon && ITEMS[p.weapon as ItemKind].melee ? ITEMS[p.weapon as ItemKind].melee!.range : 1.2;
  if (target.d > reach * 0.85) return steer(b, p, t.x, t.z, now, RUN);
  faceTo(b, p, t.x, t.z);
  if (now >= b.nextAttackAt) {
    b.punch = true;
    b.nextAttackAt = now + 500 + Math.random() * 500;
  }
}

// ── atirador: arranja pedras e atira de longe ────────────────────────────

const MISSILES: ReadonlySet<string> = new Set(["pedra", "garrafa", "faca"]);

function throwFromAfar(world: World, drops: EntityMap<WeaponDrop>, p: Player, b: NpcBrain, now: number) {
  const hasMissile = MISSILES.has(p.weapon);
  if (!hasMissile) {
    const item = nearestDrop(drops, p, 25, (k) => MISSILES.has(k));
    if (item) return goPickUp(b, p, item, now);
  }
  const target = nearestOther(world, p, NPC_THROW_DIST[1] + 4);
  if (!target) {
    b.dx = 0;
    b.dz = 0;
    return;
  }
  const t = target.p;
  if (target.d < NPC_THROW_DIST[0]) return steer(b, p, p.x * 2 - t.x, p.z * 2 - t.z, now, RUN);
  if (target.d > NPC_THROW_DIST[1]) return steer(b, p, t.x, t.z, now, RUN * 0.8);
  faceTo(b, p, t.x, t.z);
  if (hasMissile && now >= b.nextAttackAt) {
    const kind = p.weapon as ItemKind;
    b.throwCharge = Math.min(1, Math.max(0, (target.d / throwRange(kind, 1) - 0.45) / 0.55 + 0.1));
    b.nextAttackAt = now + 1200 + Math.random() * 800;
  }
}

// ── ajudas ───────────────────────────────────────────────────────────────

function goPickUp(b: NpcBrain, p: Player, item: WeaponDrop, now: number) {
  if (Math.hypot(item.x - p.x, item.z - p.z) <= ITEM_PICKUP_RANGE * 0.8) {
    b.use = true;
    b.dx = 0;
    b.dz = 0;
  } else steer(b, p, item.x, item.z, now, RUN);
}

function nearestDrop(drops: EntityMap<WeaponDrop>, p: Player, range: number, ok: (k: string) => boolean): WeaponDrop | null {
  let best: WeaponDrop | null = null;
  let bestD = range;
  for (const [, d] of drops) {
    // as armas de fogo ficam para os jogadores
    if (ITEMS[d.kind as ItemKind]?.gun || !ok(d.kind)) continue;
    const dd = Math.hypot(d.x - p.x, d.z - p.z);
    if (dd < bestD) {
      bestD = dd;
      best = d;
    }
  }
  return best;
}

/** O mais perto de p (jogador ou figurante, nunca a polícia), de pé, até `range`. */
function nearestOther(world: World, p: Player, range: number): { p: Player; d: number } | null {
  let best: { p: Player; d: number } | null = null;
  for (const [id, o] of world.players) {
    if (id === p.id || o.out || o.police) continue;
    const rt = world.runtime.get(id);
    if (rt && world.nowMs < rt.downUntil) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d <= range && (!best || d < best.d)) best = { p: o, d };
  }
  return best;
}

function nearest(list: ReadonlyArray<Point>, p: Point, range: number): Point | null {
  let best: Point | null = null;
  let bestD = range;
  for (const f of list) {
    const d = Math.hypot(f.x - p.x, f.z - p.z);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

function steer(b: NpcBrain, p: Player, x: number, z: number, now: number, speed: number) {
  const moved = Math.hypot(p.x - b.lastX, p.z - b.lastZ);
  b.lastX = p.x;
  b.lastZ = p.z;
  b.stuckMs = moved < 0.03 ? b.stuckMs + 1000 / NPC_AI_HZ : 0;
  if (b.stuckMs > 600 && now >= b.sidestepUntil) {
    b.sidestepUntil = now + 600;
    b.sidestepDir = -b.sidestepDir;
    b.stuckMs = 0;
  }
  let a = Math.atan2(x - p.x, z - p.z);
  if (now < b.sidestepUntil) a += (Math.PI / 2) * b.sidestepDir;
  b.dx = Math.sin(a) * speed;
  b.dz = Math.cos(a) * speed;
}

function faceTo(b: NpcBrain, p: Player, x: number, z: number) {
  const a = Math.atan2(x - p.x, z - p.z);
  b.dx = Math.sin(a) * 0.05;
  b.dz = Math.cos(a) * 0.05;
}
