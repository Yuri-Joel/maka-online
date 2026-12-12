"use client";

/**
 * Amigos: procurar por nome, pedidos recebidos e feitos, lista com quem está online ou em jogo, bloqueados.
 * Na página /amigos: "Juntar" vai ter à sala de um amigo em jogo, "Jogar" cria uma sala e convida-o.
 * Dentro do jogo (prop `room`): "Convidar" manda um convite para a sala actual.
 */
import {
  PLAYER_SEARCH_MIN,
  type FriendEntry,
  type FriendsResponse,
  type Notification,
  type PlayerCard,
  type PlayerSearchResponse,
  type MapId,
} from "@maka/shared";
import { useCallback, useEffect, useState } from "react";
import { friendActions, getFriends, searchPlayers, type FriendActionResult } from "@/lib/api";
import { generateRoomCode } from "@/lib/playerSession";
import { subscribeRealtime } from "@/lib/realtime";

type SearchResult = PlayerSearchResponse["players"][number];

const STATUS_TEXT: Record<FriendEntry["presence"]["status"], string> = {
  in_match: "Em jogo",
  online: "Online",
  offline: "Offline",
};
const STATUS_DOT: Record<FriendEntry["presence"]["status"], string> = {
  in_match: "bg-accent-yellow",
  online: "bg-emerald-400",
  offline: "bg-white/25",
};

const smallBtn = "rounded-lg px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide transition disabled:opacity-50";
const yellowBtn = `${smallBtn} bg-accent-yellow text-text-dark hover:brightness-105`;
const ghostBtn = `${smallBtn} border border-white/25 text-candongueiro-white hover:bg-white/10`;

const ACTION_ERROR: Record<Exclude<FriendActionResult, "ok">, string> = {
  forbidden: "Não é possível.",
  not_found: "Já não existe.",
  too_soon: "Espera uns segundos antes de convidar outra vez.",
  error: "Falhou. Tenta outra vez.",
};

export function FriendsPanel({ room }: { room?: { code: string; mapId?: MapId } }) {
  const [data, setData] = useState<FriendsResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ q: string; players: SearchResult[] } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  /** convites já enviados nesta sessão do painel (para o botão dizer "Convidado") */
  const [invited, setInvited] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      setData(await getFriends());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  // lista: ao abrir, a cada 30 s e quando chega algo dos amigos (pedido, aceitação, presença)
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const t = setInterval(refresh, 30_000);
    const off = subscribeRealtime((n: Notification) => {
      if (n.type === "presence") {
        setData((d) =>
          d && {
            ...d,
            friends: d.friends.map((f) =>
              f.id === n.playerId ? { ...f, presence: { status: n.status, ...(n.roomCode ? { roomCode: n.roomCode } : {}) } } : f,
            ),
          },
        );
      } else if (n.type !== "invite") void refresh();
    });
    return () => {
      clearTimeout(first);
      clearInterval(t);
      off();
    };
  }, [refresh]);

  // procurar por nome, 300 ms depois de parar de escrever
  const q = query.trim();
  useEffect(() => {
    if (q.length < PLAYER_SEARCH_MIN) return;
    const t = setTimeout(() => {
      searchPlayers(q)
        .then((players) => setResults({ q, players }))
        .catch(() => setResults({ q, players: [] }));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const shown = q.length >= PLAYER_SEARCH_MIN && results?.q === q ? results.players : null;

  async function run(key: string, fn: () => Promise<FriendActionResult>, ok?: string) {
    setBusy(key);
    setNotice("");
    const r = await fn().catch(() => "error" as const);
    setBusy(null);
    if (r !== "ok") setNotice(ACTION_ERROR[r]);
    else if (ok) setNotice(ok);
    await refresh();
    if (q.length >= PLAYER_SEARCH_MIN) setResults({ q, players: await searchPlayers(q).catch(() => []) });
    return r;
  }

  async function invite(f: PlayerCard) {
    if (!room) return;
    const r = await run(`inv:${f.id}`, () => friendActions.invite(f.id, room.code, room.mapId), `Convite enviado a ${f.nickname}.`);
    if (r === "ok") setInvited((s) => new Set(s).add(f.id));
  }

  /** Fora do jogo: cria uma sala, convida o amigo e entra. */
  async function playWith(f: PlayerCard) {
    const code = generateRoomCode();
    const r = await run(`inv:${f.id}`, () => friendActions.invite(f.id, code));
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarregar limpa o jogo antigo
    if (r === "ok") window.location.assign(`/jogo?room=${code}&create=1`);
  }

  return (
    <div className="space-y-5 text-candongueiro-white">
      <div>
        <label htmlFor="friend-search" className="text-sm font-extrabold uppercase tracking-wider">
          Procurar jogador
        </label>
        <input
          id="friend-search"
          value={query}
          maxLength={16}
          autoComplete="off"
          placeholder="Escreve o nome..."
          onChange={(e) => setQuery(e.target.value)}
          className="mt-1.5 w-full rounded-xl border-3 border-candongueiro-blue bg-surface-card px-4 py-2.5 font-bold outline-none placeholder:text-white/35 focus:border-accent-yellow"
        />
        {shown && (
          <ul className="mt-2 space-y-1.5">
            {shown.length === 0 && <li className="text-sm font-semibold text-text-muted">Ninguém com esse nome.</li>}
            {shown.map((p) => (
              <Row key={p.id} player={p}>
                {p.relation === "none" && (
                  <button
                    type="button"
                    className={yellowBtn}
                    disabled={busy === `req:${p.id}`}
                    onClick={() => run(`req:${p.id}`, () => friendActions.request(p.id), `Pedido enviado a ${p.nickname}.`)}
                  >
                    Adicionar
                  </button>
                )}
                {p.relation === "incoming" && (
                  <button type="button" className={yellowBtn} onClick={() => run(`acc:${p.id}`, () => friendActions.accept(p.id))}>
                    Aceitar
                  </button>
                )}
                {p.relation === "outgoing" && <span className="text-xs font-bold text-text-muted">Pedido enviado</span>}
                {p.relation === "friends" && <span className="text-xs font-bold text-emerald-300">Amigo</span>}
                {p.relation === "blocked" && <span className="text-xs font-bold text-accent-red">Bloqueado</span>}
              </Row>
            ))}
          </ul>
        )}
      </div>

      {notice && (
        <p className="rounded-lg bg-white/10 px-3 py-2 text-sm font-bold" aria-live="polite">
          {notice}
        </p>
      )}
      {loadError && <p className="text-sm font-semibold text-accent-red">Não foi possível carregar os amigos.</p>}
      {!data && !loadError && <p className="text-sm font-semibold text-text-muted">A carregar...</p>}

      {data && data.incoming.length > 0 && (
        <Section title={`Pedidos recebidos (${data.incoming.length})`}>
          {data.incoming.map((p) => (
            <Row key={p.id} player={p}>
              <button type="button" className={yellowBtn} onClick={() => run(`acc:${p.id}`, () => friendActions.accept(p.id))}>
                Aceitar
              </button>
              <button type="button" className={ghostBtn} onClick={() => run(`dis:${p.id}`, () => friendActions.dismiss(p.id))}>
                Recusar
              </button>
            </Row>
          ))}
        </Section>
      )}

      {data && (
        <Section title={`Amigos (${data.friends.length})`}>
          {data.friends.length === 0 && (
            <li className="text-sm font-semibold text-text-muted">Ainda não tens amigos. Procura pelo nome lá em cima.</li>
          )}
          {data.friends.map((f) => (
            <Row key={f.id} player={f} status={f.presence.status}>
              {room ? (
                <button
                  type="button"
                  className={yellowBtn}
                  disabled={invited.has(f.id) || f.presence.status === "offline" || busy === `inv:${f.id}`}
                  onClick={() => invite(f)}
                >
                  {invited.has(f.id) ? "Convidado" : "Convidar"}
                </button>
              ) : f.presence.status === "in_match" && f.presence.roomCode ? (
                <a className={yellowBtn} href={`/jogo?room=${f.presence.roomCode}`}>
                  Juntar
                </a>
              ) : f.presence.status === "online" ? (
                <button type="button" className={yellowBtn} disabled={busy === `inv:${f.id}`} onClick={() => playWith(f)}>
                  Jogar
                </button>
              ) : null}
              {!room && <FriendMenu friend={f} onRemove={() => run(`rem:${f.id}`, () => friendActions.remove(f.id))} onBlock={() => run(`blk:${f.id}`, () => friendActions.block(f.id), `${f.nickname} foi bloqueado.`)} />}
            </Row>
          ))}
        </Section>
      )}

      {!room && data && data.outgoing.length > 0 && (
        <Section title="Pedidos enviados">
          {data.outgoing.map((p) => (
            <Row key={p.id} player={p}>
              <button type="button" className={ghostBtn} onClick={() => run(`can:${p.id}`, () => friendActions.dismiss(p.id))}>
                Cancelar
              </button>
            </Row>
          ))}
        </Section>
      )}

      {!room && data && data.blocked.length > 0 && (
        <Section title="Bloqueados">
          {data.blocked.map((p) => (
            <Row key={p.id} player={p}>
              <button type="button" className={ghostBtn} onClick={() => run(`unb:${p.id}`, () => friendActions.unblock(p.id))}>
                Desbloquear
              </button>
            </Row>
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-extrabold uppercase tracking-wider text-accent-yellow">{title}</h2>
      <ul className="mt-2 space-y-1.5">{children}</ul>
    </section>
  );
}

function Row({
  player,
  status,
  children,
}: {
  player: PlayerCard;
  status?: FriendEntry["presence"]["status"];
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 rounded-xl border-2 border-white/10 bg-surface-card/80 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate font-extrabold">{player.nickname}</p>
        <p className="flex items-center gap-1.5 text-xs font-semibold text-text-muted">
          {status && <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />}
          {status ? `${STATUS_TEXT[status]} · ` : ""}Nível {player.level}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">{children}</div>
    </li>
  );
}

/** Remover e bloquear ficam atrás de um botão, para não se carregar sem querer. */
function FriendMenu({ friend, onRemove, onBlock }: { friend: PlayerCard; onRemove: () => void; onBlock: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className={ghostBtn} aria-label={`Mais opções para ${friend.nickname}`} onClick={() => setOpen(true)}>
        ···
      </button>
    );
  }
  return (
    <>
      <button type="button" className={ghostBtn} onClick={onRemove}>
        Remover
      </button>
      <button type="button" className={`${smallBtn} bg-accent-red text-white`} onClick={onBlock}>
        Bloquear
      </button>
      <button type="button" className={ghostBtn} aria-label="Fechar" onClick={() => setOpen(false)}>
        ×
      </button>
    </>
  );
}
