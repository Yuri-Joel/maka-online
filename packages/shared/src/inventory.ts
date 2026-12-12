/**
 * Inventário de 2 lugares: qualquer objecto cabe em qualquer lugar.
 * - `weapon` = lugar ACTIVO (na mão: é com ele que se bate, se atira e se defende).
 * - `pocket` = lugar GUARDADO (às costas ou à cintura).
 * Trocar de lugar (R) troca os dois e demora SWAP_MS (sem atacar nem atirar). As pedras empilham-se (até 3 por lugar).
 * Regras puras, usadas pelo servidor, pelos bots, pelos figurantes e pelos testes; mexem no objecto que recebem.
 */
import { z } from "zod";
import { ITEMS, ITEM_KINDS, type ItemKind } from "./combat";

export const INVENTORY_SLOTS = 2;
/** Trocar o lugar activo demora isto (não se pode atacar, atirar nem defender). */
export const SWAP_MS = 250;
/** Quantos objectos iguais cabem num lugar (só a pedra se empilha). */
export const MAX_STACK: Partial<Record<ItemKind, number>> = { pedra: 3 };

export function maxStack(kind: ItemKind): number {
  return MAX_STACK[kind] ?? 1;
}

/** Os campos do inventário (o Player do servidor tem-nos; os testes usam objectos simples). */
export interface Inventory {
  weapon: ItemKind | "";
  weaponUses: number;
  weaponCount: number;
  pocket: ItemKind | "";
  pocketUses: number;
  pocketCount: number;
}

/** O que cai ao chão: `count` objectos iguais, cada um com `uses` utilizações. */
export interface ItemStack {
  kind: ItemKind;
  uses: number;
  count: number;
}

export function emptyInventory(): Inventory {
  return { weapon: "", weaponUses: 0, weaponCount: 0, pocket: "", pocketUses: 0, pocketCount: 0 };
}

/** Utilizações de um objecto novo (do chão sem uso anterior). */
export function freshUses(kind: ItemKind): number {
  return ITEMS[kind].durability;
}

/** Troca o lugar activo com o guardado. */
export function swapSlots(inv: Inventory): void {
  const { weapon, weaponUses, weaponCount } = inv;
  inv.weapon = inv.pocket;
  inv.weaponUses = inv.pocketUses;
  inv.weaponCount = inv.pocketCount;
  inv.pocket = weapon;
  inv.pocketUses = weaponUses;
  inv.pocketCount = weaponCount;
}

/**
 * Apanhar (E):
 * 1. pedra: junta-se à pilha de pedras (primeiro a activa) se houver lugar;
 * 2. senão vai para um lugar vazio (o activo, se estiver vazio; senão o guardado);
 * 3. com os dois cheios, substitui o ACTIVO, que cai ao chão (a pilha toda).
 * Devolve o que caiu (ou null).
 */
export function pickUp(inv: Inventory, kind: ItemKind, uses: number): ItemStack | null {
  const cap = maxStack(kind);
  if (cap > 1) {
    if (inv.weapon === kind && inv.weaponCount < cap) {
      inv.weaponCount++;
      return null;
    }
    if (inv.pocket === kind && inv.pocketCount < cap) {
      inv.pocketCount++;
      return null;
    }
  }
  if (!inv.weapon) {
    inv.weapon = kind;
    inv.weaponUses = uses;
    inv.weaponCount = 1;
    return null;
  }
  if (!inv.pocket) {
    inv.pocket = kind;
    inv.pocketUses = uses;
    inv.pocketCount = 1;
    return null;
  }
  const dropped: ItemStack = { kind: inv.weapon, uses: inv.weaponUses, count: Math.max(1, inv.weaponCount) };
  inv.weapon = kind;
  inv.weaponUses = uses;
  inv.weaponCount = 1;
  return dropped;
}

/**
 * Atirar (Q): sai UM objecto do lugar activo. Se o lugar ficar vazio, o outro passa a activo sozinho.
 * Devolve o objecto atirado (ou null com a mão vazia).
 */
export function takeForThrow(inv: Inventory): { kind: ItemKind; uses: number } | null {
  if (!inv.weapon) return null;
  const out = { kind: inv.weapon, uses: inv.weaponUses };
  inv.weaponCount = Math.max(0, inv.weaponCount - 1);
  if (inv.weaponCount === 0) {
    inv.weapon = "";
    inv.weaponUses = 0;
    if (inv.pocket) swapSlots(inv);
  }
  return out;
}

/**
 * Gasta `n` utilizações do objecto activo (golpe que acerta, ou escudo que aguenta um golpe).
 * Devolve true se se partiu (o lugar fica vazio). Objectos com durabilidade 0 na tabela (pedra, garrafa) não se gastam.
 */
export function wearActive(inv: Inventory, n: number): boolean {
  const kind = inv.weapon;
  if (!kind || ITEMS[kind].durability === 0) return false;
  inv.weaponUses = Math.max(0, inv.weaponUses - n);
  if (inv.weaponUses > 0) return false;
  inv.weaponCount = Math.max(0, inv.weaponCount - 1);
  if (inv.weaponCount === 0) {
    inv.weapon = "";
    inv.weaponUses = 0;
  } else {
    inv.weaponUses = freshUses(kind);
  }
  return true;
}

/** Larga tudo (KO ou preso): devolve as pilhas, a activa primeiro, e esvazia o inventário. */
export function dropAll(inv: Inventory): ItemStack[] {
  const out: ItemStack[] = [];
  if (inv.weapon) out.push({ kind: inv.weapon, uses: inv.weaponUses, count: Math.max(1, inv.weaponCount) });
  if (inv.pocket) out.push({ kind: inv.pocket, uses: inv.pocketUses, count: Math.max(1, inv.pocketCount) });
  Object.assign(inv, emptyInventory());
  return out;
}

/** Larga só o activo (tecla G); devolve a pilha. */
export function dropActive(inv: Inventory): ItemStack | null {
  if (!inv.weapon) return null;
  const out: ItemStack = { kind: inv.weapon, uses: inv.weaponUses, count: Math.max(1, inv.weaponCount) };
  inv.weapon = "";
  inv.weaponUses = 0;
  inv.weaponCount = 0;
  return out;
}

/**
 * Defender (Espaço): "shield" com o escudo activo; "swap" se o escudo está guardado (troca primeiro, SWAP_MS);
 * "arms" sem escudo nenhum (guarda com os braços).
 */
export function blockMode(inv: Inventory): "shield" | "swap" | "arms" {
  if (inv.weapon && ITEMS[inv.weapon].shield) return "shield";
  if (inv.pocket && ITEMS[inv.pocket].shield) return "swap";
  return "arms";
}

/** Com o que se bate (J): o objecto activo, se servir para bater; senão os punhos (null). */
export function meleeKind(inv: Pick<Inventory, "weapon">): ItemKind | null {
  return inv.weapon && ITEMS[inv.weapon].melee ? inv.weapon : null;
}

/**
 * Avisos de inventário para os clientes (MSG.item): apanhou, trocou de lugar ou largou.
 * `slot`: "active" (na mão) ou "carried" (guardado).
 */
export const ItemEventSchema = z.object({
  type: z.enum(["pick_up", "swap_slot", "drop_item"]),
  playerId: z.string(),
  kind: z.enum(ITEM_KINDS).optional(),
  count: z.int().min(1).max(3).optional(),
  slot: z.enum(["active", "carried"]).optional(),
});
export type ItemEvent = z.infer<typeof ItemEventSchema>;
