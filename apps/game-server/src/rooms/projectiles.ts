/**
 * Objectos atirados (Q), simulados no servidor a 20 Hz com colisão varrida: a cada tick o projéctil anda um
 * segmento e acerta no primeiro jogador, escudo ou parede que esse segmento toca (não atravessa nada, mesmo rápido).
 *
 * Compensação de latência: o cliente vê os outros um pouco no passado (interpolação + meia latência) e diz quanto
 * (input.viewLagMs). Um arremesso novo é julgado, nos primeiros passos, contra as posições de há até
 * LAG_COMP_MAX_MS, como o jogador as via quando atirou; depois continua no presente.
 *
 * Os golpes que acertam vão para world.events (MSG.hit com kind "projectile": efeitos, MAKA, registo);
 * os eventos do próprio projéctil (spawn, hit, blocked, bounce, land) vão para pj.events (MSG.projectile).
 */
import {
  BLOCK_DAMAGE_FACTOR,
  ITEMS,
  LAG_COMP_MAX_MS,
  PLAYER_BODY_RADIUS,
  PROJECTILE_RADIUS,
  TICK_DT,
  TICK_MS,
  angleTo,
  segmentCircleT,
  segmentRectHit,
  shieldCovers,
  throwRange,
  type ItemKind,
  type ProjectileMessage,
  type Team,
  damageMultiplier,
  throwAim,
  wearActive,
} from "@maka/shared";
import { dropLoose, type Arsenal } from "./arsenal";
import { aimable, allies, applyDamage, bumpAction, canHurt, cancelAction, pushMove, type World } from "./sim";

/** Atordoamento mínimo de quem leva com um objecto. */
const PROJECTILE_HITSTUN_MS = 250;
/** O projéctil nasce à frente do corpo de quem atira. */
const SPAWN_AHEAD = PLAYER_BODY_RADIUS + PROJECTILE_RADIUS + 0.05;
/** Ressalto (bidão): perde velocidade e anda pouco mais. */
const BOUNCE_SPEED_FACTOR = 0.6;
const BOUNCE_RANGE = 2;

export interface Projectile {
  id: number;
  item: ItemKind;
  ownerId: string;
  ownerTeam: Team;
  x: number;
  z: number;
  dx: number;
  dz: number;
  speed: number;
  /** distância que ainda anda até cair */
  left: number;
  /** utilizações que o objecto ainda tinha (ficam com ele no chão) */
  uses: number;
  bounces: number;
}

type Pos = { x: number; z: number };

export interface Projectiles {
  list: Projectile[];
  nextId: number;
  /** posições dos jogadores no fim de cada tick (a mais recente no fim), para a compensação de latência */
  history: Map<string, Pos>[];
  events: ProjectileMessage[];
}

const HISTORY_TICKS = Math.ceil(LAG_COMP_MAX_MS / TICK_MS);

export function createProjectiles(): Projectiles {
  return { list: [], nextId: 1, history: [], events: [] };
}

/** Corre depois de tickWorld (que deixa os arremessos em world.throws) e antes de tickArsenal. */
export function tickProjectiles(world: World, pj: Projectiles, ars: Arsenal): void {
  const current = (id: string): Pos | null => world.players.get(id) ?? null;

  for (const req of world.throws ?? []) {
    const owner = world.players.get(req.playerId);
    if (!owner) continue;
    const back = Math.min(HISTORY_TICKS, pj.history.length, Math.round(Math.min(req.lagMs, LAG_COMP_MAX_MS) / TICK_MS));
    const seenAt = (k: number) => (id: string): Pos | null => pj.history[pj.history.length - k]?.get(id) ?? current(id);
    const range = throwRange(req.kind, req.charge);

    // mira: para onde olha (360°), ou para o inimigo mais perto no cone de 45°, à vista e ao alcance máximo,
    // na posição em que o jogador o via (sem adivinhar para onde vai)
    const enemies: { id: string; x: number; z: number }[] = [];
    for (const [id, p] of world.players) {
      if (id === req.playerId || p.out || allies(world, owner, p) || !aimable(p)) continue;
      const q = back > 0 ? seenAt(back)(id)! : p;
      enemies.push({ id, x: q.x, z: q.z });
    }
    const aim = throwAim(owner, req.aimDir ?? owner.dir, req.kind, enemies, world.map?.obstacles ?? []);
    // figurantes: erro de pontaria por cima da ajuda
    const errDeg = world.runtime.get(req.playerId)?.aimErrorDeg ?? 0;
    const dir = aim.dir + ((Math.random() * 2 - 1) * errDeg * Math.PI) / 180;
    owner.dir = dir;

    const spec = ITEMS[req.kind].thrown;
    // encostado a uma parede e a atirar contra ela, o ponto de saída (SPAWN_AHEAD à frente) ficava DENTRO da parede:
    // o objecto nasce antes dela, e o primeiro passo já bate (e o bidão ressalta para o lado certo)
    let ahead = SPAWN_AHEAD;
    for (const o of world.map?.obstacles ?? []) {
      const h = segmentRectHit(owner.x, owner.z, owner.x + Math.sin(dir) * SPAWN_AHEAD, owner.z + Math.cos(dir) * SPAWN_AHEAD, o, PROJECTILE_RADIUS);
      if (h) ahead = Math.min(ahead, Math.max(0, SPAWN_AHEAD * h.t - 0.02));
    }
    const pr: Projectile = {
      id: pj.nextId++,
      item: req.kind,
      ownerId: req.playerId,
      ownerTeam: owner.team,
      x: owner.x + Math.sin(dir) * ahead,
      z: owner.z + Math.cos(dir) * ahead,
      dx: Math.sin(dir),
      dz: Math.cos(dir),
      speed: spec.speed,
      left: range - ahead,
      uses: req.uses,
      bounces: spec.bounces,
    };
    pj.events.push({ type: "spawn", id: pr.id, item: pr.item, ownerId: pr.ownerId, x: pr.x, z: pr.z, dx: pr.dx, dz: pr.dz, speed: pr.speed, range: pr.left });
    world.log?.(
      `[arremesso] ${owner.name} [${owner.team}] atira ${pr.item} (carga ${req.charge.toFixed(2)}, alcance ${range.toFixed(1)} m, ` +
        `compensação ${back * TICK_MS} ms)`,
    );
    // passos no passado (contra os alvos onde o jogador os via); o passo deste tick vem a seguir, com os outros
    let alive = true;
    for (let k = back; k >= 1 && alive; k--) alive = step(world, pj, ars, pr, seenAt(k));
    if (alive) pj.list.push(pr);
  }
  if (world.throws) world.throws.length = 0;

  pj.list = pj.list.filter((pr) => step(world, pj, ars, pr, current));

  const snap = new Map<string, Pos>();
  for (const [id, p] of world.players) snap.set(id, { x: p.x, z: p.z });
  pj.history.push(snap);
  if (pj.history.length > HISTORY_TICKS) pj.history.shift();
}

/**
 * Anda um tick. Devolve false se o projéctil acabou (acertou, foi bloqueado ou caiu).
 * posOf: onde estão os jogadores para este passo (presente, ou passado na compensação de latência).
 */
function step(world: World, pj: Projectiles, ars: Arsenal, pr: Projectile, posOf: (id: string) => Pos | null): boolean {
  const len = Math.min(pr.speed * TICK_DT, pr.left);
  const x1 = pr.x + pr.dx * len;
  const z1 = pr.z + pr.dz * len;

  // o primeiro obstáculo no segmento: parede ou jogador
  let tBest = Infinity;
  let wall: { nx: number; nz: number } | null = null;
  let target: { id: string; p: NonNullable<ReturnType<World["players"]["get"]>> } | null = null;
  const map = world.map;
  if (map) {
    const minX = Math.min(pr.x, x1) - 1;
    const maxX = Math.max(pr.x, x1) + 1;
    const minZ = Math.min(pr.z, z1) - 1;
    const maxZ = Math.max(pr.z, z1) + 1;
    for (const o of map.obstacles) {
      if (o.x + o.width / 2 < minX || o.x - o.width / 2 > maxX || o.z + o.depth / 2 < minZ || o.z - o.depth / 2 > maxZ) continue;
      const h = segmentRectHit(pr.x, pr.z, x1, z1, o, PROJECTILE_RADIUS);
      if (h && h.t < tBest) {
        tBest = h.t;
        wall = { nx: h.nx, nz: h.nz };
      }
    }
  }
  for (const [id, p] of world.players) {
    if (id === pr.ownerId || p.out) continue;
    // colegas (mesma equipa, ou mesmo grupo em todos contra todos) não levam, salvo fogo amigo
    const owner = world.players.get(pr.ownerId);
    if (owner ? !canHurt(world, owner, p) : !world.ffa && p.team === pr.ownerTeam && !world.friendlyFire) continue;
    const rt = world.runtime.get(id);
    // no chão ou a levantar-se: o objecto passa por cima
    if (!rt || world.nowMs < rt.downUntil || world.nowMs < rt.invulnUntil) continue;
    const q = posOf(id);
    if (!q) continue;
    const t = segmentCircleT(pr.x, pr.z, x1, z1, q.x, q.z, PLAYER_BODY_RADIUS + PROJECTILE_RADIUS);
    if (t !== null && t < tBest) {
      tBest = t;
      target = { id, p };
      wall = null;
    }
  }

  if (tBest === Infinity) {
    pr.x = x1;
    pr.z = z1;
    pr.left -= len;
    if (pr.left > 1e-3) return true;
    if (pr.bounces > 0) return bounce(pj, pr, pr.dx, pr.dz);
    return land(world, pj, ars, pr, pr.x, pr.z);
  }

  const cx = pr.x + (x1 - pr.x) * tBest;
  const cz = pr.z + (z1 - pr.z) * tBest;
  if (wall) {
    pr.x = cx + wall.nx * 0.05;
    pr.z = cz + wall.nz * 0.05;
    pr.left -= len * tBest;
    if (pr.bounces > 0) {
      // reflexo na parede
      const d = pr.dx * wall.nx + pr.dz * wall.nz;
      return bounce(pj, pr, pr.dx - 2 * d * wall.nx, pr.dz - 2 * d * wall.nz);
    }
    // cai junto à parede, do lado de onde veio
    return land(world, pj, ars, pr, cx + wall.nx * 0.3, cz + wall.nz * 0.3);
  }

  hitPlayer(world, pj, ars, pr, target!.id, target!.p, cx, cz);
  return false;
}

function bounce(pj: Projectiles, pr: Projectile, dx: number, dz: number): boolean {
  const l = Math.hypot(dx, dz) || 1;
  pr.dx = dx / l;
  pr.dz = dz / l;
  pr.bounces--;
  pr.speed *= BOUNCE_SPEED_FACTOR;
  pr.left = BOUNCE_RANGE;
  pj.events.push({ type: "bounce", id: pr.id, x: pr.x, z: pr.z, dx: pr.dx, dz: pr.dz, speed: pr.speed, range: pr.left });
  return true;
}

/** Cai: fica no chão (pode ser apanhado por qualquer um) ou parte-se (garrafa). */
function land(world: World, pj: Projectiles, ars: Arsenal, pr: Projectile, x: number, z: number): false {
  const broke = ITEMS[pr.item].thrown.breaks;
  // nunca fora do mapa
  const b = world.map?.bounds;
  if (b) {
    x = Math.min(b.maxX - 0.5, Math.max(b.minX + 0.5, x));
    z = Math.min(b.maxZ - 0.5, Math.max(b.minZ + 0.5, z));
  }
  if (!broke) dropLoose(ars, pr.item, x, z, pr.uses, world.nowMs);
  pj.events.push({ type: "land", id: pr.id, x, z, broke });
  return false;
}

function hitPlayer(
  world: World,
  pj: Projectiles,
  ars: Arsenal,
  pr: Projectile,
  targetId: string,
  t: NonNullable<ReturnType<World["players"]["get"]>>,
  cx: number,
  cz: number,
) {
  const rt = world.runtime.get(targetId)!;
  const spec = ITEMS[pr.item].thrown;
  const now = world.nowMs;
  const owner = world.players.get(pr.ownerId);
  // de onde vem: do lado contrário ao movimento
  const fromX = t.x - pr.dx;
  const fromZ = t.z - pr.dz;

  // escudo levantado de frente: pára o objecto e gasta-se
  if (rt.blocking && t.weapon && ITEMS[t.weapon].shield && shieldCovers(t.x, t.z, t.dir, fromX, fromZ)) {
    const shieldBroke = wearActive(t, spec.shieldCost);
    pj.events.push({ type: "blocked", id: pr.id, targetId, x: cx, z: cz, shieldBroke });
    world.log?.(
      `[arremesso] ${pr.item} de ${owner?.name} bloqueado pelo escudo de ${t.name}` +
        `${shieldBroke ? " (o escudo partiu-se)" : ` (restam ${t.weaponUses})`}`,
    );
    world.events.push({
      attackerId: pr.ownerId,
      targetId,
      kind: "projectile",
      damage: 0,
      blocked: true,
      lifeLost: false,
      eliminated: false,
      x: t.x,
      z: t.z,
      weapon: pr.item,
      ...(shieldBroke ? { shieldBroke } : {}),
    });
    if (!spec.breaks) dropLoose(ars, pr.item, cx - pr.dx * 0.3, cz - pr.dz * 0.3, pr.uses, now);
    return;
  }

  // guarda com os braços, de frente: menos dano
  const armsBlock = rt.blocking && angleTo(t.dir, t.x, t.z, fromX, fromZ) <= 90;
  const mult = owner ? damageMultiplier(owner.level, owner.streak) : 1;
  const damage = Math.round(spec.damage * mult * (armsBlock ? BLOCK_DAMAGE_FACTOR : 1));
  pushMove(t, pr.dx, pr.dz, spec.knockback * (armsBlock ? 0.4 : 1), world.map);
  const stun = Math.max(spec.stunMs, PROJECTILE_HITSTUN_MS) * (armsBlock ? 0.4 : 1);
  rt.stunnedUntil = Math.max(rt.stunnedUntil, now + stun);
  if (!armsBlock) cancelAction(rt);
  bumpAction(t);
  const res = applyDamage(t, rt, damage, now, `${pr.item} atirado por ${owner?.name}`);
  pj.events.push({ type: "hit", id: pr.id, targetId, x: cx, z: cz });
  world.events.push({
    attackerId: pr.ownerId,
    targetId,
    kind: "projectile",
    damage,
    blocked: armsBlock,
    ...res,
    x: t.x,
    z: t.z,
    weapon: pr.item,
  });
  world.log?.(`[arremesso] ${pr.item} de ${owner?.name} ACERTOU em ${t.name}: ${damage}${armsBlock ? " (defendido)" : ""}`);
  // fica no chão junto ao alvo (a garrafa parte-se)
  if (!spec.breaks) dropLoose(ars, pr.item, t.x - pr.dx * 0.5, t.z - pr.dz * 0.5, pr.uses, now);
}
