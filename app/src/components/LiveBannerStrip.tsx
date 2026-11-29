"use client";

import { useEffect, useState } from "react";
import { subscribeEventBanner, EventBanner, BannerAccent } from "@/lib/cards";

const ACCENT_MAP: Record<BannerAccent, { color: string; bg: string; border: string }> = {
  primary: { color: "var(--primary)", bg: "rgba(56, 189, 248, 0.08)", border: "rgba(56, 189, 248, 0.35)" },
  coin: { color: "var(--coin)", bg: "rgba(245, 158, 11, 0.08)", border: "rgba(245, 158, 11, 0.35)" },
  secondary: { color: "var(--secondary)", bg: "rgba(251, 113, 133, 0.08)", border: "rgba(251, 113, 133, 0.35)" },
  ok: { color: "var(--ok)", bg: "rgba(34, 197, 94, 0.08)", border: "rgba(34, 197, 94, 0.35)" },
};

export default function LiveBannerStrip({ grand = false }: { grand?: boolean }) {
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
      className={`${grand ? "rounded-xl px-5 py-2.5 border-2 flex-nowrap" : "rounded-lg px-4 py-3 border flex-wrap"} flex items-center justify-between gap-2 animate-panel-in shrink-0 min-w-0`}
      style={{
        background: theme.bg,
        borderColor: theme.border,
        ...(grand ? { boxShadow: `0 0 28px -8px ${theme.color}` } : {}),
      }}
      role="status"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span
          className={`${grand ? "w-2.5 h-2.5" : "w-2 h-2"} rounded-full animate-pulse shrink-0`}
          style={{ background: theme.color }}
          aria-hidden
        />
        {hasMultiplier && (
          <span
            className={`label-caps px-2.5 py-0.5 rounded shrink-0 ${grand ? "text-xs" : ""}`}
            style={{
              background: "rgba(251, 113, 133, 0.18)",
              color: "var(--secondary)",
              border: "1px solid rgba(251, 113, 133, 0.5)",
            }}
          >
            ⚡ {mult}× TICKETS
          </span>
        )}
        <span className={`font-arcade text-white truncate min-w-0 ${grand ? "text-lg sm:text-xl" : "text-sm sm:text-base"}`}>
          {hasBanner ? banner.title : `HAPPY HOUR: ${mult}× Tickets on All Booths`}
        </span>
      </div>
      {(hasBanner ? banner.subtitle : "Boosted ticket payouts active") && (
        <span className={`font-mono font-semibold truncate max-w-[40%] shrink-0 ${grand ? "text-xs sm:text-sm" : "text-xs"}`} style={{ color: theme.color }}>
          {hasBanner ? banner.subtitle : "Boosted ticket payouts active"}
        </span>
      )}
    </div>
  );
}
