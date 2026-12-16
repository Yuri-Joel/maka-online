import type { WeaponKind } from "../weapons";
import type { Bounds, Obstacle } from "../constants";


export interface Rect {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface Point {
  x: number;
  z: number;
}

/** Faixa de rodagem recta: os carros entram por `from`, saem por `to` e desaparecem. */
export interface Lane {
  id: string;
  from: Point;
  to: Point;
  /** m/s */
  speed: number;
  /** segundos entre carros (mínimo e máximo) */
  gapS: [number, number];
}

export interface StreetVisual extends Rect {
  surface: "dirt" | "asphalt" | "dirt_road";
}

/** Grafo de ruas por onde andam os figurantes (nós nos cruzamentos). */
export interface WalkGraph {
  nodes: Point[];
  edges: Array<[number, number]>;
}

/** Aparência de um colisor (só para desenhar; o cliente lê-a do shared, nunca de outro ficheiro). */
export interface ColliderLook {
  height?: number;
  /** índice na paleta do mapa */
  color?: number;
  roof?: "zinc";
  /** lado da porta: n = -Z, s = +Z, e = +X, w = -X */
  front?: "n" | "s" | "e" | "w";
  /** letreiro pintado (CANTINA, IGREJA…) */
  sign?: string;
}

export interface LayoutCollider {
  id: string;
  kind: Obstacle["kind"];
  x: number;
  z: number;
  width: number;
  depth: number;
  look?: ColliderLook;
}

/** Terreno que abranda (água rasa, valas): factor da velocidade dentro do rectângulo. */
export interface SlowZone extends Rect {
  id: string;
  factor: number;
}

/** Zonas de nascimento: pontos de cada equipa e os de todos contra todos (cantos e meio). */
export interface SpawnZones {
  red: readonly Point[];
  blue: readonly Point[];
  ffa: readonly Point[];
}

export interface HideSpot extends Point {
  id: string;
  label: string;
}

/** Bola (só diversão): onde começa e a área onde volta a ser posta se ficar parada fora dela. */
export interface BallDef {
  start: Point;
  home: Rect;
}

export interface MapDef {
  id: MapId | typeof TEST_ARENA_ID;
  name: string;
  bounds: Bounds;
  obstacles: readonly Obstacle[];
  spawnPoints: readonly Point[];
  /** poças de lama: quem está dentro anda mais devagar */
  mud: readonly Rect[];
  lanes: readonly Lane[];
  walkGraph: WalkGraph;
  /** caminho da zungueira (entra no primeiro ponto, sai no último) */
  zungueiraRoute: readonly Point[];
  /** número de figurantes */
  pedestrians: number;
  /** só visual */
  streets: readonly StreetVisual[];
  plaza?: Rect;
  trees: readonly Point[];
  poles: readonly Point[];
  /** onde as armas aparecem no chão (e voltam a aparecer depois de apanhadas) */
  weaponSpawns?: readonly WeaponSpawn[];
  /** partidas com armas de fogo: onde aparecem (pistola em cima do candongueiro parado, AK no meio da praça) */
  firearmSpots?: { pistola: Point; ak: Point };
  /** terreno lento (água rasa, valas); `slowExceptions` = passagens a velocidade normal (pontes sobre as valas) */
  slowZones?: readonly SlowZone[];
  slowExceptions?: readonly Rect[];
  /** pontos de nascimento preferidos (se nenhum servir, a grelha do mapa) */
  spawnZones?: SpawnZones;
  /** onde os figurantes fogem para se esconder */
  hideSpots?: readonly HideSpot[];
  /** onde o carro da polícia pára (o mais perto do procurado); sem isto, a faixa mais perto */
  policeEntry?: readonly Point[];
  ball?: BallDef;
}

export interface WeaponSpawn {
  id: string;
  kind: WeaponKind;
  x: number;
  z: number;
}

/** Mapas que se jogam. (A fila da água saiu do jogo; ficou só como arena interna dos testes: TEST_ARENA_ID.) */
export const MAP_IDS = ["bairro", "ilha", "golf2", "viana", "talatona", "malueca", "cazenga"] as const;
export type MapId = (typeof MAP_IDS)[number];
/** Id da arena dos testes (FILA_MAP): não é um mapa jogável. */
export const TEST_ARENA_ID = "arena";
