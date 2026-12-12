import { describe, expect, it } from "vitest";
import {
  ITEMS,
  blockMode,
  dropActive,
  dropAll,
  emptyInventory,
  meleeKind,
  pickUp,
  swapSlots,
  takeForThrow,
  wearActive,
  type Inventory,
} from "../src";

const inv = (o: Partial<Inventory> = {}): Inventory => ({ ...emptyInventory(), ...o });

describe("inventário de 2 lugares", () => {
  it("qualquer objecto em qualquer lugar: primeiro a mão, depois o guardado", () => {
    const i = inv();
    expect(pickUp(i, "catana", 6)).toBeNull();
    expect(pickUp(i, "bidao", 3)).toBeNull();
    expect(i).toMatchObject({ weapon: "catana", weaponCount: 1, pocket: "bidao", pocketUses: 3 });
    // com a mão vazia e algo guardado, vai para a mão
    const j = inv({ pocket: "faca", pocketUses: 8, pocketCount: 1 });
    pickUp(j, "pedra", 0);
    expect(j).toMatchObject({ weapon: "pedra", pocket: "faca" });
  });

  it("com os dois cheios, substitui o activo, que cai ao chão (com as utilizações que tinha)", () => {
    const i = inv({ weapon: "pau", weaponUses: 2, weaponCount: 1, pocket: "faca", pocketUses: 8, pocketCount: 1 });
    expect(pickUp(i, "tabua", 7)).toEqual({ kind: "pau", uses: 2, count: 1 });
    expect(i).toMatchObject({ weapon: "tabua", weaponUses: 7, pocket: "faca" });
  });

  it("as pedras empilham-se até 3 por lugar (3 pedras + 1 faca, ou 6 pedras)", () => {
    const i = inv();
    for (let k = 0; k < 3; k++) pickUp(i, "pedra", 0);
    pickUp(i, "faca", 8);
    expect(i).toMatchObject({ weapon: "pedra", weaponCount: 3, pocket: "faca" });
    const j = inv();
    for (let k = 0; k < 6; k++) expect(pickUp(j, "pedra", 0)).toBeNull();
    expect(j).toMatchObject({ weaponCount: 3, pocket: "pedra", pocketCount: 3 });
    // a sétima já não cabe: troca a pilha activa (as 3 caem)
    expect(pickUp(j, "pedra", 0)).toEqual({ kind: "pedra", uses: 0, count: 3 });
    // outras coisas não se empilham
    const k = inv();
    pickUp(k, "garrafa", 0);
    pickUp(k, "garrafa", 0);
    expect(k).toMatchObject({ weapon: "garrafa", weaponCount: 1, pocket: "garrafa", pocketCount: 1 });
  });

  it("trocar de lugar troca tudo (objecto, utilizações e quantidade)", () => {
    const i = inv({ weapon: "pedra", weaponCount: 2, pocket: "catana", pocketUses: 4, pocketCount: 1 });
    swapSlots(i);
    expect(i).toMatchObject({ weapon: "catana", weaponUses: 4, weaponCount: 1, pocket: "pedra", pocketCount: 2 });
  });

  it("atirar tira um do activo; vazio, o outro passa a activo sozinho", () => {
    const i = inv({ weapon: "pedra", weaponCount: 2, pocket: "faca", pocketUses: 8, pocketCount: 1 });
    expect(takeForThrow(i)).toEqual({ kind: "pedra", uses: 0 });
    expect(i).toMatchObject({ weapon: "pedra", weaponCount: 1 });
    takeForThrow(i);
    expect(i).toMatchObject({ weapon: "faca", weaponUses: 8, pocket: "" });
    expect(takeForThrow(inv())).toBeNull();
  });

  it("bate com o activo (se servir); pedra na mão = punhos", () => {
    expect(meleeKind({ weapon: "catana" })).toBe("catana");
    expect(meleeKind({ weapon: "pedra" })).toBeNull();
    expect(meleeKind({ weapon: "" })).toBeNull();
  });

  it("gastar: parte-se ao chegar a 0; a pedra não se gasta", () => {
    const i = inv({ weapon: "pau", weaponUses: 2, weaponCount: 1 });
    expect(wearActive(i, 1)).toBe(false);
    expect(wearActive(i, 1)).toBe(true);
    expect(i.weapon).toBe("");
    const j = inv({ weapon: "pedra", weaponCount: 1 });
    expect(wearActive(j, 5)).toBe(false);
  });

  it("defender: escudo activo; guardado → troca primeiro; sem escudo, os braços", () => {
    expect(blockMode(inv({ weapon: "tabua" }))).toBe("shield");
    expect(blockMode(inv({ weapon: "catana", pocket: "bidao" }))).toBe("swap");
    expect(blockMode(inv({ weapon: "catana" }))).toBe("arms");
    expect(ITEMS.bidao.shield).not.toBeNull();
  });

  it("KO: cai tudo (as pilhas inteiras) e fica vazio; G larga só o activo", () => {
    const i = inv({ weapon: "pedra", weaponCount: 3, pocket: "catana", pocketUses: 5, pocketCount: 1 });
    expect(dropAll(i)).toEqual([
      { kind: "pedra", uses: 0, count: 3 },
      { kind: "catana", uses: 5, count: 1 },
    ]);
    expect(i).toEqual(emptyInventory());
    const j = inv({ weapon: "faca", weaponUses: 3, weaponCount: 1, pocket: "pedra", pocketCount: 1 });
    expect(dropActive(j)).toEqual({ kind: "faca", uses: 3, count: 1 });
    expect(j).toMatchObject({ weapon: "", pocket: "pedra" });
  });
});
