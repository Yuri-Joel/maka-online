import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, assertMapsValid } from "@maka/shared";
import { env } from "./config";
import { StreetRoom } from "./rooms/StreetRoom";

const { PORT } = env(); // falha já se faltar o JWT_SECRET
assertMapsValid(); // falha já se algum mapa tiver um problema (schema zod e regras do desenho)

const gameServer = new Server({ transport: new WebSocketTransport() });

// Jogadores com o mesmo roomCode vão para a mesma sala; sem código, vão para a sala pública.
// roomCode: salas privadas; mode + public + band: entrada rápida (todos contra todos, nível parecido primeiro)
gameServer.define(ROOM_NAME, StreetRoom).filterBy(["roomCode", "mode", "public", "band"]);

await gameServer.listen(PORT);
console.log(`[game-server] a ouvir em http://localhost:${PORT}`);
