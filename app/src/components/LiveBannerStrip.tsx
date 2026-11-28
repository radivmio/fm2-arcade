"use client";

import { useEffect, useState } from "react";
import { subscribeEventBanner, EventBanner, BannerAccent } from "@/lib/cards";

const ACCENT_MAP: Record<BannerAccent, { color: string; bg: string; border: string }> = {
  primary: { color: "var(--primary)", bg: "rgba(56, 189, 248, 0.08)", border: "rgba(56, 189, 248, 0.35)" },
  coin: { color: "var(--coin)", bg: "rgba(245, 158, 11, 0.08)", border: "rgba(245, 158, 11, 0.35)" },
  secondary: { color: "var(--secondary)", bg: "rgba(251, 113, 133, 0.08)", border: "rgba(251, 113, 133, 0.35)" },
  ok: { color: "var(--ok)", bg: "rgba(34, 197, 94, 0.08)", border: "rgba(34, 197, 94, 0.35)" },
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
      className="rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 border animate-panel-in"
      style={{
        background: theme.bg,
        borderColor: theme.border,
      }}
      role="status"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="w-2 h-2 rounded-full animate-pulse shrink-0"
          style={{ background: theme.color }}
          aria-hidden
        />
        {hasMultiplier && (
          <span
            className="label-caps px-2 py-0.5 rounded shrink-0"
            style={{
              background: "rgba(251, 113, 133, 0.16)",
              color: "var(--secondary)",
              border: "1px solid rgba(251, 113, 133, 0.4)",
            }}
          >
            {mult}× TICKETS
          </span>
        )}
        <span className="font-arcade text-sm sm:text-base text-white truncate">
          {hasBanner ? banner.title : `HAPPY HOUR: ${mult}× Tickets on All Booths`}
        </span>
      </div>
      {(hasBanner ? banner.subtitle : "Boosted ticket payouts active") && (
        <span className="font-mono text-xs font-medium" style={{ color: theme.color }}>
          {hasBanner ? banner.subtitle : "Boosted ticket payouts active"}
        </span>
      )}
    </div>
  );
}
