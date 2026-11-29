"use client";

import { useEffect, useState } from "react";

interface CountdownState {
  phaseLabel: string;
  timeText: string;
  isLive: boolean;
  accent: string;
  concluded: boolean;
}

// Event schedule: Dec 1–2, 2026, 12:30 PM – 5:00 PM (+08:00)
const PHASES = [
  {
    target: new Date("2026-12-01T12:30:00+08:00").getTime(),
    label: "DAY 1 OPENS IN",
    isLive: false,
    accent: "var(--primary)",
  },
  {
    target: new Date("2026-12-01T17:00:00+08:00").getTime(),
    label: "DAY 1 LIVE · CLOSES IN",
    isLive: true,
    accent: "var(--ok)",
  },
  {
    target: new Date("2026-12-02T12:30:00+08:00").getTime(),
    label: "DAY 2 OPENS IN",
    isLive: false,
    accent: "var(--coin)",
  },
  {
    target: new Date("2026-12-02T17:00:00+08:00").getTime(),
    label: "FINAL DAY LIVE · CLOSES IN",
    isLive: true,
    accent: "var(--secondary)",
  },
] as const;

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  if (hours > 0) return `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(mins)}m ${pad(secs)}s`;
}

function computeCountdown(now: number): CountdownState {
  for (const p of PHASES) {
    const diff = p.target - now;
    if (diff > 0) {
      return {
        phaseLabel: p.label,
        timeText: formatRemaining(diff),
        isLive: p.isLive,
        accent: p.accent,
        concluded: false,
      };
    }
  }
  return {
    phaseLabel: "DEC 1–2 EVENT CONCLUDED",
    timeText: "GG!",
    isLive: false,
    accent: "var(--muted)",
    concluded: true,
  };
}

export default function EventCountdown({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<CountdownState | null>(null);

  useEffect(() => {
    setState(computeCountdown(Date.now()));
    const timer = setInterval(() => {
      setState(computeCountdown(Date.now()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  if (!state) return null;

  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-lg border max-w-full min-w-0 ${compact ? "px-3 py-1.5" : "px-3.5 py-2"}`}
      style={{
        background: "var(--bg)",
        borderColor: state.isLive ? state.accent : "var(--border)",
      }}
    >
      <span
        className={`inline-block w-2 h-2 rounded-full shrink-0 ${state.isLive ? "animate-pulse" : ""}`}
        style={{ background: state.accent }}
        aria-hidden
      />
      <span className="label-caps truncate min-w-0" style={{ fontSize: compact ? "10px" : "11px", color: "var(--muted)" }}>
        {state.phaseLabel}
      </span>
      <span className={`font-mono font-semibold text-white shrink-0 ${compact ? "text-xs sm:text-sm" : "text-sm sm:text-base"}`}>
        {state.timeText}
      </span>
    </div>
  );
}
