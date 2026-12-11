/**
 * Motor da luta, autoritativo. Funções puras sobre o estado (Player) e os dados do servidor (PlayerRuntime),
 * sem Colyseus, para se poder testar com Vitest.
 * Regras e números: packages/shared/src/combat.ts e docs/game-design.md.
 */
import {
  ATTACKS,
  BLOCK_DAMAGE_FACTOR,
  BLOCK_HITSTUN_FACTOR,
  BLOCK_MOVE_FACTOR,
  COMBO_WINDOW_MS,
  GETUP_INVULN_MS,
  GRAB,
  HP_PER_LIFE,
  WEAPON_ARC_DEG,
  WEAPON_HOOK_FACTOR,
  WEAPON_SPECS,
  separatePair,
  INPUT_QUEUE_MAX,
  INPUTS_PER_TICK_MAX,
  LIFE_LOST_DOWN_MS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PUNCH_COMBO,
  FILA_MAP,
  TICK_DT,
  TICK_MS,
  angleTo,
  facing,
  inCone,
  isMoving,
  stepMovement,
  terrainSpeedFactor,
  type AttackKind,
  type MapDef,
  type HitMessage,
  type InputMessage,
  type Team,
} from "@maka/shared";
import type { Player } from "./StreetState";

type ActionKind = AttackKind | "grab";

interface Action {
  kind: ActionKind;
  startMs: number;
  resolved: boolean;
}

/** Dados do jogador que só o servidor conhece (não vão no estado sincronizado). */
export interface PlayerRuntime {
  userId: string;
  queue: InputMessage[];
  lastMoveAtMs: number | null;
  action: Action | null;
  /** índice em PUNCH_COMBO do último soco; -1 sem combo */
  comboStep: number;
  lastPunchEndMs: number | null;
  /** soco carregado durante outro soco: sai logo a seguir (combo fluido) */
  bufferedPunch: boolean;
  blocking: boolean;
  stunnedUntil: number;
  downUntil: number;
  invulnUntil: number;
  /** perdeu uma vida: ao levantar-se, volta a nascer noutro ponto */
  respawnPending: boolean;
  /** carregou no botão de usar (arma, água): tratado em tickArsenal e tickAmbient */
  useRequested: boolean;
  /** perdeu a vida atropelado: levanta-se onde caiu (na berma), sem ir para um ponto de nascimento */
  getUpInPlace: boolean;
  /** o que lhe tirou a última vida (para o registo do servidor) */
  lastLifeCause: string;
}

export function newRuntime(userId: string): PlayerRuntime {
  return {
    userId,
    queue: [],
    lastMoveAtMs: null,
    action: null,
    comboStep: -1,
    lastPunchEndMs: null,
    bufferedPunch: false,
    blocking: false,
    stunnedUntil: 0,
    downUntil: 0,
    invulnUntil: 0,
    respawnPending: false,
    useRequested: false,
    getUpInPlace: false,
    lastLifeCause: "",
  };
}

export interface World {
  /** Map ou MapSchema do Colyseus */
  players: Iterable<[string, Player]> & { get(id: string): Player | undefined };
  runtime: Map<string, PlayerRuntime>;
  nowMs: number;
  /** golpes que acertaram neste tick (a sala envia-os como MSG.hit e limpa) */
  events: HitMessage[];
  /** mapa da partida; sem ele usa a fila da água */
  map?: MapDef;
  /** registo (vidas perdidas, renascer); por omissão não escreve nada */
  log?: (msg: string) => void;
}

const mapOf = (world: World): MapDef => world.map ?? FILA_MAP;

/** Coloca um input (já validado com zod) na fila. Ignora seq repetido ou antigo e limita o tamanho da fila. */
export function enqueueInput(player: Player, rt: PlayerRuntime, input: InputMessage): boolean {
  const lastQueued = rt.queue.at(-1)?.seq ?? player.lastSeq;
  if (input.seq <= lastQueued) return false;
  rt.queue.push(input);
  if (rt.queue.length > INPUT_QUEUE_MAX) rt.queue.splice(0, rt.queue.length - INPUT_QUEUE_MAX);
  return true;
}

/**
 * Avança o mundo um tick:
 *  1) aplica os inputs de todos (movimento e início das acções),
 *  2) resolve os golpes que chegam ao impacto (todos depois dos inputs, para ser justo entre jogadores),
 *  3) acaba as acções, trata dos levantares e deriva a animação.
 */
export function tickWorld(world: World): void {
  const { nowMs } = world;

  for (const [id, player] of world.players) {
    const rt = world.runtime.get(id);
    if (rt) applyInputs(player, rt, nowMs, mapOf(world));
  }
  separatePlayers(world);

  for (const [id, player] of world.players) {
    const rt = world.runtime.get(id);
    if (!rt?.action || rt.action.resolved || player.out) continue;
    const a = rt.action;
    const windup = a.kind === "grab" ? GRAB.windupMs : ATTACKS[a.kind].windupMs;
    if (nowMs - a.startMs >= windup) {
      a.resolved = true;
      if (a.kind === "grab") resolveGrab(world, id, player, rt);
      else resolveAttack(world, id, player, a.kind);
    }
  }

  for (const [id, player] of world.players) {
    const rt = world.runtime.get(id);
    if (!rt) continue;
    finishAction(player, rt, nowMs);
    if (rt.respawnPending && !player.out && nowMs >= rt.downUntil) respawn(world, id, player, rt);
    player.anim = deriveAnim(player, rt, nowMs);
  }
}

function applyInputs(player: Player, rt: PlayerRuntime, now: number, map: MapDef) {
  const batch = rt.queue.splice(0, INPUTS_PER_TICK_MAX);
  if (batch.length === 0) rt.blocking = false;

  for (const input of batch) {
    player.lastSeq = input.seq;
    if (player.out || now < rt.downUntil) {
      rt.blocking = false;
      continue;
    }
    const stunned = now < rt.stunnedUntil;
    rt.blocking = input.block && !rt.action && !stunned;

    const factor = stunned
      ? 0
      : rt.action
        ? rt.action.kind === "grab"
          ? 0
          : ATTACKS[rt.action.kind].moveFactor
        : rt.blocking
          ? BLOCK_MOVE_FACTOR
          : 1;

    if (factor > 0) {
      const p = stepMovement(player, input.dx, input.dz, {
        dt: TICK_DT,
        speed: PLAYER_SPEED * factor * terrainSpeedFactor(map, player.x, player.z),
        obstacles: map.obstacles,
        bounds: map.bounds,
      });
      player.x = p.x;
      player.z = p.z;
      if (isMoving(input.dx, input.dz)) rt.lastMoveAtMs = now;
      // durante um golpe mantém a direcção em que o golpe foi lançado
      if (!rt.action) player.dir = facing(input.dx, input.dz, player.dir);
    }

    if (stunned) continue;
    if (input.use && !rt.action) rt.useRequested = true;
    if (input.punch) requestPunch(player, rt, now);
    else if (input.kick && !rt.action) startAction(player, rt, "kick", now);
    else if (input.grab && !rt.action) startAction(player, rt, "grab", now);
  }
}

function requestPunch(player: Player, rt: PlayerRuntime, now: number) {
  if (rt.action) {
    // durante um soco (que não seja o último do combo), guarda o próximo
    if (rt.action.kind === "punch_l" || rt.action.kind === "punch_r") rt.bufferedPunch = true;
    return;
  }
  const inWindow = rt.lastPunchEndMs !== null && now - rt.lastPunchEndMs <= COMBO_WINDOW_MS;
  const step = inWindow && rt.comboStep < PUNCH_COMBO.length - 1 ? rt.comboStep + 1 : 0;
  rt.comboStep = step;
  startAction(player, rt, PUNCH_COMBO[step]!, now);
}

function startAction(player: Player, rt: PlayerRuntime, kind: ActionKind, now: number) {
  rt.action = { kind, startMs: now, resolved: false };
  rt.blocking = false;
  bumpAction(player);
}

function finishAction(player: Player, rt: PlayerRuntime, now: number) {
  const a = rt.action;
  if (!a) return;
  const duration = a.kind === "grab" ? GRAB.durationMs : ATTACKS[a.kind].durationMs;
  if (now - a.startMs < duration) return;

  rt.action = null;
  if (a.kind === "punch_l" || a.kind === "punch_r" || a.kind === "hook") {
    rt.lastPunchEndMs = now;
    if (a.kind === "hook") {
      // fim do combo
      rt.comboStep = -1;
      rt.lastPunchEndMs = null;
    }
  }
  if (rt.bufferedPunch) {
    rt.bufferedPunch = false;
    requestPunch(player, rt, now);
  }
}

/** Pode levar golpes agora? */
function hittable(p: Player, rt: PlayerRuntime, now: number): boolean {
  return !p.out && now >= rt.downUntil && now >= rt.invulnUntil;
}

function enemiesInCone(world: World, attackerId: string, a: Player, range: number, arcDeg: number) {
  const out: Array<{ id: string; p: Player; rt: PlayerRuntime; dist: number }> = [];
  for (const [id, p] of world.players) {
    if (id === attackerId || p.team === a.team) continue;
    const rt = world.runtime.get(id);
    if (!rt || !hittable(p, rt, world.nowMs)) continue;
    if (!inCone(a.x, a.z, a.dir, p.x, p.z, range, arcDeg)) continue;
    out.push({ id, p, rt, dist: Math.hypot(p.x - a.x, p.z - a.z) });
  }
  return out.sort((x, y) => x.dist - y.dist);
}

/**
 * Ajuda na mira: no impacto, vira o atacante para o inimigo mais perto que esteja ao alcance (com folga)
 * e mais ou menos à frente. Sem isto, quem está parado colado ao adversário falha por estar a olhar ao lado.
 */
const AIM_ASSIST_DEG = 75;
const AIM_ASSIST_EXTRA_RANGE = 0.4;
function aimAssist(world: World, attackerId: string, a: Player, range: number) {
  let best: Player | null = null;
  let bestD = range + AIM_ASSIST_EXTRA_RANGE;
  for (const [id, p] of world.players) {
    if (id === attackerId || p.team === a.team) continue;
    const rt = world.runtime.get(id);
    if (!rt || !hittable(p, rt, world.nowMs)) continue;
    const d = Math.hypot(p.x - a.x, p.z - a.z);
    if (d > bestD || angleTo(a.dir, a.x, a.z, p.x, p.z) > AIM_ASSIST_DEG) continue;
    best = p;
    bestD = d;
  }
  if (best && bestD > 1e-3) a.dir = Math.atan2(best.x - a.x, best.z - a.z);
}

function resolveAttack(world: World, attackerId: string, a: Player, kind: AttackKind) {
  const spec = ATTACKS[kind];
  const now = world.nowMs;
  // com arma, os socos são golpes com a arma (o pontapé continua a ser pontapé)
  const ws = a.weapon && kind !== "kick" ? WEAPON_SPECS[a.weapon] : null;
  const range = ws ? ws.range : spec.range;
  const arc = ws ? WEAPON_ARC_DEG : spec.arcDeg;
  const baseDamage = ws ? Math.round(ws.damage * (kind === "hook" ? WEAPON_HOOK_FACTOR : 1)) : spec.damage;
  const knockback = ws ? ws.knockback : spec.knockback;

  aimAssist(world, attackerId, a, range);
  const targets = enemiesInCone(world, attackerId, a, range, arc);
  const firstEvent = world.events.length;
  for (const t of targets) {
    // a guarda só protege se o atacante estiver à frente
    const blocked = t.rt.blocking && angleTo(t.p.dir, t.p.x, t.p.z, a.x, a.z) <= 90;
    const damage = Math.round(baseDamage * (blocked ? BLOCK_DAMAGE_FACTOR : 1));

    const [nx, nz] = dirBetween(a, t.p);
    pushMove(t.p, nx, nz, knockback * (blocked ? 0.4 : 1), mapOf(world));

    if (blocked) {
      t.rt.stunnedUntil = Math.max(t.rt.stunnedUntil, now + spec.hitstunMs * BLOCK_HITSTUN_FACTOR);
    } else {
      t.rt.stunnedUntil = Math.max(t.rt.stunnedUntil, now + spec.hitstunMs);
      cancelAction(t.rt);
    }
    bumpAction(t.p);
    const res = applyDamage(t.p, t.rt, damage, now, `golpe ${ws ? ws.kind : kind} de ${a.name}`);
    world.events.push({
      attackerId,
      targetId: t.id,
      kind,
      damage,
      blocked,
      ...res,
      x: t.p.x,
      z: t.p.z,
      ...(ws ? { weapon: ws.kind } : {}),
    });
  }
  // cada golpe com arma que acerta gasta uma utilização
  if (ws && targets.length > 0) {
    a.weaponUses = Math.max(0, a.weaponUses - 1);
    if (a.weaponUses === 0) {
      a.weapon = "";
      const last = world.events[world.events.length - 1];
      if (last && world.events.length > firstEvent) last.weaponBroke = true;
    }
  }
}

/**
 * Colisão entre jogadores: dois corpos de pé nunca se sobrepõem. Cada par sobreposto afasta-se metade para cada
 * lado e depois sai das paredes. Quem está no chão ou fora não conta (pode-se passar por cima).
 */
function separatePlayers(world: World) {
  const map = mapOf(world);
  const now = world.nowMs;
  const bodies: Player[] = [];
  for (const [id, p] of world.players) {
    const rt = world.runtime.get(id);
    if (rt && !p.out && now >= rt.downUntil) bodies.push(p);
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i]!;
      const b = bodies[j]!;
      const [na, nb] = separatePair(a, b);
      if (na === a) continue;
      for (const [p, q] of [
        [a, na],
        [b, nb],
      ] as const) {
        const r = stepMovement(q, 0, 0, { dt: TICK_DT, obstacles: map.obstacles, bounds: map.bounds });
        p.x = r.x;
        p.z = r.z;
      }
    }
  }
}

function resolveGrab(world: World, attackerId: string, a: Player, rt: PlayerRuntime) {
  const now = world.nowMs;
  const t = enemiesInCone(world, attackerId, a, GRAB.range, GRAB.arcDeg)[0];
  if (!t) return; // falhou: fica até ao fim da animação, vulnerável

  // o adversário reagiu a tempo e também está a agarrar: as pegas anulam-se
  if (t.rt.action?.kind === "grab" && !t.rt.action.resolved) {
    for (const r of [rt, t.rt]) {
      cancelAction(r);
      r.stunnedUntil = now + GRAB.clashStunMs;
    }
    bumpAction(a);
    bumpAction(t.p);
    return;
  }

  // projecção: o alvo vai para a frente do atacante e fica no chão
  pushMove(t.p, Math.sin(a.dir), Math.cos(a.dir), GRAB.throwDistance, mapOf(world));
  cancelAction(t.rt);
  t.rt.blocking = false;
  t.rt.downUntil = now + GRAB.downMs;
  t.rt.invulnUntil = t.rt.downUntil + GETUP_INVULN_MS;
  bumpAction(t.p);
  const res = applyDamage(t.p, t.rt, GRAB.damage, now, `projecção de ${a.name}`);
  world.events.push({
    attackerId,
    targetId: t.id,
    kind: "throw",
    damage: GRAB.damage,
    blocked: false,
    ...res,
    x: t.p.x,
    z: t.p.z,
  });
}

/** Tira vida. Com hp ≤ 0 perde uma vida; sem vidas fica eliminado. */
export function applyDamage(
  p: Player,
  rt: PlayerRuntime,
  damage: number,
  now: number,
  cause = "",
): { lifeLost: boolean; eliminated: boolean } {
  const hp = p.hp - damage;
  if (hp > 0) {
    p.hp = hp;
    return { lifeLost: false, eliminated: false };
  }
  p.lives = Math.max(0, p.lives - 1);
  rt.lastLifeCause = cause;
  // a arma cai com a vida
  p.weapon = "";
  p.weaponUses = 0;
  cancelAction(rt);
  rt.blocking = false;
  if (p.lives === 0) {
    p.hp = 0;
    p.out = true;
    rt.queue.length = 0;
    return { lifeLost: true, eliminated: true };
  }
  p.hp = HP_PER_LIFE;
  rt.downUntil = now + LIFE_LOST_DOWN_MS;
  rt.invulnUntil = rt.downUntil + GETUP_INVULN_MS;
  rt.respawnPending = true;
  return { lifeLost: true, eliminated: false };
}

function respawn(world: World, id: string, p: Player, rt: PlayerRuntime) {
  rt.respawnPending = false;
  if (rt.getUpInPlace) {
    rt.getUpInPlace = false;
    world.log?.(`${p.name} levanta-se onde caiu (${p.x.toFixed(1)}, ${p.z.toFixed(1)}); causa: ${rt.lastLifeCause}`);
    bumpAction(p);
    return;
  }
  const others = [...world.players].filter(([oid, o]) => oid !== id && !o.out).map(([, o]) => o);
  const s = pickSpawn(others, mapOf(world));
  world.log?.(`${p.name} renasce em (${s.x}, ${s.z}); causa: ${rt.lastLifeCause}`);
  p.x = s.x;
  p.z = s.z;
  bumpAction(p);
}

export function cancelAction(rt: PlayerRuntime) {
  rt.action = null;
  rt.bufferedPunch = false;
  rt.comboStep = -1;
  rt.lastPunchEndMs = null;
}

export function bumpAction(p: Player) {
  p.actionId = (p.actionId + 1) & 0xffff;
}

function dirBetween(from: Player, to: Player): [number, number] {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return [Math.sin(from.dir), Math.cos(from.dir)];
  return [dx / len, dz / len];
}

/** Empurra um jogador `dist` metros em passos curtos (não atravessa obstáculos finos). */
export function pushMove(p: Player, nx: number, nz: number, dist: number, map: MapDef = FILA_MAP) {
  const STEP = 0.2;
  let left = dist;
  while (left > 1e-6) {
    const d = Math.min(STEP, left);
    const q = stepMovement(p, nx, nz, { dt: 1, speed: d, obstacles: map.obstacles, bounds: map.bounds });
    p.x = q.x;
    p.z = q.z;
    left -= d;
  }
}

export function deriveAnim(p: Player, rt: PlayerRuntime, now: number): Player["anim"] {
  if (p.out) return "out";
  if (now < rt.downUntil) return "down";
  if (now < rt.stunnedUntil) return "hit";
  if (rt.action) return rt.action.kind;
  if (rt.blocking) return "block";
  const moving = rt.lastMoveAtMs !== null && now - rt.lastMoveAtMs <= TICK_MS * 2;
  return moving ? "walk" : "idle";
}

/** Primeiro ponto de nascimento sem ninguém por perto. */
export function pickSpawn(
  occupied: Iterable<{ x: number; z: number }>,
  map: MapDef = FILA_MAP,
): { x: number; z: number } {
  const taken = [...occupied];
  const points = map.spawnPoints;
  const free = points.find((s) => taken.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > PLAYER_RADIUS * 4));
  return { ...(free ?? points[taken.length % points.length]!) };
}

/** Contas por equipa, para o fim da partida. */
export function teamStanding(players: Iterable<Player>) {
  const s: Record<Team, { alive: number; lives: number; hp: number }> = {
    red: { alive: 0, lives: 0, hp: 0 },
    blue: { alive: 0, lives: 0, hp: 0 },
  };
  for (const p of players) {
    if (p.out) continue;
    s[p.team].alive++;
    s[p.team].lives += p.lives;
    s[p.team].hp += p.hp;
  }
  return s;
}

/** Vencedor por tempo: mais jogadores de pé, depois mais vidas, depois mais vida. */
export function winnerOnTime(players: Iterable<Player>): Team | "draw" {
  const s = teamStanding(players);
  for (const k of ["alive", "lives", "hp"] as const) {
    if (s.red[k] !== s.blue[k]) return s.red[k] > s.blue[k] ? "red" : "blue";
  }
  return "draw";
}
