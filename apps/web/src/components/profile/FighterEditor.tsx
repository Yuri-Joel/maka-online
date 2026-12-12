"use client";

/**
 * "O teu lutador": nome único e aparência (corpo, pele, camisola, calças, chapéu, calçado e onde vai a cor da equipa).
 * As opções e os níveis vêm de @maka/shared (avatar.ts); a api valida tudo outra vez ao guardar.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import {
  AVATAR_OPTIONS,
  NICKNAME_PROBLEM_TEXT,
  lockedParts,
  nicknameProblem,
  randomAvatar,
  resolveLook,
  xpForLevel,
  type AvatarConfig,
  type AvatarPart,
  type PublicPlayer,
  type Team,
} from "@maka/shared";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import type * as THREE from "three";
import { Avatar, type AvatarLook, type AvatarState } from "@/components/game/avatar/Avatar";
import { checkNickname, ensureGuest, getMe, saveAvatar, saveNickname, saveProvince } from "@/lib/api";
import { LEVEL_BONUS_EVERY, LEVEL_BONUS_MAX, PROVINCES, levelBonus, type ProvinceId } from "@maka/shared";
import { TEAM_META, getStoredSession, saveStoredSession } from "@/lib/playerSession";

const PART_LABEL: Record<AvatarPart, string> = {
  body: "Corpo",
  skin: "Pele",
  shirt: "Camisola",
  pants: "Calças",
  hat: "Chapéu",
  footwear: "Calçado",
  accent: "Cor da equipa em",
};

/** Partes que se escolhem por cor (quadradinhos); as outras são botões com nome. */
const SWATCH_PARTS = new Set<AvatarPart>(["skin", "shirt", "pants"]);

type NameState = { kind: "idle" } | { kind: "checking" } | { kind: "ok" } | { kind: "bad"; text: string };

export default function FighterEditor() {
  const [player, setPlayer] = useState<PublicPlayer | null>(null);
  const [loadError, setLoadError] = useState("");
  const [cfg, setCfg] = useState<AvatarConfig | null>(null);
  const [name, setName] = useState("");
  /** resposta da api para um nome (só conta se for o nome que está escrito) */
  const [remote, setRemote] = useState<{ name: string; ok: boolean; text?: string } | null>(null);
  const [team, setTeam] = useState<Team>("blue");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // sessão: a que já existe, ou um convidado novo com o nome guardado no browser
  useEffect(() => {
    let alive = true;
    const session = getStoredSession();
    (async () => {
      const me = (await getMe()) ?? (await ensureGuest(nicknameProblem(session.nickname) ? "" : session.nickname));
      if (!alive) return;
      setPlayer(me);
      setCfg(me.avatar);
      setName(me.nickname);
      setTeam(session.team);
    })().catch(() => alive && setLoadError("Não foi possível falar com o servidor. Tenta outra vez daqui a pouco."));
    return () => {
      alive = false;
    };
  }, []);

  // verificar o nome enquanto se escreve: as regras logo; se já é de outro, 400 ms depois de parar
  const trimmed = name.trim();
  const localProblem = player && trimmed !== player.nickname ? nicknameProblem(trimmed) : null;
  const needsRemote = !!player && trimmed !== player.nickname && !localProblem;
  useEffect(() => {
    if (!needsRemote) return;
    const t = setTimeout(() => {
      checkNickname(trimmed)
        .then((r) => setRemote({ name: trimmed, ok: r.ok, text: r.ok ? undefined : NICKNAME_PROBLEM_TEXT[r.reason ?? "taken"] }))
        .catch(() => setRemote({ name: trimmed, ok: true }));
    }, 400);
    return () => clearTimeout(t);
  }, [trimmed, needsRemote]);
  const nameState: NameState = localProblem
    ? { kind: "bad", text: NICKNAME_PROBLEM_TEXT[localProblem] }
    : !needsRemote
      ? { kind: "idle" }
      : remote?.name !== trimmed
        ? { kind: "checking" }
        : remote.ok
          ? { kind: "ok" }
          : { kind: "bad", text: remote.text ?? NICKNAME_PROBLEM_TEXT.taken };

  const level = player?.level ?? 1;
  const look = useMemo<AvatarLook | null>(() => {
    if (!cfg) return null;
    const r = resolveLook(cfg, TEAM_META[team].primaryColor);
    return { sex: r.sex, shirt: r.shirt, pants: r.pants, shoes: r.shoes, hair: r.hair, skin: r.skin, build: r.build, hat: r.hat };
  }, [cfg, team]);

  function choose(part: AvatarPart, id: string) {
    if (!cfg) return;
    const next = { ...cfg, [part]: id } as AvatarConfig;
    // tirar o chapéu com a cor da equipa no chapéu: a cor volta para a camisola
    if (next.accent === "chapeu" && next.hat === "nenhum") next.accent = "camisola";
    setCfg(next);
    setMessage(null);
  }

  async function save() {
    if (!cfg || !player) return;
    if (nameState.kind === "bad" || nameState.kind === "checking") return;
    setSaving(true);
    setMessage(null);
    try {
      let me = player;
      if (trimmed !== player.nickname) {
        const r = await saveNickname(trimmed);
        if (r === "taken" || r === "invalid") {
          setRemote({ name: trimmed, ok: false, text: NICKNAME_PROBLEM_TEXT[r === "taken" ? "taken" : "profanity"] });
          return;
        }
        me = r;
      }
      const r = await saveAvatar(cfg);
      if (r === "locked") {
        setMessage({ ok: false, text: "Há peças que ainda não desbloqueaste. Escolhe outras." });
        return;
      }
      setPlayer(r);
      setName(r.nickname);
      saveStoredSession({ nickname: me.nickname, team });
      setMessage({ ok: true, text: "Guardado! Vais aparecer assim na próxima partida." });
    } catch {
      setMessage({ ok: false, text: "Não foi possível guardar. Tenta outra vez." });
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-candongueiro-navy p-6 text-center">
        <p className="text-lg font-semibold text-text-muted">{loadError}</p>
        <Link href="/" className="font-extrabold uppercase text-accent-yellow underline">
          Voltar ao início
        </Link>
      </main>
    );
  }
  if (!player || !cfg || !look) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-candongueiro-navy font-display text-xl text-accent-yellow">
        A ABRIR O BALNEÁRIO...
      </main>
    );
  }

  const locked = lockedParts(cfg, level);
  const nextLevelXp = xpForLevel(level + 1);
  const levelXp = xpForLevel(level);
  const canSave = !saving && nameState.kind !== "bad" && nameState.kind !== "checking" && locked.length === 0;

  return (
    <main className="min-h-screen bg-candongueiro-navy text-candongueiro-white">
      <div className="candongueiro-stripe h-3 w-full" />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:flex-row md:items-start">
        {/* boneco */}
        <section className="md:sticky md:top-5 md:w-[42%]">
          <div className="flex items-center justify-between">
            <Link href="/" className="text-sm font-extrabold uppercase tracking-wider text-text-muted hover:text-candongueiro-white">
              ← Início
            </Link>
            <span className="rounded-full border-2 border-accent-yellow px-3 py-0.5 text-sm font-extrabold text-accent-yellow">
              Nível {level}
            </span>
          </div>
          <div className="relative mt-3 h-[38vh] min-h-64 overflow-hidden rounded-2xl border-3 border-candongueiro-blue bg-[radial-gradient(circle_at_50%_35%,#16407a,#071933_70%)] md:h-[460px]">
            <Canvas
              camera={{ position: [0, 1.2, 4.7], fov: 34 }}
              dpr={[1, 1.5]}
              onCreated={({ camera }) => camera.lookAt(0, 0.98, 0)}
            >
              <ambientLight intensity={1.1} />
              <directionalLight position={[2, 4, 3]} intensity={1.6} />
              <Suspense fallback={null}>
                <Turntable look={look} />
              </Suspense>
            </Canvas>
            <div className="absolute bottom-3 left-3 flex gap-2">
              {(["blue", "red"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTeam(t)}
                  aria-pressed={team === t}
                  className={`rounded-lg border-2 px-2.5 py-1 text-xs font-extrabold uppercase ${
                    team === t ? "border-white" : "border-transparent opacity-60"
                  }`}
                  style={{ backgroundColor: TEAM_META[t].primaryColor }}
                >
                  {t === "blue" ? "Azul" : "Vermelha"}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-accent-yellow"
                style={{ width: `${Math.min(100, ((player.xp - levelXp) / (nextLevelXp - levelXp)) * 100)}%` }}
              />
            </div>
            <p className="mt-1 text-xs font-semibold text-text-muted">
              {player.xp} XP · faltam {nextLevelXp - player.xp} para o nível {level + 1}
            </p>
            <p className="text-xs font-semibold text-text-muted">
              {player.kos} KOs · {player.wins} vitórias · bónus de dano do nível: +{Math.round(levelBonus(level) * 100)}%
              {levelBonus(level) < LEVEL_BONUS_MAX && ` (mais 1% a cada ${LEVEL_BONUS_EVERY} níveis)`}
            </p>
          </div>
        </section>

        {/* escolhas */}
        <section className="flex-1 space-y-5">
          <h1 className="font-display text-3xl tracking-wide text-accent-yellow">O TEU LUTADOR</h1>

          <label className="flex flex-wrap items-center gap-2 text-sm font-extrabold uppercase tracking-wider">
            Província
            <select
              value={player.province ?? ""}
              onChange={async (e) => {
                const v = e.target.value as ProvinceId | "";
                const me = await saveProvince(v || null).catch(() => null);
                if (me) setPlayer(me);
                else setMessage({ ok: false, text: "Não foi possível guardar a província." });
              }}
              className="rounded-lg border-2 border-white/20 bg-surface-card px-2 py-1 text-sm font-bold normal-case tracking-normal"
            >
              <option value="">Nenhuma</option>
              {PROVINCES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span className="text-xs font-semibold normal-case tracking-normal text-text-muted">(para os rankings)</span>
          </label>

          <div>
            <label htmlFor="fighter-name" className="text-sm font-extrabold uppercase tracking-wider">
              Nome
            </label>
            <input
              id="fighter-name"
              value={name}
              maxLength={16}
              autoComplete="off"
              onChange={(e) => {
                setName(e.target.value);
                setMessage(null);
              }}
              className="mt-1.5 w-full rounded-xl border-3 border-candongueiro-blue bg-surface-card px-4 py-2.5 text-lg font-bold outline-none focus:border-accent-yellow"
            />
            <p
              className={`mt-1 min-h-5 text-sm font-semibold ${
                nameState.kind === "bad" ? "text-accent-red" : nameState.kind === "ok" ? "text-green-400" : "text-text-muted"
              }`}
              aria-live="polite"
            >
              {nameState.kind === "bad"
                ? nameState.text
                : nameState.kind === "ok"
                  ? "Esse nome está livre."
                  : nameState.kind === "checking"
                    ? "A ver se está livre..."
                    : "3 a 16 caracteres. Ninguém mais pode ter o mesmo nome."}
            </p>
          </div>

          {(Object.keys(AVATAR_OPTIONS) as AvatarPart[]).map((part) => (
            <fieldset key={part}>
              <legend className="text-sm font-extrabold uppercase tracking-wider">{PART_LABEL[part]}</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {(AVATAR_OPTIONS[part] as readonly { id: string; label: string; level: number; color?: string }[]).map((o) => {
                  const selected = cfg[part] === o.id;
                  const isLocked = o.level > level;
                  const disabled = isLocked || (part === "accent" && o.id === "chapeu" && cfg.hat === "nenhum");
                  const title = isLocked ? `${o.label} (nível ${o.level})` : o.label;
                  if (SWATCH_PARTS.has(part)) {
                    return (
                      <button
                        key={o.id}
                        type="button"
                        title={title}
                        aria-label={title}
                        aria-pressed={selected}
                        disabled={disabled}
                        onClick={() => choose(part, o.id)}
                        className={`relative h-10 w-10 rounded-xl border-3 transition ${
                          selected ? "border-accent-yellow scale-110" : "border-white/20"
                        } ${disabled ? "cursor-not-allowed" : "hover:border-white/60"}`}
                        style={{ backgroundColor: o.color }}
                      >
                        {isLocked && (
                          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/55 text-[10px] font-extrabold">
                            N{o.level}
                          </span>
                        )}
                      </button>
                    );
                  }
                  return (
                    <button
                      key={o.id}
                      type="button"
                      title={title}
                      aria-pressed={selected}
                      disabled={disabled}
                      onClick={() => choose(part, o.id)}
                      className={`flex items-center gap-1.5 rounded-xl border-3 px-3 py-1.5 text-sm font-bold transition ${
                        selected ? "border-accent-yellow bg-accent-yellow text-text-dark" : "border-white/15 bg-surface-card"
                      } ${disabled ? "cursor-not-allowed opacity-45" : "hover:border-white/50"}`}
                    >
                      {o.color && o.id !== "nenhum" && <span className="h-3 w-3 rounded-full border border-black/30" style={{ backgroundColor: o.color }} />}
                      {o.label}
                      {isLocked && <span className="text-xs font-extrabold">· N{o.level}</span>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}

          <div className="flex flex-wrap items-center gap-3 border-t-2 border-white/10 pt-4">
            <button
              type="button"
              onClick={() => {
                setCfg(randomAvatar(level));
                setMessage(null);
              }}
              className="rounded-2xl border-b-4 border-candongueiro-blue-dark bg-candongueiro-blue px-5 py-3 font-display tracking-wide transition active:translate-y-0.5 active:border-b-0"
            >
              AO CALHAS
            </button>
            <button
              type="button"
              onClick={save}
              disabled={!canSave}
              className="rounded-2xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-6 py-3 font-display tracking-wide text-text-dark transition enabled:active:translate-y-0.5 enabled:active:border-b-0 disabled:opacity-50"
            >
              {saving ? "A GUARDAR..." : "GUARDAR"}
            </button>
            {message?.ok && (
              <Link href="/jogo" className="font-extrabold uppercase tracking-wider text-accent-yellow underline">
                Jogar agora
              </Link>
            )}
          </div>
          {message && (
            <p className={`text-sm font-semibold ${message.ok ? "text-green-400" : "text-accent-red"}`} aria-live="polite">
              {message.text}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

/** O boneco parado a rodar devagar. */
function Turntable({ look }: { look: AvatarLook }) {
  const group = useRef<THREE.Group>(null);
  const state = useRef<AvatarState>({ anim: "idle" });
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * 0.6;
  });
  return (
    <group ref={group} position={[0, -0.05, 0]}>
      <Avatar look={look} stateRef={state} />
    </group>
  );
}
