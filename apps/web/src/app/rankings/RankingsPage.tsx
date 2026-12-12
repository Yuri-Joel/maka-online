"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  PROVINCES,
  provinceName,
  type ProvinceId,
  type RankingEntry,
  type RankingMetric,
  type RankingPeriod,
  type RankingResponse,
} from "@maka/shared";
import { getMe, getRankings, saveProvince } from "@/lib/api";

const PERIOD_LABEL: Record<RankingPeriod, string> = { week: "Esta semana", all: "Sempre" };
const METRIC_LABEL: Record<RankingMetric, string> = { kos: "KOs", xp: "XP" };

export default function RankingsPage() {
  const [period, setPeriod] = useState<RankingPeriod>("week");
  const [by, setBy] = useState<RankingMetric>("kos");
  const [province, setProvince] = useState<ProvinceId | "">("");
  const [data, setData] = useState<RankingResponse | null>(null);
  const [failed, setFailed] = useState(false);
  /** a minha província (para a escolher se ainda não tenho) */
  const [mine, setMine] = useState<{ loggedIn: boolean; province: string | null }>({ loggedIn: false, province: null });

  useEffect(() => {
    let alive = true;
    getMe()
      .then((me) => alive && setMine({ loggedIn: !!me, province: me?.province ?? null }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    getRankings({ period, by, ...(province ? { province } : {}) })
      .then((r) => {
        if (!alive) return;
        setData(r);
        setFailed(false);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [period, by, province]);

  async function chooseMyProvince(p: ProvinceId) {
    const me = await saveProvince(p).catch(() => null);
    if (me) setMine({ loggedIn: true, province: me.province });
  }

  const loading = !data && !failed;
  const meOutsideTop = data?.me && !data.entries.some((e) => e.playerId === data.me!.playerId);

  return (
    <main className="flex min-h-screen flex-col bg-candongueiro-navy text-candongueiro-white">
      <div className="candongueiro-stripe h-3 w-full shrink-0" />
      <div className="mx-auto w-full max-w-xl flex-1 px-4 py-6">
        <Link href="/" className="text-sm font-extrabold uppercase tracking-wider text-text-muted hover:text-candongueiro-white">
          ← Início
        </Link>
        <h1 className="mt-3 font-display text-4xl tracking-wide text-accent-yellow">RANKINGS</h1>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Toggle options={["week", "all"] as const} value={period} labels={PERIOD_LABEL} onChange={setPeriod} />
          <Toggle options={["kos", "xp"] as const} value={by} labels={METRIC_LABEL} onChange={setBy} />
          <select
            aria-label="Província"
            value={province}
            onChange={(e) => setProvince(e.target.value as ProvinceId | "")}
            className="rounded-xl border-2 border-white/20 bg-candongueiro-navy px-3 py-2 text-sm font-bold"
          >
            <option value="">Angola toda</option>
            {PROVINCES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {mine.loggedIn && !mine.province && (
          <label className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border-2 border-accent-yellow/50 bg-accent-yellow/10 px-3 py-2 text-sm font-bold">
            De que província és? Assim apareces no ranking dela.
            <select
              defaultValue=""
              onChange={(e) => e.target.value && chooseMyProvince(e.target.value as ProvinceId)}
              className="rounded-lg border-2 border-white/20 bg-candongueiro-navy px-2 py-1"
            >
              <option value="" disabled>
                Escolher
              </option>
              {PROVINCES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="mt-5 rounded-2xl border-2 border-white/15 bg-white/5 p-2">
          {loading && <p className="p-3 font-semibold text-text-muted">A carregar...</p>}
          {failed && <p className="p-3 font-semibold text-accent-red">Não foi possível falar com o servidor. Tenta outra vez daqui a pouco.</p>}
          {data && data.entries.length === 0 && (
            <p className="p-3 font-semibold text-text-muted">
              {period === "week" ? "Ninguém pontuou esta semana. Ainda vais a tempo de ser o primeiro." : "Ainda ninguém pontuou."}
            </p>
          )}
          {data && data.entries.length > 0 && (
            <ol className="space-y-0.5">
              {data.entries.map((e) => (
                <Row key={e.playerId} e={e} by={data.by} mine={e.playerId === data.me?.playerId} />
              ))}
              {meOutsideTop && (
                <>
                  <li className="px-3 text-center text-text-muted">⋯</li>
                  <Row e={data.me!} by={data.by} mine />
                </>
              )}
            </ol>
          )}
        </div>
        {data?.since && (
          <p className="mt-2 text-xs font-semibold text-text-muted">
            A semana recomeça à segunda-feira, à meia-noite de Luanda.
          </p>
        )}
      </div>
    </main>
  );
}

function Row({ e, by, mine }: { e: RankingEntry; by: RankingMetric; mine: boolean }) {
  return (
    <li className={`flex items-center gap-3 rounded-xl px-3 py-2 ${mine ? "bg-accent-yellow/15" : ""}`}>
      <span className={`w-8 text-right font-display text-lg ${e.rank <= 3 ? "text-accent-yellow" : "text-text-muted"}`}>{e.rank}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-extrabold">{e.nickname}</span>
        <span className="block text-xs font-semibold text-text-muted">
          Nível {e.level}
          {e.province ? ` · ${provinceName(e.province)}` : ""}
        </span>
      </span>
      <span className="font-display text-lg text-candongueiro-white">
        {e.value} <span className="text-xs text-text-muted">{METRIC_LABEL[by]}</span>
      </span>
    </li>
  );
}

function Toggle<T extends string>({
  options,
  value,
  labels,
  onChange,
}: {
  options: readonly T[];
  value: T;
  labels: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-white/5 p-1">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          onClick={() => onChange(o)}
          className={`rounded-lg px-3 py-1.5 text-sm font-extrabold uppercase tracking-wide transition ${
            value === o ? "bg-candongueiro-blue text-candongueiro-white" : "text-text-muted hover:text-candongueiro-white"
          }`}
        >
          {labels[o]}
        </button>
      ))}
    </div>
  );
}
