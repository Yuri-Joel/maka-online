/**
 * Teste de carga: liga N bots (5 por omissão) que andam ao calhas e socam de vez em quando.
 *   pnpm bots            # 5 bots, 60 s
 *   pnpm bots 6 120          # 6 bots, 120 s
 *   pnpm bots 3 60 TESTE2    # 3 bots na sala privada TESTE2 (para os veres no browser)
 * Assina os JWT directamente com JWT_SECRET (não precisa da api nem da base de dados).
 */
import { Client } from "@colyseus/sdk";
import { ROOM_NAME, MSG, TICK_MS, type InputMessageIn } from "@maka/shared";
import { signPlayerToken } from "@maka/shared/server";

const url = process.env.GAME_SERVER_URL ?? "http://localhost:2567";
const secret = process.env.JWT_SECRET;
if (!secret) throw new Error("JWT_SECRET em falta (copia apps/game-server/.env.example para .env)");

const count = Number(process.argv[2] ?? 5);
const durationS = Number(process.argv[3] ?? 60);
const roomCode = process.argv[4]?.toUpperCase();

async function runBot(i: number) {
  const client = new Client(url);
  client.auth.token = await signPlayerToken({ sub: `bot-${i}`, nickname: `Bot${i}`, guest: true }, secret!, "1h");
  const room = await client.joinOrCreate(ROOM_NAME, roomCode ? { roomCode } : {});
  console.log(`[bot ${i}] entrou em ${room.roomId} como ${room.sessionId}`);

  let seq = 0;
  let dx = 0;
  let dz = 0;
  let sent = 0;
  const timer = setInterval(() => {
    if (Math.random() < 0.05) {
      dx = Math.random() * 2 - 1;
      dz = Math.random() * 2 - 1;
    }
    const r = Math.random();
    const input: InputMessageIn = {
      seq: ++seq,
      dx,
      dz,
      punch: r < 0.04,
      kick: r >= 0.04 && r < 0.05,
      grab: r >= 0.05 && r < 0.055,
      block: false,
    };
    room.send(MSG.input, input);
    sent++;
  }, TICK_MS);

  room.onLeave((code) => {
    clearInterval(timer);
    console.log(`[bot ${i}] saiu (code ${code})`);
  });

  return { room, timer, sent: () => sent };
}

const bots = await Promise.all(Array.from({ length: count }, (_, i) => runBot(i + 1)));
const stats = setInterval(() => {
  const r = bots[0]!.room;
  const players = (r.state as { players?: Map<string, { x: number; z: number; anim: string; hp: number; lives: number }> }).players;
  const me = players?.get(r.sessionId);
  console.log(
    `[stats] inputs enviados=${bots.reduce((s, b) => s + b.sent(), 0)} jogadores=${players?.size ?? "?"}` +
      (me ? ` bot1=(${me.x.toFixed(2)}, ${me.z.toFixed(2)}) ${me.anim} hp=${me.hp} vidas=${me.lives}` : ""),
  );
}, 5000);

setTimeout(async () => {
  clearInterval(stats);
  for (const b of bots) {
    clearInterval(b.timer);
    await b.room.leave();
  }
  console.log("fim");
  process.exit(0);
}, durationS * 1000);
