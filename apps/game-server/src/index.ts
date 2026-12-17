import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, assertMapsValid } from "@maka/shared";
import { env } from "./config";
import { StreetRoom } from "./rooms/StreetRoom";
import { AdmissionQueue, DEFAULT_LIMITS, LoadMonitor, type LoadLimits } from "./admission";
import { redisMemoryRatio } from "./presence";

const { PORT, MAX_ROOMS, MAX_PLAYERS_TOTAL, MAX_RSS_MB, MIN_FREE_MEM_MB, MAX_CPU } = env(); // falha já se faltar o JWT_SECRET
assertMapsValid(); // falha já se algum mapa tiver um problema (schema zod e regras do desenho)

const gameServer = new Server({ transport: new WebSocketTransport() });

// Jogadores com o mesmo roomCode vão para a mesma sala; sem código, vão para a sala pública.
// roomCode: salas privadas; mode + public + band: entrada rápida (todos contra todos, nível parecido primeiro)
gameServer.define(ROOM_NAME, StreetRoom).filterBy(["roomCode", "mode", "public", "band"]);

// servidor cheio (processador, memória, Redis, lotação): quem chega fica na fila (admission.ts)
const limits: LoadLimits = {
  ...DEFAULT_LIMITS,
  maxRooms: MAX_ROOMS,
  maxPlayers: MAX_PLAYERS_TOTAL,
  maxRssMb: MAX_RSS_MB,
  minFreeMemMb: MIN_FREE_MEM_MB,
  maxElu: MAX_CPU,
  resumeElu: Math.max(0.2, MAX_CPU - 0.15),
};
const monitor = new LoadMonitor(limits, redisMemoryRatio);
monitor.start();
StreetRoom.limits = limits;
StreetRoom.admission = new AdmissionQueue(limits);
StreetRoom.load = monitor;

await gameServer.listen(PORT);
console.log(`[game-server] a ouvir em http://localhost:${PORT}`);
