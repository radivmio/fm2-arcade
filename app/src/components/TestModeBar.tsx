"use client";

import { useEffect, useState } from "react";
import { isTestMode, setTestMode, seedTestMockData } from "@/lib/cards";

export default function TestModeBar() {
  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState(false);
  const [isTv, setIsTv] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    setActive(isTestMode());
    try {
      const params = new URLSearchParams(window.location.search);
      setIsTv(params.get("tv") === "1");
    } catch {}
  }, []);

  if (!mounted) return null;
  if (isTv && !active) return null;

  async function handleSeed() {
    setSeeding(true);
    setMsg(null);
    try {
      const count = await seedTestMockData();
      setMsg(`Seeded ${count} mock players (TEST-01..TEST-0${count})`);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : "Failed to seed");
    } finally {
      setSeeding(false);
    }
  }

  if (active) {
    return (
      <div
        className="w-full border-t px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 z-40"
        style={{
          background: "linear-gradient(90deg, rgba(167, 139, 250, 0.2), rgba(245, 158, 11, 0.16))",
          borderColor: "rgba(167, 139, 250, 0.55)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="label-caps px-2 py-0.5 rounded font-bold"
            style={{ background: "rgba(167, 139, 250, 0.28)", color: "#e9d5ff", fontSize: "10px" }}
          >
            🧪 TEST MODE ACTIVE
          </span>
          <span className="text-xs text-white">
            Using isolated mock data (<code className="font-mono">test_*</code>). Real event data is untouched.
          </span>
          {msg && (
            <span className="text-xs font-mono" style={{ color: "var(--ok)" }}>
              · {msg}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="btn btn-secondary text-xs px-3"
            style={{ minHeight: "32px" }}
          >
            {seeding ? "Seeding…" : "Seed Mock Players"}
          </button>
          <button
            type="button"
            onClick={() => setTestMode(false)}
            className="btn btn-coin text-xs px-3"
            style={{ minHeight: "32px" }}
          >
            Exit Test Mode
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full border-t px-4 py-2 flex items-center justify-between gap-3 text-xs"
      style={{
        background: "#090a0d",
        borderColor: "rgba(255, 255, 255, 0.06)",
        color: "var(--dim)",
      }}
    >
      <span>Probability Arcade · Live Mode</span>
      <button
        type="button"
        onClick={() => setTestMode(true)}
        className="px-2.5 py-1 rounded border text-[11px] font-mono cursor-pointer transition-colors hover:text-white"
        style={{
          background: "rgba(167, 139, 250, 0.08)",
          borderColor: "rgba(167, 139, 250, 0.28)",
          color: "var(--purple)",
        }}
      >
        🧪 Switch to Test Mode
      </button>
    </div>
  );
}
