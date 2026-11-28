"use client";

import { useEffect, useState } from "react";
import { subscribeEventBanner, EventBanner, BannerAccent } from "@/lib/cards";

const ACCENT_MAP: Record<BannerAccent, { color: string; bg: string; border: string }> = {
  primary: { color: "var(--primary)", bg: "rgba(0, 240, 255, 0.14)", border: "rgba(0, 240, 255, 0.45)" },
  coin: { color: "var(--coin)", bg: "rgba(255, 184, 0, 0.14)", border: "rgba(255, 184, 0, 0.45)" },
  secondary: { color: "var(--secondary)", bg: "rgba(255, 0, 127, 0.14)", border: "rgba(255, 0, 127, 0.45)" },
  ok: { color: "var(--ok)", bg: "rgba(57, 255, 20, 0.14)", border: "rgba(57, 255, 20, 0.45)" },
};

export default function LiveBannerStrip() {
  const [banner, setBanner] = useState<EventBanner | null>(null);

  useEffect(() => {
    const unsub = subscribeEventBanner(setBanner);
    return () => unsub();
  }, []);

  const mult = banner?.ticketMultiplier ?? 1;
  const hasMultiplier = mult > 1;
  const hasBanner = Boolean(banner?.active && banner.title.trim());

  if (!banner || (!hasBanner && !hasMultiplier)) return null;

  const theme = ACCENT_MAP[hasBanner ? banner.accent : "secondary"] ?? ACCENT_MAP.coin;

  return (
    <div
      className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 animate-panel-in"
      style={{
        background: theme.bg,
        border: `1px solid ${theme.border}`,
        boxShadow: `0 0 24px -10px ${theme.color}`,
      }}
      role="status"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
          style={{ background: theme.color }}
          aria-hidden
        />
        {hasMultiplier && (
          <span
            className="label-caps px-2 py-0.5 rounded shrink-0"
            style={{
              background: "rgba(255, 0, 127, 0.24)",
              color: "var(--secondary)",
              border: "1px solid rgba(255, 0, 127, 0.55)",
            }}
          >
            ⚡ {mult}× TICKETS
          </span>
        )}
        <span className="font-arcade text-sm sm:text-base text-white truncate">
          {hasBanner ? banner.title : `HAPPY HOUR: ${mult}× Tickets on All Booths!`}
        </span>
      </div>
      {(hasBanner ? banner.subtitle : "Play any booth now for boosted ticket payouts") && (
        <span className="font-mono text-xs font-semibold" style={{ color: theme.color }}>
          {hasBanner ? banner.subtitle : "Play any booth now for boosted ticket payouts"}
        </span>
      )}
    </div>
  );
}
