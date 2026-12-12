import { describe, expect, it } from "vitest";
import {
  BAIRRO_ITEM_COUNTS,
  BAIRRO_MAP,
  ITEMS,
  ITEM_KINDS,
  BAIRRO_WEAPON_SPAWNS,
  THROW_MIN_RANGE_FACTOR,
  blockMoveFactor,
  moveFactorForAnim,
  segmentCircleT,
  segmentRectHit,
  shieldCovers,
  throwRange,
} from "../src";

describe("colisão varrida dos projécteis", () => {
  it("um projéctil rápido não atravessa um jogador entre dois ticks", () => {
    // 20 m/s, um tick de 50 ms = 1 m; o jogador (r 0,55) está a meio do caminho
    const t = segmentCircleT(0, 0, 0, 1, 0, 0.5, 0.55);
    expect(t).not.toBeNull();
    expect(t!).toBeCloseTo(0, 5); // começa já a tocar
    const t2 = segmentCircleT(0, -2, 0, 2, 0, 0.5, 0.3);
    expect(t2!).toBeCloseTo((2.5 - 0.3) / 4, 5);
  });

  it("passa ao lado de quem está fora da linha", () => {
    expect(segmentCircleT(0, 0, 0, 5, 1, 2.5, 0.5)).toBeNull();
    // e não conta o que está atrás
    expect(segmentCircleT(0, 0, 0, 5, 0, -2, 0.5)).toBeNull();
  });

  it("acerta numa parede fina mesmo com um passo maior do que ela", () => {
    const wall = { x: 0, z: 3, width: 4, depth: 0.2 };
    const hit = segmentRectHit(0, 0, 0, 6, wall);
    expect(hit).not.toBeNull();
    expect(hit!.t).toBeCloseTo(2.9 / 6, 5);
    // normal da face de entrada: para trás (−Z), para o ressalto
    expect(hit!.nz).toBe(-1);
    expect(hit!.nx).toBe(0);
  });

  it("entra pela face lateral com a normal certa", () => {
    const box = { x: 5, z: 0, width: 2, depth: 2 };
    const hit = segmentRectHit(0, 0.5, 10, 0.5, box);
    expect(hit!.t).toBeCloseTo(4 / 10, 5);
    expect(hit!.nx).toBe(-1);
    expect(segmentRectHit(0, 3, 10, 3, box)).toBeNull();
  });
});

describe("escudo", () => {
  it("protege 120° à frente e nada atrás", () => {
    // a olhar para +Z (dir 0)
    expect(shieldCovers(0, 0, 0, 0, 5)).toBe(true);
    expect(shieldCovers(0, 0, 0, 4, 4)).toBe(true); // 45°
    expect(shieldCovers(0, 0, 0, 5, 2.5)).toBe(false); // ~63°
    expect(shieldCovers(0, 0, 0, 0, -5)).toBe(false);
  });

  it("o bidão é rápido e a tábua lenta com o escudo levantado", () => {
    expect(blockMoveFactor("bidao")).toBe(0.9);
    expect(blockMoveFactor("tabua")).toBe(0.7);
    expect(moveFactorForAnim("block", "tabua")).toBe(0.7);
    expect(blockMoveFactor("")).toBeLessThan(0.7);
    expect(ITEMS.bidao.durability).toBe(3);
    expect(ITEMS.tabua.durability).toBe(7);
  });
});

describe("inventário", () => {
  it("carregar Q aumenta o alcance até ao da tabela", () => {
    expect(throwRange("pedra", 1)).toBe(12);
    expect(throwRange("pedra", 0)).toBeCloseTo(12 * THROW_MIN_RANGE_FACTOR, 5);
    expect(throwRange("tabua", 5)).toBe(6);
  });

  it("os objectos do bairro (sem armas de fogo, remo nem bloco) aparecem todos, fora das paredes", () => {
    const kinds = new Set(BAIRRO_WEAPON_SPAWNS.map((s) => s.kind));
    for (const k of ITEM_KINDS) if (BAIRRO_ITEM_COUNTS[k] > 0) expect(kinds.has(k)).toBe(true);
    expect(kinds.has("remo") || kinds.has("bloco")).toBe(false);
    for (const s of BAIRRO_WEAPON_SPAWNS) {
      const inside = BAIRRO_MAP.obstacles.some(
        (o) => Math.abs(s.x - o.x) < o.width / 2 + 0.4 && Math.abs(s.z - o.z) < o.depth / 2 + 0.4,
      );
      expect(inside, s.id).toBe(false);
    }
  });
});
