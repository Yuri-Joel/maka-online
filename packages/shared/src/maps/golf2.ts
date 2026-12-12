/**
 * Golf 2: musseque denso à volta do Campo do Bairro (terra vermelha, balizas e uma bola que se chuta).
 * Cantina, cabeleireiro, igreja, lava-carros, becos, valas abertas (70%, menos nas passagens) e a estrada de
 * terra com carros a sul. Desenho do Antigravity (apps/web/maps/golf2/layout.proposal.json), passado para aqui e
 * corrigido na revisão: os muros dos becos fechavam o cruzamento dos becos (frestas de 0,7 m) e passaram a
 * muretes de abrigo no meio do beco (1,58 m de cada lado); o cabeleireiro invadia a rua de terra; as valas, que
 * só existiam no desenho, passaram a dados.
 */
import type { BallDef, HideSpot, Lane, LayoutCollider, MapDef, Point, Rect, SlowZone, SpawnZones, StreetVisual, WalkGraph, WeaponSpawn } from "./types";

export interface Pitch extends Rect {
  goalWidth: number;
}

export interface Golf2Layout {
  id: "golf2";
  name: string;
  bounds: MapDef["bounds"];
  pitch: Pitch;
  streets: StreetVisual[];
  lanes: Lane[];
  colliders: LayoutCollider[];
  /** valas abertas (70%) e as passagens de betão por cima (velocidade normal) */
  valas: SlowZone[];
  crossings: Rect[];
  /** postes da luz (só visual, como no bairro) */
  poles: Point[];
  spawns: SpawnZones;
  pickups: WeaponSpawn[];
  hideSpots: HideSpot[];
  walkGraph: WalkGraph;
  zungueiraRoute: Point[];
  policeEntry: Point[];
  ball: BallDef;
}

type Front = "n" | "s" | "e" | "w";
const building = (
  id: string,
  kind: "house" | "kiosk" | "barraca",
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  color: number,
  front: Front,
  sign?: string,
): LayoutCollider => ({ id, kind, x, z, width, depth, look: { height, color, roof: "zinc", front, ...(sign ? { sign } : {}) } });

const VALA_SPEED = 0.7;
const PITCH: Pitch = { x: 0, z: 0, width: 20, depth: 12, goalWidth: 3.6 };

export const GOLF2_LAYOUT: Golf2Layout = {
  id: "golf2",
  name: "Golf 2",
  bounds: { minX: -34, maxX: 34, minZ: -26, maxZ: 26 },
  pitch: PITCH,
  streets: [
    { x: 0, z: -10.5, width: 68, depth: 4.2, surface: "dirt" },
    { x: 0, z: 10.5, width: 68, depth: 4.2, surface: "dirt" },
    { x: -14.5, z: 0, width: 4.2, depth: 52, surface: "dirt" },
    { x: 14.5, z: 0, width: 4.2, depth: 52, surface: "dirt" },
    { x: 0, z: 21.5, width: 68, depth: 5.0, surface: "dirt_road" },
  ],
  lanes: [
    { id: "golf2-road-w", from: { x: 36, z: 20.3 }, to: { x: -36, z: 20.3 }, speed: 7.5, gapS: [4.0, 7.5] },
    { id: "golf2-road-e", from: { x: -36, z: 22.7 }, to: { x: 36, z: 22.7 }, speed: 7.5, gapS: [4.0, 7.5] },
  ],
  colliders: [
    building("cantina", "kiosk", -24.5, -16.5, 6.4, 4.2, 3.0, 2, "s", "CANTINA"),
    // revisão: x -18.5 → -18.8 (entrava 0,3 m na rua de terra de x -14.5)
    building("cabeleireiro", "kiosk", -18.8, -16.5, 4.4, 4.0, 2.7, 5, "s", "CABELEIREIRO"),
    building("house-nw-1", "house", -29.8, -16.5, 3.4, 4.2, 2.8, 7, "s"),
    building("house-n-1", "house", -8.5, -16.5, 5.8, 4.2, 3.1, 0, "s"),
    building("igreja", "house", 0.0, -17.0, 7.4, 5.0, 3.8, 1, "s", "IGREJA"),
    building("house-n-2", "house", 8.6, -16.5, 5.6, 4.2, 2.9, 7, "s"),
    building("house-ne-1", "house", 20.5, -16.5, 5.4, 4.2, 3.0, 3, "s"),
    building("house-ne-2", "house", 28.0, -16.5, 5.8, 4.2, 2.8, 7, "s"),

    building("house-w-1", "house", -28.0, -4.2, 5.8, 4.4, 3.0, 4, "e"),
    building("house-w-2", "house", -20.5, -4.2, 5.4, 4.4, 2.8, 7, "e"),
    building("house-w-3", "house", -28.0, 3.8, 5.8, 4.4, 3.1, 2, "e"),
    building("lava-carros", "barraca", -20.5, 3.8, 5.2, 4.0, 2.4, 0, "e", "LAVA-CARROS"),

    building("house-e-1", "house", 20.5, -4.2, 5.4, 4.4, 3.0, 7, "w"),
    building("house-e-2", "house", 28.0, -4.2, 5.8, 4.4, 2.9, 6, "w"),
    building("house-e-3", "house", 20.5, 3.8, 5.4, 4.4, 3.1, 1, "w"),
    building("house-e-4", "house", 28.0, 3.8, 5.8, 4.4, 2.8, 7, "w"),

    building("house-sw-1", "house", -25.0, 15.2, 6.2, 3.8, 2.9, 7, "n"),
    building("house-s-1", "house", -7.5, 15.2, 6.0, 3.8, 3.0, 3, "n"),
    building("house-s-2", "house", 7.5, 15.2, 6.0, 3.8, 2.8, 4, "n"),
    building("house-se-1", "house", 24.5, 15.2, 6.2, 3.8, 3.1, 7, "n"),

    { id: "low-wall-n", kind: "wall", x: 0, z: -7.2, width: 12.0, depth: 0.45, look: { height: 1.05, color: 7 } },
    { id: "low-wall-s", kind: "wall", x: 0, z: 7.2, width: 12.0, depth: 0.45, look: { height: 1.05, color: 7 } },
    // revisão: eram 0,45 × 3,6 no cruzamento dos becos (x ±24,2) e fechavam-nos; agora muretes ao comprido no beco
    { id: "beco-wall-w", kind: "wall", x: -28.0, z: -0.2, width: 2.4, depth: 0.45, look: { height: 1.4, color: 7 } },
    { id: "beco-wall-e", kind: "wall", x: 28.0, z: -0.2, width: 2.4, depth: 0.45, look: { height: 1.4, color: 7 } },
  ],
  valas: [
    { id: "vala-n", x: 0, z: -8.3, width: 64, depth: 0.6, factor: VALA_SPEED },
    { id: "vala-s", x: 0, z: 8.3, width: 64, depth: 0.6, factor: VALA_SPEED },
  ],
  crossings: [-14.5, 0, 14.5].flatMap((x) => [
    { x, z: -8.3, width: 2.2, depth: 0.8 },
    { x, z: 8.3, width: 2.2, depth: 0.8 },
  ]),
  poles: [
    { x: -14.5, z: -10.5 },
    { x: 0, z: -10.5 },
    { x: 14.5, z: -10.5 },
    { x: -14.5, z: 10.5 },
    { x: 0, z: 10.5 },
    { x: 14.5, z: 10.5 },
  ],
  spawns: {
    red: [
      { x: -14.5, z: -4.0 },
      { x: -14.5, z: 0.0 },
      { x: -14.5, z: 4.0 },
      { x: -9.0, z: -3.5 },
      { x: -9.0, z: 3.5 },
      { x: -12.0, z: -10.5 },
    ],
    blue: [
      { x: 14.5, z: -4.0 },
      { x: 14.5, z: 0.0 },
      { x: 14.5, z: 4.0 },
      { x: 9.0, z: -3.5 },
      { x: 9.0, z: 3.5 },
      { x: 12.0, z: -10.5 },
    ],
    ffa: [
      { x: -28.0, z: -10.5 },
      { x: 28.0, z: -10.5 },
      { x: -28.0, z: 10.5 },
      { x: 28.0, z: 10.5 },
      { x: 0.0, z: -10.5 },
      { x: 0.0, z: 10.5 },
    ],
  },
  pickups: [
    { id: "golf2-bloco-1", kind: "bloco", x: -24.2, z: -8.2 },
    { id: "golf2-bloco-2", kind: "bloco", x: 24.2, z: 8.2 },
    { id: "golf2-garrafa-1", kind: "garrafa", x: -24.5, z: -13.0 },
    { id: "golf2-garrafa-2", kind: "garrafa", x: 0.0, z: 10.5 },
    { id: "golf2-pau-1", kind: "pau", x: -6.5, z: 5.5 },
    { id: "golf2-pau-2", kind: "pau", x: 6.5, z: -5.5 },
    { id: "golf2-tabua-1", kind: "tabua", x: -14.5, z: 8.5 },
    { id: "golf2-pedra-1", kind: "pedra", x: 14.5, z: -8.5 },
    { id: "golf2-pedra-2", kind: "pedra", x: -4.5, z: -10.5 },
    { id: "golf2-bidao-1", kind: "bidao", x: -20.5, z: 0.0 },
    { id: "golf2-bidao-2", kind: "bidao", x: 20.5, z: 0.0 },
  ],
  hideSpots: [
    { id: "hide-beco-w1", x: -24.2, z: -4.2, label: "Beco Oeste" },
    { id: "hide-beco-w2", x: -24.2, z: 3.8, label: "Beco Lava-Carros" },
    { id: "hide-beco-e1", x: 24.2, z: -4.2, label: "Beco Leste" },
    { id: "hide-beco-e2", x: 24.2, z: 3.8, label: "Beco Sul-Leste" },
    { id: "hide-deadend-n", x: -13.2, z: -16.5, label: "Recanto da Igreja" },
    { id: "hide-wall-n", x: 0, z: -8.4, label: "Muro Norte do Campo" },
    { id: "hide-wall-s", x: 0, z: 8.4, label: "Muro Sul do Campo" },
  ],
  walkGraph: {
    nodes: [
      { x: -30, z: -10.5 },
      { x: -14.5, z: -10.5 },
      { x: 0, z: -10.5 },
      { x: 14.5, z: -10.5 },
      { x: 30, z: -10.5 },
      { x: -14.5, z: 10.5 },
      { x: 0, z: 10.5 },
      { x: 14.5, z: 10.5 },
      { x: -30, z: 10.5 },
      { x: 30, z: 10.5 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [1, 5],
      [3, 7],
      [8, 5],
      [5, 6],
      [6, 7],
      [7, 9],
    ],
  },
  zungueiraRoute: [
    { x: -32, z: -10.5 },
    { x: -14.5, z: -10.5 },
    { x: -14.5, z: 10.5 },
    { x: 14.5, z: 10.5 },
    { x: 32, z: 10.5 },
  ],
  policeEntry: [
    { x: -30, z: 20.3 },
    { x: -14.5, z: 20.3 },
    { x: 0, z: 22.7 },
    { x: 14.5, z: 20.3 },
    { x: 30, z: 20.3 },
  ],
  ball: { start: { x: 0, z: 0 }, home: PITCH },
};

const L = GOLF2_LAYOUT;

export const GOLF2_MAP: MapDef = {
  id: "golf2",
  name: L.name,
  bounds: L.bounds,
  obstacles: L.colliders.map(({ id, kind, x, z, width, depth }) => ({ id, kind, x, z, width, depth })),
  spawnPoints: [...L.spawns.red, ...L.spawns.blue],
  spawnZones: L.spawns,
  mud: [],
  slowZones: L.valas,
  slowExceptions: L.crossings,
  lanes: L.lanes,
  walkGraph: L.walkGraph,
  zungueiraRoute: L.zungueiraRoute,
  pedestrians: 14,
  streets: L.streets,
  trees: [],
  poles: L.poles,
  weaponSpawns: L.pickups,
  hideSpots: L.hideSpots,
  policeEntry: L.policeEntry,
  ball: L.ball,
  firearmSpots: { pistola: { x: -6, z: 0 }, ak: { x: 6, z: 0 } },
};
