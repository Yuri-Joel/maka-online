/**
 * Polícia: quando o MAKA chega a 100%, pára um carro com sirene perto do PROCURADO e saem agentes
 * (1 por cada 2 lutadores de pé, no máximo 5). Os agentes são Players (police = true) com 100 de vida e uma vida só,
 * para usarem o mesmo motor de golpes, escudos e arremessos que os jogadores; pensam a 10 Hz e mandam inputs.
 *
 * - Vão primeiro ao procurado (quem mais bateu ultimamente); os outros agentes ao lutador mais perto.
 * - Batem com o cassetete; os que têm escudo levantam-no quando o alvo, de frente, está a atacar.
 * - Prender: agarram 2 s quem está no chão ou com pouca vida; quem é preso sai da partida (out + arrested) e fica a ver.
 *   Um golpe no agente durante esses 2 s solta o preso.
 * - Agente KO: +MAKA, sai 3 s depois e chega um reforço 20 s mais tarde (se houver lugar).
 * - Vão-se embora (passados pelo menos 30 s) quando o MAKA desce abaixo de 20.
 * - Níveis (policeTierFor): com muito alvoroço (agentes KO, MAKA preso nos 100%) chegam a SIC (alguns com 38) e depois
 *   os militares (todos armados). Os armados disparam de longe até o alvo ficar fraco, depois vão prendê-lo.
 * - Resgate: cada preso fica à guarda do agente que o prendeu; se esse agente for posto KO, os presos voltam ao jogo.
 * - Vidas infinitas (host.jailMs): preso, ou derrubado por um agente, fica POLICE_JAIL_MS fora e volta num ponto de
 *   nascimento (mesmo que a polícia já se tenha ido embora). Com vidas limitadas, preso fica até ao fim.
 *
 * Chamar tickPolice uma vez por tick, depois do tickWorld (usa os golpes do tick) e antes de limpar world.events.
 */
import {
  ARREST_MS,
  ARREST_RANGE,
  HEAT_DECAY_PER_S,
  HEAT_MAX,
  HEAT_PER_HIT,
  ITEMS,
  POLICE_AI_HZ,
  POLICE_ATTACK_COOLDOWN_MS,
  POLICE_CHASE_SPEED,
  POLICE_MAX_CHASERS,
  POLICE_BATON,
  POLICE_DOWN_REMOVE_MS,
  POLICE_HP,
  POLICE_ITEM_USES,
  POLICE_KO_HEAT,
  POLICE_LEAVE_HEAT,
  POLICE_LOOK,
  POLICE_MIN_EVENT_MS,
  POLICE_REINFORCE_MS,
  POLICE_SHIELD,
  POLICE_SHIELD_CHANCE,
  POLICE_AIM_ERROR_DEG,
  POLICE_AK_BURST,
  POLICE_AK_PAUSE_MS,
  POLICE_ESCALATE_HEAT_EVERY_MS,
  POLICE_ESCALATE_SPAWN,
  POLICE_FIRE_RANGE_FACTOR,
  POLICE_GUN_AMMO,
  POLICE_PISTOL_PAUSE_MS,
  POLICE_TIER_EXTRA,
  POLICE_TIER_GUN_CHANCE,
  POLICE_TIER_HP,
  POLICE_TIER_LABEL,
  POLICE_TIER_LOOK,
  MILITARY_AK_CHANCE,
  GETUP_INVULN_MS,
  HP_PER_LIFE,
  RESCUE_HP,
  RESCUE_INVULN_MS,
  TICK_MS,
  arrestable,
  policeTierFor,
  segmentRectHit,
  type PoliceTier,
  dropAll,
  policeLimit,
  type InputMessage,
  type MapDef,
  type PoliceMessage,
} from "@maka/shared";
import { Player, Vehicle } from "./StreetState";
import {
  bumpAction,
  cancelAction,
  dropStack,
  enqueueInput,
  freeSpotNear,
  newRuntime,
  safeSpotNear,
  spawnFor,
  type PlayerRuntime,
  type World,
} from "./sim";

/** Onde a sala guarda os jogadores e os carros (MapSchema na sala, Map nos testes). */
export interface PoliceHost {
  players: { set(id: string, p: Player): unknown; delete(id: string): unknown };
  vehicles?: { set(id: string, v: Vehicle): unknown; delete(id: string): unknown };
  map: MapDef;
  /** MAKA actual (0–100) */
  heat(): number;
  addHeat(n: number): void;
  /** vidas infinitas: quanto tempo fica preso (POLICE_JAIL_MS); sem isto, preso fica até ao fim da partida */
  jailMs?: number;
}

interface Officer {
  seq: number;
  dx: number;
  dz: number;
  punch: boolean;
  block: boolean;
  nextPunchAt: number;
  targetId: string;
  /** a prender alguém: quem e desde quando */
  holdId: string;
  holdSince: number;
  lastX: number;
  lastZ: number;
  stuckMs: number;
  sidestepUntil: number;
  sidestepDir: number;
  /** armados: tiros que faltam desta rajada, quando sai o próximo, e para onde aponta */
  burstLeft: number;
  burstNextAt: number;
  nextVolleyAt: number;
  aimDir: number | undefined;
}

export interface PoliceForce {
  active: boolean;
  startedAt: number;
  seq: number;
  officers: Map<string, Officer>;
  /** agentes KO: quando são levados */
  removeAt: Map<string, number>;
  /** quando chegam os reforços */
  reinforceAt: number[];
  wantedId: string;
  /** quanto cada lutador bateu ultimamente (decai como o MAKA); o procurado é quem tem mais */
  notoriety: Map<string, number>;
  nextThinkMs: number;
  rand: () => number;
  /** para a sala enviar como MSG.police (e limpar) */
  messages: PoliceMessage[];
  car: { id: string; x: number; z: number; dir: number } | null;
  /** nível actual (1 polícia, 2 SIC, 3 militares) e os pontos de alvoroço que o fazem subir */
  tier: PoliceTier;
  points: number;
  /** tempo acumulado com o MAKA a 100% (cada POLICE_ESCALATE_HEAT_EVERY_MS vale um ponto) */
  heatMaxMs: number;
  /** presos à guarda de cada agente (resgatados se ele for posto KO) */
  prisoners: Map<string, string[]>;
  /** vidas infinitas: quando cada preso volta ao jogo */
  jail: Map<string, number>;
}

export function createPolice(rand: () => number = Math.random): PoliceForce {
  return {
    active: false,
    startedAt: 0,
    seq: 0,
    officers: new Map(),
    removeAt: new Map(),
    reinforceAt: [],
    wantedId: "",
    notoriety: new Map(),
    nextThinkMs: 0,
    rand,
    messages: [],
    car: null,
    tier: 1,
    points: 0,
    heatMaxMs: 0,
    prisoners: new Map(),
    jail: new Map(),
  };
}

const isFighter = (p: Player) => !p.police && !p.npc && !p.out;
/** a polícia também vai atrás dos figurantes brigões */
const isTarget = (p: Player) => isFighter(p) || (p.npc && !p.out && p.npcRole === "brawler");

export function tickPolice(world: World, force: PoliceForce, host: PoliceHost): void {
  const now = world.nowMs;
  noteHits(world, force);
  // vidas infinitas: os presos voltam passado o tempo (mesmo com a polícia já ida)
  releaseJailed(world, force);

  const fighters = [...world.players].filter(([, p]) => isFighter(p));
  if (!force.active) {
    if (host.heat() >= HEAT_MAX && fighters.length > 0) start(world, force, host, fighters.length);
    return;
  }

  // agentes que caíram neste tick: +MAKA, reforço daqui a 20 s, os presos dele voltam ao jogo, +1 ponto de alvoroço
  for (const ev of world.events) {
    if (!ev.lifeLost || !force.officers.has(ev.targetId) || force.removeAt.has(ev.targetId)) continue;
    force.removeAt.set(ev.targetId, now + POLICE_DOWN_REMOVE_MS);
    force.reinforceAt.push(now + POLICE_REINFORCE_MS);
    host.addHeat(POLICE_KO_HEAT);
    force.points++;
    force.messages.push({ type: "ko", policeId: ev.targetId, attackerId: ev.attackerId });
    world.log?.(`[polícia] ${ev.targetId} KO por ${world.players.get(ev.attackerId)?.name ?? ev.attackerId}`);
    rescue(world, force, host, ev.targetId, ev.attackerId);
  }
  // vidas infinitas: quem perde uma vida às mãos de um agente é levado logo (POLICE_JAIL_MS fora)
  if (host.jailMs) {
    for (const ev of world.events) {
      if (!ev.lifeLost || !force.officers.has(ev.attackerId)) continue;
      const t = world.players.get(ev.targetId);
      const trt = world.runtime.get(ev.targetId);
      if (!t || !trt || t.police || t.npc || t.out) continue;
      trt.respawnPending = false;
      trt.downUntil = 0;
      t.hp = HP_PER_LIFE;
      lockUp(world, force, host, ev.attackerId, t, trt);
    }
  }

  // MAKA preso nos 100% com a polícia na rua também conta como alvoroço
  if (host.heat() >= HEAT_MAX) {
    force.heatMaxMs += TICK_MS;
    while (force.heatMaxMs >= POLICE_ESCALATE_HEAT_EVERY_MS) {
      force.heatMaxMs -= POLICE_ESCALATE_HEAT_EVERY_MS;
      force.points++;
    }
  }
  const tier = policeTierFor(force.points);
  if (tier > force.tier) escalate(world, force, host, tier);
  // levados os que estão no chão há 3 s
  for (const [id, at] of force.removeAt) {
    if (now < at) continue;
    removeOfficer(world, force, host, id);
  }

  // reforços (se ainda houver lugar)
  force.reinforceAt = force.reinforceAt.filter((at) => {
    if (now < at) return true;
    if (aliveOfficers(world, force) < policeLimit(fighters.length) + POLICE_TIER_EXTRA[force.tier]) {
      const id = spawnOfficer(world, force, host);
      force.messages.push({ type: "reinforce", policeId: id, count: aliveOfficers(world, force) });
    }
    return false;
  });

  // vão-se embora quando a confusão acalma
  // (só conta quem está de pé: um agente caído já não segura ninguém)
  const holding = [...force.officers].some(([oid, o]) => o.holdId && !world.players.get(oid)?.out);
  if ((now - force.startedAt >= POLICE_MIN_EVENT_MS && host.heat() < POLICE_LEAVE_HEAT && !holding) || fighters.length === 0) {
    leave(world, force, host);
    return;
  }

  pickWanted(world, force);

  const think = now >= force.nextThinkMs;
  if (think) force.nextThinkMs = now + 1000 / POLICE_AI_HZ;
  const chasing = new Map<string, number>();
  for (const [id, o] of force.officers) {
    const p = world.players.get(id);
    const rt = world.runtime.get(id);
    if (!p || !rt || p.out) continue;
    if (think) decide(world, force, id, p, rt, o, chasing);
    hold(world, force, host, id, p, rt, o);
    // armados: os tiros da rajada saem tick a tick, ao ritmo da arma
    let shoot = false;
    if (o.burstLeft > 0 && now >= o.burstNextAt && gunReady(p)) {
      shoot = true;
      o.burstLeft--;
      o.burstNextAt = now + ITEMS[p.weapon as "pistola" | "ak"].gun!.intervalMs + TICK_MS;
    }
    const input: InputMessage = {
      seq: ++o.seq,
      dx: o.dx,
      dz: o.dz,
      punch: o.punch || shoot,
      grab: false,
      block: o.block,
      use: false,
      swap: false,
      drop: false,
      fire: false,
      ...(shoot && o.aimDir !== undefined ? { aimDir: o.aimDir } : {}),
    };
    o.punch = false;
    enqueueInput(p, rt, input);
  }
}

/** Golpes deste tick: quem bate ganha notoriedade; tudo decai como o MAKA. */
function noteHits(world: World, force: PoliceForce) {
  const decay = HEAT_DECAY_PER_S * (TICK_MS / 1000);
  for (const [id, n] of force.notoriety) {
    const v = n - decay;
    if (v <= 0) force.notoriety.delete(id);
    else force.notoriety.set(id, v);
  }
  for (const ev of world.events) {
    if (ev.kind === "car" || ev.damage <= 0) continue;
    const a = world.players.get(ev.attackerId);
    if (!a || a.police || a.npc) continue;
    force.notoriety.set(ev.attackerId, (force.notoriety.get(ev.attackerId) ?? 0) + HEAT_PER_HIT);
  }
}

function aliveOfficers(world: World, force: PoliceForce): number {
  let n = 0;
  for (const id of force.officers.keys()) {
    const p = world.players.get(id);
    if (p && !p.out) n++;
  }
  return n;
}

function start(world: World, force: PoliceForce, host: PoliceHost, fighterCount: number) {
  force.active = true;
  force.startedAt = world.nowMs;
  force.reinforceAt = [];
  force.tier = 1;
  force.points = 0;
  force.heatMaxMs = 0;
  force.wantedId = "";
  pickWanted(world, force);
  const wanted = world.players.get(force.wantedId);
  const at = carSpot(host.map, wanted ?? { x: 0, z: 0 });
  const carId = `police-car-${++force.seq}`;
  force.car = { id: carId, ...at };
  if (host.vehicles) {
    const v = new Vehicle();
    v.id = carId;
    v.kind = "police";
    v.x = at.x;
    v.z = at.z;
    v.dir = at.dir;
    v.speed = 0;
    host.vehicles.set(carId, v);
  }
  const n = policeLimit(fighterCount);
  for (let i = 0; i < n; i++) spawnOfficer(world, force, host);
  force.messages.push({ type: "start", wantedId: force.wantedId, count: n, x: at.x, z: at.z });
  world.log?.(`[polícia] chegou: ${n} agentes; procurado ${wanted?.name ?? "-"}`);
}

function leave(world: World, force: PoliceForce, host: PoliceHost) {
  for (const id of [...force.officers.keys()]) removeOfficer(world, force, host, id);
  if (force.car) host.vehicles?.delete(force.car.id);
  force.car = null;
  force.active = false;
  force.wantedId = "";
  force.reinforceAt = [];
  // os presos que ninguém resgatou foram levados: ficam presos até ao fim
  force.prisoners.clear();
  force.tier = 1;
  force.points = 0;
  force.heatMaxMs = 0;
  force.messages.push({ type: "leave" });
  world.log?.("[polícia] foi-se embora");
}

function removeOfficer(world: World, force: PoliceForce, host: PoliceHost, id: string) {
  const o = force.officers.get(id);
  if (o?.holdId) releaseHold(o);
  force.officers.delete(id);
  force.prisoners.delete(id);
  force.removeAt.delete(id);
  world.runtime.delete(id);
  host.players.delete(id);
}

function spawnOfficer(world: World, force: PoliceForce, host: PoliceHost): string {
  const id = `police:${++force.seq}`;
  const car = force.car ?? { x: 0, z: 0, dir: 0 };
  const a = force.rand() * Math.PI * 2;
  const spot = freeSpotNear(host.map, car.x + Math.sin(a) * 2.2, car.z + Math.cos(a) * 2.2);
  const tier = force.tier;
  const p = new Player();
  p.id = id;
  p.name = tier === 3 ? "Militar" : POLICE_TIER_LABEL[tier];
  p.police = true;
  p.policeTier = tier;
  p.bot = true;
  p.team = "blue";
  p.look = POLICE_TIER_LOOK[tier] ?? POLICE_LOOK;
  p.hp = POLICE_TIER_HP[tier] ?? POLICE_HP;
  p.lives = 1;
  p.level = 1;
  p.x = spot.x;
  p.z = spot.z;
  p.dir = a;
  if (force.rand() < POLICE_TIER_GUN_CHANCE[tier]) {
    // armado: SIC com a 38; militares com a AK (alguns com a 38)
    const gun = tier === 3 && force.rand() < MILITARY_AK_CHANCE ? "ak" : "pistola";
    p.weapon = gun;
    p.weaponUses = POLICE_GUN_AMMO[gun];
  } else {
    const shield = force.rand() < POLICE_SHIELD_CHANCE;
    p.weapon = shield ? POLICE_SHIELD : POLICE_BATON;
    p.weaponUses = POLICE_ITEM_USES;
  }
  p.weaponCount = 1;
  const rt = newRuntime("");
  host.players.set(id, p);
  world.runtime.set(id, rt);
  force.officers.set(id, {
    seq: 0,
    dx: 0,
    dz: 0,
    punch: false,
    block: false,
    nextPunchAt: 0,
    targetId: "",
    holdId: "",
    holdSince: 0,
    lastX: p.x,
    lastZ: p.z,
    stuckMs: 0,
    sidestepUntil: 0,
    sidestepDir: 1,
    burstLeft: 0,
    burstNextAt: 0,
    nextVolleyAt: world.nowMs + 800,
    aimDir: undefined,
  });
  return id;
}

/** Mais alvoroço: sobe o nível e chegam já agentes do nível novo (os reforços seguintes também são dele). */
function escalate(world: World, force: PoliceForce, host: PoliceHost, tier: PoliceTier) {
  force.tier = tier;
  for (let i = 0; i < POLICE_ESCALATE_SPAWN; i++) spawnOfficer(world, force, host);
  force.messages.push({ type: "escalate", tier, count: aliveOfficers(world, force) });
  world.log?.(`[polícia] o alvoroço subiu: chegou ${POLICE_TIER_LABEL[tier]}`);
}

/** O agente que tinha presos foi posto KO: os presos dele voltam ao jogo ali ao lado. */
function rescue(world: World, force: PoliceForce, host: PoliceHost, officerId: string, attackerId: string) {
  const ids = force.prisoners.get(officerId);
  force.prisoners.delete(officerId);
  if (!ids?.length) return;
  const cop = world.players.get(officerId);
  const freed: string[] = [];
  for (const pid of ids) {
    const p = world.players.get(pid);
    const rt = world.runtime.get(pid);
    force.jail.delete(pid);
    if (!p || !rt || !p.arrested) continue;
    const a = force.rand() * Math.PI * 2;
    // ao lado do agente, mas fora da estrada (o carro da polícia pára na faixa)
    const spot = safeSpotNear(host.map, (cop?.x ?? p.x) + Math.sin(a) * 0.5, (cop?.z ?? p.z) + Math.cos(a) * 0.5);
    p.x = spot.x;
    p.z = spot.z;
    p.arrested = false;
    p.out = false;
    p.lives = Math.max(1, p.lives);
    p.hp = RESCUE_HP;
    p.anim = "idle";
    rt.queue.length = 0;
    cancelAction(rt);
    rt.downUntil = 0;
    rt.stunnedUntil = 0;
    rt.respawnPending = false;
    rt.invulnUntil = world.nowMs + RESCUE_INVULN_MS;
    bumpAction(p);
    freed.push(pid);
    world.log?.(`[polícia] ${p.name} foi resgatado por ${world.players.get(attackerId)?.name ?? attackerId}`);
  }
  if (freed.length) force.messages.push({ type: "rescue", policeId: officerId, attackerId, freed });
}

const gunReady = (p: Player) => (p.weapon === "pistola" || p.weapon === "ak") && p.weaponUses > 0;

/** Há parede entre os dois? */
function wallBetween(map: MapDef | undefined, a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  if (!map) return false;
  for (const o of map.obstacles) if (segmentRectHit(a.x, a.z, b.x, b.z, o, 0.05)) return true;
  return false;
}

/** O procurado: quem mais bateu (entre os lutadores de pé); fica o mesmo enquanto não sair. */
function pickWanted(world: World, force: PoliceForce) {
  const cur = world.players.get(force.wantedId);
  if (cur && isFighter(cur)) return;
  let best = "";
  let bestN = -1;
  for (const [id, p] of world.players) {
    if (!isFighter(p)) continue;
    const n = force.notoriety.get(id) ?? 0;
    if (n > bestN) {
      bestN = n;
      best = id;
    }
  }
  force.wantedId = best;
}

/** Onde pára o carro: na faixa de rodagem mais perto do procurado, ou no ponto de nascimento mais perto (mapas sem estrada). */
export function carSpot(map: MapDef, near: { x: number; z: number }): { x: number; z: number; dir: number } {
  let best: { x: number; z: number; dir: number } | null = null;
  let bestD = Infinity;
  // mapas com pontos de entrada da polícia: o mais perto do procurado, virado para ele
  if (map.policeEntry?.length) {
    for (const e of map.policeEntry) {
      const d = Math.hypot(e.x - near.x, e.z - near.z);
      if (d < bestD) {
        bestD = d;
        best = { x: e.x, z: e.z, dir: Math.atan2(near.x - e.x, near.z - e.z) };
      }
    }
    return best!;
  }
  for (const lane of map.lanes) {
    const dx = lane.to.x - lane.from.x;
    const dz = lane.to.z - lane.from.z;
    const len2 = dx * dx + dz * dz || 1;
    // 10% a 90% da faixa (não à beira do mapa)
    const t = Math.min(0.9, Math.max(0.1, ((near.x - lane.from.x) * dx + (near.z - lane.from.z) * dz) / len2));
    const x = lane.from.x + dx * t;
    const z = lane.from.z + dz * t;
    const d = Math.hypot(x - near.x, z - near.z);
    if (d < bestD) {
      bestD = d;
      best = { x, z, dir: Math.atan2(dx, dz) };
    }
  }
  if (best) return best;
  for (const sp of map.spawnPoints) {
    const d = Math.hypot(sp.x - near.x, sp.z - near.z);
    if (d < bestD) {
      bestD = d;
      best = { x: sp.x, z: sp.z, dir: 0 };
    }
  }
  return best ?? { x: 0, z: 0, dir: 0 };
}

const BATON_RANGE = ITEMS[POLICE_BATON].melee!.range;

function decide(
  world: World,
  force: PoliceForce,
  id: string,
  p: Player,
  rt: PlayerRuntime,
  o: Officer,
  chasing: Map<string, number>,
) {
  const now = world.nowMs;
  o.block = false;
  // atordoado ou no chão: larga quem estava a prender
  if (now < rt.stunnedUntil || now < rt.downUntil) {
    if (o.holdId) releaseHold(o);
    o.dx = 0;
    o.dz = 0;
    return;
  }
  if (o.holdId) {
    // a prender: fica quieto (hold() trata do resto)
    o.dx = 0;
    o.dz = 0;
    return;
  }

  // alvo: o procurado (até POLICE_MAX_CHASERS agentes); os outros vão ao lutador mais perto
  // que ainda não tenha agentes suficientes atrás
  const cap = POLICE_MAX_CHASERS;
  let target: Player | undefined;
  const wanted = world.players.get(force.wantedId);
  if (wanted && isFighter(wanted) && (chasing.get(force.wantedId) ?? 0) < cap) target = wanted;
  if (!target) {
    let bestD = Infinity;
    for (const [tid, t] of world.players) {
      if (!isTarget(t) || (chasing.get(tid) ?? 0) >= cap) continue;
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (d < bestD) {
        bestD = d;
        target = t;
      }
    }
  }
  if (!target) {
    o.dx = 0;
    o.dz = 0;
    return;
  }
  chasing.set(target.id, (chasing.get(target.id) ?? 0) + 1);
  o.targetId = target.id;
  const trt = world.runtime.get(target.id);
  const d = Math.hypot(target.x - p.x, target.z - p.z);
  const down = !!trt && now < trt.downUntil;

  // armado sem balas: passa ao cassetete
  if ((p.weapon === "pistola" || p.weapon === "ak") && p.weaponUses <= 0) {
    p.weapon = POLICE_BATON;
    p.weaponUses = POLICE_ITEM_USES;
  }
  // armado: dispara de longe enquanto o alvo está de pé e forte; fraco ou no chão, vai prendê-lo
  if (gunReady(p) && !arrestable(target, down)) {
    const gun = ITEMS[p.weapon as "pistola" | "ak"].gun!;
    if (d <= gun.range * POLICE_FIRE_RANGE_FACTOR && !wallBetween(world.map, p, target)) {
      face(o, p, target);
      if (o.burstLeft === 0 && now >= o.nextVolleyAt) {
        const err = ((force.rand() * 2 - 1) * POLICE_AIM_ERROR_DEG * Math.PI) / 180;
        o.aimDir = Math.atan2(target.x - p.x, target.z - p.z) + err;
        const ak = p.weapon === "ak";
        o.burstLeft = ak ? POLICE_AK_BURST : 1;
        o.burstNextAt = now;
        o.nextVolleyAt = now + (ak ? POLICE_AK_PAUSE_MS : POLICE_PISTOL_PAUSE_MS) * (0.8 + force.rand() * 0.5);
      }
      return;
    }
    // longe ou sem linha de tiro: aproxima-se
    steer(o, p, target.x, target.z, now);
    return;
  }

  // no chão ou fraco, e ao alcance: prende
  if (d <= ARREST_RANGE && arrestable(target, down) && !holdingAlready(force, target.id)) {
    o.holdId = target.id;
    o.holdSince = now;
    o.dx = 0;
    o.dz = 0;
    face(o, p, target);
    force.messages.push({ type: "hold", policeId: id, targetId: target.id });
    return;
  }
  // ao alcance do cassetete: bate (com escudo, defende-se se o alvo estiver a atacar de frente)
  if (d <= BATON_RANGE * 0.95) {
    face(o, p, target);
    const attacking = target.anim === "punch_l" || target.anim === "punch_r" || target.anim === "hook" || target.anim === "throw";
    if (p.weapon === POLICE_SHIELD && attacking && facing(target, p, 70)) {
      o.block = true;
      return;
    }
    if (now >= o.nextPunchAt && !down) {
      o.punch = true;
      o.nextPunchAt = now + POLICE_ATTACK_COOLDOWN_MS * (0.8 + force.rand() * 0.4);
    }
    return;
  }
  // persegue (no chão: vai até ele para o prender)
  steer(o, p, target.x, target.z, now);
}

/** A cada tick: segura o preso (não se pode mexer) e, ao fim de 2 s, prende-o. */
function hold(world: World, force: PoliceForce, host: PoliceHost, id: string, p: Player, rt: PlayerRuntime, o: Officer) {
  if (!o.holdId) return;
  const now = world.nowMs;
  const t = world.players.get(o.holdId);
  const trt = world.runtime.get(o.holdId);
  // solta se o agente levou um golpe (atordoado) ou o preso já não está ao pé
  if (!t || !trt || t.out || now < rt.stunnedUntil || Math.hypot(t.x - p.x, t.z - p.z) > ARREST_RANGE + 0.4) {
    releaseHold(o);
    return;
  }
  // segurado: não consegue fazer nada; se estava no chão, não se levanta (nem renasce noutro sítio)
  trt.stunnedUntil = Math.max(trt.stunnedUntil, now + TICK_MS * 3);
  if (now < trt.downUntil) trt.downUntil = Math.max(trt.downUntil, now + TICK_MS * 3);
  trt.blocking = false;
  if (now - o.holdSince < ARREST_MS) return;

  o.holdId = "";
  lockUp(world, force, host, id, t, trt);
}

/** Preso: sai da partida e fica a ver (vidas infinitas: só POLICE_JAIL_MS). Fica à guarda do agente `officerId`. */
function lockUp(world: World, force: PoliceForce, host: PoliceHost, officerId: string, t: Player, trt: PlayerRuntime) {
  t.arrested = true;
  t.out = true;
  t.anim = "out";
  // o que tinha fica no chão
  dropAll(t).forEach((st, i) => dropStack(trt, st, t.x + i * 0.45, t.z));
  trt.queue.length = 0;
  cancelAction(trt);
  bumpAction(t);
  // fica à guarda deste agente: se ele for posto KO, o preso volta ao jogo
  force.prisoners.set(officerId, [...(force.prisoners.get(officerId) ?? []), t.id]);
  if (host.jailMs) force.jail.set(t.id, world.nowMs + host.jailMs);
  force.messages.push({ type: "arrest", policeId: officerId, targetId: t.id, ...(host.jailMs ? { jailMs: host.jailMs } : {}) });
  world.log?.(`[polícia] ${t.name} foi preso${host.jailMs ? ` (volta daqui a ${host.jailMs / 1000} s)` : ""}`);
  if (force.wantedId === t.id) force.wantedId = "";
}

/** Vidas infinitas: quem cumpriu o tempo volta num ponto de nascimento, com a vida cheia. */
function releaseJailed(world: World, force: PoliceForce) {
  if (force.jail.size === 0) return;
  const now = world.nowMs;
  const freed: string[] = [];
  for (const [pid, at] of force.jail) {
    if (now < at) continue;
    force.jail.delete(pid);
    const p = world.players.get(pid);
    const rt = world.runtime.get(pid);
    if (!p || !rt || !p.arrested) continue;
    for (const [oid, ids] of force.prisoners) {
      const left = ids.filter((x) => x !== pid);
      if (left.length) force.prisoners.set(oid, left);
      else force.prisoners.delete(oid);
    }
    const others = [...world.players].filter(([oid, o]) => oid !== pid && !o.out).map(([, o]) => o);
    const spot = spawnFor(world, p, others);
    p.x = spot.x;
    p.z = spot.z;
    p.arrested = false;
    p.out = false;
    p.hp = rt.maxHp ?? HP_PER_LIFE;
    p.anim = "idle";
    rt.queue.length = 0;
    cancelAction(rt);
    rt.downUntil = 0;
    rt.stunnedUntil = 0;
    rt.respawnPending = false;
    rt.invulnUntil = now + GETUP_INVULN_MS + RESCUE_INVULN_MS;
    bumpAction(p);
    freed.push(pid);
    world.log?.(`[polícia] ${p.name} saiu da esquadra e voltou ao jogo`);
  }
  if (freed.length) force.messages.push({ type: "release", freed });
}

function releaseHold(o: Officer) {
  o.holdId = "";
  o.holdSince = 0;
}

function holdingAlready(force: PoliceForce, targetId: string): boolean {
  for (const o of force.officers.values()) if (o.holdId === targetId) return true;
  return false;
}

function steer(o: Officer, p: Player, x: number, z: number, now: number) {
  const moved = Math.hypot(p.x - o.lastX, p.z - o.lastZ);
  o.lastX = p.x;
  o.lastZ = p.z;
  o.stuckMs = moved < 0.05 ? o.stuckMs + 1000 / POLICE_AI_HZ : 0;
  if (o.stuckMs > 600 && now >= o.sidestepUntil) {
    o.sidestepUntil = now + 500 + TICK_MS * 4;
    o.sidestepDir = -o.sidestepDir;
    o.stuckMs = 0;
  }
  let a = Math.atan2(x - p.x, z - p.z);
  if (now < o.sidestepUntil) a += (Math.PI / 2) * o.sidestepDir;
  o.dx = Math.sin(a) * POLICE_CHASE_SPEED;
  o.dz = Math.cos(a) * POLICE_CHASE_SPEED;
}

function face(o: Officer, p: Player, t: Player) {
  const a = Math.atan2(t.x - p.x, t.z - p.z);
  o.dx = Math.sin(a) * 0.05;
  o.dz = Math.cos(a) * 0.05;
}

/** `from` está virado para `to` (dentro de ±deg)? */
function facing(from: Player, to: Player, deg: number) {
  let d = Math.atan2(to.x - from.x, to.z - from.z) - from.dir;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) <= (deg * Math.PI) / 180;
}
