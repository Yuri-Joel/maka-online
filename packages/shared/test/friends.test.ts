import { describe, expect, it } from "vitest";
import {
  NotificationSchema,
  combinePresence,
  relationOf,
  requestOutcome,
  visibleRelation,
  type FriendshipRow,
} from "../src";

const row = (requesterId: string, addresseeId: string, status: FriendshipRow["status"]): FriendshipRow => ({
  requesterId,
  addresseeId,
  status,
});

describe("estados da amizade", () => {
  it("sem linhas: nada", () => {
    expect(relationOf([], "a", "b")).toBe("none");
    expect(requestOutcome("none")).toBe("create");
  });

  it("pedido pendente visto dos dois lados", () => {
    const rows = [row("a", "b", "pending")];
    expect(relationOf(rows, "a", "b")).toBe("outgoing");
    expect(relationOf(rows, "b", "a")).toBe("incoming");
    // pedir outra vez não faz nada; o outro pedir de volta aceita
    expect(requestOutcome(relationOf(rows, "a", "b"))).toBe("noop");
    expect(requestOutcome(relationOf(rows, "b", "a"))).toBe("accept");
  });

  it("aceite: amigos dos dois lados", () => {
    const rows = [row("a", "b", "accepted")];
    expect(relationOf(rows, "a", "b")).toBe("friends");
    expect(relationOf(rows, "b", "a")).toBe("friends");
    expect(requestOutcome("friends")).toBe("noop");
  });

  it("o bloqueio ganha a tudo e impede pedidos dos dois lados", () => {
    const rows = [row("a", "b", "accepted"), row("b", "a", "blocked")];
    expect(relationOf(rows, "b", "a")).toBe("blocked");
    expect(relationOf(rows, "a", "b")).toBe("blocked_by");
    expect(requestOutcome("blocked")).toBe("forbidden");
    expect(requestOutcome("blocked_by")).toBe("forbidden");
  });

  it("quem foi bloqueado não sabe", () => {
    expect(visibleRelation("blocked_by")).toBe("none");
    expect(visibleRelation("blocked")).toBe("blocked");
  });

  it("linhas de outros pares não contam", () => {
    expect(relationOf([row("a", "c", "accepted"), row("c", "b", "blocked")], "a", "b")).toBe("none");
  });
});

describe("presença", () => {
  it("em jogo ganha a online", () => {
    expect(combinePresence(false, null)).toEqual({ status: "offline" });
    expect(combinePresence(true, null)).toEqual({ status: "online" });
    expect(combinePresence(false, "ABC123")).toEqual({ status: "in_match", roomCode: "ABC123" });
    expect(combinePresence(true, "1")).toEqual({ status: "in_match" });
  });

  it("notificações validadas", () => {
    expect(NotificationSchema.safeParse({ type: "presence", playerId: "p1", status: "online" }).success).toBe(true);
    expect(NotificationSchema.safeParse({ type: "invite", from: {}, roomCode: "abc" }).success).toBe(false);
  });
});
