"use client";

import {
  AVATAR_OPTIONS,
  LEVEL_BONUS_EVERY,
  LEVEL_BONUS_MAX,
  NICKNAME_PROBLEM_TEXT,
  PROVINCES,
  levelBonus,
  nicknameProblem,
  type AvatarConfig,
  type ProvinceId,
} from "@maka/shared";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { AvatarAnim } from "@/components/game/avatar/Avatar";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { NicknameModal } from "@/components/ui/NicknameModal";
import { checkNickname, saveProvince } from "@/lib/api";
import { TEAM_META } from "@/lib/playerSession";
import { useStudioProfile } from "@/lib/useStudioProfile";

const StudioBackdrop3D = dynamic(() => import("@/components/studio/StudioBackdrop3D"), {
  ssr: false,
});

type NameState = { kind: "idle" } | { kind: "checking" } | { kind: "ok" } | { kind: "bad"; text: string };

export function ProfileView() {
  const profile = useStudioProfile();

  const [remoteName, setRemoteName] = useState<{ name: string; ok: boolean; text?: string } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [nicknameOpen, setNicknameOpen] = useState(false);

  const [previewAnim, setPreviewAnim] = useState<AvatarAnim>("idle");
  const [actionId, setActionId] = useState(0);

  const trimmed = profile.nickname.trim();
  const baseNickname = profile.player?.nickname ?? "";
  const localProblem = trimmed && trimmed !== baseNickname ? nicknameProblem(trimmed) : null;
  const needsRemote = !!profile.player && trimmed !== baseNickname && !localProblem && trimmed.length > 0;

  useEffect(() => {
    if (!needsRemote) return;
    const t = setTimeout(() => {
      checkNickname(trimmed)
        .then((r) => setRemoteName({ name: trimmed, ok: r.ok, text: r.ok ? undefined : NICKNAME_PROBLEM_TEXT[r.reason ?? "taken"] }))
        .catch(() => setRemoteName({ name: trimmed, ok: true }));
    }, 400);
    return () => clearTimeout(t);
  }, [trimmed, needsRemote]);

  const nameState: NameState = localProblem
    ? { kind: "bad", text: NICKNAME_PROBLEM_TEXT[localProblem] }
    : !needsRemote
      ? { kind: "idle" }
      : remoteName?.name !== trimmed
        ? { kind: "checking" }
        : remoteName.ok
          ? { kind: "ok" }
          : { kind: "bad", text: remoteName.text ?? NICKNAME_PROBLEM_TEXT.taken };

  function setAccent(id: AvatarConfig["accent"]) {
    profile.setAvatarCfg((prev) => ({ ...prev, accent: id }));
    setMessage(null);
    setPreviewAnim("talk");
    setActionId((n) => n + 1);
  }

  async function handleSaveProfile() {
    if (nameState.kind === "bad" || nameState.kind === "checking") return;
    const res = await profile.saveFighter();
    setMessage({
      ok: res.ok,
      text: res.ok ? "Perfil guardado com sucesso!" : res.message,
    });
  }

  const canSave = !profile.saving && nameState.kind !== "bad" && nameState.kind !== "checking";

  return (
    <div className="studio-backdrop-left relative flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white">
      <StudioBackdrop3D
        look={profile.look}
        previewAnim={previewAnim}
        actionId={actionId}
        stageSide="left"
      />

      <StudioTopBar
        active="perfil"
        level={profile.level}
        xp={profile.xp}
        nickname={profile.nickname}
        team={profile.team}
        portrait={profile.selectedPreset?.portrait}
        lockerDirty={profile.isDirty}
        onOpenNickname={() => setNicknameOpen(true)}
      />

      <main className="pointer-events-none relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 items-center gap-6 px-4 py-4 sm:px-8 lg:grid-cols-[0.95fr_1.05fr]">
        {/* Esquerda: espaço para o lutador 3D */}
        <div className="min-h-[230px] lg:min-h-[440px]" />

        {/* Direita: Carreira + Identidade + Equipa */}
        <section className="pointer-events-auto space-y-5">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
              Carreira &amp; Identidade
            </p>
            <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white sm:text-5xl">
              {profile.nickname || "CONVIDADO"}
            </h1>
          </div>

          {/* Estatísticas de Carreira */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: "Nível", value: String(profile.level), accent: "text-accent-yellow" },
              { label: "KOs Totais", value: String(profile.player?.kos ?? 0), accent: "text-white" },
              { label: "Vitórias", value: String(profile.player?.wins ?? 0), accent: "text-white" },
              { label: "Bónus Dano", value: `+${profile.bonusPct}%`, accent: "text-[#7CC4FF]" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-2xl bg-[#041236]/75 p-3 backdrop-blur-md">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/65">{stat.label}</p>
                <p className={`mt-1 font-display text-2xl italic ${stat.accent}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {/* Barra de XP */}
          <div className="rounded-2xl bg-[#041236]/75 p-4 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-accent-yellow">{profile.xp.toLocaleString("pt-PT")} XP</span>
              <span className="text-white/75">
                Faltam {Math.max(0, profile.nextLevelXp - profile.xp)} XP para NV {profile.level + 1}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-accent-yellow transition-all" style={{ width: `${profile.xpProgress}%` }} />
            </div>
            {levelBonus(profile.level) < LEVEL_BONUS_MAX && (
              <p className="mt-1.5 text-[11px] font-semibold text-white/65">
                +1% de dano em combate a cada {LEVEL_BONUS_EVERY} níveis (máximo +{Math.round(LEVEL_BONUS_MAX * 100)}%).
              </p>
            )}
          </div>

          {/* Formulário de Perfil e Equipa */}
          <div className="space-y-4 rounded-2xl bg-[#041236]/75 p-4 backdrop-blur-md sm:p-5">
            <div>
              <label htmlFor="profile-nickname" className="text-xs font-extrabold uppercase tracking-wider text-white/75">
                Nickname Único
              </label>
              <input
                id="profile-nickname"
                value={profile.nickname}
                maxLength={16}
                autoComplete="off"
                onChange={(e) => {
                  profile.setNickname(e.target.value);
                  setMessage(null);
                }}
                className="mt-1.5 w-full rounded-xl bg-[#020B24]/80 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:ring-2 focus:ring-accent-yellow"
              />
              <p
                aria-live="polite"
                className={`mt-1 min-h-4 text-xs font-semibold ${
                  nameState.kind === "bad"
                    ? "text-accent-red"
                    : nameState.kind === "ok"
                      ? "text-emerald-300"
                      : "text-white/65"
                }`}
              >
                {nameState.kind === "bad"
                  ? nameState.text
                  : nameState.kind === "ok"
                    ? "Esse nome está livre."
                    : nameState.kind === "checking"
                      ? "A ver se está livre..."
                      : "3 a 16 caracteres. Único para todos os jogadores."}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-extrabold uppercase tracking-wider text-white/75">
                  Província (Rankings)
                </span>
                <select
                  value={profile.player?.province ?? ""}
                  disabled={!profile.player}
                  onChange={async (e) => {
                    if (!profile.player) return;
                    const v = e.target.value as ProvinceId | "";
                    const me = await saveProvince(v || null).catch(() => null);
                    if (me) {
                      profile.setPlayer(me);
                      setMessage({ ok: true, text: "Província atualizada!" });
                    } else {
                      setMessage({ ok: false, text: "Não foi possível guardar a província." });
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl bg-[#020B24]/80 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  <option value="">Nenhuma</option>
                  {PROVINCES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-white/75">
                  Equipa Preferida
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {(["blue", "red"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => profile.updateTeam(t)}
                      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold uppercase transition ${
                        profile.team === t
                          ? "bg-[#DCEBFF] text-[#05163B] shadow"
                          : "bg-[#020B24]/80 text-white/80 hover:bg-white/15"
                      }`}
                    >
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: TEAM_META[t].primaryColor }} />
                      {t === "blue" ? "Azul" : "Vermelha"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-white/75">
                Onde aparece a cor da equipa
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {AVATAR_OPTIONS.accent.map((o) => {
                  const selected = profile.avatarCfg.accent === o.id;
                  const disabled = o.id === "chapeu" && profile.avatarCfg.hat === "nenhum";
                  return (
                    <button
                      key={o.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => setAccent(o.id)}
                      className={`rounded-xl px-3 py-2 text-xs font-extrabold uppercase tracking-wide transition ${
                        selected
                          ? "bg-[#FFD100] text-[#05163B]"
                          : "bg-[#020B24]/75 text-white/85 hover:bg-white/15"
                      } ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
                    >
                      {o.id === "chapeu" ? "Chapéu" : o.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={!canSave}
                className="rounded-xl bg-[#FFD100] px-6 py-2.5 font-display text-sm italic tracking-wider text-[#05163B] shadow-lg transition hover:bg-[#ffe033] disabled:opacity-50"
              >
                {profile.saving ? "A GUARDAR..." : "GUARDAR PERFIL"}
              </button>
              <Link
                href="/balneario"
                className="rounded-xl bg-[#DCEBFF] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] hover:bg-white"
              >
                Abrir Balneário
              </Link>
            </div>

            {message && (
              <p
                aria-live="polite"
                className={`rounded-xl px-3 py-2 text-xs font-bold ${
                  message.ok ? "bg-emerald-500/20 text-emerald-200" : "bg-accent-red/25 text-rose-200"
                }`}
              >
                {message.text}
              </p>
            )}
          </div>
        </section>
      </main>

      <StudioBottomBar
        left={<span className="text-white/75">Arrastar à esquerda: Rodar 3D</span>}
        right={
          <Link href="/" className="text-accent-yellow hover:underline">
            Voltar ao Lobby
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
