/**
 * O bairro vivo, autoritativo: carros em andamento (atropelam), figurantes (fogem da confusão)
 * e a zungueira da água (+1 vida; com as vidas cheias, guardas a garrafa para um colega).
 * Funções puras sobre o estado sincronizado, como o sim.ts, para se poder testar sem Colyseus.
 */
import {
  LIFE_LOST_DOWN_MS,
  MAX_LIVES,
  PANIC_MS,
  PANIC_RADIUS,
  PEDESTRIAN_RUN_SPEED,
  PEDESTRIAN_SPEED,
  PEDESTRIAN_VARIANTS,
  PLAYER_RADIUS,
  TICK_DT,
  USE_RANGE,
  VEHICLE_KINDS,
  VEHICLE_KNOCK_DISTANCE,
  VEHICLE_SIZE,
  VEHICLE_WEIGHTS,
  ZUNGUEIRA_FIRST_S,
  ZUNGUEIRA_RESPAWN_S,
  ZUNGUEIRA_SPEED,
  ZUNGUEIRA_STOCK,
  makeRng,
  type Lane,
  type MapDef,
  type Point,
  type VehicleKind,
  type WaterMessage,
} from "@maka/shared";
import { Npc, Vehicle, type Player } from "./StreetState";
import { allies, applyDamage, bumpAction, cancelAction, pushMove, type World } from "./sim";

/** Map ou MapSchema do Colyseus. */
export interface EntityMap<T> extends Iterable<[string, T]> {
  get(id: string): T | undefined;
  set(id: string, v: T): unknown;
  delete(id: string): unknown;
  readonly size: number;
}

interface CarRt {
  id: string;
  lane: Lane;
  ux: number;
  uz: number;
  total: number;
  dist: number;
  cruise: number;
  length: number;
  width: number;
}

interface PedRt {
  a: number;
  b: number;
  s: number;
  len: number;
  off: number;
  pace: number;
  pauseUntil: number;
}

interface ZungRt {
  id: string;
  leg: number;
  s: number;
}

export interface Ambient {
  map: MapDef;
  rand: () => number;
  npcs: EntityMap<Npc>;
  vehicles: EntityMap<Vehicle>;
  cars: Map<string, CarRt>;
  peds: Map<string, PedRt>;
  adjacency: number[][];
  laneNextMs: Map<string, number>;
  zung: ZungRt | null;
  zungNextMs: number;
  /** confusão aos 100% (a zungueira pega na bacia e foge; não pára para vender) */
  chaos: boolean;
  /** sítios onde houve confusão recente (os figurantes fogem) */
  panic: Array<{ x: number; z: number; until: number }>;
  /** água apanhada, dada ou bebida neste tick (a sala envia-a como MSG.water e limpa) */
  water: WaterMessage[];
  seq: number;
}

export function createAmbient(
  map: MapDef,
  npcs: EntityMap<Npc>,
  vehicles: EntityMap<Vehicle>,
  nowMs: number,
  seed = Date.now(),
  /** figurantes antigos (Npc a andar no grafo); a sala usa os de crowd.ts e passa 0 */
  pedestrians = map.pedestrians,
): Ambient {
  const amb: Ambient = {
    map,
    rand: makeRng(seed),
    npcs,
    vehicles,
    cars: new Map(),
    peds: new Map(),
    adjacency: map.walkGraph.nodes.map(() => []),
    laneNextMs: new Map(),
    zung: null,
    zungNextMs: nowMs + ZUNGUEIRA_FIRST_S * 1000,
    chaos: false,
    panic: [],
    water: [],
    seq: 0,
  };
  for (const [a, b] of map.walkGraph.edges) {
    amb.adjacency[a]!.push(b);
    amb.adjacency[b]!.push(a);
  }
  // primeiros carros desencontrados
  for (const lane of map.lanes) amb.laneNextMs.set(lane.id, nowMs + amb.rand() * lane.gapS[0] * 1000);
  // figurantes espalhados pelas ruas
  if (map.walkGraph.edges.length > 0) {
    for (let i = 0; i < pedestrians; i++) spawnPedestrian(amb);
  }
  return amb;
}

/** Avança carros, figurantes e zungueira um tick, e trata do botão de usar. Correr depois do tickWorld. */
export function tickAmbient(world: World, amb: Ambient): void {
  const now = world.nowMs;
  // golpes deste tick assustam quem estiver perto
  for (const ev of world.events) amb.panic.push({ x: ev.x, z: ev.z, until: now + PANIC_MS });
  amb.panic = amb.panic.filter((p) => p.until > now);

  tickVehicles(world, amb);
  tickPedestrians(amb, now);
  tickZungueira(world, amb);
  handleUse(world, amb);
}

// ── Carros ────────────────────────────────────────────────────────────────

function pickKind(r: number): VehicleKind {
  let acc = 0;
  for (const k of VEHICLE_KINDS) {
    acc += VEHICLE_WEIGHTS[k];
    if (r < acc) return k;
  }
  return "sedan";
}

function tickVehicles(world: World, amb: Ambient) {
  const now = world.nowMs;

  for (const lane of amb.map.lanes) {
    const next = amb.laneNextMs.get(lane.id) ?? 0;
    if (now < next) continue;
    // espera que o carro anterior se afaste da entrada
    const blocked = [...amb.cars.values()].some((c) => c.lane === lane && c.dist < c.length + 4);
    if (blocked) continue;
    spawnCar(amb, lane);
    const [g0, g1] = lane.gapS;
    amb.laneNextMs.set(lane.id, now + (g0 + amb.rand() * (g1 - g0)) * 1000);
  }

  for (const [id, car] of amb.cars) {
    const v = amb.vehicles.get(id);
    if (!v) {
      amb.cars.delete(id);
      continue;
    }
    // segue o carro da frente na mesma faixa
    let target = car.cruise;
    for (const other of amb.cars.values()) {
      if (other === car || other.lane !== car.lane) continue;
      const gap = other.dist - car.dist - (other.length + car.length) / 2;
      if (other.dist <= car.dist) continue;
      if (gap < 2) target = 0;
      else if (gap < 9) target = Math.min(target, amb.vehicles.get(other.id)?.speed ?? target);
    }
    // trava (e buzina) se houver alguém à frente
    const ahead = playerAhead(world, car, v);
    if (ahead !== null) target = Math.min(target, ahead < 1 ? 0 : Math.sqrt(2 * CAR_BRAKE * (ahead - 1)));
    v.horn = ahead !== null && ahead < CAR_LOOKAHEAD && v.speed > 0.5;
    const accel = target < v.speed ? 14 : 5;
    v.speed = approach(v.speed, target, accel * TICK_DT);
    car.dist += v.speed * TICK_DT;
    if (car.dist > car.total) {
      amb.cars.delete(id);
      amb.vehicles.delete(id);
      continue;
    }
    v.x = car.lane.from.x + car.ux * car.dist;
    v.z = car.lane.from.z + car.uz * car.dist;
    runOver(world, amb, id, car, v);
  }
}

function spawnCar(amb: Ambient, lane: Lane) {
  const id = `car-${++amb.seq}`;
  const kind = pickKind(amb.rand());
  const dx = lane.to.x - lane.from.x;
  const dz = lane.to.z - lane.from.z;
  const total = Math.hypot(dx, dz);
  const size = VEHICLE_SIZE[kind];
  const cruise = lane.speed * (0.85 + amb.rand() * 0.3) * (kind === "truck" ? 0.8 : 1);
  amb.cars.set(id, { id, lane, ux: dx / total, uz: dz / total, total, dist: 0, cruise, length: size.length, width: size.width });
  const v = new Vehicle();
  v.id = id;
  v.kind = kind;
  v.x = lane.from.x;
  v.z = lane.from.z;
  v.dir = Math.atan2(dx, dz);
  v.speed = cruise;
  amb.vehicles.set(id, v);
}

/** Até onde o condutor vê alguém à frente do pára-choques (m). */
const CAR_LOOKAHEAD = 6;
/** Travagem (m/s²). */
const CAR_BRAKE = 9;
/** Abaixo desta velocidade o carro só empurra: não atropela. */
const CAR_LETHAL_SPEED = 3;
/** Folga nas laterais do carro (m): roçar no espelho não conta. */
const SIDE_GRACE = 0.15;

/** Posição do jogador nos eixos do carro: along (para a frente) e side (para a esquerda do condutor). */
function carLocal(car: CarRt, v: Vehicle, x: number, z: number) {
  const rx = x - v.x;
  const rz = z - v.z;
  return { along: rx * car.ux + rz * car.uz, side: rx * -car.uz + rz * car.ux };
}

/** Distância livre até ao jogador mais perto à frente do carro (null se ninguém). */
function playerAhead(world: World, car: CarRt, v: Vehicle): number | null {
  let best: number | null = null;
  for (const [, p] of world.players) {
    if (p.out) continue;
    const { along, side } = carLocal(car, v, p.x, p.z);
    if (Math.abs(side) > car.width / 2 + PLAYER_RADIUS + 0.6) continue;
    const gap = along - car.length / 2 - PLAYER_RADIUS;
    if (gap < -0.2 || gap > CAR_LOOKAHEAD) continue;
    if (best === null || gap < best) best = gap;
  }
  return best;
}

/**
 * Carro contra jogador, com a caixa do carro rodada na direcção dele.
 * - Depressa e de frente: atropelamento. Perde uma vida (ou fica fora), é atirado para a berma mais perto,
 *   fica no chão (KO) e levanta-se lá, sem ir para um ponto de nascimento.
 * - Devagar, de lado ou por trás: o carro só empurra para fora (é sólido).
 */
function runOver(world: World, amb: Ambient, carId: string, car: CarRt, v: Vehicle) {
  const now = world.nowMs;
  const hl = car.length / 2;
  const hw = car.width / 2 - SIDE_GRACE;

  for (const [pid, p] of world.players) {
    const rt = world.runtime.get(pid);
    if (!rt || p.out) continue;
    const { along, side } = carLocal(car, v, p.x, p.z);
    // círculo contra caixa, nos eixos do carro
    const cx = Math.max(-hl, Math.min(hl, along));
    const cs = Math.max(-hw, Math.min(hw, side));
    if ((along - cx) ** 2 + (side - cs) ** 2 >= PLAYER_RADIUS ** 2) continue;

    const sideSign = side >= 0 ? 1 : -1;
    // eixo lateral do carro, para o lado do jogador
    const px = -car.uz * sideSign;
    const pz = car.ux * sideSign;
    // os figurantes só são empurrados (nunca atropelados)
    const lethal = !p.npc && v.speed > CAR_LETHAL_SPEED && along > 0 && now >= rt.downUntil && now >= rt.invulnUntil;
    if (!lethal) {
      // só empurra para o lado, até sair da caixa
      const need = hw + PLAYER_RADIUS + 0.02 - Math.abs(side);
      if (need > 0) pushMove(p, px, pz, need, amb.map);
      continue;
    }

    // atirado para a berma mais perto (fora da estrada), um pouco para a frente
    const edge = roadsideDistance(amb.map, v, car, p, sideSign);
    pushMove(p, edge.nx, edge.nz, edge.dist, amb.map);
    pushMove(p, car.ux, car.uz, 0.8, amb.map);
    cancelAction(rt);
    rt.blocking = false;
    bumpAction(p);
    const damage = p.hp;
    const res = applyDamage(p, rt, damage, now, `atropelado por ${carId} (${v.kind}, ${v.speed.toFixed(1)} m/s)`);
    if (res.lifeLost && !res.eliminated) rt.getUpInPlace = true;
    if (!res.lifeLost) {
      // (não acontece: o atropelamento tira a vida toda) mas fica KO na mesma
      rt.downUntil = now + LIFE_LOST_DOWN_MS;
    }
    world.log?.(`${p.name} atropelado por ${carId} a ${v.speed.toFixed(1)} m/s; vai para (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    world.events.push({ attackerId: carId, targetId: pid, kind: "car", damage, blocked: false, ...res, x: p.x, z: p.z });
    amb.panic.push({ x: p.x, z: p.z, until: now + PANIC_MS });
  }
}

/** Para que lado e quanto empurrar para sair da estrada onde está o carro (a berma mais perto). */
function roadsideDistance(map: MapDef, v: Vehicle, car: CarRt, p: Player, sideSign: number) {
  const road = map.streets.find(
    (s) => Math.abs(v.x - s.x) <= s.width / 2 + 0.5 && Math.abs(v.z - s.z) <= s.depth / 2 + 0.5,
  );
  const alongX = Math.abs(car.ux) > Math.abs(car.uz);
  if (road) {
    // eixo perpendicular à estrada
    const c = alongX ? p.z : p.x;
    const center = alongX ? road.z : road.x;
    const half = (alongX ? road.depth : road.width) / 2;
    const toMin = center - half - PLAYER_RADIUS - 0.3 - c;
    const toMax = center + half + PLAYER_RADIUS + 0.3 - c;
    const d = Math.abs(toMin) < Math.abs(toMax) ? toMin : toMax;
    return alongX ? { nx: 0, nz: Math.sign(d), dist: Math.abs(d) } : { nx: Math.sign(d), nz: 0, dist: Math.abs(d) };
  }
  return { nx: -car.uz * sideSign, nz: car.ux * sideSign, dist: VEHICLE_KNOCK_DISTANCE };
}

// ── Figurantes ────────────────────────────────────────────────────────────

function spawnPedestrian(amb: Ambient) {
  const { nodes, edges } = amb.map.walkGraph;
  const [a, b] = edges[Math.floor(amb.rand() * edges.length)]!;
  const flip = amb.rand() < 0.5;
  const rt: PedRt = {
    a: flip ? b : a,
    b: flip ? a : b,
    s: 0,
    len: 0,
    off: (amb.rand() * 2 - 1) * 1.1,
    pace: 0.8 + amb.rand() * 0.4,
    pauseUntil: 0,
  };
  rt.len = dist(nodes[rt.a]!, nodes[rt.b]!);
  rt.s = amb.rand() * rt.len;
  const id = `ped-${++amb.seq}`;
  const npc = new Npc();
  npc.id = id;
  npc.kind = "pedestrian";
  npc.variant = Math.floor(amb.rand() * PEDESTRIAN_VARIANTS);
  amb.peds.set(id, rt);
  amb.npcs.set(id, npc);
  placeOnEdge(amb, npc, rt);
}

function nearestPanic(amb: Ambient, x: number, z: number) {
  let best: { x: number; z: number } | null = null;
  let bestD = PANIC_RADIUS;
  for (const p of amb.panic) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function tickPedestrians(amb: Ambient, now: number) {
  const nodes = amb.map.walkGraph.nodes;
  for (const [id, rt] of amb.peds) {
    const npc = amb.npcs.get(id);
    if (!npc) continue;
    const threat = nearestPanic(amb, npc.x, npc.z);

    if (threat) {
      rt.pauseUntil = 0;
      // está a andar na direcção da confusão: dá meia-volta
      if (dist(nodes[rt.b]!, threat) < dist(nodes[rt.a]!, threat)) {
        [rt.a, rt.b] = [rt.b, rt.a];
        rt.s = rt.len - rt.s;
      }
    } else if (now < rt.pauseUntil) {
      npc.anim = "idle";
      continue;
    }

    const speed = threat ? PEDESTRIAN_RUN_SPEED * rt.pace : PEDESTRIAN_SPEED * rt.pace;
    rt.s += speed * TICK_DT;
    if (rt.s >= rt.len) {
      // chegou ao cruzamento: escolhe a rua seguinte (a fugir, a que se afasta mais)
      const options = amb.adjacency[rt.b]!.filter((n) => n !== rt.a);
      const pool = options.length > 0 ? options : amb.adjacency[rt.b]!;
      let next = pool[Math.floor(amb.rand() * pool.length)]!;
      if (threat) next = pool.reduce((best, n) => (dist(nodes[n]!, threat) > dist(nodes[best]!, threat) ? n : best), next);
      rt.a = rt.b;
      rt.b = next;
      rt.s = 0;
      rt.len = dist(nodes[rt.a]!, nodes[rt.b]!);
      rt.off = (amb.rand() * 2 - 1) * 1.1;
      if (!threat && amb.rand() < 0.3) rt.pauseUntil = now + 1000 + amb.rand() * 3000;
    }
    npc.anim = threat ? "run" : "walk";
    placeOnEdge(amb, npc, rt);
  }
}

function placeOnEdge(amb: Ambient, npc: Npc, rt: PedRt) {
  const nodes = amb.map.walkGraph.nodes;
  const A = nodes[rt.a]!;
  const B = nodes[rt.b]!;
  const ux = (B.x - A.x) / (rt.len || 1);
  const uz = (B.z - A.z) / (rt.len || 1);
  const s = Math.min(rt.s, rt.len);
  // afastamento lateral, menor perto dos cruzamentos para não cortar esquinas por cima das casas
  const off = rt.off * Math.min(1, s / 2, (rt.len - s) / 2 + 0.2);
  npc.x = A.x + ux * s - uz * off;
  npc.z = A.z + uz * s + ux * off;
  npc.dir = Math.atan2(ux, uz);
}

// ── Zungueira ─────────────────────────────────────────────────────────────

function tickZungueira(world: World, amb: Ambient) {
  const route = amb.map.zungueiraRoute;
  if (route.length < 2) return;
  const now = world.nowMs;

  if (!amb.zung) {
    if (now < amb.zungNextMs) return;
    const id = `zung-${++amb.seq}`;
    const npc = new Npc();
    npc.id = id;
    npc.kind = "zungueira";
    npc.stock = ZUNGUEIRA_STOCK;
    npc.x = route[0]!.x;
    npc.z = route[0]!.z;
    amb.npcs.set(id, npc);
    amb.zung = { id, leg: 0, s: 0 };
  }

  const z = amb.zung;
  const npc = amb.npcs.get(z.id);
  if (!npc) {
    amb.zung = null;
    return;
  }
  const threat = amb.chaos || nearestPanic(amb, npc.x, npc.z);
  // pára para vender quando há alguém de pé ao pé dela (e ainda tem água)
  const customer =
    npc.stock > 0 &&
    [...world.players].some(([, p]) => !p.out && Math.hypot(p.x - npc.x, p.z - npc.z) <= USE_RANGE + 0.6);

  if (customer && !threat) {
    npc.anim = "idle";
    return;
  }
  const speed = threat ? ZUNGUEIRA_SPEED * 2.3 : npc.stock === 0 ? ZUNGUEIRA_SPEED * 1.4 : ZUNGUEIRA_SPEED;
  let left = speed * TICK_DT;
  while (left > 0 && z.leg < route.length - 1) {
    const A = route[z.leg]!;
    const B = route[z.leg + 1]!;
    const len = dist(A, B);
    const step = Math.min(left, len - z.s);
    z.s += step;
    left -= step;
    const t = len > 0 ? z.s / len : 1;
    npc.x = A.x + (B.x - A.x) * t;
    npc.z = A.z + (B.z - A.z) * t;
    npc.dir = Math.atan2(B.x - A.x, B.z - A.z);
    if (z.s >= len - 1e-9) {
      z.leg++;
      z.s = 0;
    }
  }
  npc.anim = threat ? "run" : "walk";

  if (z.leg >= route.length - 1) {
    amb.npcs.delete(z.id);
    amb.zung = null;
    const [a, b] = ZUNGUEIRA_RESPAWN_S;
    amb.zungNextMs = now + (a + amb.rand() * (b - a)) * 1000;
  }
}

// ── Botão de usar (água) ─────────────────────────────────────────────────

/**
 * Por ordem:
 *  1) ao pé da zungueira com água: +1 vida, ou, com as vidas cheias, fica com a garrafa (se ainda não tiver),
 *  2) com garrafa e um colega ao pé com menos vidas: dá-lha (+1 vida ao colega),
 *  3) com garrafa e menos vidas: bebe-a.
 */
function handleUse(world: World, amb: Ambient) {
  const now = world.nowMs;
  const zungNpc = amb.zung ? amb.npcs.get(amb.zung.id) : undefined;

  for (const [id, p] of world.players) {
    const rt = world.runtime.get(id);
    if (!rt?.useRequested) continue;
    rt.useRequested = false;
    if (p.out || now < rt.downUntil || now < rt.stunnedUntil) continue;

    if (zungNpc && zungNpc.stock > 0 && Math.hypot(zungNpc.x - p.x, zungNpc.z - p.z) <= USE_RANGE) {
      if (p.lives < MAX_LIVES) {
        p.lives++;
        zungNpc.stock--;
        amb.water.push({ playerId: id, kind: "take", stored: false });
        continue;
      }
      if (!p.water) {
        p.water = true;
        zungNpc.stock--;
        amb.water.push({ playerId: id, kind: "take", stored: true });
        continue;
      }
    }

    if (!p.water) continue;
    let mate: [string, Player] | null = null;
    let best = USE_RANGE;
    for (const [oid, o] of world.players) {
      if (oid === id || o.out || !allies(world, o, p) || o.lives >= MAX_LIVES) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d <= best) {
        best = d;
        mate = [oid, o];
      }
    }
    if (mate) {
      mate[1].lives++;
      p.water = false;
      amb.water.push({ playerId: id, kind: "give", targetId: mate[0], stored: false });
    } else if (p.lives < MAX_LIVES) {
      p.lives++;
      p.water = false;
      amb.water.push({ playerId: id, kind: "drink", stored: false });
    }
  }
}

// ── utilitários ───────────────────────────────────────────────────────────

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

function approach(v: number, target: number, maxDelta: number): number {
  return v < target ? Math.min(target, v + maxDelta) : Math.max(target, v - maxDelta);
}
