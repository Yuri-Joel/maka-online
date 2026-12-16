"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { NICKNAME_PROBLEM_TEXT, nicknameProblem, type Team } from "@maka/shared";
import { useEffect, useState } from "react";
import { CloseIcon } from "@/components/icons/MakaIcons";
import { saveNickname } from "@/lib/api";
import { saveStoredSession } from "@/lib/playerSession";

interface NicknameModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialNickname: string;
  initialTeam: Team;
  onSaved: (nickname: string, team: Team) => void;
}

export function NicknameModal({
  open,
  onOpenChange,
  initialNickname,
  initialTeam,
  onSaved,
}: NicknameModalProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [team, setTeam] = useState<Team>(initialTeam);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setNickname(initialNickname);
      setTeam(initialTeam);
      setError("");
    }
  }, [open, initialNickname, initialTeam]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = nickname.trim();
    const problem = nicknameProblem(cleaned);
    if (problem) {
      setError(NICKNAME_PROBLEM_TEXT[problem]);
      return;
    }
    // o nome é único: a api diz se já é de outro jogador
    setBusy(true);
    try {
      const r = await saveNickname(cleaned);
      if (r === "taken" || r === "invalid") {
        setError(NICKNAME_PROBLEM_TEXT[r === "taken" ? "taken" : "profanity"]);
        return;
      }
    } catch {
      setError("Não foi possível falar com o servidor. Tenta outra vez.");
      return;
    } finally {
      setBusy(false);
    }
    saveStoredSession({ nickname: cleaned, team });
    onSaved(cleaned, team);
    onOpenChange(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border-4 border-candongueiro-white bg-surface-card p-6 shadow-2xl focus:outline-none">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="font-display text-2xl tracking-wide text-accent-yellow">
                NOME DE CONVIDADO
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-base font-medium text-text-muted">
                Entrada rápida sem conta. Escolhe o teu apelido.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Fechar"
              className="rounded-lg border-2 border-white/20 p-1.5 text-candongueiro-white hover:bg-white/10"
            >
              <CloseIcon className="h-5 w-5" />
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <div>
              <label
                htmlFor="guest-nickname"
                className="block text-sm font-bold uppercase tracking-wider text-candongueiro-white"
              >
                O teu Nickname
              </label>
              <input
                id="guest-nickname"
                type="text"
                maxLength={16}
                autoFocus
                placeholder="Ex: Zé da Fila"
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (error) setError("");
                }}
                className="mt-2 w-full rounded-xl border-3 border-candongueiro-blue bg-candongueiro-navy px-4 py-3 text-xl font-bold text-candongueiro-white placeholder:text-slate-400 focus:border-accent-yellow focus:outline-none"
              />
              {error && (
                <p className="mt-1.5 text-sm font-bold text-accent-red">
                  {error}
                </p>
              )}
            </div>

            <p className="text-sm font-semibold text-candongueiro-white/75">
              Sem equipas azul ou vermelha: joga sozinho ou com o teu grupo (cria-o em Grupos).
            </p>

            <button
              type="submit"
              disabled={busy}
              className="w-full disabled:opacity-60 rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-5 py-3.5 font-display text-lg tracking-wide text-text-dark transition active:translate-y-0.5 active:border-b-0"
            >
              {busy ? "A GUARDAR..." : "GUARDAR E CONTINUAR"}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
