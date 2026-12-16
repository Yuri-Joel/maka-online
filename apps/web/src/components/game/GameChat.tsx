"use client";

import { CHAT_MAX_LEN, type ChatChannel, type Team } from "@maka/shared";
import { useEffect, useRef, useState } from "react";
import { ChatIcon, CloseIcon, SendIcon } from "@/components/icons/MakaIcons";
import { TEAM_META } from "@/lib/playerSession";

export interface GameFeedEntry {
  id: string;
  kind: "system" | "room" | "team";
  sender?: string;
  team?: Team;
  text: string;
  ts: number;
}

const QUICK_CALLOUTS = ["Bora!", "Ajuda!", "Polícia!", "Água!", "Boa!"] as const;

interface GameChatProps {
  entries: GameFeedEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSend: (text: string, channel: ChatChannel) => void;
  teamChatEnabled: boolean;
  isTouch: boolean;
  onFocusChange?: (focused: boolean) => void;
}

function Badge({ kind }: { kind: GameFeedEntry["kind"] }) {
  if (kind === "system") {
    return (
      <span className="mr-1.5 inline-block rounded bg-accent-yellow/25 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-accent-yellow">
        Sistema
      </span>
    );
  }
  if (kind === "team") {
    return (
      <span className="mr-1.5 inline-block rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
        Equipa
      </span>
    );
  }
  return (
    <span className="mr-1.5 inline-block rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
      Sala
    </span>
  );
}

function FeedLine({ entry }: { entry: GameFeedEntry }) {
  return (
    <div className="text-xs leading-snug text-candongueiro-white/95">
      <Badge kind={entry.kind} />
      {entry.sender && (
        <span
          className="mr-1 font-extrabold"
          style={{
            color: entry.team ? (entry.team === "blue" ? "#60a5fa" : "#fb7185") : TEAM_META.blue.secondaryColor,
          }}
        >
          {entry.sender}:
        </span>
      )}
      <span className="font-semibold text-white/90">{entry.text}</span>
    </div>
  );
}

export function GameChat({
  entries,
  open,
  onOpenChange,
  onSend,
  teamChatEnabled,
  isTouch,
  onFocusChange,
}: GameChatProps) {
  const [channel, setChannel] = useState<ChatChannel>("room");
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const effectiveChannel: ChatChannel = teamChatEnabled ? channel : "room";

  // Foca o input ao abrir o chat e desce para a mensagem mais recente
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      if (!isTouch) inputRef.current?.focus();
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, 30);
    return () => clearTimeout(t);
  }, [open, isTouch]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries.length, open]);

  function submitText(raw: string) {
    const cleaned = raw.trim().slice(0, CHAT_MAX_LEN);
    if (!cleaned) return;
    onSend(cleaned, effectiveChannel);
    setText("");
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitText(text);
    inputRef.current?.blur();
    onFocusChange?.(false);
    if (!isTouch) onOpenChange(false);
  }

  // Modo telemóvel: botão flutuante afastado do joystick, abre gaveta sobreposta ao tocar
  if (isTouch) {
    return (
      <>
        {!open && (
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            aria-label="Abrir chat"
            className="pointer-events-auto fixed left-3 top-[6.6rem] z-20 flex items-center gap-1.5 rounded-xl border-2 border-accent-yellow/75 bg-[#051024]/85 px-2.5 py-1.5 text-xs font-extrabold uppercase tracking-wider text-candongueiro-white shadow-lg backdrop-blur-md"
          >
            <ChatIcon className="h-4 w-4 text-accent-yellow" />
            <span>Chat</span>
          </button>
        )}

        {open && (
          <div className="pointer-events-auto fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-2xl border-2 border-accent-yellow bg-[#051024]/95 p-3 shadow-2xl backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ChatIcon className="h-4 w-4 text-accent-yellow" />
                <span className="font-display text-sm tracking-wider text-accent-yellow">CHAT DA SALA</span>
                {teamChatEnabled && (
                  <button
                    type="button"
                    onClick={() => setChannel((c) => (c === "room" ? "team" : "room"))}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                      effectiveChannel === "team" ? "bg-emerald-500/30 text-emerald-200" : "bg-sky-500/30 text-sky-200"
                    }`}
                  >
                    {effectiveChannel === "team" ? "Só Equipa" : "Sala Toda"}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Fechar chat"
                className="rounded-lg bg-white/10 p-1 text-white"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <div ref={scrollRef} className="studio-scroll max-h-36 space-y-1.5 overflow-y-auto pr-1">
              {entries.length === 0 ? (
                <p className="text-xs font-semibold text-white/55">Sem mensagens ainda. Manda um toque aos amigos!</p>
              ) : (
                entries.map((e) => <FeedLine key={e.id} entry={e} />)
              )}
            </div>

            <div className="mt-2 flex flex-wrap gap-1">
              {QUICK_CALLOUTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitText(q)}
                  className="rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-extrabold text-candongueiro-white active:bg-accent-yellow active:text-text-dark"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleFormSubmit} className="mt-2 flex gap-1.5">
              <input
                ref={inputRef}
                type="text"
                maxLength={CHAT_MAX_LEN}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onFocus={() => onFocusChange?.(true)}
                onBlur={() => onFocusChange?.(false)}
                placeholder={effectiveChannel === "team" ? "Falar com a equipa..." : "Falar com a sala..."}
                className="min-w-0 flex-1 rounded-xl border border-white/20 bg-candongueiro-navy px-3 py-1.5 text-xs font-bold text-white placeholder:text-white/45 focus:border-accent-yellow focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Enviar mensagem"
                className="rounded-xl bg-accent-yellow px-3 py-1.5 text-text-dark"
              >
                <SendIcon className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </>
    );
  }

  // Modo Desktop (canto inferior esquerdo fiel à imagem de referência)
  const previewEntries = entries.slice(-3);

  return (
    <div className="pointer-events-auto fixed bottom-3 left-3 z-20 w-[min(92vw,370px)]">
      {!open ? (
        <div className="overflow-hidden rounded-tr-2xl rounded-tl-xl rounded-br-xl border-r-2 border-t-2 border-accent-yellow/60 bg-[#051024]/82 shadow-2xl backdrop-blur-md">
          <div className="space-y-1 px-3 py-2">
            {previewEntries.length === 0 ? (
              <p className="text-xs font-semibold text-white/60">
                Prime <span className="rounded bg-white/15 px-1 font-extrabold text-accent-yellow">T</span> para falar com a sala
              </p>
            ) : (
              previewEntries.map((e) => <FeedLine key={e.id} entry={e} />)
            )}
          </div>
          <div className="flex items-center justify-between border-t border-white/10 bg-black/30 px-3 py-1">
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-accent-yellow hover:underline"
            >
              <ChatIcon className="h-3.5 w-3.5" />
              Abrir Chat (T)
            </button>
            <div className="flex items-center gap-1">
              {QUICK_CALLOUTS.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitText(q)}
                  className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-extrabold text-white/85 transition hover:bg-accent-yellow hover:text-text-dark"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-tr-2xl rounded-tl-xl rounded-br-xl border-2 border-accent-yellow/80 bg-[#051024]/90 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-white/10 bg-black/35 px-3 py-1.5">
            <div className="flex items-center gap-2">
              <ChatIcon className="h-3.5 w-3.5 text-accent-yellow" />
              <span className="font-display text-xs tracking-wider text-accent-yellow">CHAT &amp; EVENTOS</span>
              {teamChatEnabled && (
                <button
                  type="button"
                  onClick={() => setChannel((c) => (c === "room" ? "team" : "room"))}
                  className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase transition ${
                    effectiveChannel === "team"
                      ? "bg-emerald-500/30 text-emerald-200"
                      : "bg-sky-500/30 text-sky-200"
                  }`}
                >
                  {effectiveChannel === "team" ? "Equipa" : "Sala"}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onFocusChange?.(false);
                onOpenChange(false);
              }}
              aria-label="Minimizar chat"
              className="rounded px-1.5 py-0.5 text-xs font-extrabold text-white/70 hover:bg-white/10 hover:text-white"
            >
              Esc ✕
            </button>
          </div>

          <div ref={scrollRef} className="studio-scroll max-h-40 space-y-1.5 overflow-y-auto px-3 py-2">
            {entries.length === 0 ? (
              <p className="text-xs font-semibold text-white/55">Ainda não há mensagens na sala.</p>
            ) : (
              entries.map((e) => <FeedLine key={e.id} entry={e} />)
            )}
          </div>

          <div className="flex flex-wrap gap-1 border-t border-white/10 px-3 py-1.5">
            {QUICK_CALLOUTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => submitText(q)}
                className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-extrabold text-white/90 transition hover:bg-accent-yellow hover:text-text-dark"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleFormSubmit} className="flex gap-1.5 border-t border-white/10 bg-black/30 p-2">
            <input
              ref={inputRef}
              type="text"
              maxLength={CHAT_MAX_LEN}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={() => onFocusChange?.(true)}
              onBlur={() => onFocusChange?.(false)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  inputRef.current?.blur();
                  onFocusChange?.(false);
                  onOpenChange(false);
                }
              }}
              placeholder={effectiveChannel === "team" ? "Mensagem para a equipa..." : "Mensagem para todos..."}
              className="min-w-0 flex-1 rounded-lg border border-white/20 bg-candongueiro-navy/90 px-2.5 py-1 text-xs font-bold text-white placeholder:text-white/45 focus:border-accent-yellow focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Enviar mensagem"
              className="rounded-lg bg-accent-yellow px-2.5 py-1 text-text-dark transition hover:brightness-105"
            >
              <SendIcon className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
