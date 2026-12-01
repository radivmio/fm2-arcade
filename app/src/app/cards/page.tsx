"use client";

import { useState, useEffect } from "react";
import QRCode from "react-qr-code";
import Link from "next/link";
import { createBlankCard, isTestMode, subscribeCardCounts } from "@/lib/cards";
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
    // Test Mode cards are tagged so a printed card can never be mistaken for a
    // real player pass (and so the ID itself says which dataset holds it).
    const prefix = isTestMode() ? "TEST-" : "";
    setCards(
      Array.from({ length: count }, () => ({ id: `${prefix}${shortId()}`, saved: false }))
    );
  }

  async function saveToFirestore() {
    setSaving(true);
    try {
      const created = await Promise.all(cards.map((c) => createBlankCard(c.id)));
      const skipped = created.filter((ok) => !ok).length;
      setCards((prev) => prev.map((c) => ({ ...c, saved: true })));
      showToast(
        skipped > 0
          ? `${created.length - skipped} saved. ${skipped} ID${skipped > 1 ? "s" : ""} already existed — left untouched so no player was wiped.`
          : `${cards.length} card${cards.length > 1 ? "s" : ""} saved. Ready to print.`,
        true
      );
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
        const qrSvg = qrHtmlMap[card.id] ?? `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84"><rect width="84" height="84" fill="#FFFFFF"/></svg>`;
        const groupedId = card.id.toUpperCase();

        return `
<div class="wrap">
  <div class="card" style="--a:${accent}">
    <div class="curtain"></div>
    <div class="body">
      <div class="left">
        <p class="p1">PROBABILITY</p>
        <p class="p2">ARCADE</p>
        <p class="sub">₱1 = 50 COINS</p>
        <div class="dots">
          <i class="dot" style="background:#F5A623"></i>
          <i class="dot" style="background:#C0392B"></i>
          <i class="dot" style="background:${accent}"></i>
        </div>
      </div>
      <div class="right">
        <div class="qr-wrap">${qrSvg}</div>
        <p class="cid">${groupedId}</p>
      </div>
    </div>
    <div class="foot">
      <span class="badge" style="color:${accent};border-color:${accent}66;background:${accent}1A">PLAYER PASS</span>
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
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Lilita+One&family=Nunito:wght@600;700;800" rel="stylesheet"/>
  <style>
    *, *::before, *::after {
      box-sizing: border-box; margin: 0; padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page { size: A4 portrait; margin: 8mm; }
    body { background: #fff; font-family: 'Nunito', sans-serif; }
    .grid { display: grid; grid-template-columns: repeat(2, 85.6mm); gap: 8mm; }
    .wrap { break-inside: avoid; page-break-inside: avoid; }
    .card {
      width: 85.6mm;
      height: 54mm;
      background-color: #F5E6C8;
      background-image: linear-gradient(180deg, #FFFDF6 0%, #F5E6C8 100%);
      border: 1.5px solid #C8963E;
      border-radius: 3.5mm;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .curtain {
      height: 3.2mm;
      flex-shrink: 0;
      background-color: #A62E22;
      background-image: repeating-linear-gradient(90deg, rgba(0,0,0,0.22) 0 1px, rgba(0,0,0,0) 1px 4mm);
      border-bottom: 0.5mm solid #E8C97A;
    }
    .body { flex: 1; display: flex; align-items: center; padding: 2.5mm 4mm; gap: 3mm; }
    .left { flex: 1; display: flex; flex-direction: column; gap: 0.6mm; }
    .p1 { font-family: 'Lilita One', cursive; font-size: 9.5pt; color: #1A0A00; line-height: 1.05; }
    .p2 { font-family: 'Lilita One', cursive; font-size: 9.5pt; color: var(--a); line-height: 1.05; }
    .sub { font-family: 'DM Mono', monospace; font-size: 5.5pt; color: #7A4E2D; margin-top: 1.5mm; font-weight: 500; letter-spacing: 0.06em; }
    .dots { display: flex; gap: 1.5mm; margin-top: 2mm; }
    .dot { display: inline-block; width: 2.2mm; height: 2.2mm; border-radius: 50%; font-style: normal; }
    .right { display: flex; flex-direction: column; align-items: center; gap: 1.2mm; }
    .qr-wrap { background: #fff; padding: 1.6mm; border-radius: 1.5mm; border: 0.4mm solid #E8C97A; line-height: 0; }
    .qr-wrap svg { display: block; }
    .cid { font-family: 'DM Mono', monospace; font-size: 7.5pt; color: #1A0A00; letter-spacing: 0.14em; font-weight: 500; text-align: center; }
    .foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 1.5mm 4mm;
      background-color: #EDD9A3;
      border-top: 0.4mm dashed #C8963E;
      flex-shrink: 0;
    }
    .badge {
      font-family: 'DM Mono', monospace;
      font-size: 5pt;
      font-weight: 500;
      letter-spacing: 0.1em;
      padding: 0.7mm 2mm;
      border: 0.3mm solid;
      border-radius: 1mm;
      display: inline-block;
    }
    .tagline {
      font-family: 'Nunito', sans-serif;
      font-size: 5pt;
      font-weight: 800;
      letter-spacing: 0.05em;
      color: #7A4E2D;
      text-transform: uppercase;
    }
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
            "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(245, 166, 35, 0.16), transparent 70%)",
        }}
      >
      {toast && (
        <div
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md animate-panel-in flex items-center gap-2 pointer-events-none"
          style={{
            background: toast.ok ? "rgba(46, 125, 50, 0.14)" : "rgba(183, 28, 28, 0.14)",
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
        className="page-header sticky page-header-offset z-30 border-b backdrop-blur-md"
        style={{
          background: "rgba(253, 244, 227, 0.95)",
          borderColor: "rgba(46, 125, 50, 0.35)",
          minHeight: "var(--crew-h)",
        }}
      >
        <div className="header-row max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="btn btn-secondary header-back text-xs px-3.5 py-1.5"
            id="cards-back"
          >
            ← Hub
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }}
            />
            <span className="font-arcade text-base sm:text-lg text-text truncate tracking-wide">
              CARD <span style={{ color: "var(--ok)" }}>GENERATOR</span>
            </span>
          </div>
          <span
            className="label-caps px-2.5 py-1 rounded-lg font-mono shrink-0 hidden sm:inline-block"
            style={{
              fontSize: "11px",
              background: "var(--bg)",
              border: "1px solid rgba(46, 125, 50, 0.35)",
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
            style={{ background: "var(--surface)", border: "1.5px solid var(--border)" }}
          >
            <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
              In Database
            </span>
            <span
              className="font-mono font-bold text-2xl sm:text-3xl"
              style={{ color: totalCount === null ? "var(--dim-text)" : "var(--primary)" }}
            >
              {totalCount === null ? "—" : totalCount}
            </span>
            <span className="text-xs" style={{ color: "var(--dim-text)" }}>
              cards saved
            </span>
          </div>
          <div
            className="flex flex-col gap-1 px-4 py-3.5 rounded-xl"
            style={{ background: "var(--surface)", border: "1.5px solid rgba(46, 125, 50, 0.45)" }}
          >
            <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
              Registered
            </span>
            <span
              className="font-mono font-bold text-2xl sm:text-3xl"
              style={{ color: registeredCount === null ? "var(--dim-text)" : "var(--ok)" }}
            >
              {registeredCount === null ? "—" : registeredCount}
            </span>
            <span className="text-xs" style={{ color: "var(--dim-text)" }}>
              with player names
            </span>
          </div>
        </div>

        {/* Batch Pass Encoder Chassis */}
        <section
          className="rounded-2xl overflow-hidden max-w-xl shadow-2xl"
          style={{
            background: "linear-gradient(180deg, #FFFDF6 0%, var(--surface) 100%)",
            border: "1.5px solid var(--border)",
          }}
        >
          <div
            className="px-5 py-3 flex items-center justify-between border-b"
            style={{
              background: "var(--curtain)",
              borderColor: "var(--curtain-deep)",
            }}
          >
            <span className="label-caps" style={{ color: "var(--on-accent)" }}>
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
              <span className="label-caps" style={{ color: "var(--primary-text)" }}>
                Pass Preview ({cards.length})
              </span>
              <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                Enable <strong className="text-text">Background graphics</strong> in the print dialog for warm carnival card backgrounds.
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
  accent = "#C0392B",
}: {
  id: string;
  saved: boolean;
  accent?: string;
}) {
  return (
    <div
      className="relative w-full flex flex-col overflow-hidden rounded-xl transition-transform hover:-translate-y-0.5"
      style={{
        aspectRatio: "85.6 / 54",
        maxWidth: "380px",
        background: "linear-gradient(180deg, #FFFDF6 0%, var(--surface) 100%)",
        border: "1.5px solid var(--border)",
        boxShadow: "0 10px 24px -16px rgba(107, 63, 31, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.8)",
      }}
    >
      {saved && (
        <span
          className="absolute top-3 right-2.5 z-10 label-caps px-2 py-0.5 rounded shadow"
          style={{ fontSize: "9px", background: "var(--coin)", color: "#3A1F00" }}
        >
          ✓ Saved
        </span>
      )}

      {/* Velvet valance */}
      <div
        className="h-2.5 shrink-0"
        style={{
          background:
            "repeating-linear-gradient(90deg, rgba(0,0,0,0.22) 0 1px, rgba(0,0,0,0) 1px 10px), linear-gradient(180deg, var(--curtain-hi), var(--curtain-deep))",
          borderBottom: "2px solid var(--trim)",
        }}
        aria-hidden
      />

      {/* Body */}
      <div className="flex flex-1 items-center gap-4 px-4 py-2.5 min-w-0">
        <div className="flex flex-col gap-0.5 flex-1 min-w-0">
          <p className="font-arcade text-sm leading-tight text-text">PROBABILITY</p>
          <p className="font-arcade text-sm leading-tight" style={{ color: accent }}>
            ARCADE
          </p>
          <p className="font-mono text-[10px] mt-1.5 font-medium" style={{ color: "var(--muted)" }}>
            ₱1 = 50 COINS
          </p>
          <div className="flex gap-1.5 mt-2">
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: "var(--coin)" }} />
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: "var(--ticket)" }} />
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: accent }} />
          </div>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="rounded p-1.5 bg-white leading-none" style={{ border: "1px solid var(--trim)" }}>
            <div data-qr-container={id}>
              <QRCode value={id} size={70} level="M" />
            </div>
          </div>
          <p className="font-mono font-medium text-[11px] tracking-widest text-text">
            {id.toUpperCase()}
          </p>
        </div>
      </div>

      {/* Perforated ticket footer */}
      <div
        className="flex items-center justify-between px-3.5 py-1.5 shrink-0"
        style={{ background: "var(--surface-2)", borderTop: "1px dashed var(--border)" }}
      >
        <span
          className="label-caps rounded px-1.5 py-0.5"
          style={{
            fontSize: "8px",
            color: accent,
            border: `1px solid ${accent}66`,
            background: `${accent}1A`,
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
