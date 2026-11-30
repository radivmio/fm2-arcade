"use client";

import { useEffect, useState } from "react";
import { useCatalog } from "@/lib/useCatalog";
import { subscribeBoothStatuses, BoothStatus, subscribeBoothQueues, BoothQueue } from "@/lib/cards";

const STATUS_META: Record<BoothStatus, { label: string; color: string; bg: string; border: string }> = {
  open: { label: "🟢 Open", color: "var(--ok)", bg: "rgba(34, 197, 94, 0.1)", border: "rgba(34, 197, 94, 0.35)" },
  busy: { label: "🔥 Busy", color: "var(--coin)", bg: "rgba(245, 158, 11, 0.1)", border: "rgba(245, 158, 11, 0.35)" },
  break: { label: "⏸ On Break", color: "var(--err)", bg: "rgba(239, 68, 68, 0.1)", border: "rgba(239, 68, 68, 0.35)" },
};

const QUEUE_META: Record<BoothQueue, { label: string; color: string; bg: string; border: string }> = {
  empty: { label: "✨ No Line", color: "var(--ok)", bg: "rgba(34, 197, 94, 0.08)", border: "rgba(34, 197, 94, 0.3)" },
  short: { label: "👥 Short Line", color: "var(--coin)", bg: "rgba(245, 158, 11, 0.08)", border: "rgba(245, 158, 11, 0.3)" },
  long: { label: "⏳ Long Line", color: "var(--err)", bg: "rgba(239, 68, 68, 0.08)", border: "rgba(239, 68, 68, 0.3)" },
};

export default function GameCatalogClient() {
  const { games: gamesData } = useCatalog();
  const [boothStatuses, setBoothStatuses] = useState<Record<string, BoothStatus>>({});
  const [boothQueues, setBoothQueues] = useState<Record<string, BoothQueue>>({});

  useEffect(() => {
    const unsub = subscribeBoothStatuses(setBoothStatuses);
    const unsubQ = subscribeBoothQueues(setBoothQueues);
    return () => {
      unsub();
      unsubQ();
    };
  }, []);

  const alerts = gamesData
    .map((g) => ({ ...g, status: boothStatuses[g.id] ?? "open" }))
    .filter((g) => g.status === "break" || g.status === "busy");

  return (
    <>
      {alerts.length > 0 && (
        <section
          className="rounded-xl px-4 py-3 flex flex-wrap items-center gap-2 border"
          style={{ background: "rgba(245, 158, 11, 0.08)", borderColor: "rgba(245, 158, 11, 0.35)" }}
        >
          <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
            Live Booth Line Alerts:
          </span>
          <div className="flex flex-wrap gap-2 text-xs font-mono">
            {alerts.map((a) => {
              const meta = STATUS_META[a.status];
              return (
                <span
                  key={a.id}
                  className="px-2 py-0.5 rounded border"
                  style={{ background: meta.bg, color: meta.color, borderColor: meta.border }}
                >
                  {a.name}: {meta.label}
                </span>
              );
            })}
          </div>
        </section>
      )}

      {/* Game Booth Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {gamesData.map((game) => {
          const mathConcept = (game as { mathConcept?: string }).mathConcept;
          const oncePerCard = (game as { oncePerCard?: boolean }).oncePerCard;
          const status = boothStatuses[game.id] ?? "open";
          const meta = STATUS_META[status];
          const queue = boothQueues[game.id] ?? "empty";
          const qMeta = QUEUE_META[queue];
          return (
            <article
              key={game.id}
              className="rounded-2xl overflow-hidden flex flex-col justify-between shadow-xl transition-transform hover:-translate-y-0.5"
              style={{
                background: "linear-gradient(180deg, #161922 0%, #101116 100%)",
                border: `1px solid ${game.color}44`,
                opacity: status === "break" ? 0.78 : 1,
              }}
            >
              <div className="h-1.5 w-full" style={{ backgroundColor: game.color }} />

              <div className="p-5 flex flex-col gap-3 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: game.color, boxShadow: `0 0 8px ${game.color}` }}
                    />
                    <h2 className="font-arcade text-lg text-white truncate">{game.name}</h2>
                  </div>

                  <span
                    className="font-mono font-bold text-xs px-2.5 py-1 rounded-md border shrink-0"
                    style={{ background: "#090a0d", color: "var(--coin)", borderColor: "rgba(245, 158, 11, 0.35)" }}
                  >
                    {game.cost} COINS
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="label-caps px-2 py-0.5 rounded border"
                    style={{ fontSize: "10px", background: meta.bg, color: meta.color, borderColor: meta.border }}
                  >
                    {meta.label}
                  </span>
                  {status !== "break" && (
                    <span
                      className="label-caps px-2 py-0.5 rounded border"
                      style={{ fontSize: "10px", background: qMeta.bg, color: qMeta.color, borderColor: qMeta.border }}
                    >
                      {qMeta.label}
                    </span>
                  )}
                  {mathConcept && (
                    <span
                      className="label-caps px-2 py-0.5 rounded border"
                      style={{ fontSize: "10px", background: "#090a0d", color: game.color, borderColor: `${game.color}40` }}
                    >
                      {mathConcept}
                    </span>
                  )}
                  {oncePerCard && (
                    <span
                      className="label-caps px-2 py-0.5 rounded border"
                      style={{ fontSize: "10px", background: "#090a0d", color: "var(--secondary)", borderColor: "rgba(251, 113, 133, 0.4)" }}
                    >
                      1× Per Card
                    </span>
                  )}
                </div>

                <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                  {game.description && game.description.trim().length > 0
                    ? game.description
                    : "Description coming soon."}
                </p>
              </div>

              <div
                className="px-5 py-3 border-t flex items-center justify-between text-xs"
                style={{ borderColor: "rgba(255, 255, 255, 0.08)", background: "#090a0d" }}
              >
                <div className="flex items-center gap-2">
                  <span className="label-caps" style={{ color: "var(--dim)" }}>Grand Win</span>
                  <span className="font-mono font-bold text-sm" style={{ color: "var(--secondary)" }}>
                    +{game.rewards.grand} TIX
                  </span>
                </div>
                <span className="label-caps font-mono" style={{ color: "var(--dim)" }}>#{game.id.toUpperCase()}</span>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
