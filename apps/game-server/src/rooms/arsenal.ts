/**
 * Armas no chão: aparecem nos pontos do mapa (MapDef.weaponSpawns), apanham-se com o botão de usar (E)
 * e voltam a aparecer no mesmo sítio passado WEAPON_RESPAWN_MS. Os golpes com arma estão em sim.ts.
 */
import { WEAPON_PICKUP_RANGE, WEAPON_RESPAWN_MS, WEAPON_SPECS, type MapDef, type WeaponSpawn } from "@maka/shared";
import type { EntityMap } from "./ambient";
import { WeaponDrop } from "./StreetState";
import type { World } from "./sim";

export interface Arsenal {
  spawns: readonly WeaponSpawn[];
  drops: EntityMap<WeaponDrop>;
  /** id do ponto → quando volta a aparecer */
  respawnAt: Map<string, number>;
}

export function createArsenal(map: MapDef, drops: EntityMap<WeaponDrop>): Arsenal {
  const ars: Arsenal = { spawns: map.weaponSpawns ?? [], drops, respawnAt: new Map() };
  for (const s of ars.spawns) place(ars, s);
  return ars;
}

function place(ars: Arsenal, s: WeaponSpawn) {
  const d = new WeaponDrop();
  d.id = s.id;
  d.kind = s.kind;
  d.x = s.x;
  d.z = s.z;
  ars.drops.set(s.id, d);
}

/**
 * Corre depois de tickWorld e antes de tickAmbient: quem carregou em usar, está sem arma e tem uma perto,
 * apanha-a (e o pedido fica gasto, para não comprar água no mesmo toque).
 */
export function tickArsenal(world: World, ars: Arsenal): void {
  const now = world.nowMs;
  for (const s of ars.spawns) {
    const at = ars.respawnAt.get(s.id);
    if (at !== undefined && now >= at) {
      ars.respawnAt.delete(s.id);
      place(ars, s);
    }
  }

  for (const [id, p] of world.players) {
    const rt = world.runtime.get(id);
    if (!rt?.useRequested || p.weapon || p.out || now < rt.downUntil) continue;
    let best: WeaponDrop | null = null;
    let bestD = WEAPON_PICKUP_RANGE;
    for (const [, d] of ars.drops) {
      const dist = Math.hypot(d.x - p.x, d.z - p.z);
      if (dist <= bestD) {
        best = d;
        bestD = dist;
      }
    }
    if (!best) continue;
    rt.useRequested = false;
    p.weapon = best.kind;
    p.weaponUses = WEAPON_SPECS[best.kind].durability;
    ars.drops.delete(best.id);
    ars.respawnAt.set(best.id, now + WEAPON_RESPAWN_MS);
    world.log?.(`${p.name} apanhou ${best.kind}`);
  }
}
