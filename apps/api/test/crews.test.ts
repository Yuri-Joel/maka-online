import { describe, expect, it } from "vitest";
import { AUTH_COOKIE, CREW_MAX_JOINED, CREW_MAX_OWNED } from "@maka/shared";
import { verifyPlayerToken } from "@maka/shared/server";
import { buildApp } from "../src/app";
import type { Mailer } from "../src/feedback";
import { memoryPresence } from "../src/presence";
import { memoryCrews, memoryFriends, memoryRepo, memoryStats } from "./memory";

const env = { NODE_ENV: "test" as const, JWT_SECRET: "g".repeat(40), WEB_ORIGIN: "http://localhost:3000", COOKIE_DOMAIN: undefined };

async function setup(mailer?: Mailer) {
  const players = memoryRepo();
  const presence = memoryPresence();
  const app = await buildApp({
    env,
    players,
    friends: memoryFriends(players),
    presence,
    stats: memoryStats(players),
    crews: memoryCrews(players),
    mailer,
    logger: false,
  });
  async function user(nickname: string) {
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname } });
    const token = res.cookies.find((c) => c.name === AUTH_COOKIE)!.value;
    const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
      app.inject({ method, url, cookies: { [AUTH_COOKIE]: token }, ...(payload ? { payload } : {}) });
    return { id: res.json().player.id as string, call };
  }
  return { app, user, presence };
}

describe("grupos", () => {
  it("convidar: só membros convidam, só amigos, quem já é membro não; o aviso chega em tempo real", async () => {
    const { user, presence } = await setup();
    const delivered: unknown[] = [];
    presence.subscribe((m) => m.kind === "deliver" && delivered.push(m));
    const a = await user("Ana");
    const b = await user("Bento");
    const c = await user("Carla");
    const crew = (await a.call("POST", "/crews", { name: "Os Tribal" })).json().crews[0];
    // ainda não são amigos
    expect((await a.call("POST", `/crews/${crew.id}/invite`, { playerId: b.id })).statusCode).toBe(403);
    await a.call("POST", "/friends/requests", { playerId: b.id });
    await b.call("POST", `/friends/requests/${a.id}/accept`);
    // quem não é do grupo não convida
    expect((await c.call("POST", `/crews/${crew.id}/invite`, { playerId: b.id })).json().error).toBe("not_member");
    expect((await a.call("POST", `/crews/${crew.id}/invite`, { playerId: b.id })).statusCode).toBe(204);
    expect(delivered).toContainEqual(
      expect.objectContaining({
        to: b.id,
        payload: expect.objectContaining({ type: "crew_invite", crewId: crew.id, crewName: "Os Tribal" }),
      }),
    );
    // logo a seguir: muito cedo
    expect((await a.call("POST", `/crews/${crew.id}/invite`, { playerId: b.id })).statusCode).toBe(429);
    // depois de entrar, já não se convida
    await b.call("POST", `/crews/${crew.id}/join`);
    expect((await a.call("POST", `/crews/${crew.id}/invite`, { playerId: b.id })).json().error).toBe("already_member");
  });

  it("criar: fico dono e o grupo passa a activo; o bilhete de jogo leva o grupo", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const res = await a.call("POST", "/crews", { name: "  Os   Tribal " });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.crews).toHaveLength(1);
    expect(body.crews[0]).toMatchObject({ name: "Os Tribal", role: "owner", members: 1 });
    expect(body.activeCrewId).toBe(body.crews[0].id);
    const ticket = (await a.call("POST", "/auth/ticket")).json().token;
    const claims = await verifyPlayerToken(ticket, env.JWT_SECRET);
    expect(claims?.crew).toEqual({ id: body.crews[0].id, name: "Os Tribal" });
  });

  it(`só se criam ${CREW_MAX_OWNED} grupos; nomes repetidos (sem acentos nem maiúsculas) e palavrões são recusados`, async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const b = await user("Bento");
    expect((await a.call("POST", "/crews", { name: "A Maving" })).statusCode).toBe(201);
    expect((await b.call("POST", "/crews", { name: "a máving" })).statusCode).toBe(409);
    expect((await b.call("POST", "/crews", { name: "Os Merdas" })).statusCode).toBe(400);
    expect((await a.call("POST", "/crews", { name: "A UDC" })).statusCode).toBe(201);
    const third = await a.call("POST", "/crews", { name: "Terceiro" });
    expect(third.statusCode).toBe(403);
    expect(third.json().error).toBe("limit_owned");
  });

  it(`entrar em até ${CREW_MAX_JOINED} grupos; sair; escolher o activo; o dono apaga`, async () => {
    const { user } = await setup();
    const owners = await Promise.all(["Dono1", "Dono2", "Dono3", "Dono4", "Dono5", "Dono6"].map(user));
    const ids: string[] = [];
    for (const [i, o] of owners.entries()) ids.push((await o.call("POST", "/crews", { name: `Grupo ${i + 1}` })).json().crews[0].id);
    const m = await user("Membro");
    for (const id of ids.slice(0, CREW_MAX_JOINED)) expect((await m.call("POST", `/crews/${id}/join`)).statusCode).toBe(200);
    const sixth = await m.call("POST", `/crews/${ids[5]}/join`);
    expect(sixth.statusCode).toBe(403);
    expect(sixth.json().error).toBe("limit_joined");
    // o primeiro em que entrou ficou activo; escolhe outro
    expect((await m.call("GET", "/crews")).json().activeCrewId).toBe(ids[0]);
    expect((await m.call("PUT", "/me/crew", { crewId: ids[2] })).json().activeCrewId).toBe(ids[2]);
    expect((await m.call("PUT", "/me/crew", { crewId: ids[5] })).statusCode).toBe(403);
    // sair do activo deixa-o sem grupo
    const left = (await m.call("POST", `/crews/${ids[2]}/leave`)).json();
    expect(left.activeCrewId).toBeNull();
    expect(left.joined).toBe(CREW_MAX_JOINED - 1);
    // o dono não sai, apaga; outro não pode apagar
    expect((await owners[0]!.call("POST", `/crews/${ids[0]}/leave`)).statusCode).toBe(409);
    expect((await m.call("DELETE", `/crews/${ids[0]}`)).statusCode).toBe(403);
    expect((await owners[0]!.call("DELETE", `/crews/${ids[0]}`)).statusCode).toBe(200);
    expect((await m.call("GET", "/crews")).json().joined).toBe(CREW_MAX_JOINED - 2);
    // procurar
    const found = (await m.call("GET", "/crews/search?q=grupo 6")).json().crews;
    expect(found.map((c: { id: string; role: string }) => [c.id, c.role])).toEqual([[ids[5], "none"]]);
    const detail = (await m.call("GET", `/crews/${ids[1]}`)).json();
    expect(detail.members.map((x: { nickname: string }) => x.nickname)).toEqual(["Dono2", "Membro"]);
  });
});

describe("avaliação", () => {
  it("envia o email com as estrelas e o comentário; uma por minuto", async () => {
    const sent: Array<{ subject: string; text: string }> = [];
    const { user } = await setup({ send: async (m) => void sent.push(m) });
    const a = await user("Ana");
    const ok = await a.call("POST", "/feedback", { rating: 4, likes: ["armas"], comment: "<b>Bué fixe</b>", matches: 2, device: "telemóvel" });
    expect(ok.statusCode).toBe(202);
    expect(ok.json()).toEqual({ ok: true, emailed: true });
    expect(sent[0]!.subject).toBe("Maka Online: 4/5 de Ana");
    expect(sent[0]!.text).toContain("As armas");
    expect(sent[0]!.text).toContain("<b>Bué fixe</b>");
    expect((await a.call("POST", "/feedback", { rating: 5, matches: 2 })).statusCode).toBe(429);
    expect((await a.call("POST", "/feedback", { rating: 9, matches: 2 })).statusCode).toBe(400);
  });

  it("sem Resend configurado, aceita e não envia", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    expect((await a.call("POST", "/feedback", { rating: 3, matches: 2 })).json()).toEqual({ ok: true, emailed: false });
  });
});
