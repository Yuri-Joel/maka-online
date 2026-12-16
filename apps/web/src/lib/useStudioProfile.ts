"use client";

import {
  DEFAULT_AVATAR,
  levelBonus,
  lockedParts,
  nicknameProblem,
  xpForLevel,
  type AvatarConfig,
  type PublicPlayer,
  type Team,
} from "@maka/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AvatarLook } from "@/components/game/avatar/Avatar";
import { ensureGuest, getMe, saveAvatar, saveNickname } from "@/lib/api";
import {
  findAvatarPreset,
  getStoredAvatarPresetId,
  matchAvatarPreset,
  saveStoredAvatarPresetId,
  type AvatarPreset,
} from "@/lib/avatarCatalog";
import { avatarLookFromConfig } from "@/lib/avatarLook";
import { TEAM_META, getStoredSession, saveStoredSession } from "@/lib/playerSession";

export type SaveFighterResult =
  | { ok: true; player: PublicPlayer }
  | { ok: false; reason: "locked" | "taken" | "invalid" | "offline" | "error"; message: string };

export function useStudioProfile() {
  const [player, setPlayer] = useState<PublicPlayer | null>(null);
  const [avatarCfg, setAvatarCfg] = useState<AvatarConfig>(DEFAULT_AVATAR);
  const [savedAvatarCfg, setSavedAvatarCfg] = useState<AvatarConfig>(DEFAULT_AVATAR);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [nickname, setNickname] = useState("");
  const [team, setTeamState] = useState<Team>("blue");
  const [saving, setSaving] = useState(false);

  const applyServerPlayer = useCallback((me: PublicPlayer, storedTeam: Team, storedPresetId: string | null) => {
    setPlayer(me);
    setAvatarCfg(me.avatar);
    setSavedAvatarCfg(me.avatar);
    const matched = findAvatarPreset(storedPresetId) ?? matchAvatarPreset(me.avatar);
    setSelectedPresetId(matched?.id ?? null);
    if (me.nickname) {
      setNickname(me.nickname);
      saveStoredSession({ nickname: me.nickname, team: storedTeam });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const session = getStoredSession();
    const storedPresetId = getStoredAvatarPresetId();

    (async () => {
      await Promise.resolve();
      if (!alive) return;
      setNickname(session.nickname);
      setTeamState(session.team);
      if (storedPresetId) setSelectedPresetId(storedPresetId);

      const existing = await getMe();
      const me = existing ?? (await ensureGuest(nicknameProblem(session.nickname) ? "" : session.nickname));
      if (!alive) return;
      applyServerPlayer(me, session.team, storedPresetId);
    })().catch(() => {
      // Modo visual local caso a API esteja desligada
    });

    return () => {
      alive = false;
    };
  }, [applyServerPlayer]);

  const refreshMe = useCallback(async () => {
    const me = await getMe().catch(() => null);
    if (me) {
      applyServerPlayer(me, team, getStoredAvatarPresetId());
    }
  }, [applyServerPlayer, team]);

  const updateTeam = useCallback(
    (next: Team) => {
      setTeamState(next);
      saveStoredSession({ nickname: nickname.trim(), team: next });
    },
    [nickname],
  );

  const applyPreset = useCallback((preset: AvatarPreset) => {
    setAvatarCfg(preset.config);
    setSelectedPresetId(preset.id);
    saveStoredAvatarPresetId(preset.id);
  }, []);

  const updateNicknameAndTeam = useCallback((savedName: string, savedTeam: Team) => {
    setNickname(savedName);
    setTeamState(savedTeam);
    saveStoredSession({ nickname: savedName, team: savedTeam });
    getMe()
      .then((me) => {
        if (me) {
          setPlayer(me);
          setAvatarCfg(me.avatar);
          setSavedAvatarCfg(me.avatar);
        }
      })
      .catch(() => {});
  }, []);

  const level = player?.level ?? 1;
  const xp = player?.xp ?? 0;
  const levelXp = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  const xpProgress = Math.min(100, Math.max(0, ((xp - levelXp) / Math.max(1, nextLevelXp - levelXp)) * 100));
  const bonusPct = Math.round(levelBonus(level) * 100);
  const isDirty = useMemo(
    () => JSON.stringify(avatarCfg) !== JSON.stringify(savedAvatarCfg),
    [avatarCfg, savedAvatarCfg],
  );

  const selectedPreset = useMemo(
    () => findAvatarPreset(selectedPresetId) ?? matchAvatarPreset(savedAvatarCfg),
    [selectedPresetId, savedAvatarCfg],
  );

  const look = useMemo<AvatarLook>(
    () => avatarLookFromConfig(avatarCfg, TEAM_META[team].primaryColor, selectedPreset),
    [avatarCfg, team, selectedPreset],
  );

  const saveFighter = useCallback(
    async (overrideNickname?: string, overrideAvatar?: AvatarConfig): Promise<SaveFighterResult> => {
      const targetName = (overrideNickname ?? nickname).trim();
      const targetAvatar = overrideAvatar ?? avatarCfg;
      if (lockedParts(targetAvatar, level).length > 0) {
        return { ok: false, reason: "locked", message: "Há peças que ainda não desbloqueaste." };
      }

      if (!player) {
        if (targetName && !nicknameProblem(targetName)) {
          saveStoredSession({ nickname: targetName, team });
        }
        return {
          ok: false,
          reason: "offline",
          message: "Servidor indisponível neste momento. Equipa guardada localmente.",
        };
      }

      setSaving(true);
      try {
        let current = player;
        if (targetName && targetName !== player.nickname) {
          const nickRes = await saveNickname(targetName);
          if (nickRes === "taken") {
            return { ok: false, reason: "taken", message: "Esse nome já está a ser usado por outro jogador." };
          }
          if (nickRes === "invalid") {
            return { ok: false, reason: "invalid", message: "Nome inválido. Usa 3 a 16 caracteres." };
          }
          current = nickRes;
        }

        const avatarRes = await saveAvatar(targetAvatar);
        if (avatarRes === "locked") {
          return { ok: false, reason: "locked", message: "Há peças que ainda não desbloqueaste." };
        }
        saveStoredSession({ nickname: current.nickname, team });
        setPlayer(avatarRes);
        setNickname(avatarRes.nickname);
        setAvatarCfg(targetAvatar);
        setSavedAvatarCfg(targetAvatar);
        return { ok: true, player: avatarRes };
      } catch {
        return { ok: false, reason: "error", message: "Não foi possível guardar no servidor. Tenta outra vez." };
      } finally {
        setSaving(false);
      }
    },
    [avatarCfg, level, nickname, player, team],
  );

  return {
    player,
    setPlayer,
    avatarCfg,
    setAvatarCfg,
    savedAvatarCfg,
    setSavedAvatarCfg,
    selectedPreset,
    selectedPresetId,
    setSelectedPresetId,
    applyPreset,
    nickname,
    setNickname,
    team,
    updateTeam,
    updateNicknameAndTeam,
    saving,
    saveFighter,
    refreshMe,
    isDirty,
    level,
    xp,
    levelXp,
    nextLevelXp,
    xpProgress,
    bonusPct,
    look,
  };
}
