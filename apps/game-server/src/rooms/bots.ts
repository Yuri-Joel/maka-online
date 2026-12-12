/**
 * Bots dos esquadrões (modo squads). Cada bot é um Player normal (bot = true, leaderId = o líder) e joga com
 * inputs como toda a gente: a IA decide a 10 Hz (BOT_AI_HZ) e manda um input por tick com essa decisão.
 *
 * Comportamento:
 *  - follow (por omissão): formação solta à volta do líder; ataca o inimigo mais perto até 8 m.
 *  - attack: vai ao inimigo para onde o líder estava a olhar quando deu a ordem (até ele cair), depois volta ao normal.
 *  - defend: fica colado ao líder, levanta a guarda quando há perigo e só bate a quem chegar perto.
 *  - Líder no chão: os bots guardam a posição dele até ele se levantar.
 *  - Apanham objectos perto, atiram os do bolso e defendem quando um inimigo vai bater ou atirar.
 *  - Um bot sem líder (o "líder bot" que entra no lugar de quem não apareceu) caça o inimigo mais perto.
 */
import {
  BOT_ATTACK_RANGE,
  BOT_AI_HZ,
  BOT_PICKUP_RANGE,
  BOT_SKILL,
  ITEMS,
  loadedGun,
  ITEM_PICKUP_RANGE,
  TICK_MS,
  throwRange,
  type BotDifficulty,
  type InputMessage,
  type SquadOrder,
} from "@maka/shared";
import type { MapSchema } from "@colyseus/schema";
import type { Player, WeaponDrop } from "./StreetState";
import { allies, enqueueInput, type PlayerRuntime, type World } from "./sim";

interface Brain {
  leaderId: string;
  /** ângulo do lugar na formação à volta do líder */
  slotAngle: number;
  seq: number;
  /** decisão actual, repetida a cada tick até à próxima */
  dx: number;
  dz: number;
  block: boolean;
  /** acções de um só tick, gastas no próximo input */
  punch: boolean;
  use: boolean;
  /** trocar o lugar activo no próximo input */
  swap: boolean;
  /** J premido (a AK dispara enquanto estiver) */
  fire: boolean;
  throwCharge: number | null;
  /** inimigo escolhido e quando o bot "reage" a ele (tempo de reacção) */
  targetId: string;
  reactAt: number;
  /** alvo da ordem "Ataca" */
  orderTargetId: string;
  /** para se desencalhar das paredes */
  lastX: number;
  lastZ: number;
  stuckMs: number;
  sidestepUntil: number;
  sidestepDir: number;
}

export interface Bots {
  difficulty: BotDifficulty;
  brains: Map<string, Brain>;
  /** ordem actual de cada líder */
  orders: Map<string, SquadOrder>;
  nextThinkMs: number;
  rand: () => number;
}

export function createBots(difficulty: BotDifficulty, rand: () => number = Math.random): Bots {
  return { difficulty, brains: new Map(), orders: new Map(), nextThinkMs: 0, rand };
}

export function addBot(bots: Bots, botId: string, leaderId: string, slot: number, of: number) {
  bots.brains.set(botId, {
    leaderId,
    slotAngle: Math.PI + ((slot + 0.5) / of - 0.5) * Math.PI * 1.2,
    seq: 0,
    dx: 0,
    dz: 0,
    block: false,
    punch: false,
    use: false,
    swap: false,
    fire: false,
    throwCharge: null,
    targetId: "",
    reactAt: 0,
    orderTargetId: "",
    lastX: 0,
    lastZ: 0,
    stuckMs: 0,
    sidestepUntil: 0,
    sidestepDir: 1,
  });
}

/** O líder deu uma ordem. "Ataca" fixa o inimigo para onde ele está a olhar (ou o mais perto à frente). */
export function giveOrder(world: World, bots: Bots, leaderId: string, order: SquadOrder) {
  bots.orders.set(leaderId, order);
  const leader = world.players.get(leaderId);
  let targetId = "";
  if (order === "attack" && leader) {
    let best = Infinity;
    for (const [id, p] of world.players) {
      if (p.out || p.npc || allies(world, leader, p) || id === leaderId) continue;
      const d = Math.hypot(p.x - leader.x, p.z - leader.z);
      const ang = Math.abs(wrap(Math.atan2(p.x - leader.x, p.z - leader.z) - leader.dir));
      // o que está mais à frente conta mais: distância + penalização pelo ângulo
      const score = d + ang * 6;
      if (ang < Math.PI / 2 && score < best) {
        best = score;
        targetId = id;
      }
    }
  }
  for (const b of bots.brains.values()) if (b.leaderId === leaderId) b.orderTargetId = targetId;
}

/** Chamado a cada tick, antes do tickWorld. */
export function tickBots(world: World, bots: Bots, drops: MapSchema<WeaponDrop>) {
  const now = world.nowMs;
  const think = now >= bots.nextThinkMs;
  if (think) bots.nextThinkMs = now + 1000 / BOT_AI_HZ;
  for (const [id, brain] of bots.brains) {
    const p = world.players.get(id);
    const rt = world.runtime.get(id);
    if (!p || !rt) continue;
    if (think) decide(world, bots, id, p, rt, brain, drops);
    const input: InputMessage = {
      seq: ++brain.seq,
      dx: brain.dx,
      dz: brain.dz,
      punch: brain.punch,
      grab: false,
      block: brain.block,
      use: brain.use,
      swap: brain.swap,
      drop: false,
      fire: brain.fire,
      ...(brain.throwCharge !== null ? { throw: brain.throwCharge } : {}),
    };
    brain.punch = false;
    brain.use = false;
    brain.swap = false;
    brain.throwCharge = null;
    enqueueInput(p, rt, input);
  }
}

function decide(world: World, bots: Bots, id: string, p: Player, rt: PlayerRuntime, b: Brain, drops: MapSchema<WeaponDrop>) {
  const now = world.nowMs;
  const skill = BOT_SKILL[bots.difficulty];
  const rand = bots.rand;
  b.dx = 0;
  b.dz = 0;
  b.block = false;
  if (p.out || now < rt.downUntil) return;

  const leader = b.leaderId ? world.players.get(b.leaderId) : undefined;
  const leaderRt = b.leaderId ? world.runtime.get(b.leaderId) : undefined;
  const order: SquadOrder = (b.leaderId && bots.orders.get(b.leaderId)) || "follow";
  const leaderDown = !!leader && !!leaderRt && (leader.out || now < leaderRt.downUntil);
  // o ponto que o bot guarda: o líder (ou a posição dele, se caiu); sem líder, ele próprio
  const anchor = leader ?? p;

  // ---- perigo: inimigo perto a preparar um golpe ou a atirar → guarda (com probabilidade)
  let threat = false;
  for (const [oid, o] of world.players) {
    if (oid === id || o.out || (o.npc && o.npcRole !== "brawler") || allies(world, p, o)) continue;
    const ort = world.runtime.get(oid);
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    const attacking = !!ort?.action && ort.action.kind !== "throw" && d < 2.4;
    const throwing = o.anim === "throw" && d < 12 && facingWithin(o, p, 25);
    if (attacking || throwing) {
      threat = true;
      break;
    }
  }

  // ---- escolher o alvo
  const enemyNear = (cx: number, cz: number, range: number) => {
    let best: [string, Player] | null = null;
    let bestD = range;
    for (const [oid, o] of world.players) {
      if (oid === id || o.out || (o.npc && o.npcRole !== "brawler") || allies(world, p, o)) continue;
      const ort = world.runtime.get(oid);
      if (ort && now < ort.downUntil) continue;
      const d = Math.hypot(o.x - cx, o.z - cz);
      if (d < bestD) {
        bestD = d;
        best = [oid, o];
      }
    }
    return best;
  };

  let target: [string, Player] | null = null;
  if (order === "attack" && b.orderTargetId) {
    const t = world.players.get(b.orderTargetId);
    const trt = world.runtime.get(b.orderTargetId);
    if (t && !t.out && trt && now >= trt.downUntil) target = [b.orderTargetId, t];
    else b.orderTargetId = ""; // caiu: volta ao normal
  }
  if (!target) {
    if (!leader) target = enemyNear(p.x, p.z, 60); // líder bot: caça
    else if (order === "defend" || leaderDown) target = enemyNear(anchor.x, anchor.z, order === "defend" ? 2.5 : 4);
    else target = enemyNear(p.x, p.z, BOT_ATTACK_RANGE);
  }
  // tempo de reacção: um alvo novo só conta depois de reactionMs
  if (target && target[0] !== b.targetId) {
    b.targetId = target[0];
    b.reactAt = now + skill.reactionMs * (0.6 + rand() * 0.8);
  }
  if (!target) b.targetId = "";
  const reacting = target && now >= b.reactAt;

  if (threat && rand() < skill.blockChance) {
    b.block = true;
    // vira-se para o perigo sem andar (um passo mínimo para a direcção)
    if (target) face(b, p, target[1]);
    return;
  }

  // ---- objectos: com um lugar vazio e sem inimigo colado, vai buscar o que estiver perto
  if ((!p.weapon || !p.pocket) && (!target || dist(p, target[1]) > 3)) {
    let best: WeaponDrop | null = null;
    let bestD = BOT_PICKUP_RANGE;
    for (const [, d] of drops) {
      const dd = Math.hypot(d.x - p.x, d.z - p.z);
      if (dd < bestD && Math.hypot(d.x - anchor.x, d.z - anchor.z) < BOT_PICKUP_RANGE + 4) {
        bestD = dd;
        best = d;
      }
    }
    if (best) {
      if (bestD <= ITEM_PICKUP_RANGE * 0.8) b.use = true;
      else steer(b, p, best.x, best.z, now);
      return;
    }
  }

  if (target && reacting) {
    const t = target[1];
    const d = dist(p, t);
    // arma de fogo com balas na mão: aponta e dispara (com o erro de pontaria do nível)
    if (loadedGun(p.weapon, p.weaponUses)) {
      const gun = ITEMS[p.weapon as keyof typeof ITEMS].gun!;
      if (d < gun.range * 0.9) {
        const err = ((rand() * 2 - 1) * skill.aimErrorDeg * Math.PI) / 180;
        const a = Math.atan2(t.x - p.x, t.z - p.z) + err;
        b.dx = Math.sin(a) * 0.05;
        b.dz = Math.cos(a) * 0.05;
        b.fire = gun.auto && rand() < skill.attackRate * 1.5;
        if (!gun.auto && rand() < skill.attackRate) b.punch = true;
        return;
      }
      b.fire = false;
      steer(b, p, t.x, t.z, now);
      return;
    }
    b.fire = false;
    // para atirar: sem golpe à mão e sem balas (uma arma de fogo vazia atira-se)
    const isMissile = (k: string, uses: number) => !!k && !ITEMS[k as keyof typeof ITEMS].melee && !loadedGun(k as keyof typeof ITEMS, uses);
    const isWeapon = (k: string) => !!k && !!ITEMS[k as keyof typeof ITEMS].melee;
    // a meia distância atira-se o activo se for para atirar (pedra, garrafa); se estiver guardado, troca primeiro
    if (d > 3 && !isMissile(p.weapon, p.weaponUses) && (isMissile(p.pocket, p.pocketUses) || loadedGun(p.pocket, p.pocketUses)) && now >= rt.swapUntil && rand() < skill.attackRate) {
      b.swap = true;
      return;
    }
    // colado ao inimigo com a pedra na mão e uma arma guardada: troca para bater
    if (d <= 3 && !isWeapon(p.weapon) && isWeapon(p.pocket) && now >= rt.swapUntil) {
      b.swap = true;
      return;
    }
    const throwable = isMissile(p.weapon, p.weaponUses) ? (p.weapon as keyof typeof ITEMS) : "";
    if (throwable && d > 3 && d < throwRange(throwable, 1) * 0.9 && rand() < skill.attackRate * 0.5) {
      const err = ((rand() * 2 - 1) * skill.aimErrorDeg * Math.PI) / 180;
      const a = Math.atan2(t.x - p.x, t.z - p.z) + err;
      b.dx = Math.sin(a) * 0.05;
      b.dz = Math.cos(a) * 0.05;
      // carga para o objecto cair ao pé do alvo (alcance = máximo × (0,45 + 0,55 × carga)), com um pouco a mais
      b.throwCharge = Math.min(1, Math.max(0, (d / throwRange(throwable, 1) - 0.45) / 0.55 + 0.1));
      return;
    }
    const reach = p.weapon && ITEMS[p.weapon].melee ? ITEMS[p.weapon].melee!.range : 1.2;
    if (d > reach * 0.85) {
      steer(b, p, t.x, t.z, now);
    } else {
      face(b, p, t);
      if (!rt.action && rand() < skill.attackRate) b.punch = true;
    }
    return;
  }

  // ---- sem alvo: formação à volta do líder
  if (leader) {
    const r = order === "defend" || leaderDown ? 1.3 : 2.4;
    const gx = anchor.x + Math.sin(anchor.dir + b.slotAngle) * r;
    const gz = anchor.z + Math.cos(anchor.dir + b.slotAngle) * r;
    if (Math.hypot(gx - p.x, gz - p.z) > 0.7) steer(b, p, gx, gz, now);
    if (order === "defend" && threat) b.block = true;
  }
}

/** Andar para (x, z), com um desvio de lado quando fica preso numa parede. */
function steer(b: Brain, p: Player, x: number, z: number, now: number) {
  const moved = Math.hypot(p.x - b.lastX, p.z - b.lastZ);
  b.lastX = p.x;
  b.lastZ = p.z;
  b.stuckMs = moved < 0.05 ? b.stuckMs + 1000 / BOT_AI_HZ : 0;
  if (b.stuckMs > 600 && now >= b.sidestepUntil) {
    b.sidestepUntil = now + 500 + TICK_MS * 4;
    b.sidestepDir = -b.sidestepDir;
    b.stuckMs = 0;
  }
  let a = Math.atan2(x - p.x, z - p.z);
  if (now < b.sidestepUntil) a += (Math.PI / 2) * b.sidestepDir;
  b.dx = Math.sin(a);
  b.dz = Math.cos(a);
}

/** Virar para o alvo sem sair do sítio (um passo mínimo nessa direcção). */
function face(b: Brain, p: Player, t: Player) {
  const a = Math.atan2(t.x - p.x, t.z - p.z);
  b.dx = Math.sin(a) * 0.05;
  b.dz = Math.cos(a) * 0.05;
}

function dist(a: Player, b: Player) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function facingWithin(from: Player, to: Player, deg: number) {
  return Math.abs(wrap(Math.atan2(to.x - from.x, to.z - from.z) - from.dir)) <= (deg * Math.PI) / 180;
}

function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
