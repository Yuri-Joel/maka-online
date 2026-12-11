import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME } from "@maka/shared";
import { env } from "./config";
import { StreetRoom } from "./rooms/StreetRoom";

const { PORT } = env(); // falha já se faltar o JWT_SECRET

const gameServer = new Server({ transport: new WebSocketTransport() });

// Jogadores com o mesmo roomCode vão para a mesma sala; sem código, vão para a sala pública.
gameServer.define(ROOM_NAME, StreetRoom).filterBy(["roomCode"]);

await gameServer.listen(PORT);
console.log(`[game-server] a ouvir em http://localhost:${PORT}`);
