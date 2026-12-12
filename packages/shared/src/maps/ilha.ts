/**
 * Ilha de Luanda: faixa entre a praia (sul, +Z) e a baía. Barracas de praia, chatas, a estrada de asfalto com
 * carros no meio e duas filas de casas do musseque com becos. Água rasa a 60%; o mar fundo é o limite do mapa.
 * Desenho do Antigravity (apps/web/maps/ilha/layout.proposal.json), passado para aqui e corrigido na revisão:
 * pontos dos figurantes, da zungueira e da polícia tirados de dentro dos muros e balcões; um ponto de nascimento
 * azul afastado do balcão da barraca.
 */
import type { LayoutCollider, MapDef, Point, Rect, SlowZone, SpawnZones, HideSpot, Lane, StreetVisual, WeaponSpawn, WalkGraph } from "./types";

export interface RoofFadeZone extends Rect {
  id: string;
  roofY: number;
}

export interface IlhaLayout {
  id: "ilha";
  name: string;
  bounds: MapDef["bounds"];
  /** água rasa (60%) — vai até ao limite do mapa (o mar fundo) */
  shallowWater: SlowZone;
  streets: StreetVisual[];
  lanes: Lane[];
  colliders: LayoutCollider[];
  /** barracas de praia: o telhado some quando o jogador entra por baixo */
  roofFadeZones: RoofFadeZone[];
  spawns: SpawnZones;
  pickups: WeaponSpawn[];
  hideSpots: HideSpot[];
  walkGraph: WalkGraph;
  zungueiraRoute: Point[];
  policeEntry: Point[];
}

const house = (id: string, x: number, z: number, width: number, depth: number, height: number, color: number): LayoutCollider => ({
  id,
  kind: "house",
  x,
  z,
  width,
  depth,
  look: { height, color, roof: "zinc", front: "s" },
});

export const ILHA_LAYOUT: IlhaLayout = {
  id: "ilha",
  name: "Ilha de Luanda",
  bounds: { minX: -36, maxX: 36, minZ: -18, maxZ: 14.5 },
  shallowWater: { id: "agua-rasa", x: 0, z: 13, width: 72, depth: 3, factor: 0.6 },
  streets: [
    { x: 0, z: 0, width: 72, depth: 5.5, surface: "asphalt" },
    { x: 0, z: -10.5, width: 72, depth: 2.4, surface: "dirt" },
  ],
  lanes: [
    { id: "ilha-westbound", from: { x: 39, z: -1.3 }, to: { x: -39, z: -1.3 }, speed: 9.5, gapS: [2.8, 5.5] },
    { id: "ilha-eastbound", from: { x: -39, z: 1.3 }, to: { x: 39, z: 1.3 }, speed: 9.5, gapS: [2.8, 5.5] },
  ],
  colliders: [
    house("house-n1", -29, -14.8, 6.0, 4.2, 3.0, 0),
    house("house-n2", -21.2, -14.8, 5.8, 4.2, 3.2, 2),
    house("house-n3", -12.5, -14.8, 6.2, 4.2, 2.9, 4),
    house("house-n4", -3.5, -14.8, 6.0, 4.2, 3.1, 1),
    house("house-n5", 5.2, -14.8, 5.6, 4.2, 2.8, 5),
    house("house-n6", 14.0, -14.8, 6.0, 4.2, 3.2, 3),
    house("house-n7", 23.0, -14.8, 6.2, 4.2, 3.0, 6),
    house("house-n8", 31.2, -14.8, 5.2, 4.2, 2.9, 0),

    house("house-m1", -27.5, -6.2, 5.6, 3.8, 2.9, 3),
    house("house-m2", -19.8, -6.2, 5.6, 3.8, 3.1, 1),
    { id: "kiosk-m1", kind: "kiosk", x: -11.5, z: -5.8, width: 3.0, depth: 2.2, look: { height: 2.4, color: 4, roof: "zinc", front: "s" } },
    house("house-m3", -3.0, -6.2, 5.8, 3.8, 3.0, 5),
    house("house-m4", 6.2, -6.2, 5.6, 3.8, 2.8, 2),
    { id: "kiosk-m2", kind: "kiosk", x: 14.2, z: -5.8, width: 3.0, depth: 2.2, look: { height: 2.4, color: 0, roof: "zinc", front: "s" } },
    house("house-m5", 22.8, -6.2, 6.0, 3.8, 3.1, 4),
    house("house-m6", 30.8, -6.2, 5.2, 3.8, 2.9, 1),

    { id: "yard-wall-1", kind: "wall", x: -15.4, z: -10.5, width: 2.6, depth: 0.4, look: { height: 1.3, color: 1 } },
    { id: "yard-wall-2", kind: "wall", x: 1.0, z: -10.5, width: 2.6, depth: 0.4, look: { height: 1.3, color: 3 } },
    { id: "yard-wall-3", kind: "wall", x: 18.6, z: -10.5, width: 2.6, depth: 0.4, look: { height: 1.3, color: 5 } },

    { id: "bar-counter-w", kind: "barraca", x: -14.0, z: 5.0, width: 4.2, depth: 1.4, look: { height: 1.2, color: 0 } },
    { id: "bar-counter-e", kind: "barraca", x: 12.0, z: 5.0, width: 4.2, depth: 1.4, look: { height: 1.2, color: 4 } },

    { id: "boat-chata-1", kind: "boat", x: -24.0, z: 9.8, width: 4.6, depth: 1.8 },
    { id: "boat-chata-2", kind: "boat", x: 0.5, z: 10.0, width: 4.6, depth: 1.8 },
    { id: "boat-chata-3", kind: "boat", x: 24.5, z: 9.8, width: 4.6, depth: 1.8 },

    { id: "palm-1", kind: "tree", x: -31.0, z: 6.5, width: 0.9, depth: 0.9 },
    { id: "palm-2", kind: "tree", x: -19.5, z: 6.8, width: 0.9, depth: 0.9 },
    { id: "palm-3", kind: "tree", x: -6.0, z: 6.5, width: 0.9, depth: 0.9 },
    { id: "palm-4", kind: "tree", x: 5.5, z: 6.8, width: 0.9, depth: 0.9 },
    { id: "palm-5", kind: "tree", x: 19.0, z: 6.5, width: 0.9, depth: 0.9 },
    { id: "palm-6", kind: "tree", x: 31.0, z: 6.8, width: 0.9, depth: 0.9 },
  ],
  roofFadeZones: [
    { id: "beach-bar-w", x: -14.0, z: 6.2, width: 7.4, depth: 4.8, roofY: 2.9 },
    { id: "beach-bar-e", x: 12.0, z: 6.2, width: 7.4, depth: 4.8, roofY: 2.9 },
  ],
  spawns: {
    red: [
      { x: -29.0, z: 4.2 },
      { x: -25.0, z: -3.5 },
      { x: -18.0, z: 4.2 },
      { x: -15.5, z: -3.5 },
      { x: -10.0, z: 4.2 },
      { x: -7.5, z: -3.5 },
    ],
    blue: [
      { x: 29.0, z: 4.2 },
      { x: 25.0, z: -3.5 },
      { x: 18.0, z: 4.2 },
      { x: 15.5, z: -3.5 },
      // revisão: (10, 4.2) ficava colado ao balcão da barraca leste
      { x: 9.0, z: 4.2 },
      { x: 7.5, z: -3.5 },
    ],
    ffa: [
      { x: -32.0, z: -10.5 },
      { x: 32.0, z: -10.5 },
      { x: -32.0, z: 8.5 },
      { x: 32.0, z: 8.5 },
      { x: -1.0, z: 4.5 },
      { x: 1.0, z: -3.5 },
    ],
  },
  pickups: [
    { id: "ilha-remo-1", kind: "remo", x: -24.0, z: 8.2 },
    { id: "ilha-remo-2", kind: "remo", x: 0.5, z: 8.3 },
    { id: "ilha-remo-3", kind: "remo", x: 24.5, z: 8.2 },
    { id: "ilha-garrafa-1", kind: "garrafa", x: -14.0, z: 7.2 },
    { id: "ilha-garrafa-2", kind: "garrafa", x: 12.0, z: 7.2 },
    { id: "ilha-pedra-1", kind: "pedra", x: -8.0, z: 10.8 },
    { id: "ilha-pedra-2", kind: "pedra", x: 16.5, z: 10.8 },
    { id: "ilha-pau-1", kind: "pau", x: -23.6, z: -10.5 },
    { id: "ilha-tabua-1", kind: "tabua", x: 9.8, z: -10.5 },
    { id: "ilha-bidao-1", kind: "bidao", x: -11.5, z: -4.0 },
    { id: "ilha-bidao-2", kind: "bidao", x: 14.2, z: -4.0 },
  ],
  hideSpots: [
    { id: "hide-beco-1", x: -23.6, z: -6.2, label: "Beco Oeste" },
    { id: "hide-beco-2", x: 1.6, z: -6.2, label: "Beco Centro" },
    { id: "hide-beco-3", x: 18.4, z: -6.2, label: "Beco Leste" },
    { id: "hide-bar-w", x: -14.0, z: 6.8, label: "Barraca Mar Azul" },
    { id: "hide-bar-e", x: 12.0, z: 6.8, label: "Barraca Ilha Sol" },
    { id: "hide-boat-1", x: -24.0, z: 11.2, label: "Atrás da Chata 1" },
    { id: "hide-boat-2", x: 0.5, z: 11.4, label: "Atrás da Chata 2" },
  ],
  // revisão: a rua de terra passa a z -9 (em z -10.5 estão os muros dos quintais), as ruas de cima-abaixo
  // no meio dos becos (x -15, 1.65, 17.75) e a da praia a z 3.6 (em 4.2 batia nos balcões das barracas)
  walkGraph: {
    nodes: [
      { x: -32, z: -9 },
      { x: -15, z: -9 },
      { x: 1.65, z: -9 },
      { x: 17.75, z: -9 },
      { x: 32, z: -9 },
      { x: -15, z: -3.5 },
      { x: 1.65, z: -3.5 },
      { x: 17.75, z: -3.5 },
      { x: -15, z: 3.6 },
      { x: 1.65, z: 3.6 },
      { x: 17.75, z: 3.6 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [1, 5],
      [2, 6],
      [3, 7],
      [5, 6],
      [6, 7],
      [5, 8],
      [6, 9],
      [7, 10],
      [8, 9],
      [9, 10],
    ],
  },
  zungueiraRoute: [
    { x: -34, z: 3.6 },
    { x: -14, z: 3.6 },
    { x: 0, z: 3.6 },
    { x: 14, z: 3.6 },
    { x: 34, z: 3.6 },
  ],
  policeEntry: [
    { x: -30, z: -1.3 },
    { x: -30, z: 1.3 },
    { x: 30, z: -1.3 },
    { x: 30, z: 1.3 },
    // revisão: era (0, -10.5), em cima do muro do quintal
    { x: 1.65, z: -9 },
  ],
};

const L = ILHA_LAYOUT;

export const ILHA_MAP: MapDef = {
  id: "ilha",
  name: L.name,
  bounds: L.bounds,
  obstacles: L.colliders.map(({ id, kind, x, z, width, depth }) => ({ id, kind, x, z, width, depth })),
  spawnPoints: [...L.spawns.red, ...L.spawns.blue],
  spawnZones: L.spawns,
  mud: [],
  slowZones: [L.shallowWater],
  lanes: L.lanes,
  walkGraph: L.walkGraph,
  zungueiraRoute: L.zungueiraRoute,
  pedestrians: 12,
  streets: L.streets,
  trees: [],
  poles: [],
  weaponSpawns: L.pickups,
  hideSpots: L.hideSpots,
  policeEntry: L.policeEntry,
  firearmSpots: { pistola: { x: -1, z: 7.6 }, ak: { x: -6, z: -9 } },
};
