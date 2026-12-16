/**
 * Armas de fogo (só nas partidas especiais): tiro instantâneo (hitscan) no servidor.
 * - Direcção: a que o cliente mandou, com a mesma ajuda de mira do arremesso (aimAssist, alcance do tiro),
 *   mais a dispersão da arma (a AK abre a cada tiro).
 * - Compensação de latência: os alvos são recuados até LAG_COMP_MAX_MS (o histórico dos projécteis).
 * - Paredes param a bala. Escudo levantado de frente pára-a (bidão 1 tiro, tábua 4: shotShieldCost).
 * - Sem sangue: o cliente desenha o clarão, o rasto e o "POW".
 * Corre depois de tickWorld e antes de tickProjectiles (que acrescenta o instante actual ao histórico).
 */
import {
  ITEMS,
  LAG_COMP_MAX_MS,
  PLAYER_BODY_RADIUS,
  SHOT_HITSTUN_MS,
  TICK_MS,
  aimAssist,
  damageMultiplier,
  POLICE_GUN_DAMAGE_FACTOR,
  segmentCircleT,
  segmentRectHit,
  shieldCovers,
  shotShieldCost,
  wearActive,
  type ShotMessage,
} from "@maka/shared";
import type { Projectiles } from "./projectiles";
import { aimable, applyDamage, bumpAction, canHurt, cancelAction, type World } from "./sim";

const HISTORY_TICKS = Math.ceil(LAG_COMP_MAX_MS / TICK_MS);
/** a bala sai um pouco à frente do corpo */
const MUZZLE = PLAYER_BODY_RADIUS + 0.1;

export function tickGuns(world: World, pj: Projectiles, rand: () => number = Math.random): ShotMessage[] {
  const out: ShotMessage[] = [];
  const now = world.nowMs;
  for (const req of world.shots ?? []) {
    const owner = world.players.get(req.playerId);
    const gun = ITEMS[req.kind].gun;
    if (!owner || !gun) continue;
    const back = Math.min(HISTORY_TICKS, pj.history.length, Math.round(Math.min(req.lagMs, LAG_COMP_MAX_MS) / TICK_MS));
    const posOf = (id: string, p: { x: number; z: number }) => (back > 0 ? (pj.history[pj.history.length - back]?.get(id) ?? p) : p);

    // alvos possíveis, onde o atirador os via
    const targets: { id: string; x: number; z: number }[] = [];
    for (const [id, p] of world.players) {
      if (id === req.playerId || p.out || !canHurt(world, owner, p)) continue;
      const rt = world.runtime.get(id);
      if (rt && (now < rt.downUntil || now < rt.invulnUntil)) continue;
      const q = posOf(id, p);
      targets.push({ id, x: q.x, z: q.z });
    }
    // a ajuda de mira não aponta a figurantes calmos (mas a bala acerta em quem estiver no caminho)
    const aim = aimAssist(
      owner,
      req.dir,
      gun.range,
      targets.filter((t) => aimable(world.players.get(t.id)!)),
      world.map?.obstacles ?? [],
    );
    const spread = ((rand() * 2 - 1) * (req.spreadDeg / 2) * Math.PI) / 180;
    const dir = aim.dir + spread;
    owner.dir = aim.dir;
    const dx = Math.sin(dir);
    const dz = Math.cos(dir);
    const x0 = owner.x + dx * MUZZLE;
    const z0 = owner.z + dz * MUZZLE;
    const len = gun.range - MUZZLE;
    const x1 = x0 + dx * len;
    const z1 = z0 + dz * len;

    // o que a bala apanha primeiro: parede ou pessoa
    let tBest = 1;
    for (const o of world.map?.obstacles ?? []) {
      const h = segmentRectHit(x0, z0, x1, z1, o);
      if (h && h.t < tBest) tBest = h.t;
    }
    let hitId: string | null = null;
    for (const t of targets) {
      const tt = segmentCircleT(x0, z0, x1, z1, t.x, t.z, PLAYER_BODY_RADIUS);
      if (tt !== null && tt < tBest) {
        tBest = tt;
        hitId = t.id;
      }
    }
    const ex = x0 + (x1 - x0) * tBest;
    const ez = z0 + (z1 - z0) * tBest;
    const msg: ShotMessage = { shooterId: req.playerId, weapon: req.kind as "pistola" | "ak", x0, z0, x1: ex, z1: ez, ammo: req.ammo };

    if (hitId) {
      const t = world.players.get(hitId)!;
      const rt = world.runtime.get(hitId)!;
      msg.targetId = hitId;
      if (rt.blocking && t.weapon && ITEMS[t.weapon].shield && shieldCovers(t.x, t.z, t.dir, owner.x, owner.z)) {
        const shieldBroke = wearActive(t, shotShieldCost(t.weapon));
        msg.blocked = true;
        world.events.push({
          attackerId: req.playerId,
          targetId: hitId,
          kind: "shot",
          damage: 0,
          blocked: true,
          lifeLost: false,
          eliminated: false,
          x: t.x,
          z: t.z,
          weapon: req.kind,
          ...(shieldBroke ? { shieldBroke } : {}),
        });
        world.log?.(`[tiro] ${req.kind} de ${owner.name} parado pelo escudo de ${t.name}${shieldBroke ? " (partiu-se)" : ""}`);
      } else {
        const damage = Math.round(
          gun.damage * damageMultiplier(owner.level, owner.streak) * (owner.police ? POLICE_GUN_DAMAGE_FACTOR : 1),
        );
        rt.stunnedUntil = Math.max(rt.stunnedUntil, now + SHOT_HITSTUN_MS);
        cancelAction(rt);
        bumpAction(t);
        const res = applyDamage(t, rt, damage, now, `tiro de ${req.kind} de ${owner.name}`);
        world.events.push({ attackerId: req.playerId, targetId: hitId, kind: "shot", damage, blocked: false, ...res, x: t.x, z: t.z, weapon: req.kind });
        world.log?.(`[tiro] ${req.kind} de ${owner.name} ACERTOU em ${t.name}: ${damage} (compensação ${back * TICK_MS} ms)`);
      }
    }
    out.push(msg);
  }
  if (world.shots) world.shots.length = 0;
  return out;
}
