import { describe, expect, it } from "vitest";
import { AUTH_COOKIE } from "@maka/shared";
import { verifyPlayerToken } from "@maka/shared/server";
import { buildApp } from "../src/app";
import type { PlayerRecord, PlayerRepo } from "../src/players";

const env = {
  NODE_ENV: "test" as const,
  JWT_SECRET: "x".repeat(40),
  WEB_ORIGIN: "http://localhost:3000",
  COOKIE_DOMAIN: undefined,
};

function memoryRepo(): PlayerRepo {
  const rows = new Map<string, PlayerRecord>();
  let n = 0;
  return {
    async createGuest(nickname) {
      const p = { id: `p${++n}`, nickname, isGuest: true, createdAt: new Date() };
      rows.set(p.id, p);
      return p;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async updateNickname(id, nickname) {
      const p = rows.get(id);
      if (!p) return null;
      p.nickname = nickname;
      return p;
    },
  };
}

describe("api", () => {
  it("POST /auth/guest cria convidado e define cookie httpOnly com JWT válido", async () => {
    const app = await buildApp({ env, players: memoryRepo(), logger: false });
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "Zé Kuduro" } });
    expect(res.statusCode).toBe(201);
    expect(res.json().player.nickname).toBe("Zé Kuduro");

    const c = res.cookies.find((c) => c.name === AUTH_COOKIE);
    expect(c?.httpOnly).toBe(true);
    const claims = await verifyPlayerToken(c!.value, env.JWT_SECRET);
    expect(claims).toMatchObject({ sub: res.json().player.id, guest: true });
  });

  it("gera nickname quando não é enviado", async () => {
    const app = await buildApp({ env, players: memoryRepo(), logger: false });
    const res = await app.inject({ method: "POST", url: "/auth/guest" });
    expect(res.statusCode).toBe(201);
    expect(res.json().player.nickname).toMatch(/^Kamba\d{4}$/);
  });

  it("rejeita nickname inválido", async () => {
    const app = await buildApp({ env, players: memoryRepo(), logger: false });
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "<script>" } });
    expect(res.statusCode).toBe(400);
  });

  it("GET /me devolve o jogador com cookie e 401 sem", async () => {
    const app = await buildApp({ env, players: memoryRepo(), logger: false });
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
    const app = await buildApp({ env, players: memoryRepo(), logger: false });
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
    const app = await buildApp({ env, players: memoryRepo(), logger: false });
    expect((await app.inject({ method: "POST", url: "/auth/ticket" })).statusCode).toBe(401);
    const login = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname: "Bilhete" } });
    const token = login.cookies.find((c) => c.name === AUTH_COOKIE)!.value;
    const res = await app.inject({ method: "POST", url: "/auth/ticket", cookies: { [AUTH_COOKIE]: token } });
    expect(res.statusCode).toBe(200);
    expect((await verifyPlayerToken(res.json().token, env.JWT_SECRET))?.nickname).toBe("Bilhete");
  });
});
