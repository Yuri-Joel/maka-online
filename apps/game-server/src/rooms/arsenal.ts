/**
 * Objectos no chão (armas, escudos, coisas para atirar).
 * - Objectos do mapa (MapDef.weaponSpawns, espalhados por zonas): apanhado, volta passado WEAPON_RESPAWN_MS
 *   num ponto livre ao acaso, longe dos jogadores e dos objectos iguais (itemRespawnSpot).
 * - Objectos soltos: atirados, largados ao trocar ou ao perder uma vida. Guardam as utilizações que lhes restam
 *   e desaparecem passado LOOSE_ITEM_DESPAWN_MS se ninguém os apanhar.
 * Apanha-se com o botão de usar (E): vai para um lugar vazio do inventário; com os dois cheios, troca o activo.
 */
import {
  ITEMS,
  ITEM_PICKUP_RANGE,
  LOOSE_ITEM_DESPAWN_MS,
  resolveCollisions,
  WEAPON_RESPAWN_MS,
  itemRespawnSpot,
  pickUp,
  type ItemKind,
  type MapDef,
  type WeaponSpawn,
} from "@maka/shared";
import type { EntityMap } from "./ambient";
import { WeaponDrop } from "./StreetState";
import type { World } from "./sim";

/** distância mínima de um objecto solto às paredes (m) */
const LOOSE_ITEM_CLEARANCE = 0.2;

export interface Arsenal {
  map: MapDef;
  spawns: readonly WeaponSpawn[];
  rand: () => number;
  drops: EntityMap<WeaponDrop>;
  /** id do ponto → quando volta a aparecer */
  respawnAt: Map<string, number>;
  /** objectos soltos: id → utilizações que restam e quando desaparecem */
  loose: Map<string, { uses: number; despawnAt: number }>;
  nextLooseId: number;
}

export function createArsenal(map: MapDef, drops: EntityMap<WeaponDrop>): Arsenal {
  const ars: Arsenal = {
    map,
    spawns: map.weaponSpawns ?? [],
    rand: Math.random,
    drops,
    respawnAt: new Map(),
    loose: new Map(),
    nextLooseId: 1,
  };
  for (const s of ars.spawns) place(ars, s.id, s.kind, s.x, s.z);
  return ars;
}

function place(ars: Arsenal, id: string, kind: ItemKind, x: number, z: number) {
  const d = new WeaponDrop();
  d.id = id;
  d.kind = kind;
  d.x = x;
  d.z = z;
  ars.drops.set(id, d);
}

/** Põe uma arma de fogo no sítio fixo (partida especial): não volta a aparecer depois de apanhada. */
export function placeFirearm(ars: Arsenal, id: string, kind: ItemKind, x: number, z: number) {
  place(ars, id, kind, x, z);
}

/** Deixa um objecto no chão (atirado, trocado, largado). uses: as que lhe restam (0 = novo / não se gasta). */
export function dropLoose(ars: Arsenal, kind: ItemKind, x: number, z: number, uses: number, now: number): string {
  const id = `loose-${ars.nextLooseId++}`;
  // nunca dentro de uma parede nem fora do mapa (encostado a uma casa, ao cair ou ao ressaltar, o ponto pode lá ir parar):
  // empurra-se para fora pelo lado mais perto, como os jogadores
  const p = resolveCollisions({ x, z }, LOOSE_ITEM_CLEARANCE, ars.map.obstacles, ars.map.bounds);
  place(ars, id, kind, p.x, p.z);
  ars.loose.set(id, { uses, despawnAt: now + LOOSE_ITEM_DESPAWN_MS });
  return id;
}

/**
 * Corre depois de tickWorld e antes de tickAmbient: quem carregou em usar e tem um objecto perto apanha-o
 * (e o pedido fica gasto, para não comprar água no mesmo toque).
 */
export function tickArsenal(world: World, ars: Arsenal): void {
  const now = world.nowMs;
  for (const s of ars.spawns) {
    const at = ars.respawnAt.get(s.id);
    if (at !== undefined && now >= at) {
      const players: { x: number; z: number }[] = [];
      for (const [, p] of world.players) if (!p.out) players.push(p);
      const items: { kind: ItemKind; x: number; z: number }[] = [];
      for (const [, d] of ars.drops) items.push(d);
      const spot = itemRespawnSpot(ars.map, s.kind, items, players, ars.rand);
      // sem sítio livre (gente por todo o lado): tenta outra vez daqui a 2 s
      if (!spot) {
        ars.respawnAt.set(s.id, now + 2000);
        continue;
      }
      ars.respawnAt.delete(s.id);
      place(ars, s.id, s.kind, spot.x, spot.z);
    }
  }
  for (const [id, l] of ars.loose) {
    if (now < l.despawnAt) continue;
    ars.loose.delete(id);
    ars.drops.delete(id);
  }

  // o que caiu a quem perdeu uma vida
  for (const [id] of world.players) {
    const rt = world.runtime.get(id);
    if (!rt?.dropped.length) continue;
    for (const d of rt.dropped) dropLoose(ars, d.kind, d.x, d.z, d.uses, now);
    rt.dropped.length = 0;
  }

  for (const [id, p] of world.players) {
    const rt = world.runtime.get(id);
    if (!rt?.useRequested || p.out || now < rt.downUntil || rt.action) continue;
    let best: WeaponDrop | null = null;
    let bestD = ITEM_PICKUP_RANGE;
    for (const [, d] of ars.drops) {
      const dist = Math.hypot(d.x - p.x, d.z - p.z);
      if (dist <= bestD) {
        best = d;
        bestD = dist;
      }
    }
    if (!best) continue;
    rt.useRequested = false;

    const loose = ars.loose.get(best.id);
    // as armas de fogo guardam as balas, mesmo 0 (vazia só serve para atirar)
    const uses = loose ? (ITEMS[best.kind].gun ? loose.uses : loose.uses || ITEMS[best.kind].durability) : ITEMS[best.kind].durability;
    // vai para um lugar vazio (ou junta-se às pedras); com os dois cheios, o activo cai ao chão
    const dropped = pickUp(p, best.kind, uses);
    if (dropped) {
      for (let i = 0; i < dropped.count; i++) dropLoose(ars, dropped.kind, p.x + i * 0.3, p.z, dropped.uses, now);
    }
    world.items?.push({ type: "pick_up", playerId: id, kind: best.kind, slot: p.weapon === best.kind ? "active" : "carried" });
    ars.drops.delete(best.id);
    if (loose) ars.loose.delete(best.id);
    else if (ars.spawns.some((s) => s.id === best.id)) ars.respawnAt.set(best.id, now + WEAPON_RESPAWN_MS);
    world.log?.(`${p.name} apanhou ${best.kind}${dropped ? ` (largou ${dropped.count}× ${dropped.kind})` : ""}`);
  }
}
