import { MAP_BOUNDS, SPAWN_POINTS, WATER_QUEUE_OBSTACLES } from "../constants";
import { TEST_ARENA_ID, type MapDef } from "./types";

/**
 * O antigo protótipo (fila da água, 40 × 30 m), já fora do jogo: só a arena dos testes e o mapa por omissão
 * das funções do motor. Sem carros nem figurantes.
 */
export const FILA_MAP: MapDef = {
  id: TEST_ARENA_ID,
  name: "Arena de testes",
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
