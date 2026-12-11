import { describe, expect, it } from "vitest";
import {
  BAIRRO_MAP,
  MAPS,
  PLAYER_RADIUS,
  collidesWithAny,
  stepMovement,
  terrainSpeedFactor,
  MUD_SPEED_FACTOR,
  PLAYER_SPEED,
  TICK_DT,
} from "../src";

const M = BAIRRO_MAP;
const inBounds = (x: number, z: number) =>
  x >= M.bounds.minX && x <= M.bounds.maxX && z >= M.bounds.minZ && z <= M.bounds.maxZ;

describe("mapa Bairro", () => {
  it("é determinístico (servidor e cliente geram o mesmo)", async () => {
    // reimporta o módulo: tem de dar o mesmo número de obstáculos e as mesmas posições
    const again = (await import("../src/maps/bairro?again" as string)).BAIRRO_MAP as typeof M;
    expect(again.obstacles.length).toBe(M.obstacles.length);
    expect(again.obstacles[10]).toEqual(M.obstacles[10]);
  });

  it("tem casas, becos, lama, carros, figurantes e zungueira", () => {
    const houses = M.obstacles.filter((o) => o.kind === "house");
    expect(houses.length).toBeGreaterThan(55);
    expect(M.mud.length).toBeGreaterThan(5);
    expect(M.lanes.length).toBe(4);
    expect(M.walkGraph.nodes.length).toBeGreaterThan(10);
    expect(M.zungueiraRoute.length).toBeGreaterThan(3);
    expect(MAPS.bairro).toBe(M);
  });

  it("ids únicos e obstáculos dentro do mapa", () => {
    expect(new Set(M.obstacles.map((o) => o.id)).size).toBe(M.obstacles.length);
    for (const o of M.obstacles) {
      expect(inBounds(o.x - o.width / 2, o.z - o.depth / 2)).toBe(true);
      expect(inBounds(o.x + o.width / 2, o.z + o.depth / 2)).toBe(true);
    }
  });

  it("pontos de nascimento livres e em número suficiente para 12", () => {
    expect(M.spawnPoints.length).toBeGreaterThanOrEqual(12);
    for (const s of M.spawnPoints) expect(collidesWithAny(s, PLAYER_RADIUS, M.obstacles)).toBe(false);
  });

  it("os nós e as arestas dos figurantes e o caminho da zungueira não atravessam casas", () => {
    const segs: Array<[{ x: number; z: number }, { x: number; z: number }]> = [
      ...M.walkGraph.edges.map(([a, b]) => [M.walkGraph.nodes[a]!, M.walkGraph.nodes[b]!] as [typeof M.walkGraph.nodes[0], typeof M.walkGraph.nodes[0]]),
      ...M.zungueiraRoute.slice(1).map((p, i) => [M.zungueiraRoute[i]!, p] as [typeof p, typeof p]),
    ];
    for (const [a, b] of segs) {
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25);
      for (let i = 0; i <= steps; i++) {
        const p = { x: a.x + ((b.x - a.x) * i) / steps, z: a.z + ((b.z - a.z) * i) / steps };
        if (!inBounds(p.x, p.z)) continue;
        const hit = M.obstacles.find((o) => o.kind === "house" && collidesWithAny(p, 0.3, [o]));
        expect(hit, `(${a.x},${a.z})→(${b.x},${b.z}) bate em ${hit?.id} em (${p.x.toFixed(1)},${p.z.toFixed(1)})`).toBeUndefined();
      }
    }
  });

  it("as faixas dos carros não têm casas", () => {
    for (const lane of M.lanes) {
      const steps = 200;
      for (let i = 0; i <= steps; i++) {
        const p = { x: lane.from.x + ((lane.to.x - lane.from.x) * i) / steps, z: lane.from.z + ((lane.to.z - lane.from.z) * i) / steps };
        if (!inBounds(p.x, p.z)) continue;
        expect(collidesWithAny(p, 1.1, M.obstacles), `${lane.id} em (${p.x.toFixed(1)},${p.z.toFixed(1)})`).toBe(false);
      }
    }
  });

  it("dá para andar de um ponto de nascimento a outro sem ficar preso (ruas ligadas)", () => {
    // caminho em L pelas ruas: (-28,-8) → (10,-8) pela rua S2
    let p = { x: -28, z: -8 };
    for (let i = 0; i < 400; i++) p = stepMovement(p, 1, 0, { dt: 0.05, obstacles: M.obstacles, bounds: M.bounds });
    expect(p.x).toBeGreaterThan(10);
  });

  it("lama abranda", () => {
    const m = M.mud[0]!;
    expect(terrainSpeedFactor(M, m.x, m.z)).toBe(MUD_SPEED_FACTOR);
    expect(terrainSpeedFactor(M, M.spawnPoints[0]!.x, M.spawnPoints[0]!.z)).toBe(1);
  });
});

describe("andar no bairro sem ficar preso", () => {
  const M = BAIRRO_MAP;
  const opts = { dt: TICK_DT, obstacles: M.obstacles, bounds: M.bounds };
  /** o corredor de p a p + dir × len (com a largura do corpo) está livre? */
  const inBounds = (q: { x: number; z: number }) =>
    q.x >= M.bounds.minX + PLAYER_RADIUS && q.x <= M.bounds.maxX - PLAYER_RADIUS &&
    q.z >= M.bounds.minZ + PLAYER_RADIUS && q.z <= M.bounds.maxZ - PLAYER_RADIUS;
  const corridorFree = (p: { x: number; z: number }, dx: number, dz: number, len: number) => {
    for (let s = 0; s <= len; s += 0.1) {
      const q = { x: p.x + dx * s, z: p.z + dz * s };
      if (!inBounds(q) || collidesWithAny(q, PLAYER_RADIUS + 0.02, M.obstacles)) return false;
    }
    return true;
  };
  /** anda n ticks em linha recta; devolve a posição (e falha se entrar numa parede) */
  const walk = (p: { x: number; z: number }, dx: number, dz: number, ticks: number) => {
    let q = p;
    for (let i = 0; i < ticks; i++) {
      q = stepMovement(q, dx, dz, opts);
      expect(collidesWithAny(q, PLAYER_RADIUS, M.obstacles)).toBe(false);
    }
    return q;
  };

  it("contorna todas as esquinas das casas, encostado à parede", () => {
    const houses = M.obstacles.filter((o) => o.kind === "house");
    let tested = 0;
    const r = PLAYER_RADIUS + 0.02;
    for (const h of houses) {
      const hw = h.width / 2;
      const hd = h.depth / 2;
      // para cada esquina e cada uma das duas faces: encostado à face, 1 m antes da esquina, anda para lá dela
      for (const [sx, sz] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ] as const) {
        for (const alongX of [true, false]) {
          const start = alongX
            ? { x: h.x + sx * (hw - 1), z: h.z + sz * (hd + r) }
            : { x: h.x + sx * (hw + r), z: h.z + sz * (hd - 1) };
          const [dx, dz] = alongX ? [sx, 0] : [0, sz];
          const legLen = 1 + r + 0.6;
          if (collidesWithAny(start, r, M.obstacles) || !corridorFree(start, dx, dz, legLen)) continue;
          // passa a esquina...
          const ticks = Math.ceil(legLen / (PLAYER_SPEED * TICK_DT)) + 1;
          const p = walk(start, dx, dz, ticks);
          const advanced = (p.x - start.x) * dx + (p.z - start.z) * dz;
          expect(advanced, `esquina de ${h.id} (${sx},${sz}) ${alongX ? "X" : "Z"}`).toBeGreaterThan(legLen - 0.05);
          // ...e dobra-a, pela face do lado
          const [tx, tz] = alongX ? [0, -sz] : [-sx, 0];
          if (!corridorFree(p, tx, tz, 1.5)) continue;
          const q = walk(p, tx, tz, Math.ceil(1.5 / (PLAYER_SPEED * TICK_DT)) + 1);
          const turned = (q.x - p.x) * tx + (q.z - p.z) * tz;
          expect(turned, `dobrar a esquina de ${h.id}`).toBeGreaterThan(1.45);
          tested++;
        }
      }
    }
    expect(tested).toBeGreaterThan(100);
  });

  it("atravessa a avenida e a estrada em 3 pontos, de passeio a passeio", () => {
    const roads = M.streets.filter((s) => s.surface !== "dirt");
    expect(roads.length).toBe(2);
    for (const road of roads) {
      const alongX = road.width > road.depth; // a avenida vai ao longo de X
      const half = (alongX ? road.depth : road.width) / 2;
      const c = alongX ? road.z : road.x;
      let crossed = 0;
      for (const t of [-0.3, 0, 0.3]) {
        // 3 pontos ao longo da estrada; procura o passeio livre mais perto desse ponto
        for (let k = 0; k < 40; k++) {
          // 0, +0,5, -0,5, +1, -1...
          const shift = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.5;
          const a = (alongX ? road.x + road.width * t : road.z + road.depth * t) + shift;
          const start = alongX ? { x: a, z: c - half - 0.6 } : { x: c - half - 0.6, z: a };
          if (collidesWithAny(start, PLAYER_RADIUS + 0.02, M.obstacles)) continue;
          const [dx, dz] = alongX ? [0, 1] : [1, 0];
          const len = 2 * half + 1.2;
          if (!corridorFree(start, dx, dz, len)) continue;
          const p = walk(start, dx, dz, Math.ceil(len / (PLAYER_SPEED * TICK_DT)) + 1);
          expect((p.x - start.x) * dx + (p.z - start.z) * dz).toBeGreaterThan(len - 0.05);
          crossed++;
          break;
        }
      }
      expect(crossed, `travessias de ${alongX ? "avenida" : "estrada"}`).toBe(3);
    }
  });
});
