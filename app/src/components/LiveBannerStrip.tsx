"use client";

import { useEffect, useState } from "react";
import { subscribeEventBanner, EventBanner, BannerAccent } from "@/lib/cards";

const ACCENT_MAP: Record<BannerAccent, { color: string; bg: string; border: string }> = {
  primary: { color: "var(--primary-text)", bg: "rgba(245, 166, 35, 0.08)", border: "rgba(245, 166, 35, 0.35)" },
  coin: { color: "var(--coin-text)", bg: "rgba(245, 166, 35, 0.08)", border: "rgba(245, 166, 35, 0.35)" },
  secondary: { color: "var(--secondary-text)", bg: "rgba(192, 57, 43, 0.08)", border: "rgba(192, 57, 43, 0.35)" },
  ok: { color: "var(--ok)", bg: "rgba(46, 125, 50, 0.08)", border: "rgba(46, 125, 50, 0.35)" },
};

interface StripSlide {
  key: string;
  accent: BannerAccent;
  title: string;
  subtitle?: string;
}

export default function LiveBannerStrip({ grand = false }: { grand?: boolean }) {
  const [banner, setBanner] = useState<EventBanner | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const unsub = subscribeEventBanner(setBanner);
    return () => unsub();
  }, []);

  const mult = banner?.ticketMultiplier ?? 1;
  const playDisc = banner?.playDiscountPercent ?? 0;
  const prizeDisc = banner?.prizeDiscountPercent ?? 0;

  const slides: StripSlide[] = [];
  if (banner?.active && banner.title.trim()) {
    slides.push({
      key: "banner",
      accent: banner.accent,
      title: banner.title,
      subtitle: banner.subtitle || undefined,
    });
  }
  if (mult > 1) {
    slides.push({
      key: "multiplier",
      accent: "secondary",
      title: `⚡ HAPPY HOUR: ${mult}× Tickets on All Booths`,
      subtitle: "Boosted ticket payouts active",
    });
  }
  if (playDisc > 0) {
    slides.push({
      key: "playDisc",
      accent: playDisc >= 100 ? "ok" : "coin",
      title:
        playDisc >= 100
          ? "🎮 FREE PLAY ACTIVE ON ALL BOOTHS!"
          : `🪙 ${playDisc}% OFF ALL GAME BOOTHS!`,
      subtitle: "Global booth discount active",
    });
  }
  if (prizeDisc > 0) {
    slides.push({
      key: "prizeDisc",
      accent: "ok",
      title: `🎁 PRIZE COUNTER SALE: ${prizeDisc}% OFF ALL PRIZES!`,
      subtitle: "Discounted ticket redemption active",
    });
  }

  useEffect(() => {
    if (slides.length <= 1) return;
    const id = setInterval(() => {
      setSlideIdx((i) => i + 1);
    }, 5000);
    return () => clearInterval(id);
  }, [slides.length]);

  if (slides.length === 0) return null;

  const current = slides[slideIdx % slides.length];
  const theme = ACCENT_MAP[current.accent] ?? ACCENT_MAP.coin;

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
        <span className={`font-arcade text-text truncate min-w-0 ${grand ? "text-lg sm:text-xl" : "text-sm sm:text-base"}`}>
          {current.title}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0 max-w-[45%] min-w-0">
        {current.subtitle && (
          <span className={`font-mono font-semibold truncate ${grand ? "text-xs sm:text-sm" : "text-xs"}`} style={{ color: theme.color }}>
            {current.subtitle}
          </span>
        )}
        {slides.length > 1 && (
          <div className="flex items-center gap-1.5 pl-2.5 border-l shrink-0" style={{ borderColor: "rgba(200, 150, 62, 0.14)" }}>
            {slides.map((s, idx) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSlideIdx(idx)}
                className="relative w-2 h-2 rounded-full transition-[transform,background-color] cursor-pointer after:absolute after:inset-[-6px]"
                style={{
                  background: s.key === current.key ? "var(--text)" : "rgba(200, 150, 62, 0.28)",
                  transform: s.key === current.key ? "scale(1.3)" : "scale(1)",
                }}
                title={s.title}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


