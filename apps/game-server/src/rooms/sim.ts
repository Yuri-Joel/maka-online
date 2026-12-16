/**
 * Motor da luta, autoritativo. Funções puras sobre o estado (Player) e os dados do servidor (PlayerRuntime),
 * sem Colyseus, para se poder testar com Vitest.
 * Regras e números: packages/shared/src/combat.ts e docs/game-design.md.
 */
import {
  ATTACKS,
  BLOCK_DAMAGE_FACTOR,
  BLOCK_HITSTUN_FACTOR,
  COMBO_WINDOW_MS,
  GETUP_INVULN_MS,
  GRAB,
  HP_PER_LIFE,
  ITEMS,
  THROW_ACTION,
  WEAPON_ARC_DEG,
  WEAPON_HOOK_FACTOR,
  blockMoveFactor,
  blockMode,
  dropActive,
  dropAll,
  meleeKind,
  meleeShieldCost,
  swapSlots,
  takeForThrow,
  wearActive,
  SWAP_MS,
  separatePair,
  shieldCovers,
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
  type ItemEvent,
  type ItemKind,
  type ItemStack,
  type Team,
  damageMultiplier,
  chooseSpawn,
  loadedGun,
  nextSpread,
  recoverSpread,
  type SpawnOther,
  koXp,
  XP_POLICE_KO,
  POLICE_TIER_XP_FACTOR,
  type PoliceTier,
  XP_NPC_KO,
  onRoad,
} from "@maka/shared";
import type { Player } from "./StreetState";

type ActionKind = AttackKind | "grab" | "throw";

interface Action {
  kind: ActionKind;
  startMs: number;
  resolved: boolean;
  /** ritmo do golpe: 1 normal, > 1 mais rápido (faca) */
  speed: number;
  /** atirar: carga 0..1 e atraso do que o cliente via (compensação de latência) */
  charge?: number;
  lagMs?: number;
  /** direcção que o cliente mandou (guarda a diagonal) */
  aimDir?: number;
}

/** Pedido de arremesso, resolvido em projectiles.ts (o objecto já saiu do inventário). */
export interface ThrowRequest {
  playerId: string;
  kind: ItemKind;
  /** utilizações que o objecto ainda tinha */
  uses: number;
  charge: number;
  lagMs: number;
  aimDir?: number;
}

/** Objecto que caiu ao chão (vida perdida): o arsenal põe-no no mapa. */
export interface DroppedItem {
  kind: ItemKind;
  uses: number;
  x: number;
  z: number;
}

/** Dados do jogador que só o servidor conhece (não vão no estado sincronizado). */
export interface PlayerRuntime {
  userId: string;
  /** esquadrões: perder uma vida não gasta vidas */
  infiniteLives?: boolean;
  /** tempo no chão depois de perder uma vida (bots de esquadrão: BOT_RESPAWN_MS) */
  respawnDelayMs?: number;
  /** onde renascer (bots: ao pé do líder); null = ponto de nascimento normal */
  respawnNear?: () => { x: number; z: number } | null;
  /** vida por cada vida (figurantes: NPC_HP); por omissão HP_PER_LIFE */
  maxHp?: number;
  /** levanta-se sempre onde caiu (figurantes) */
  alwaysGetUp?: boolean;
  /** erro de pontaria ao atirar, por cima da ajuda (± graus; figurantes) */
  aimErrorDeg?: number;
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
  /** objectos que lhe caíram (vida perdida), à espera de o arsenal os pôr no chão */
  dropped: DroppedItem[];
  /** a trocar de lugar no inventário até aqui (sem atacar, atirar nem defender) */
  swapUntil: number;
  /** armas de fogo: próximo tiro possível, dispersão actual (graus) e quando foi o último tiro */
  nextShotAt: number;
  gunSpread: number;
  lastShotAt: number;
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
    dropped: [],
    swapUntil: 0,
    nextShotAt: 0,
    gunSpread: 0,
    lastShotAt: 0,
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
  /** golpes e objectos atirados também acertam nos colegas (opção da sala; por omissão não) */
  friendlyFire?: boolean;
  /** todos contra todos: ninguém é colega (a equipa só serve para a cor) */
  ffa?: boolean;
  /** arremessos deste tick (projectiles.ts cria os projécteis e limpa) */
  throws?: ThrowRequest[];
  /** avisos de inventário deste tick (a sala envia-os como MSG.item e limpa) */
  items?: ItemEvent[];
  /** tiros deste tick (guns.ts faz o hitscan e limpa) */
  shots?: ShotRequest[];
}

/** Um tiro pedido neste tick (as balas já foram descontadas). */
export interface ShotRequest {
  playerId: string;
  kind: ItemKind;
  /** direcção que o cliente mandou (ou para onde olhava) */
  dir: number;
  /** dispersão deste tiro (graus, de ponta a ponta) */
  spreadDeg: number;
  lagMs: number;
  /** balas que restam */
  ammo: number;
}

const mapOf = (world: Pick<World, "map">): MapDef => world.map ?? FILA_MAP;

/** Coloca um input (já validado com zod) na fila. Ignora seq repetido ou antigo e limita o tamanho da fila. */
export function enqueueInput(
  player: Player,
  rt: PlayerRuntime,
  input: Omit<InputMessage, "swap" | "drop" | "fire"> & Partial<Pick<InputMessage, "swap" | "drop" | "fire">>,
): boolean {
  const lastQueued = rt.queue.at(-1)?.seq ?? player.lastSeq;
  if (input.seq <= lastQueued) return false;
  rt.queue.push({ swap: false, drop: false, fire: false, ...input });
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
    if (rt) applyInputs(world, player, rt, nowMs, mapOf(world));
  }
  separatePlayers(world);

  for (const [id, player] of world.players) {
    const rt = world.runtime.get(id);
    if (!rt?.action || rt.action.resolved || player.out) continue;
    const a = rt.action;
    if (nowMs - a.startMs >= windupOf(a)) {
      a.resolved = true;
      if (a.kind === "grab") resolveGrab(world, id, player, rt);
      else if (a.kind === "throw") resolveThrow(world, id, player, a);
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

function windupOf(a: Action): number {
  if (a.kind === "grab") return GRAB.windupMs;
  if (a.kind === "throw") return THROW_ACTION.windupMs;
  return ATTACKS[a.kind].windupMs / a.speed;
}

function durationOf(a: Action): number {
  if (a.kind === "grab") return GRAB.durationMs;
  if (a.kind === "throw") return THROW_ACTION.durationMs;
  return ATTACKS[a.kind].durationMs / a.speed;
}

/** Fracção da velocidade durante a acção. */
function actionMoveFactor(a: Action): number {
  if (a.kind === "grab") return 0;
  if (a.kind === "throw") return THROW_ACTION.moveFactor;
  return ATTACKS[a.kind].moveFactor;
}

function applyInputs(world: World, player: Player, rt: PlayerRuntime, now: number, map: MapDef) {
  const batch = rt.queue.splice(0, INPUTS_PER_TICK_MAX);
  if (batch.length === 0) rt.blocking = false;

  for (const input of batch) {
    player.lastSeq = input.seq;
    if (player.out || now < rt.downUntil) {
      rt.blocking = false;
      continue;
    }
    const stunned = now < rt.stunnedUntil;
    const swapping = now < rt.swapUntil;
    // Espaço com o escudo guardado: troca primeiro (SWAP_MS) e só depois defende
    if (input.block && !rt.action && !stunned && !swapping && blockMode(player) === "swap") {
      startSwap(player, rt, now, world);
    }
    rt.blocking = input.block && !rt.action && !stunned && now >= rt.swapUntil;

    const factor = stunned ? 0 : rt.action ? actionMoveFactor(rt.action) : rt.blocking ? blockMoveFactor(player.weapon) : 1;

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
    // R: troca o lugar activo
    if (input.swap && !rt.action && now >= rt.swapUntil && (player.weapon || player.pocket)) startSwap(player, rt, now, world);
    // G: larga o activo ao pé
    if (input.drop && !rt.action) {
      const st = dropActive(player);
      if (st) {
        dropStack(rt, st, player.x, player.z);
        world?.items?.push({ type: "drop_item", playerId: player.id, kind: st.kind, count: st.count, slot: "active" });
      }
    }
    // a trocar de lugar não se ataca nem se atira
    if (now < rt.swapUntil) continue;
    // atirar (Q largado): atira o activo (também o escudo levantado)
    if (input.throw !== undefined && !rt.action && player.weapon) {
      startAction(player, rt, "throw", now);
      rt.action!.charge = input.throw;
      rt.action!.lagMs = input.viewLagMs ?? 0;
      if (input.aimDir !== undefined && Number.isFinite(input.aimDir)) {
        rt.action!.aimDir = input.aimDir;
        player.dir = input.aimDir;
      }
    } else if (loadedGun(player.weapon, player.weaponUses)) {
      // arma de fogo com balas: J dispara (a AK enquanto estiver premido)
      const gun = ITEMS[player.weapon as ItemKind].gun!;
      if ((input.punch || (gun.auto && input.fire)) && !rt.action && now >= rt.nextShotAt) {
        if (input.aimDir !== undefined && Number.isFinite(input.aimDir)) player.dir = input.aimDir;
        fireGun(world, player, rt, now, input.viewLagMs ?? 0);
      }
    } else if (input.punch) requestPunch(player, rt, now);
    else if (input.grab && !rt.action) startAction(player, rt, "grab", now);
  }
}

/** Um tiro: gasta uma bala, abre a dispersão e deixa o pedido para guns.ts. */
function fireGun(world: World, player: Player, rt: PlayerRuntime, now: number, lagMs: number) {
  const kind = player.weapon as ItemKind;
  const gun = ITEMS[kind].gun!;
  const spread = recoverSpread(kind, rt.gunSpread, now - rt.lastShotAt);
  player.weaponUses = Math.max(0, player.weaponUses - 1);
  rt.nextShotAt = now + gun.intervalMs;
  rt.lastShotAt = now;
  rt.gunSpread = nextSpread(kind, spread);
  bumpAction(player);
  (world.shots ??= []).push({ playerId: player.id, kind, dir: player.dir, spreadDeg: spread, lagMs, ammo: player.weaponUses });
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
  const mk = kind === "punch_l" || kind === "punch_r" || kind === "hook" ? meleeKind(player) : null;
  rt.action = { kind, startMs: now, resolved: false, speed: mk ? ITEMS[mk].melee!.speed : 1 };
  rt.blocking = false;
  bumpAction(player);
}

function finishAction(player: Player, rt: PlayerRuntime, now: number) {
  const a = rt.action;
  if (!a) return;
  if (now - a.startMs < durationOf(a)) return;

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

/** Do mesmo lado? Em todos contra todos ninguém é. */
export function allies(world: Pick<World, "ffa">, a: Player, b: Player): boolean {
  // figurantes: neutros para todos (também entre eles)
  if (a.npc || b.npc) return false;
  // a polícia é contra todos (e os agentes são colegas uns dos outros)
  if (a.police || b.police) return a.police && b.police;
  // todos contra todos: só os do mesmo grupo estão do mesmo lado
  if (world.ffa) return !!a.crewId && a.crewId === b.crewId;
  return a.team === b.team;
}

/** A ajuda de mira pode escolher p? (os figurantes só quando estão a lutar) */
export function aimable(p: Player): boolean {
  return !p.npc || p.npcRole === "brawler" || p.npcRole === "thrower";
}

/** a pode magoar b? (inimigos sempre; colegas só com fogo amigo; agentes nunca entre si) */
export function canHurt(world: Pick<World, "ffa" | "friendlyFire">, a: Player, b: Player): boolean {
  if (a.police && b.police) return false;
  return !allies(world, a, b) || !!world.friendlyFire;
}

/**
 * KOs: cada vida perdida conta como KO sofrido; se foi um inimigo (golpe, projecção ou objecto atirado),
 * conta como KO dele. Carros e colegas (fogo amigo) não dão KO a ninguém.
 */
export function creditKos(
  world: Pick<World, "players" | "ffa">,
  events: ReadonlyArray<{ attackerId: string; targetId: string; lifeLost: boolean; kind: string; weapon?: string }>,
): Array<{ attackerId: string | null; targetId: string }> {
  const out: Array<{ attackerId: string | null; targetId: string }> = [];
  for (const ev of events) {
    if (!ev.lifeLost) continue;
    const t = world.players.get(ev.targetId);
    if (!t) continue;
    t.downs++;
    // caiu: perde a sequência (e o bónus de dano dela)
    t.streak = 0;
    const a = ev.kind === "car" ? undefined : world.players.get(ev.attackerId);
    if (t.npc) {
      // figurante KO: um pouco de XP para quem o derrubou; não conta no placar, mas conta para a sequência (aura)
      const ok = a && a !== t && !a.police && !a.npc;
      if (ok) {
        a.matchXp = Math.min(65535, a.matchXp + XP_NPC_KO);
        a.streak = Math.min(255, a.streak + 1);
      }
      out.push({ attackerId: ok ? ev.attackerId : null, targetId: ev.targetId });
      continue;
    }
    if (t.police) {
      // agente KO: XP para quem o derrubou (não conta como KO no ranking, mas conta para a sequência)
      if (a && !a.police && !a.npc) {
        a.matchXp = Math.min(65535, a.matchXp + Math.round(XP_POLICE_KO * (POLICE_TIER_XP_FACTOR[(t.policeTier || 1) as PoliceTier] ?? 1)));
        a.streak = Math.min(255, a.streak + 1);
      }
      out.push({ attackerId: a && !a.police ? ev.attackerId : null, targetId: ev.targetId });
      continue;
    }
    const credited = a && a !== t && !a.police && !a.npc && !allies(world, a, t);
    if (credited) {
      a.kos++;
      a.streak = Math.min(255, a.streak + 1);
      // XP ao contrário do poder da arma (à mão é o que dá mais)
      a.matchXp = Math.min(65535, a.matchXp + koXp((ev.weapon as ItemKind | undefined) ?? null, ev.kind === "projectile"));
    }
    out.push({ attackerId: credited ? ev.attackerId : null, targetId: ev.targetId });
  }
  return out;
}

/** Pode levar golpes agora? */
function hittable(p: Player, rt: PlayerRuntime, now: number): boolean {
  return !p.out && now >= rt.downUntil && now >= rt.invulnUntil;
}

function enemiesInCone(world: World, attackerId: string, a: Player, range: number, arcDeg: number) {
  const out: Array<{ id: string; p: Player; rt: PlayerRuntime; dist: number }> = [];
  for (const [id, p] of world.players) {
    if (id === attackerId || !canHurt(world, a, p)) continue;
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
    if (id === attackerId || allies(world, a, p)) continue;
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
  // com um objecto que sirva para bater, os socos são golpes com ele
  const mk = meleeKind(a);
  const mi = mk ? { kind: mk } : null;
  const ms = mk ? ITEMS[mk].melee! : null;
  const range = ms ? ms.range : spec.range;
  const arc = ms ? WEAPON_ARC_DEG : spec.arcDeg;
  // sequência de KOs e nível dão mais dano (no máximo ×1,3)
  const baseDamage = (ms ? ms.damage * (kind === "hook" ? WEAPON_HOOK_FACTOR : 1) : spec.damage) * damageMultiplier(a.level, a.streak);
  const knockback = ms ? ms.knockback : spec.knockback;

  aimAssist(world, attackerId, a, range);
  const targets = enemiesInCone(world, attackerId, a, range, arc);
  if (world.log) logHitCheck(world, attackerId, a, mi ? mi.kind : kind, range, arc, targets.map((t) => t.id));
  const firstEvent = world.events.length;
  for (const t of targets) {
    // escudo levantado (bidão, tábua): pára tudo o que vem dos 120° da frente, mas gasta-se
    const shielded = t.rt.blocking && !!t.p.weapon && !!ITEMS[t.p.weapon].shield && shieldCovers(t.p.x, t.p.z, t.p.dir, a.x, a.z);
    // guarda com os braços: só protege se o atacante estiver à frente
    const blocked = shielded || (t.rt.blocking && angleTo(t.p.dir, t.p.x, t.p.z, a.x, a.z) <= 90);
    const damage = shielded ? 0 : Math.round(baseDamage * (blocked ? BLOCK_DAMAGE_FACTOR : 1));

    const [nx, nz] = dirBetween(a, t.p);
    pushMove(t.p, nx, nz, knockback * (blocked ? 0.4 : 1), mapOf(world));

    if (blocked) {
      t.rt.stunnedUntil = Math.max(t.rt.stunnedUntil, now + spec.hitstunMs * BLOCK_HITSTUN_FACTOR);
    } else {
      t.rt.stunnedUntil = Math.max(t.rt.stunnedUntil, now + spec.hitstunMs);
      cancelAction(t.rt);
    }
    bumpAction(t.p);
    const shieldBroke = shielded ? wearActive(t.p, meleeShieldCost(mi?.kind ?? "")) : false;
    if (shieldBroke) world.log?.(`o escudo de ${t.p.name} partiu-se`);
    const res = applyDamage(t.p, t.rt, damage, now, `golpe ${mi ? mi.kind : kind} de ${a.name}`);
    world.events.push({
      attackerId,
      targetId: t.id,
      kind,
      damage,
      blocked,
      ...res,
      x: t.p.x,
      z: t.p.z,
      ...(mi ? { weapon: mi.kind } : {}),
      ...(shieldBroke ? { shieldBroke } : {}),
    });
  }
  // cada golpe com um objecto que acerta gasta uma utilização
  if (mi && targets.length > 0 && wearActive(a, 1)) {
    const last = world.events[world.events.length - 1];
    if (last && world.events.length > firstEvent) last.weaponBroke = true;
  }
}

/** Fim do windup de atirar: sai um objecto do lugar activo e fica um pedido para projectiles.ts. */
function resolveThrow(world: World, id: string, p: Player, a: Action) {
  const it = takeForThrow(p);
  if (!it) return;
  (world.throws ??= []).push({ playerId: id, kind: it.kind, uses: it.uses, charge: a.charge ?? 0, lagMs: a.lagMs ?? 0, ...(a.aimDir !== undefined ? { aimDir: a.aimDir } : {}) });
}

/** R (ou Espaço com o escudo guardado): troca os lugares; durante SWAP_MS não se ataca. */
function startSwap(player: Player, rt: PlayerRuntime, now: number, world?: World) {
  swapSlots(player);
  rt.swapUntil = now + SWAP_MS;
  rt.blocking = false;
  world?.items?.push({ type: "swap_slot", playerId: player.id, ...(player.weapon ? { kind: player.weapon } : {}), slot: "active" });
}

/** Põe uma pilha no chão (um objecto por pedra), à volta de (x, z). */
export function dropStack(rt: PlayerRuntime, st: ItemStack, x: number, z: number) {
  for (let i = 0; i < st.count; i++) {
    const a = (i / Math.max(1, st.count)) * Math.PI * 2;
    const r = st.count > 1 ? 0.35 : 0;
    rt.dropped.push({ kind: st.kind, uses: st.uses, x: x + Math.sin(a) * r, z: z + Math.cos(a) * r });
  }
}

/**
 * Registo de cada verificação de golpe: para cada jogador a menos de alcance + 2 m, a distância, o ângulo
 * (0° = mesmo à frente) e o resultado. Serve para perceber golpes que "não pegaram" num playtest.
 */
function logHitCheck(
  world: World,
  attackerId: string,
  a: Player,
  what: string,
  range: number,
  arcDeg: number,
  hitIds: string[],
) {
  const lines: string[] = [];
  for (const [id, p] of world.players) {
    if (id === attackerId) continue;
    const dist = Math.hypot(p.x - a.x, p.z - a.z);
    if (dist > range + 2) continue;
    const ang = angleTo(a.dir, a.x, a.z, p.x, p.z);
    const rt = world.runtime.get(id);
    let result: string;
    if (hitIds.includes(id)) result = "ACERTOU";
    else if (!canHurt(world, a, p)) result = "mesma equipa";
    else if (p.out) result = "alvo fora do jogo";
    else if (rt && world.nowMs < rt.downUntil) result = "alvo no chão";
    else if (rt && world.nowMs < rt.invulnUntil) result = "alvo invulnerável (a levantar-se)";
    else if (dist > range) result = "fora do alcance";
    else if (ang > arcDeg / 2) result = "fora do ângulo";
    else result = "falhou (?)";
    lines.push(`${p.name} [${p.team}] d=${dist.toFixed(2)}m âng=${ang.toFixed(0)}° → ${result}`);
  }
  world.log?.(
    `[golpe] ${a.name} [${a.team}] ${what} (alcance ${range} m, arco ${arcDeg}°): ` +
      (lines.length ? lines.join("; ") : "ninguém por perto"),
  );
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
  const grabDamage = Math.round(GRAB.damage * damageMultiplier(a.level, a.streak));
  const res = applyDamage(t.p, t.rt, grabDamage, now, `projecção de ${a.name}`);
  world.events.push({
    attackerId,
    targetId: t.id,
    kind: "throw",
    damage: grabDamage,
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
  // esquadrões: ninguém fica sem vidas (conta só o número de KOs)
  if (!rt.infiniteLives) p.lives = Math.max(0, p.lives - 1);
  rt.lastLifeCause = cause;
  // o que tinha cai ao chão (o arsenal põe-no no mapa); o cassetete e o escudo da polícia não
  // os dois lugares caem ao lado (a polícia não larga o cassetete nem o escudo)
  const stacks = dropAll(p);
  if (!p.police) stacks.forEach((st, i) => dropStack(rt, st, p.x + i * 0.45, p.z));
  cancelAction(rt);
  rt.blocking = false;
  if (p.lives === 0) {
    p.hp = 0;
    p.out = true;
    rt.queue.length = 0;
    return { lifeLost: true, eliminated: true };
  }
  p.hp = rt.maxHp ?? HP_PER_LIFE;
  rt.downUntil = now + (rt.respawnDelayMs ?? LIFE_LOST_DOWN_MS);
  rt.invulnUntil = rt.downUntil + GETUP_INVULN_MS;
  rt.respawnPending = true;
  return { lifeLost: true, eliminated: false };
}

function respawn(world: World, id: string, p: Player, rt: PlayerRuntime) {
  rt.respawnPending = false;
  if (rt.getUpInPlace || rt.alwaysGetUp) {
    rt.getUpInPlace = false;
    world.log?.(`${p.name} levanta-se onde caiu (${p.x.toFixed(1)}, ${p.z.toFixed(1)}); causa: ${rt.lastLifeCause}`);
    bumpAction(p);
    return;
  }
  const near = rt.respawnNear?.();
  const others = [...world.players].filter(([oid, o]) => oid !== id && !o.out).map(([, o]) => o);
  const s = near ? freeSpotNear(mapOf(world), near.x, near.z) : spawnFor(world, p, others);
  world.log?.(`${p.name} renasce em (${s.x}, ${s.z}); causa: ${rt.lastLifeCause}`);
  p.x = s.x;
  p.z = s.z;
  bumpAction(p);
}

/** Um sítio livre (fora das paredes e dentro do mapa) até 2,5 m de (x, z); se não houver, o próprio ponto. */
export function freeSpotNear(map: MapDef, x: number, z: number): { x: number; z: number } {
  for (let r = 1.2; r <= 2.6; r += 0.7) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      const b = map.bounds;
      if (px < b.minX + 1 || px > b.maxX - 1 || pz < b.minZ + 1 || pz > b.maxZ - 1) continue;
      const blocked = map.obstacles.some(
        (o) => Math.abs(px - o.x) < o.width / 2 + PLAYER_RADIUS && Math.abs(pz - o.z) < o.depth / 2 + PLAYER_RADIUS,
      );
      if (!blocked) return { x: px, z: pz };
    }
  }
  return { x, z };
}

/**
 * Como freeSpotNear, mas também longe da estrada (onRoad) e a procurar até ~8 m: para pôr alguém de pé onde os
 * carros não passam (por exemplo, o preso resgatado ao lado do agente, que pode estar junto ao carro da polícia).
 */
export function safeSpotNear(map: MapDef, x: number, z: number): { x: number; z: number } {
  const b = map.bounds;
  for (let r = 1.2; r <= 8; r += 0.7) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const p = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
      if (p.x < b.minX + 1 || p.x > b.maxX - 1 || p.z < b.minZ + 1 || p.z > b.maxZ - 1) continue;
      if (onRoad(p, map.lanes)) continue;
      const blocked = map.obstacles.some(
        (o) => Math.abs(p.x - o.x) < o.width / 2 + PLAYER_RADIUS && Math.abs(p.z - o.z) < o.depth / 2 + PLAYER_RADIUS,
      );
      if (!blocked) return p;
    }
  }
  return freeSpotNear(map, x, z);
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

/**
 * Onde (re)nasce p (regras em packages/shared/src/spawn.ts): fora da estrada e das paredes, sem inimigos à vista
 * a menos de 10 m; equipas/esquadrões na sua metade (vermelhos a oeste); todos contra todos o mais longe de todos.
 */
export function spawnFor(
  world: Pick<World, "ffa" | "map">,
  p: Player,
  others: Iterable<Player>,
  rand: () => number = Math.random,
): { x: number; z: number } {
  const list: SpawnOther[] = [];
  for (const o of others) {
    if (o === p || o.out) continue;
    // figurantes não contam como inimigos (só para não nascer colado a eles)
    list.push({ x: o.x, z: o.z, enemy: !o.npc && !allies(world, p, o) });
  }
  return chooseSpawn({ map: mapOf(world), layout: world.ffa || p.police ? "spread" : "side", team: p.team, others: list, rand });
}

/** Primeiro ponto de nascimento sem ninguém por perto (só o mapa protótipo e os testes antigos). */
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
