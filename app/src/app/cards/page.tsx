"use client";

import { useState, useEffect } from "react";
import QRCode from "react-qr-code";
import Link from "next/link";
import { createBlankCard, subscribeCardCounts } from "@/lib/cards";
import HostLock from "@/components/HostLock";
import gamesData from "@/data/games.json";

const CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function shortId(): string {
  return Array.from({ length: 8 }, () =>
    CHARSET[Math.floor(Math.random() * CHARSET.length)]
  ).join("");
}

interface GeneratedCard {
  id: string;
  saved: boolean;
}

const GAME_COLORS = gamesData.map((g) => g.color);

export default function CardsPage() {
  const [count, setCount] = useState(4);
  const [cards, setCards] = useState<GeneratedCard[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [registeredCount, setRegisteredCount] = useState<number | null>(null);
  const [totalCount, setTotalCount] = useState<number | null>(null);

  useEffect(() => {
    const unsub = subscribeCardCounts(({ total, registered }) => {
      setTotalCount(total);
      setRegisteredCount(registered);
    });
    return () => unsub();
  }, []);

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), ok ? 3500 : 5000);
  }

  function generate() {
    setCards(Array.from({ length: count }, () => ({ id: shortId(), saved: false })));
  }

  async function saveToFirestore() {
    setSaving(true);
    try {
      await Promise.all(cards.map((c) => createBlankCard(c.id)));
      setCards((prev) => prev.map((c) => ({ ...c, saved: true })));
      showToast(`${cards.length} card${cards.length > 1 ? "s" : ""} saved. Ready to print.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setSaving(false);
    }
  }

  function handlePrint() {
    const qrHtmlMap: Record<string, string> = {};
    cards.forEach((card) => {
      const container = document.querySelector<HTMLElement>(
        `[data-qr-container="${card.id}"]`
      );
      const svgEl = container?.querySelector("svg");
      if (svgEl) {
        const clone = svgEl.cloneNode(true) as SVGElement;
        clone.setAttribute("width", "84");
        clone.setAttribute("height", "84");
        clone.removeAttribute("style");
        qrHtmlMap[card.id] = clone.outerHTML;
      }
    });

    const cardsHtml = cards
      .map((card, i) => {
        const accent = GAME_COLORS[i % GAME_COLORS.length];
        const qrSvg = qrHtmlMap[card.id] ?? `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84"><rect width="84" height="84" fill="#eee"/></svg>`;
        const groupedId = card.id.toUpperCase();

        return `
<div class="wrap">
  <div class="card" style="--a:${accent}">
    <div class="stripe"></div>
    <div class="body">
      <div class="left">
        <p class="p1">PROBABILITY</p>
        <p class="p2" style="color:${accent};text-shadow:0 0 8px ${accent}88;">ARCADE</p>
        <p class="sub">₱1 = 50 COINS</p>
        <div class="dots">
          <i class="dot" style="background:#ffb800"></i>
          <i class="dot" style="background:#ff007f"></i>
          <i class="dot" style="background:${accent}"></i>
        </div>
      </div>
      <div class="right">
        <div class="qr-wrap">${qrSvg}</div>
        <p class="cid">${groupedId}</p>
      </div>
    </div>
    <div class="foot">
      <span class="badge" style="color:${accent};border-color:${accent}88;background:${accent}22">PLAYER PASS</span>
      <span class="tagline">BEAT THE ODDS · KNOW THE MATH</span>
    </div>
  </div>
</div>`;
      })
      .join("");

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Probability Arcade — Player Passes</title>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@600;700&family=Plus+Jakarta+Sans:wght@600;700&family=Space+Grotesk:wght@700&display=swap" rel="stylesheet"/>
  <style>
    *, *::before, *::after {
      box-sizing: border-box; margin: 0; padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page { size: A4 portrait; margin: 8mm; }
    body { background: #fff; font-family: 'Plus Jakarta Sans', sans-serif; }
    .grid { display: grid; grid-template-columns: repeat(2, 85.6mm); gap: 8mm; }
    .wrap { break-inside: avoid; page-break-inside: avoid; }
    .card {
      width: 85.6mm;
      height: 54mm;
      background-color: #0a0b10;
      border: 1.5px solid var(--a);
      border-radius: 3.5mm;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .stripe { height: 2.5mm; background-color: var(--a); flex-shrink: 0; }
    .body { flex: 1; display: flex; align-items: center; padding: 2.5mm 4mm; gap: 3mm; }
    .left { flex: 1; display: flex; flex-direction: column; gap: 0.6mm; }
    .p1 { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 9pt; color: #ffffff; letter-spacing: -0.02em; line-height: 1.1; }
    .p2 { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 9pt; letter-spacing: -0.02em; line-height: 1.1; }
    .sub { font-family: 'JetBrains Mono', monospace; font-size: 5.5pt; color: #a0a6c2; margin-top: 1.5mm; font-weight: 600; letter-spacing: 0.08em; }
    .dots { display: flex; gap: 1.5mm; margin-top: 2mm; }
    .dot { display: inline-block; width: 2.2mm; height: 2.2mm; border-radius: 50%; font-style: normal; }
    .right { display: flex; flex-direction: column; align-items: center; gap: 1.5mm; }
    .qr-wrap { background: #fff; padding: 1.8mm; border-radius: 1.5mm; line-height: 0; }
    .qr-wrap svg { display: block; }
    .cid { font-family: 'JetBrains Mono', monospace; font-size: 7.5pt; color: #ffffff; letter-spacing: 0.14em; font-weight: 700; text-align: center; }
    .foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 1.5mm 4mm;
      background-color: #12131c;
      border-top: 1px solid #25283d;
      flex-shrink: 0;
    }
    .badge {
      font-family: 'JetBrains Mono', monospace;
      font-size: 5pt;
      font-weight: 700;
      letter-spacing: 0.1em;
      padding: 0.7mm 2mm;
      border: 1px solid;
      border-radius: 1mm;
      display: inline-block;
    }
    .tagline {
      font-family: 'Plus Jakarta Sans', sans-serif;
      font-size: 5pt;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: #a0a6c2;
      text-transform: uppercase;
    }
  </style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
  <script>
    (document.fonts ? document.fonts.ready : Promise.resolve())
      .then(function() { setTimeout(function() { window.print(); }, 400); });
  <\/script>
</body>
</html>`;

    const pw = window.open("", "_blank", "width=900,height=700");
    if (!pw) {
      showToast("Pop-ups blocked — allow pop-ups and try again.", false);
      return;
    }
    pw.document.open();
    pw.document.write(html);
    pw.document.close();
  }

  const allSaved = cards.length > 0 && cards.every((c) => c.saved);

  return (
    <HostLock screenTitle="Card Generator" screenKey="cards">
      <div
        className="min-h-dvh flex flex-col relative"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(34, 197, 94, 0.13), transparent 70%)",
        }}
      >
      {toast && (
        <div
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md animate-panel-in flex items-center gap-2 pointer-events-none"
          style={{
            background: toast.ok ? "rgba(34, 197, 94, 0.16)" : "rgba(239, 68, 68, 0.2)",
            border: `1px solid ${toast.ok ? "var(--ok)" : "var(--err)"}`,
            color: toast.ok ? "var(--ok)" : "var(--err)",
            maxWidth: "calc(100vw - 2rem)",
          }}
          role="status"
        >
          <span>{toast.ok ? "✓" : "⚠"}</span>
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Hardware Header */}
      <header
        className="sticky top-[45px] z-30 border-b backdrop-blur-md"
        style={{
          background: "rgba(9, 10, 13, 0.88)",
          borderColor: "rgba(34, 197, 94, 0.28)",
        }}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="btn btn-secondary text-xs px-3.5"
            style={{ minHeight: "38px" }}
            id="cards-back"
          >
            ← Hub
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }}
            />
            <span className="font-arcade text-sm sm:text-base text-white truncate tracking-wide">
              CARD <span style={{ color: "var(--ok)" }}>GENERATOR</span>
            </span>
          </div>
          <span
            className="label-caps px-2.5 py-1 rounded-lg font-mono shrink-0"
            style={{
              background: "#090a0d",
              border: "1px solid rgba(34, 197, 94, 0.35)",
              color: "var(--ok)",
            }}
          >
            CR80 Print
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
        {/* Database Counter */}
        <div className="grid grid-cols-2 gap-3 max-w-xl">
          <div
            className="flex flex-col gap-1 px-4 py-3.5 rounded-xl"
            style={{ background: "#090a0d", border: "1px solid rgba(56, 189, 248, 0.3)" }}
          >
            <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
              In Database
            </span>
            <span
              className="font-mono font-bold text-2xl sm:text-3xl"
              style={{ color: totalCount === null ? "var(--dim)" : "var(--primary)" }}
            >
              {totalCount === null ? "—" : totalCount}
            </span>
            <span className="text-xs" style={{ color: "var(--dim)" }}>
              cards saved
            </span>
          </div>
          <div
            className="flex flex-col gap-1 px-4 py-3.5 rounded-xl"
            style={{ background: "#090a0d", border: "1px solid rgba(34, 197, 94, 0.3)" }}
          >
            <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
              Registered
            </span>
            <span
              className="font-mono font-bold text-2xl sm:text-3xl"
              style={{ color: registeredCount === null ? "var(--dim)" : "var(--ok)" }}
            >
              {registeredCount === null ? "—" : registeredCount}
            </span>
            <span className="text-xs" style={{ color: "var(--dim)" }}>
              with player names
            </span>
          </div>
        </div>

        {/* Batch Pass Encoder Chassis */}
        <section
          className="rounded-2xl overflow-hidden max-w-xl shadow-2xl"
          style={{
            background: "linear-gradient(180deg, #111c17 0%, #101116 100%)",
            border: "1px solid rgba(34, 197, 94, 0.35)",
          }}
        >
          <div
            className="px-5 py-3 flex items-center justify-between border-b"
            style={{
              background: "rgba(34, 197, 94, 0.08)",
              borderColor: "rgba(34, 197, 94, 0.22)",
            }}
          >
            <span className="label-caps" style={{ color: "var(--ok)" }}>
              🃏 Batch Pass Encoder
            </span>
            <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
              UUID v4 · QR
            </span>
          </div>
          <div className="p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="cards-count" className="label-caps" style={{ color: "var(--muted)" }}>
              Number of cards (1 – 100)
            </label>
            <input
              id="cards-count"
              type="number"
              min={1}
              max={100}
              value={count}
              onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value))))}
              className="w-full px-4 py-3 text-base font-mono"
            />
          </div>

          <button
            id="cards-generate-btn"
            className="btn btn-primary w-full active:scale-[0.97]"
            onClick={generate}
            style={{ minHeight: "48px" }}
          >
            Generate Cards
          </button>

          {cards.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                id="cards-save-btn"
                className="btn btn-secondary w-full active:scale-[0.97]"
                onClick={saveToFirestore}
                disabled={saving || allSaved}
                style={{ minHeight: "48px" }}
              >
                {saving ? "Saving…" : allSaved ? "✓ Saved" : "Save to Firebase"}
              </button>
              <button
                id="cards-print-btn"
                className="btn btn-coin w-full active:scale-[0.97]"
                onClick={handlePrint}
                disabled={!allSaved}
                style={{ minHeight: "48px" }}
                title={!allSaved ? "Save to Firebase before printing" : ""}
              >
                Print Cards
              </button>
            </div>
          )}

          {cards.length > 0 && !allSaved && (
            <p className="text-xs font-medium" style={{ color: "var(--err)" }}>
              ⚠ Save first — card IDs must exist in Firebase before handing out cards.
            </p>
          )}
          </div>
        </section>

        {/* Preview */}
        {cards.length > 0 && (
          <section className="flex flex-col gap-3">
            <div>
              <span className="label-caps" style={{ color: "var(--primary)" }}>
                Pass Preview ({cards.length})
              </span>
              <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                Enable <strong className="text-white">Background graphics</strong> in the print dialog for dark obsidian card backgrounds.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 max-h-[70vh] overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
              {cards.map((card, i) => (
                <CardPreview
                  key={card.id}
                  id={card.id}
                  saved={card.saved}
                  accent={GAME_COLORS[i % GAME_COLORS.length]}
                />
              ))}
            </div>
          </section>
        )}
      </main>
      </div>
    </HostLock>
  );
}

function CardPreview({
  id,
  saved,
  accent = "#00f0ff",
}: {
  id: string;
  saved: boolean;
  accent?: string;
}) {
  return (
    <div
      className="relative w-full flex flex-col overflow-hidden rounded-lg transition-transform hover:-translate-y-0.5"
      style={{
        aspectRatio: "85.6 / 54",
        maxWidth: "380px",
        background: "#0a0b10",
        border: `1.5px solid ${accent}`,
        boxShadow: `0 0 20px -4px ${accent}55`,
      }}
    >
      {saved && (
        <span
          className="absolute top-3 right-2.5 z-10 label-caps px-2 py-0.5 rounded shadow"
          style={{ fontSize: "9px", background: "var(--ok)", color: "#0a0b10" }}
        >
          ✓ Saved
        </span>
      )}

      {/* Top Scanline Accent Strip */}
      <div className="h-2 crt-scanlines shrink-0" style={{ backgroundColor: accent }} aria-hidden />

      {/* Body */}
      <div className="flex flex-1 items-center gap-4 px-4 py-2.5 min-w-0">
        <div className="flex flex-col gap-0.5 flex-1 min-w-0">
          <p className="font-arcade text-sm text-white leading-tight">PROBABILITY</p>
          <p
            className="font-arcade text-sm leading-tight"
            style={{ color: accent, textShadow: `0 0 10px ${accent}88` }}
          >
            ARCADE
          </p>
          <p className="font-mono text-[10px] mt-1.5 font-semibold" style={{ color: "var(--muted)" }}>
            ₱1 = 50 COINS
          </p>
          <div className="flex gap-1.5 mt-2">
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: "#ffb800" }} />
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: "#ff007f" }} />
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: accent }} />
          </div>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="rounded p-1.5 shadow bg-white leading-none">
            <div data-qr-container={id}>
              <QRCode value={id} size={70} level="M" />
            </div>
          </div>
          <p className="font-mono font-bold text-[11px] tracking-widest text-white">
            {id.toUpperCase()}
          </p>
        </div>
      </div>

      {/* Bottom Bar */}
      <div
        className="flex items-center justify-between px-3.5 py-1.5 shrink-0"
        style={{ background: "#12131c", borderTop: "1px solid #25283d" }}
      >
        <span
          className="label-caps rounded px-1.5 py-0.5"
          style={{
            fontSize: "8px",
            color: accent,
            border: `1px solid ${accent}66`,
            background: `${accent}18`,
          }}
        >
          PLAYER PASS
        </span>
        <span className="label-caps" style={{ color: "var(--muted)", fontSize: "8px" }}>
          BEAT THE ODDS · KNOW THE MATH
        </span>
      </div>
    </div>
  );
}
