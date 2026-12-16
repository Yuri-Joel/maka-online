"use client";
import type { GameMode, MapId } from "@maka/shared";

/** Dentro do jogo: convidar amigos para a sala actual, ou partilhar o link. */
import { useState } from "react";
import { FriendsPanel } from "@/components/social/FriendsPanel";

export function InviteSheet({
  roomCode,
  roomId,
  mode,
  mapId,
  onClose,
}: {
  roomCode: string;
  roomId?: string;
  mode?: GameMode;
  mapId: MapId;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const ridQuery = roomId ? `&rid=${encodeURIComponent(roomId)}` : "";
  const modeQuery = mode ? `&mode=${mode}` : "";
  const mapQuery = mapId !== "bairro" ? `&map=${mapId}` : "";
  const link = `${window.location.origin}/jogo?room=${roomCode}${ridQuery}${modeQuery}${mapQuery}`;

  async function share() {
    const text = `Bora na maka! Entra na minha sala ${roomCode} do Maka Online:`;
    if (navigator.share) {
      await navigator.share({ title: "Maka Online", text, url: link }).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(`${text} ${link}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const waUrl = `https://wa.me/?text=${encodeURIComponent(`Bora na maka! Entra na minha sala ${roomCode}: ${link}`)}`;

  return (
    <div className="absolute inset-0 z-40 flex items-start justify-center bg-black/55 p-3 pt-14" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Convidar amigos"
        className="max-h-[85vh] w-[min(94vw,440px)] overflow-y-auto rounded-2xl border-2 border-accent-yellow bg-candongueiro-navy/95 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl tracking-wide text-accent-yellow">CONVIDAR PARA {roomCode}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} className="px-2 text-2xl font-bold text-white/70">
            ×
          </button>
        </div>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={share}
            className="flex-1 rounded-xl border-b-4 border-emerald-800 bg-emerald-600 px-4 py-2.5 font-extrabold uppercase tracking-wide text-white active:translate-y-0.5 active:border-b-0"
          >
            {copied ? "Link copiado!" : "Partilhar link"}
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border-b-4 border-green-900 bg-[#25D366] px-4 py-2.5 text-center font-extrabold uppercase tracking-wide text-[#051024] active:translate-y-0.5 active:border-b-0"
          >
            WhatsApp
          </a>
        </div>
        <div className="mt-4">
          <FriendsPanel room={{ code: roomCode, mapId }} />
        </div>
      </div>
    </div>
  );
}
