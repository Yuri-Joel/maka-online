import { describe, expect, it } from "vitest";
import { AUTH_COOKIE, DEFAULT_AVATAR, decodeLook } from "@maka/shared";
import { verifyPlayerToken } from "@maka/shared/server";
import { buildApp } from "../src/app";
import { memoryPresence } from "../src/presence";
import { memoryFriends, memoryRepo, memoryStats, memoryCrews } from "./memory";

const env = {
  NODE_ENV: "test" as const,
  JWT_SECRET: "x".repeat(40),
  WEB_ORIGIN: "http://localhost:3000",
  COOKIE_DOMAIN: undefined,
};

function deps(players = memoryRepo()) {
  return { players, friends: memoryFriends(players), presence: memoryPresence(), stats: memoryStats(players), crews: memoryCrews(players) };
}

async function login(app: Awaited<ReturnType<typeof buildApp>>, nickname: string) {
  const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname } });
  return res.cookies.find((c) => c.name === AUTH_COOKIE)!.value;
}

describe("api", () => {
  it("POST /auth/guest cria convidado e define cookie httpOnly com JWT válido", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "Zé Kuduro" } });
    expect(res.statusCode).toBe(201);
    expect(res.json().player.nickname).toBe("Zé Kuduro");

    const c = res.cookies.find((c) => c.name === AUTH_COOKIE);
    expect(c?.httpOnly).toBe(true);
    const claims = await verifyPlayerToken(c!.value, env.JWT_SECRET);
    expect(claims).toMatchObject({ sub: res.json().player.id, guest: true });
  });

  it("CORS: o browser pode mandar PATCH, PUT e DELETE (mudar o nome, aparência, amigos)", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    for (const method of ["PATCH", "PUT", "DELETE"]) {
      const res = await app.inject({
        method: "OPTIONS",
        url: "/me",
        headers: { origin: "http://localhost:3000", "access-control-request-method": method, "access-control-request-headers": "content-type" },
      });
      expect(res.statusCode).toBe(204);
      expect(String(res.headers["access-control-allow-methods"])).toContain(method);
      expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    }
    await app.close();
  });

  it("gera nickname quando não é enviado", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const res = await app.inject({ method: "POST", url: "/auth/guest" });
    expect(res.statusCode).toBe(201);
    expect(res.json().player.nickname).toMatch(/^Kamba\d{4}$/);
  });

  it("rejeita nickname inválido", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "<script>" } });
    expect(res.statusCode).toBe(400);
  });

  it("GET /me devolve o jogador com cookie e 401 sem", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const login = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "Teste" } });
    const token = login.cookies.find((c) => c.name === AUTH_COOKIE)!.value;

    const ok = await app.inject({ method: "GET", url: "/me", cookies: { [AUTH_COOKIE]: token } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().player.nickname).toBe("Teste");

    expect((await app.inject({ method: "GET", url: "/me" })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: "GET", url: "/me", cookies: { [AUTH_COOKIE]: "lixo" } })).statusCode,
    ).toBe(401);
  });

  it("PATCH /me muda o nickname e volta a emitir o cookie com o novo nome", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const login = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "Antigo" } });
    const token = login.cookies.find((c) => c.name === AUTH_COOKIE)!.value;

    const res = await app.inject({
      method: "PATCH",
      url: "/me",
      cookies: { [AUTH_COOKIE]: token },
      payload: { nickname: "Novo" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().player.nickname).toBe("Novo");
    const fresh = res.cookies.find((c) => c.name === AUTH_COOKIE)!.value;
    expect((await verifyPlayerToken(fresh, env.JWT_SECRET))?.nickname).toBe("Novo");
  });

  it("POST /auth/ticket devolve um JWT válido só com cookie", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    expect((await app.inject({ method: "POST", url: "/auth/ticket" })).statusCode).toBe(401);
    const login = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "Bilhete" } });
    const token = login.cookies.find((c) => c.name === AUTH_COOKIE)!.value;
    const res = await app.inject({ method: "POST", url: "/auth/ticket", cookies: { [AUTH_COOKIE]: token } });
    expect(res.statusCode).toBe(200);
    expect((await verifyPlayerToken(res.json().token, env.JWT_SECRET))?.nickname).toBe("Bilhete");
  });

  it("o nome é único: sem distinguir maiúsculas nem acentos", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    await login(app, "Yúri");
    const dup = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "yuri" } });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toBe("nickname_taken");

    const other = await login(app, "Outro");
    const upd = await app.inject({ method: "PATCH", url: "/me", cookies: { [AUTH_COOKIE]: other }, payload: { nickname: "YURI" } });
    expect(upd.statusCode).toBe(409);
  });

  it("palavrões e nomes curtos são recusados", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    for (const nickname of ["caralho", "f0d4se", "Yu"]) {
      expect((await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname } })).statusCode).toBe(400);
    }
  });

  it("GET /nicknames/check diz porquê; o próprio nome conta como livre", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const token = await login(app, "Kuduro");
    const check = async (name: string, cookies = {}) =>
      (await app.inject({ method: "GET", url: `/nicknames/check?name=${encodeURIComponent(name)}`, cookies })).json();
    expect(await check("kudurO")).toEqual({ ok: false, reason: "taken" });
    expect(await check("Kuduro", { [AUTH_COOKIE]: token })).toEqual({ ok: true });
    expect(await check("merda")).toEqual({ ok: false, reason: "profanity" });
    expect(await check("Semba")).toEqual({ ok: true });
  });

  it("PUT /me/avatar guarda a aparência; recusa o que não existe e o que está bloqueado", async () => {
    const repo = memoryRepo();
    const app = await buildApp({ env, ...deps(repo), logger: false });
    const token = await login(app, "Estilo");
    const me = await app.inject({ method: "GET", url: "/me", cookies: { [AUTH_COOKIE]: token } });
    expect(me.json().player.avatar).toEqual(DEFAULT_AVATAR);
    expect(me.json().player.level).toBe(1);

    const put = (avatar: unknown) =>
      app.inject({ method: "PUT", url: "/me/avatar", cookies: { [AUTH_COOKIE]: token }, payload: { avatar } });
    const mine = { ...DEFAULT_AVATAR, body: "mulher_forte", skin: "pele5", hat: "bone_preto", accent: "chapeu" };
    const ok = await put(mine);
    expect(ok.statusCode).toBe(200);
    expect(ok.json().player.avatar).toEqual(mine);

    expect((await put({ ...mine, shirt: "arco-iris" })).statusCode).toBe(400);
    const locked = await put({ ...mine, shirt: "dourada" });
    expect(locked.statusCode).toBe(403);
    expect(locked.json().parts).toEqual(["shirt"]);

    // com nível 8 a camisola dourada já se pode usar
    [...repo.rows.values()][0]!.xp = 2800;
    expect((await put({ ...mine, shirt: "dourada" })).statusCode).toBe(200);

    expect((await app.inject({ method: "PUT", url: "/me/avatar", payload: { avatar: mine } })).statusCode).toBe(401);
  });

  it("o bilhete de jogo leva a aparência guardada", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const token = await login(app, "Bilhete2");
    const look = { ...DEFAULT_AVATAR, skin: "pele6", pants: "preta" };
    await app.inject({ method: "PUT", url: "/me/avatar", cookies: { [AUTH_COOKIE]: token }, payload: { avatar: look } });
    const res = await app.inject({ method: "POST", url: "/auth/ticket", cookies: { [AUTH_COOKIE]: token } });
    const claims = await verifyPlayerToken(res.json().token, env.JWT_SECRET);
    expect(decodeLook(claims?.look)).toEqual(look);
  });
});

describe("segurança", () => {
  it("limite por IP: criar contas a mais dá 429 com Retry-After; outra IP continua", async () => {
    const app = await buildApp({ env, ...deps(), logger: false, rateLimit: true });
    const guest = (ip: string) => app.inject({ method: "POST", url: "/auth/guest", payload: {}, remoteAddress: ip });
    for (let i = 0; i < 60; i++) expect((await guest("10.0.0.1")).statusCode).toBe(201);
    const blocked = await guest("10.0.0.1");
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect((await guest("10.0.0.2")).statusCode).toBe(201);
    // o /health nunca é limitado
    expect((await app.inject({ method: "GET", url: "/health", remoteAddress: "10.0.0.1" })).statusCode).toBe(200);
  });

  it("corpo grande demais é recusado (413)", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "x".repeat(100 * 1024) } });
    expect(res.statusCode).toBe(413);
  });

  it("tempo real (/ws): outro site não abre a ligação com o cookie do jogador", async () => {
    const app = await buildApp({ env, ...deps(), logger: false });
    const res = await app.inject({ method: "GET", url: "/ws", headers: { origin: "https://site-mau.example" } });
    expect(res.statusCode).toBe(403);
  });
});
