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

export interface MapDef {
  id: MapId;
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
}

export interface WeaponSpawn {
  id: string;
  kind: WeaponKind;
  x: number;
  z: number;
}

export const MAP_IDS = ["bairro", "fila"] as const;
export type MapId = (typeof MAP_IDS)[number];
