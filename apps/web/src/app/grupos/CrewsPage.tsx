"use client";

import {
  CREW_NAME_MAX,
  CREW_PROBLEM_TEXT,
  CREW_SEARCH_MIN,
  crewColor,
  crewNameProblem,
  nicknameProblem,
  type CrewCard,
  type MyCrewsResponse,
} from "@maka/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { NicknameModal } from "@/components/ui/NicknameModal";
import { CrewInvitePanel } from "./CrewInvitePanel";
import { crewApi, ensureGuest, getMe, type CrewResult } from "@/lib/api";
import { getStoredSession } from "@/lib/playerSession";
import { useStudioProfile } from "@/lib/useStudioProfile";

const ERROR_TEXT: Record<string, string> = {
  ...CREW_PROBLEM_TEXT,
  invalid_name: "Esse nome não serve. Usa 3 a 24 letras, sem palavrões.",
  owner_cannot_leave: "És o dono: para sair, apaga o grupo.",
  not_owner: "Só o dono pode apagar o grupo.",
  not_member: "Já não estás nesse grupo.",
  not_found: "Esse grupo já não existe.",
};

export default function CrewsPage() {
  const profile = useStudioProfile();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [mine, setMine] = useState<MyCrewsResponse | null>(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CrewCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  /** grupo com o painel "convidar amigos" aberto */
  const [inviteFor, setInviteFor] = useState<string | null>(null);

  // os grupos precisam de uma sessão: a que existe, ou um convidado novo com o nome guardado
  useEffect(() => {
    let alive = true;
    const nick = getStoredSession().nickname;
    (async () => {
      if (!(await getMe())) await ensureGuest(nicknameProblem(nick) ? "" : nick);
      const r = await crewApi.mine();
      if (!alive) return;
      if (r.ok) {
        setMine(r.data);
        setState("ready");
      } else setState("error");
    })().catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, []);

  // procurar enquanto se escreve (com uma pequena pausa)
  useEffect(() => {
    const q = query.trim();
    const t = setTimeout(
      () => {
        if (q.length < CREW_SEARCH_MIN) return setResults([]);
        crewApi.search(q).then(setResults).catch(() => setResults([]));
      },
      q.length < CREW_SEARCH_MIN ? 0 : 250,
    );
    return () => clearTimeout(t);
  }, [query, mine]);

  async function run(p: Promise<CrewResult>, okText: string) {
    setBusy(true);
    setMessage(null);
    try {
      const r = await p;
      if (r.ok) {
        setMine(r.data);
        setMessage({ text: okText, bad: false });
        return true;
      }
      setMessage({ text: ERROR_TEXT[r.error] ?? "Não deu. Tenta outra vez.", bad: true });
      return false;
    } catch {
      setMessage({ text: "Sem ligação ao servidor.", bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const nameProblem = name.trim() ? crewNameProblem(name) : null;
  const canCreate = !!mine && mine.owned < mine.maxOwned && mine.joined < mine.maxJoined;

  async function create() {
    if (nameProblem || !name.trim()) return;
    if (await run(crewApi.create(name), `Grupo "${name.trim()}" criado. Agora jogas por ele!`)) setName("");
  }

  return (
    <div className="studio-backdrop flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white">
      <StudioTopBar
        active="grupos"
        level={profile.level}
        xp={profile.xp}
        nickname={profile.nickname}
        team={profile.team}
        portrait={profile.selectedPreset?.portrait}
        lockerDirty={profile.isDirty}
        onOpenNickname={() => setNicknameOpen(true)}
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">A tua malta</p>
            <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white">GRUPOS</h1>
            <p className="mt-2 max-w-lg text-sm font-semibold text-white/70">
              Sem azul nem vermelho: cria o teu grupo ou entra no dos teus kambas. Na partida, quem é do mesmo grupo luta
              do teu lado e os KOs somam-se.
            </p>
          </div>
          <Link
            href="/"
            className="rounded-full bg-[#DCEBFF] px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] shadow hover:bg-white"
          >
            ← Voltar ao Lobby
          </Link>
        </div>

        {state === "loading" && <p className="font-semibold text-white/75">A carregar grupos...</p>}
        {state === "error" && (
          <p className="font-semibold text-accent-red">Não foi possível falar com o servidor. Tenta outra vez daqui a pouco.</p>
        )}

        {state === "ready" && mine && (
          <div className="flex flex-col gap-4">
            {message && (
              <p
                role="status"
                className={`rounded-xl px-4 py-2 text-sm font-bold ${message.bad ? "bg-red-600/80 text-white" : "bg-emerald-600/80 text-white"}`}
              >
                {message.text}
              </p>
            )}

            {/* os meus grupos */}
            <section className="rounded-3xl bg-[#041338]/75 p-5 shadow-2xl backdrop-blur-md">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-xl tracking-wide">OS MEUS GRUPOS</h2>
                <span className="text-xs font-bold uppercase tracking-wider text-white/60">
                  criados {mine.owned}/{mine.maxOwned} · estou em {mine.joined}/{mine.maxJoined}
                </span>
              </div>
              {mine.crews.length === 0 && (
                <p className="text-sm font-semibold text-white/70">Ainda não estás em nenhum grupo. Jogas sozinho, contra todos.</p>
              )}
              <ul className="flex flex-col gap-2">
                {mine.crews.map((c) => {
                  const active = mine.activeCrewId === c.id;
                  return (
                    <li
                      key={c.id}
                      className={`flex flex-wrap items-center gap-3 rounded-2xl border-2 px-3 py-2 ${active ? "border-accent-yellow bg-white/10" : "border-white/10 bg-white/5"}`}
                    >
                      <span className="h-4 w-4 shrink-0 rounded-full" style={{ backgroundColor: crewColor(c.id) }} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-lg leading-tight">{c.name}</p>
                        <p className="text-xs font-semibold text-white/60">
                          {c.role === "owner" ? "és o dono" : `dono: ${c.ownerName}`} · {c.members} {c.members === 1 ? "membro" : "membros"}
                        </p>
                      </div>
                      {active ? (
                        <span className="rounded-full bg-accent-yellow px-3 py-1 text-xs font-extrabold uppercase text-[#05163B]">
                          Jogo por este
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => run(crewApi.setActive(c.id), `Agora jogas pelos ${c.name}.`)}
                          className="rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold uppercase hover:bg-white/25 disabled:opacity-50"
                        >
                          Jogar por este
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setInviteFor((cur) => (cur === c.id ? null : c.id))}
                        aria-expanded={inviteFor === c.id}
                        className="rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold uppercase hover:bg-white/25"
                      >
                        {inviteFor === c.id ? "Fechar" : "+ Convidar"}
                      </button>
                      {c.role === "owner" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(`Apagar o grupo "${c.name}"? Todos os membros saem.`)) void run(crewApi.remove(c.id), "Grupo apagado.");
                          }}
                          className="rounded-full px-3 py-1 text-xs font-extrabold uppercase text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          Apagar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => run(crewApi.leave(c.id), `Saíste dos ${c.name}.`)}
                          className="rounded-full px-3 py-1 text-xs font-extrabold uppercase text-white/70 hover:bg-white/10 disabled:opacity-50"
                        >
                          Sair
                        </button>
                      )}
                      {inviteFor === c.id && <CrewInvitePanel crewId={c.id} crewName={c.name} />}
                    </li>
                  );
                })}
              </ul>
              {mine.activeCrewId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(crewApi.setActive(null), "Agora jogas sozinho.")}
                  className="mt-3 text-xs font-extrabold uppercase tracking-wider text-white/60 hover:text-white disabled:opacity-50"
                >
                  Jogar sozinho (sem grupo)
                </button>
              )}
            </section>

            {/* criar */}
            <section className="rounded-3xl bg-[#041338]/75 p-5 shadow-2xl backdrop-blur-md">
              <h2 className="mb-1 font-display text-xl tracking-wide">CRIAR GRUPO</h2>
              <p className="mb-3 text-xs font-semibold text-white/60">
                Ex.: Os Tribal, A Maving, A UDC. Cada um cria no máximo {mine.maxOwned} e está em até {mine.maxJoined}.
              </p>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void create();
                }}
              >
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={CREW_NAME_MAX}
                  placeholder="Nome do grupo"
                  disabled={!canCreate}
                  className="min-w-0 flex-1 rounded-xl border-2 border-white/15 bg-white/10 px-3 py-2 font-semibold text-white placeholder:text-white/40 focus:border-accent-yellow focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!canCreate || busy || !name.trim() || !!nameProblem}
                  className="rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-5 py-2 font-display text-sm text-text-dark disabled:opacity-50"
                >
                  CRIAR
                </button>
              </form>
              {nameProblem && <p className="mt-2 text-xs font-bold text-red-300">{CREW_PROBLEM_TEXT[nameProblem]}</p>}
              {!canCreate && (
                <p className="mt-2 text-xs font-bold text-white/60">
                  {mine.owned >= mine.maxOwned ? CREW_PROBLEM_TEXT.limit_owned : CREW_PROBLEM_TEXT.limit_joined}
                </p>
              )}
            </section>

            {/* procurar e entrar */}
            <section className="rounded-3xl bg-[#041338]/75 p-5 shadow-2xl backdrop-blur-md">
              <h2 className="mb-3 font-display text-xl tracking-wide">ENTRAR NUM GRUPO</h2>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Procura pelo nome"
                className="w-full rounded-xl border-2 border-white/15 bg-white/10 px-3 py-2 font-semibold text-white placeholder:text-white/40 focus:border-accent-yellow focus:outline-none"
              />
              {query.trim().length >= CREW_SEARCH_MIN && results.length === 0 && (
                <p className="mt-3 text-sm font-semibold text-white/60">Nenhum grupo com esse nome. Cria-o tu!</p>
              )}
              <ul className="mt-3 flex flex-col gap-2">
                {results.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2">
                    <span className="h-4 w-4 shrink-0 rounded-full" style={{ backgroundColor: crewColor(c.id) }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-base leading-tight">{c.name}</p>
                      <p className="text-xs font-semibold text-white/60">
                        dono: {c.ownerName} · {c.members} {c.members === 1 ? "membro" : "membros"}
                      </p>
                    </div>
                    {c.role === "none" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => run(crewApi.join(c.id), `Entraste nos ${c.name}!`)}
                        className="rounded-full bg-accent-yellow px-3 py-1 text-xs font-extrabold uppercase text-[#05163B] disabled:opacity-50"
                      >
                        Entrar
                      </button>
                    ) : (
                      <span className="text-xs font-bold uppercase text-white/50">{c.role === "owner" ? "é teu" : "já estás"}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </main>

      <StudioBottomBar
        left={<span className="text-white/75">Joga com o teu grupo: os KOs de todos contam para o grupo</span>}
        right={
          <Link href="/amigos" className="text-accent-yellow hover:underline">
            Convidar amigos
          </Link>
        }
      />

      <NicknameModal
        open={nicknameOpen}
        onOpenChange={setNicknameOpen}
        initialNickname={profile.nickname}
        initialTeam={profile.team}
        onSaved={profile.updateNicknameAndTeam}
      />
    </div>
  );
}
