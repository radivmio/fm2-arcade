import Link from "next/link";
import type { Metadata } from "next";
import gamesData from "@/data/games.json";
import GameCatalogClient from "@/components/GameCatalogClient";

export const metadata: Metadata = {
  title: "Game Catalog — Probability Arcade",
  description: "Browse all games, mathematical concepts, and ticket rewards.",
};

export default function GameCatalogPage() {
  return (
    <div className="min-h-dvh flex flex-col">
      {/* Header */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          background: "var(--bg)",
          borderColor: "var(--border)",
        }}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="btn btn-secondary text-xs px-3.5"
            style={{ minHeight: "36px" }}
            id="catalog-back"
          >
            ← Hub
          </Link>
          <span
            className="label-caps px-3 py-1 rounded border"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--primary)",
            }}
          >
            {gamesData.length} Active Booths
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 sm:py-8 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
        {/* Hero */}
        <section className="flex flex-col gap-2 border-b pb-5" style={{ borderColor: "var(--border)" }}>
          <span className="label-caps" style={{ color: "var(--primary)" }}>
            Arcade Floor Directory
          </span>
          <h1
            className="font-arcade tracking-tight text-white"
            style={{ fontSize: "clamp(26px, 4.5vw, 38px)" }}
          >
            Game Catalog
          </h1>
          <p style={{ color: "var(--muted)", fontSize: "0.9375rem" }} className="max-w-xl">
            Explore all probability booths, underlying math concepts, entry costs, and grand ticket payouts.
          </p>
        </section>

        {/* Game Booth Cards Grid with Live Booth Status Alerts */}
        <GameCatalogClient />

        <footer className="text-center py-6 mt-auto">
          <p className="label-caps" style={{ color: "var(--dim)" }}>
            Probability Arcade · RMCHS Math Month · ₱1 = 50 Coins
          </p>
        </footer>
      </main>
    </div>
  );
}
