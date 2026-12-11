import { MAP_BOUNDS, SPAWN_POINTS, WATER_QUEUE_OBSTACLES } from "../constants";
import type { MapDef } from "./types";

/** O protótipo: fila da água, 40 × 30 m. Sem carros nem figurantes. */
export const FILA_MAP: MapDef = {
  id: "fila",
  name: "Fila da Água",
  bounds: MAP_BOUNDS,
  obstacles: WATER_QUEUE_OBSTACLES,
  spawnPoints: SPAWN_POINTS,
  mud: [],
  lanes: [],
  walkGraph: { nodes: [], edges: [] },
  zungueiraRoute: [],
  pedestrians: 0,
  streets: [],
  trees: [],
  poles: [],
};
