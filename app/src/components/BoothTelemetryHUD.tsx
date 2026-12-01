"use client";

import { useMemo } from "react";
import gamesData from "@/data/games.json";
import rewardsData from "@/data/rewards.json";
import { ArcadeAnalytics, ArcadeCard, getGameAnalytics } from "@/lib/cards";

interface GameEntry {
  id: string;
  name: string;
  mathConcept?: string;
  cost: number;
}

interface RewardEntry {
  id: string;
  stock?: number;
}

export default function BoothTelemetryHUD({
  analytics,
  cards,
  inventory,
}: {
  analytics: Partial<ArcadeAnalytics>;
  cards: ArcadeCard[];
  inventory?: Record<string, number>;
}) {
  const { rows, totalPlays, topBooth, ticketLiability, stockCoverPct, todayIso } = useMemo(() => {
    const games = gamesData as GameEntry[];
    const computed = games
      .map((g, idx) => {
        const stats = getGameAnalytics(analytics, g);
        const avgTix = stats.plays > 0 ? stats.ticketsAwarded / stats.plays : 0;
        return {
          slot: `B-${String(idx + 1).padStart(2, "0")}`,
          id: g.id,
          name: g.name,
          mathConcept: g.mathConcept ?? "Probability",
          plays: stats.plays,
          coinsSpent: stats.coinsSpent,
          ticketsAwarded: stats.ticketsAwarded,
          avgTix,
        };
      })
      .sort((a, b) => b.plays - a.plays);

    const playsSum = analytics.totalPlays ?? computed.reduce((s, r) => s + r.plays, 0);

    const liability = cards
      .filter((c) => c.name && !c.frozen)
      .reduce((sum, c) => sum + (c.tickets || 0), 0);

    const rewards = rewardsData as RewardEntry[];
    const totalInitialStock = rewards.reduce((s, r) => s + (r.stock ?? 0), 0);
    const totalRemainingStock = rewards.reduce(
      (s, r) => s + (inventory?.[r.id] ?? r.stock ?? 0),
      0
    );
    const coverPct =
      totalInitialStock > 0
        ? Math.round((totalRemainingStock / totalInitialStock) * 1000) / 10
        : 100;

    return {
      rows: computed,
      totalPlays: playsSum,
      topBooth: computed[0] ?? null,
      ticketLiability: liability,
      stockCoverPct: coverPct,
      todayIso: new Date().toISOString().slice(0, 10),
    };
  }, [analytics, cards, inventory]);

  return (
    <section
      aria-label="Booth Odds Telemetry HUD"
      className="relative w-full bg-[var(--surface)] text-[var(--text)] border border-[var(--raised)] rounded-[2px] overflow-hidden"
      style={{
        fontFamily: "var(--font-mono)",
        backgroundImage:
          "linear-gradient(to right, rgba(122, 78, 45, 0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(122, 78, 45, 0.03) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      }}
    >
      {/* L-shaped corner brackets */}
      <span aria-hidden className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-[var(--ok)]" />
      <span aria-hidden className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-[var(--ok)]" />
      <span aria-hidden className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-[var(--ok)]" />
      <span aria-hidden className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-[var(--ok)]" />

      {/* Hairline top status bar with subtle scanlines */}
      <header
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-[var(--raised)] text-[11px] uppercase tracking-[0.08em]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(122, 78, 45, 0.04) 0px, rgba(122, 78, 45, 0.04) 1px, transparent 1px, transparent 3px)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-block w-2 h-2 bg-[var(--ok)] shrink-0" aria-hidden />
          <span className="text-[var(--ok)] font-semibold truncate">HUD // LIVE VARIANCE</span>
          <span className="text-[var(--muted)] hidden sm:inline">|</span>
          <span className="text-[var(--muted)] hidden sm:inline">DATE: {todayIso}</span>
        </div>
        <div className="flex items-center gap-3 text-[var(--muted)] shrink-0">
          <span className="hidden md:inline">SOURCE: FIRESTORE ONSNAPSHOT</span>
          <span className="text-[var(--text)]">N = {totalPlays.toLocaleString()} ROUNDS</span>
        </div>
      </header>

      {/* Asymmetric 70 / 30 split */}
      <div className="grid grid-cols-1 lg:grid-cols-10">
        {/* LEFT (70%): Dense tabular variance stream */}
        <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-[var(--raised)] bg-[var(--surface)]/90 min-w-0">
          <div className="px-4 pt-5 pb-3 border-b border-[var(--raised)] flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.08em] text-[var(--muted)] mb-1">
                +--- OBSERVED BOOTH THROUGHPUT &amp; PAYOUTS ---+
              </p>
              <h2
                className="text-xl sm:text-2xl font-bold tracking-[-0.03em] leading-[1.05] text-[var(--text)]"
                style={{ fontFamily: "var(--font-arcade)" }}
              >
                House Edge Doesn&apos;t Lie Over {totalPlays.toLocaleString()} Plays
              </h2>
            </div>
            <span className="text-[11px] text-[var(--ok)] shrink-0 font-semibold">
              [{rows.length} BOOTHS ONLINE]
            </span>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[var(--raised)] bg-[var(--surface)] text-[var(--muted)] uppercase tracking-[0.06em] text-[10px] sticky top-0">
                  <th className="px-3 py-2">Slot</th>
                  <th className="px-3 py-2">Booth</th>
                  <th className="px-3 py-2 text-right">Plays</th>
                  <th className="px-3 py-2 text-right">Coins</th>
                  <th className="px-3 py-2 text-right">Tix Out</th>
                  <th className="px-3 py-2 text-right">Avg/Play</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const highTraffic = row.plays > 0 && topBooth && row.plays >= topBooth.plays * 0.75;
                  return (
                    <tr
                      key={row.id}
                      className="border-b border-[var(--raised)]/70 hover:bg-[var(--surface)] transition-colors"
                      style={{ backgroundColor: idx % 2 === 1 ? "rgba(200, 150, 62, 0.45)" : "transparent" }}
                    >
                      <td className="px-3 py-2 text-[var(--muted)] whitespace-nowrap">{row.slot}</td>
                      <td className="px-3 py-2 text-[var(--text)] font-medium max-w-[200px]">
                        <div className="truncate" title={row.name}>
                          {row.name}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right text-[var(--text)] whitespace-nowrap">
                        {row.plays.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right text-[var(--muted)] whitespace-nowrap">
                        {row.coinsSpent.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right text-[var(--text)] whitespace-nowrap">
                        {row.ticketsAwarded.toLocaleString()}
                      </td>
                      <td
                        className="px-3 py-2 text-right font-semibold whitespace-nowrap"
                        style={{ color: highTraffic ? "var(--ok)" : "var(--muted)" }}
                      >
                        {row.avgTix.toFixed(1)} tix
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="px-4 py-2.5 text-[11px] text-[var(--muted)] leading-relaxed">
            Small-sample streaks are noise, not a broken rig; observed payout averages converge toward expected value once booth traffic clears 300 rounds.
          </p>
        </div>

        {/* RIGHT (30%): Uneven-density diagnostic rail with rotated label */}
        <aside className="lg:col-span-3 bg-[var(--surface)] flex min-w-0">
          {/* Rotated index rail */}
          <div
            aria-hidden
            className="w-7 shrink-0 border-r border-[var(--raised)] flex items-center justify-center text-[9px] uppercase tracking-[0.14em] text-[var(--muted)] select-none"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            SYS.DIAG // 0x4F
          </div>

          <div className="flex-1 p-5 flex flex-col justify-between gap-5 min-w-0">
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-[0.08em] text-[var(--muted)] block mb-1">
                Ticket Liability
              </span>
              <div
                className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-none text-[var(--ok)] tabular-nums truncate"
                style={{ fontFamily: "var(--font-arcade)" }}
              >
                {ticketLiability.toLocaleString()}
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-2">
                Unredeemed tickets on active passes as of {todayIso}.
              </p>
            </div>

            <div className="border-t border-dashed border-[var(--raised)] pt-3 text-[11px] space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--muted)]">PRIZE STOCK COVER</span>
                <span className="text-[var(--text)] font-semibold shrink-0">{stockCoverPct.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--muted)]">SYNC TRANSPORT</span>
                <span className="text-[var(--ok)] font-semibold shrink-0">FIRESTORE LIVE</span>
              </div>
            </div>

            <div className="border border-[var(--raised)] bg-[var(--surface)] px-2.5 py-2 text-[10px] text-[var(--muted)] tracking-[0.04em] truncate">
              {topBooth && topBooth.plays > 0
                ? `TICKER // ${topBooth.slot} LEADS AT ${topBooth.plays.toLocaleString()} PLAYS`
                : "TICKER // AWAITING FIRST RECORDED ROUND"}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
