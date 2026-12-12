/**
 * Teste de carga: liga N bots (5 por omissão) que andam ao calhas e socam de vez em quando.
 *   pnpm bots            # 5 bots, 60 s
 *   pnpm bots 6 120          # 6 bots, 120 s
 *   pnpm bots 3 60 TESTE2    # 3 bots na sala privada TESTE2 (para os veres no browser)
 *   pnpm bots 6 300 TESTE3 atirar   # modo "atirar": apanham objectos, carregam o Q e atiram aos inimigos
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
const throwMode = process.argv[5] === "atirar";

type BotPlayer = { x: number; z: number; anim: string; hp: number; lives: number; team: string; out: boolean; weapon: string; pocket: string; dir: number };
type Drop = { kind: string; x: number; z: number };
/** contas do teste (modo atirar) */
const totals = { spawn: 0, hit: 0, blocked: 0, bounce: 0, land: 0, hits: 0, errors: 0 };

function eachOf<T>(m: unknown, cb: (v: T, k: string) => void) {
  (m as { forEach?: (f: (v: T, k: string) => void) => void } | undefined)?.forEach?.(cb);
}

async function runBot(i: number) {
  const client = new Client(url);
  client.auth.token = await signPlayerToken({ sub: `bot-${i}`, nickname: `Bot${i}`, guest: true }, secret!, "1h");
  const room = await client.joinOrCreate(ROOM_NAME, roomCode ? { roomCode } : {});
  console.log(`[bot ${i}] entrou em ${room.roomId} como ${room.sessionId}`);

  let seq = 0;
  let dx = 0;
  let dz = 0;
  let sent = 0;
  /** modo atirar: ticks que ainda falta segurar o Q */
  let charging = -1;
  let chargeTicks = 0;
  if (throwMode && i === 1) {
    room.onMessage(MSG.projectile, (m: { type: keyof typeof totals }) => {
      totals[m.type]++;
    });
    room.onMessage(MSG.hit, () => {
      totals.hits++;
    });
  }
  room.onError(() => totals.errors++);

  const throwTick = () => {
    const st = room.state as { players?: unknown; weapons?: unknown };
    let me: BotPlayer | undefined;
    const enemies: BotPlayer[] = [];
    eachOf<BotPlayer>(st.players, (p, k) => {
      if (k === room.sessionId) me = p;
    });
    if (!me || me.out) return null;
    const self = me;
    eachOf<BotPlayer>(st.players, (p, k) => {
      if (k !== room.sessionId && !p.out && p.team !== self.team) enemies.push(p);
    });
    const input: InputMessageIn = { seq: ++seq, dx: 0, dz: 0, punch: false };
    const toward = (x: number, z: number) => {
      const l = Math.hypot(x - self.x, z - self.z) || 1;
      input.dx = (x - self.x) / l;
      input.dz = (z - self.z) / l;
      return l;
    };
    // a carregar o Q: continua virado para o alvo e larga no fim
    if (charging >= 0) {
      const e = enemies[0];
      if (e) toward(e.x, e.z);
      input.dx *= 0.05;
      input.dz *= 0.05;
      if (--charging < 0) input.throw = Math.min(1, chargeTicks / 12);
      return input;
    }
    if (!self.weapon && !self.pocket) {
      // vai buscar o objecto mais perto
      let best: Drop | null = null;
      let bd = Infinity;
      eachOf<Drop>(st.weapons, (d) => {
        const dd = Math.hypot(d.x - self.x, d.z - self.z);
        if (dd < bd) {
          bd = dd;
          best = d;
        }
      });
      if (best) {
        const d = toward((best as Drop).x, (best as Drop).z);
        if (d < 1.2) input.use = true;
      }
      return input;
    }
    let target: BotPlayer | null = null;
    let td = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - self.x, e.z - self.z);
      if (d < td) {
        td = d;
        target = e;
      }
    }
    if (!target) return input;
    const d = toward(target.x, target.z);
    if (d < 1.6) {
      input.punch = Math.random() < 0.3;
      // com escudo, às vezes defende
      if ((self.weapon === "bidao" || self.weapon === "tabua") && Math.random() < 0.3) input.block = true;
    } else if (d < 9 && Math.random() < 0.15) {
      chargeTicks = 2 + Math.floor(Math.random() * 11);
      charging = chargeTicks;
    }
    return input;
  };

  const timer = setInterval(() => {
    if (throwMode) {
      const input = throwTick();
      if (input) {
        room.send(MSG.input, input);
        sent++;
      }
      return;
    }
    if (Math.random() < 0.05) {
      dx = Math.random() * 2 - 1;
      dz = Math.random() * 2 - 1;
    }
    const r = Math.random();
    const input: InputMessageIn = {
      seq: ++seq,
      dx,
      dz,
      punch: r < 0.05,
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
      (me ? ` bot1=(${me.x.toFixed(2)}, ${me.z.toFixed(2)}) ${me.anim} hp=${me.hp} vidas=${me.lives}` : "") +
      (throwMode ? ` ${JSON.stringify(totals)}` : ""),
  );
}, 5000);

setTimeout(async () => {
  clearInterval(stats);
  for (const b of bots) {
    clearInterval(b.timer);
    await b.room.leave();
  }
  if (throwMode) console.log(`[atirar] eventos (vistos pelo bot 1): ${JSON.stringify(totals)}`);
  console.log("fim");
  process.exit(0);
}, durationS * 1000);
