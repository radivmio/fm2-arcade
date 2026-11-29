"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  getCard,
  registerCard,
  rechargeCard,
  redeemPromoCode,
  updateCardSection,
  subscribeSections,
  ArcadeCard,
  subscribeAnalytics,
  subscribeInventory,
  ArcadeAnalytics,
} from "@/lib/cards";
import rewardsData from "@/data/rewards.json";
import QrCameraScanner from "@/components/QrCameraScanner";
import HostLock from "@/components/HostLock";
import { playCoinSound, hapticSuccess, hapticError, hapticTap } from "@/lib/audio";

type Step = "scan" | "register" | "recharge" | "done";

interface RechargeEntry {
  name: string;
  pesos: number;
  coins: number;
  cardId: string;
  time: string;
}

export default function CashierPage() {
  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [step, setStep] = useState<Step>("scan");
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [sectionsList, setSectionsList] = useState<string[]>([]);
  const [sectionSaving, setSectionSaving] = useState(false);
  const [pesos, setPesos] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [newBalance, setNewBalance] = useState<number | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [keepCameraOpen, setKeepCameraOpen] = useState(false);
  const [analytics, setAnalytics] = useState<Partial<ArcadeAnalytics>>({});
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [rechargeLog, setRechargeLog] = useState<RechargeEntry[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function handleRedeemPromo() {
    if (!card || !promoCode.trim()) return;
    setPromoLoading(true);
    try {
      const res = await redeemPromoCode(card.id, promoCode);
      setCard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          [res.currency]: res.newBalance,
          redeemedPromos: [...(prev.redeemedPromos ?? []), res.code],
        };
      });
      if (res.currency === "coins") {
        setNewBalance(res.newBalance);
      }
      setPromoCode("");
      playCoinSound();
      hapticSuccess();
      showToast(`🎟️ Promo ${res.code} applied! +${res.amount} ${res.currency}`, true);
    } catch (e: unknown) {
      hapticError();
      showToast(e instanceof Error ? e.message : "Failed to redeem promo code", false);
    } finally {
      setPromoLoading(false);
    }
  }

  useEffect(() => {
    const unsub = subscribeAnalytics(setAnalytics);
    const unsubInv = subscribeInventory(setInventory);
    const unsubSec = subscribeSections(setSectionsList);
    return () => {
      unsub();
      unsubInv();
      unsubSec();
    };
  }, []);

  function showToast(msg: string, ok: boolean, duration?: number) {
    setToast({ msg, ok });
    if (!ok) hapticError();
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duration ?? (ok ? 3500 : 5000));
  }

  function reset(openScanner = false) {
    hapticTap();
    setCardId("");
    setCard(null);
    setStep("scan");
    setName("");
    setSection("");
    setPesos("");
    setPromoCode("");
    setNewBalance(null);
    setToast(null);
    if (openScanner) {
      setIsCameraOpen(true);
    }
  }

  async function handleScan(idToLookup?: string) {
    const target = (idToLookup || cardId).trim();
    if (!target) return;
    if (idToLookup) setCardId(idToLookup);
    // Reset stale form state when scanning a new card
    setNewBalance(null);
    setPesos("");
    setPromoCode("");
    setName("");
    setSection("");
    setLoading(true);
    try {
      const found = await getCard(target);
      if (!found) {
        showToast("Card not found. Check the QR and scan again.", false);
        return;
      }
      if (found.frozen) {
        showToast("This card has been FROZEN/LOST. Send to Host Admin.", false);
        setCard(null);
        return;
      }
      setCard(found);
      if (found.section) setSection(found.section);
      if (found.name === null) {
        setStep("register");
      } else {
        setStep("recharge");
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister() {
    if (!name.trim()) return;
    const startingPesos = parseFloat(pesos);
    const hasTopUp = !isNaN(startingPesos) && startingPesos > 0;
    setLoading(true);
    try {
      const trimmedName = name.trim();
      const trimmedSection = section.trim();
      const targetId = cardId.trim();
      await registerCard(targetId, trimmedName, trimmedSection);
      if (hasTopUp) {
        const { newBalance: bal } = await rechargeCard(targetId, startingPesos);
        const addedCoins = Math.round(startingPesos * 50);
        setCard((prev) =>
          prev ? { ...prev, name: trimmedName, section: trimmedSection || undefined, coins: bal } : prev
        );
        setNewBalance(bal);
        setRechargeLog((prev) =>
          [
            {
              name: trimmedName,
              pesos: startingPesos,
              coins: addedCoins,
              cardId: targetId,
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
            },
            ...prev,
          ].slice(0, 50)
        );
        playCoinSound();
        hapticSuccess();
        showToast(`Registered ${trimmedName} & loaded ${addedCoins} coins!`, true);
        setStep("done");
      } else {
        setCard((prev) =>
          prev ? { ...prev, name: trimmedName, section: trimmedSection || undefined } : prev
        );
        hapticSuccess();
        showToast(`Registered as ${trimmedName}.`, true);
        setStep("recharge");
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateSection(newSec: string) {
    if (!card) return;
    setSectionSaving(true);
    try {
      const clean = newSec.trim();
      await updateCardSection(card.id, clean);
      setCard((prev) => (prev ? { ...prev, section: clean || undefined } : prev));
      setSection(clean);
      hapticSuccess();
      showToast(clean ? `Section updated to ${clean}` : "Section cleared", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to update section", false);
    } finally {
      setSectionSaving(false);
    }
  }

  async function handleRecharge() {
    const amount = Math.max(0, parseFloat(pesos));
    if (!amount || amount <= 0) return;
    setLoading(true);
    try {
      const { newBalance: bal } = await rechargeCard(cardId.trim(), amount);
      setNewBalance(bal);
      playCoinSound();
      hapticSuccess();

      setRechargeLog((prev) =>
        [
          {
            name: card?.name ?? "Player",
            pesos: amount,
            coins: Math.round(amount * 50),
            cardId: cardId.trim(),
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          },
          ...prev,
        ].slice(0, 50)
      );

      showToast(`Loaded ${Math.round(amount * 50)} coins. Balance: ${bal}.`, true);
      setStep("done");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setLoading(false);
    }
  }

  const coins = Math.round((parseFloat(pesos) || 0) * 50);

  return (
    <HostLock screenTitle="Cashier" screenKey="cashier">
      <>
        {toast && (
          <div
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md animate-panel-in flex items-center gap-2 pointer-events-none"
            style={{
              background: toast.ok ? "rgba(57, 255, 20, 0.16)" : "rgba(255, 77, 109, 0.18)",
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

        {/* Header */}
        <header
          className="sticky top-[45px] z-30 border-b"
          style={{
            background: "var(--bg)",
            borderColor: "var(--border)",
          }}
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
            <Link
              href="/"
              className="btn btn-secondary text-xs px-3.5"
              style={{ minHeight: "38px" }}
              id="cashier-back"
            >
              ← Hub
            </Link>
            <span className="font-arcade text-sm sm:text-base text-white min-w-0 truncate">
              Cashier <span style={{ color: "var(--coin)" }}>Terminal</span>
            </span>
            {step !== "scan" ? (
              <button
                id="cashier-reset"
                className="btn btn-danger text-xs px-3.5"
                onClick={() => reset(false)}
                style={{ minHeight: "38px" }}
              >
                New Card
              </button>
            ) : (
              <span
                className="label-caps px-2.5 py-1 rounded"
                style={{
                  background: "rgba(255, 184, 0, 0.12)",
                  border: "1px solid rgba(255, 184, 0, 0.4)",
                  color: "var(--coin)",
                }}
              >
                ₱1 = 50c
              </span>
            )}
          </div>
        </header>

        <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-4xl w-full mx-auto gap-5 animate-panel-in">
          {/* Step indicators */}
          <div className="flex gap-2 items-center overflow-x-auto pb-1">
            {(["scan", "register", "recharge", "done"] as Step[]).map((s, i) => {
              const steps: Step[] = ["scan", "register", "recharge", "done"];
              const idx = steps.indexOf(step);
              const active = s === step;
              const done = i < idx;
              return (
                <div key={s} className="flex items-center gap-2 shrink-0">
                  {i > 0 && <span style={{ color: "var(--border)" }}>—</span>}
                  <span
                    className="label-caps px-2.5 py-1 rounded"
                    style={{
                      fontSize: "10px",
                      background: active
                        ? "rgba(0, 240, 255, 0.14)"
                        : done
                        ? "rgba(57, 255, 20, 0.1)"
                        : "transparent",
                      border: `1px solid ${
                        active ? "var(--primary)" : done ? "rgba(57, 255, 20, 0.35)" : "rgba(255,255,255,0.06)"
                      }`,
                      color: done ? "var(--ok)" : active ? "var(--primary)" : "var(--dim)",
                    }}
                  >
                    {done ? "✓" : `${i + 1}.`} {s}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Keep Camera Open Toggle + Inline Scanner */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                hapticTap();
                setKeepCameraOpen((v) => !v);
                setIsCameraOpen(false);
              }}
              className="label-caps px-3 py-1.5 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
              style={{
                fontSize: "10px",
                background: keepCameraOpen ? "rgba(0, 240, 255, 0.16)" : "rgba(255, 255, 255, 0.05)",
                color: keepCameraOpen ? "var(--primary)" : "var(--muted)",
                border: `1px solid ${keepCameraOpen ? "rgba(0, 240, 255, 0.45)" : "rgba(255, 255, 255, 0.1)"}`,
              }}
            >
              {keepCameraOpen ? "📷 Always-On Camera: ON" : "📷 Keep Camera Open"}
            </button>
          </div>

          {keepCameraOpen && (
            <div className="max-w-md w-full mx-auto">
              <QrCameraScanner
                isOpen={true}
                inline={true}
                continuous={true}
                paused={step === "register" || step === "recharge"}
                pauseMessage="Finish or cancel current card first"
                onClose={() => setKeepCameraOpen(false)}
                onScan={(code) => {
                  if (card && card.id === code && step !== "done") return;
                  handleScan(code);
                }}
                title="Cashier — Always-On Scanner"
              />
            </div>
          )}

          {/* ── Step 1: Scan ── */}
          {step === "scan" && (
            <section className="card-elevated p-5 flex flex-col gap-4 max-w-md w-full mx-auto">
              {!keepCameraOpen && (
                <button
                  id="cashier-camera-btn"
                  type="button"
                  onClick={() => setIsCameraOpen(true)}
                  className="btn btn-primary w-full cyber-bevel text-base font-bold"
                  style={{ minHeight: "56px" }}
                >
                  <span>Scan QR with Camera</span>
                </button>
              )}

              <div className="flex items-center gap-3">
                <div className="flex-1 h-px" style={{ background: "rgba(255, 255, 255, 0.08)" }} />
                <span className="label-caps" style={{ color: "var(--dim)" }}>
                  or enter manually
                </span>
                <div className="flex-1 h-px" style={{ background: "rgba(255, 255, 255, 0.08)" }} />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="cashier-card-id" className="label-caps" style={{ color: "var(--muted)" }}>
                  Card ID
                </label>
                <input
                  id="cashier-card-id"
                  type="text"
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleScan()}
                  placeholder="Scan QR or type card ID"
                  autoFocus
                  className="w-full px-4 py-3 text-base font-mono"
                />
              </div>

              <button
                id="cashier-scan-btn"
                className="btn btn-secondary w-full"
                onClick={() => handleScan()}
                disabled={loading || !cardId.trim()}
                style={{ minHeight: "48px" }}
              >
                {loading ? "Looking up…" : "Look Up Card ID"}
              </button>
            </section>
          )}

          {/* ── Step 2: One-Screen Register + Optional Top-Up ── */}
          {step === "register" && (
            <section className="card-elevated p-5 flex flex-col gap-4 max-w-md w-full mx-auto animate-panel-in">
              <div
                className="px-3.5 py-2.5 rounded text-xs font-semibold"
                style={{
                  background: "rgba(0, 240, 255, 0.1)",
                  border: "1px solid rgba(0, 240, 255, 0.35)",
                  color: "var(--primary)",
                }}
              >
                New player pass — enter name &amp; optional starting load in one step.
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                  CARD #{cardId.slice(0, 8).toUpperCase()}
                </p>
                <button
                  type="button"
                  id="cashier-cancel-register"
                  onClick={() => reset(false)}
                  className="label-caps px-2.5 py-1 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                  style={{
                    fontSize: "9px",
                    background: "rgba(255, 77, 109, 0.14)",
                    color: "var(--err)",
                    border: "1px solid rgba(255, 77, 109, 0.4)",
                  }}
                >
                  ✕ Cancel
                </button>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cashier-name" className="label-caps" style={{ color: "var(--muted)" }}>
                  Player Name
                </label>
                <input
                  id="cashier-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleRegister()}
                  placeholder="Full name"
                  autoFocus
                  className="w-full px-4 py-3 text-base"
                />
              </div>

              {/* Section / Class (Free-text + Growing List) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="cashier-section" className="label-caps" style={{ color: "var(--muted)" }}>
                    Section (Optional)
                  </label>
                  {sectionsList.length > 0 && (
                    <span className="text-[10px]" style={{ color: "var(--dim)" }}>
                      {sectionsList.length} saved
                    </span>
                  )}
                </div>
                {sectionsList.length > 0 && (
                  <select
                    aria-label="Choose existing section"
                    value={sectionsList.includes(section) ? section : ""}
                    onChange={(e) => setSection(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm rounded"
                    style={{
                      background: "#0a0b10",
                      border: "1px solid var(--border)",
                      color: "var(--text)",
                    }}
                  >
                    <option value="">— Pick from saved sections (or type below) —</option>
                    {sectionsList.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  id="cashier-section"
                  type="text"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleRegister()}
                  placeholder="Type new section (e.g. 10-Newton) — auto-saved to list"
                  className="w-full px-4 py-2.5 text-sm"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1 border-t" style={{ borderColor: "rgba(255, 255, 255, 0.08)" }}>
                <div className="flex items-center justify-between">
                  <label htmlFor="cashier-reg-pesos" className="label-caps" style={{ color: "var(--muted)" }}>
                    Starting Load (Optional ₱)
                  </label>
                  <span className="label-caps" style={{ color: "var(--coin)" }}>
                    ₱1 = 50 coins
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {[0, 10, 20, 50, 100, 200].map((preset) => {
                    const active = preset === 0 ? !pesos || pesos === "0" : pesos === String(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPesos(preset === 0 ? "" : String(preset))}
                        className="py-2 px-1 rounded text-xs font-mono font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                        style={{
                          background: active ? "rgba(0, 240, 255, 0.16)" : "#0a0b10",
                          border: `1px solid ${active ? "var(--primary)" : "var(--border)"}`,
                          color: active ? "var(--primary)" : "var(--text)",
                        }}
                      >
                        {preset === 0 ? "₱0" : `₱${preset}`}
                      </button>
                    );
                  })}
                </div>
                <input
                  id="cashier-reg-pesos"
                  type="number"
                  min={0}
                  value={pesos}
                  onChange={(e) => setPesos(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleRegister()}
                  placeholder="Custom ₱ amount (leave blank for ₱0)"
                  className="w-full px-4 py-2.5 text-sm font-mono"
                />
              </div>

              <button
                id="cashier-register-btn"
                className="btn btn-primary w-full cyber-bevel"
                onClick={handleRegister}
                disabled={loading || !name.trim()}
                style={{ minHeight: "52px" }}
              >
                {loading
                  ? "Saving…"
                  : coins > 0
                  ? `Register & Load +${coins} Coins`
                  : "Register Card"}
              </button>
            </section>
          )}

          {/* ── Step 3 & 4: Recharge / Done ── */}
          {(step === "recharge" || step === "done") && card && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-panel-in">
              <section className="card-elevated p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="label-caps" style={{ color: "var(--primary)" }}>
                      Active Player
                    </span>
                    <button
                      type="button"
                      id="cashier-clear-card"
                      onClick={() => reset(false)}
                      className="label-caps px-2.5 py-1 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                      style={{
                        fontSize: "9px",
                        background: "rgba(255, 77, 109, 0.14)",
                        color: "var(--err)",
                        border: "1px solid rgba(255, 77, 109, 0.4)",
                      }}
                    >
                      ✕ Clear Card
                    </button>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap mt-1 min-w-0">
                    <p className="font-arcade text-2xl text-white min-w-0 break-words max-w-full">{card.name}</p>
                    {card.section && (
                      <span
                        className="px-2 py-0.5 rounded text-[11px] font-bold max-w-full truncate"
                        style={{
                          background: "rgba(0, 240, 255, 0.14)",
                          border: "1px solid rgba(0, 240, 255, 0.4)",
                          color: "var(--primary)",
                        }}
                      >
                        🏫 {card.section}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono mt-0.5" style={{ color: "var(--dim)" }}>
                    ID #{cardId.slice(0, 8).toUpperCase()}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {sectionsList.length > 0 && (
                      <select
                        aria-label="Select section"
                        value={sectionsList.includes(section) ? section : ""}
                        onChange={(e) => {
                          if (e.target.value) handleUpdateSection(e.target.value);
                        }}
                        disabled={sectionSaving}
                        className="px-2 py-1 text-[11px] rounded max-w-[140px]"
                        style={{
                          background: "#0a0b10",
                          border: "1px solid var(--border)",
                          color: "var(--text)",
                        }}
                      >
                        <option value="">Pick section…</option>
                        {sectionsList.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleUpdateSection(section)}
                      placeholder="Set/change section"
                      className="flex-1 min-w-0 px-2.5 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateSection(section)}
                      disabled={sectionSaving || section.trim() === (card.section || "")}
                      className="px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer disabled:opacity-40"
                      style={{
                        background: "rgba(0, 240, 255, 0.15)",
                        border: "1px solid rgba(0, 240, 255, 0.4)",
                        color: "var(--primary)",
                      }}
                    >
                      {sectionSaving ? "…" : "Save"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div
                    className="p-3.5 rounded-lg flex flex-col gap-1"
                    style={{ background: "#0a0b10", border: "1px solid rgba(255, 184, 0, 0.35)" }}
                  >
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Coins
                    </span>
                    <span className="font-mono font-bold text-3xl glow-coin leading-none" style={{ color: "var(--coin)" }}>
                      {newBalance ?? card.coins}
                    </span>
                  </div>
                  <div
                    className="p-3.5 rounded-lg flex flex-col gap-1"
                    style={{ background: "#0a0b10", border: "1px solid rgba(255, 0, 127, 0.35)" }}
                  >
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Tickets
                    </span>
                    <span className="font-mono font-bold text-3xl glow-ticket leading-none" style={{ color: "var(--secondary)" }}>
                      {card.tickets}
                    </span>
                  </div>
                </div>

                {/* Promo / Voucher Code Redemption */}
                <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: "rgba(255, 255, 255, 0.08)" }}>
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--primary)" }}>
                    🎟️ Promo / Voucher Code
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => e.key === "Enter" && handleRedeemPromo()}
                      placeholder="Enter voucher code"
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase"
                    />
                    <button
                      type="button"
                      onClick={handleRedeemPromo}
                      disabled={promoLoading || !promoCode.trim()}
                      className="btn btn-secondary px-3 text-xs shrink-0"
                      style={{ minHeight: "36px" }}
                    >
                      {promoLoading ? "..." : "Apply"}
                    </button>
                  </div>
                </div>
              </section>

              {step === "recharge" && (
                <section className="card-elevated p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <label htmlFor="cashier-pesos" className="label-caps" style={{ color: "var(--muted)" }}>
                      Amount (₱)
                    </label>
                    <span className="label-caps" style={{ color: "var(--coin)" }}>
                      ₱1 = 50 coins
                    </span>
                  </div>

                  {/* Quick Presets */}
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {[5, 10, 20, 50, 100, 200].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPesos(String(preset))}
                        className="py-2 px-1 rounded text-xs font-mono font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                        style={{
                          background: pesos === String(preset) ? "rgba(0, 240, 255, 0.16)" : "#0a0b10",
                          border: `1px solid ${pesos === String(preset) ? "var(--primary)" : "var(--border)"}`,
                          color: pesos === String(preset) ? "var(--primary)" : "var(--text)",
                        }}
                      >
                        ₱{preset}
                      </button>
                    ))}
                  </div>

                  <input
                    id="cashier-pesos"
                    type="number"
                    min={1}
                    value={pesos}
                    onChange={(e) => setPesos(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && !loading && handleRecharge()}
                    placeholder="e.g. 50"
                    autoFocus
                    className="w-full px-4 py-3 text-base font-mono"
                  />

                  <div className="flex items-center justify-between px-3 py-2 rounded bg-[#0a0b10] border border-white/[0.06]">
                    <span className="label-caps" style={{ color: "var(--muted)" }}>
                      Coins to load
                    </span>
                    <span className="font-mono font-bold text-xl" style={{ color: "var(--coin)" }}>
                      +{coins}
                    </span>
                  </div>

                  <button
                    id="cashier-load-btn"
                    className="btn btn-coin w-full mt-auto cyber-bevel"
                    onClick={handleRecharge}
                    disabled={loading || !pesos || parseFloat(pesos) <= 0}
                    style={{ minHeight: "52px" }}
                  >
                    {loading ? "Loading…" : "Insert Coins"}
                  </button>
                </section>
              )}

              {step === "done" && (
                <section className="card-elevated p-6 flex flex-col justify-center items-center text-center gap-4">
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center text-2xl font-bold"
                    style={{
                      background: "rgba(57, 255, 20, 0.16)",
                      color: "var(--ok)",
                      border: "1px solid var(--ok)",
                      boxShadow: "0 0 20px rgba(57, 255, 20, 0.35)",
                    }}
                  >
                    ✓
                  </div>
                  <div>
                    <p className="font-arcade text-xl" style={{ color: "var(--ok)" }}>
                      Recharge Complete
                    </p>
                    <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
                      Card balance updated successfully.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full mt-2">
                    <button
                      type="button"
                      id="cashier-scan-next-btn"
                      className="btn btn-coin w-full cyber-bevel"
                      onClick={() => reset(true)}
                      style={{ minHeight: "52px" }}
                    >
                      📷 Scan Next Card
                    </button>
                    <button
                      id="cashier-new-btn"
                      className="btn btn-primary w-full cyber-bevel"
                      onClick={() => reset(false)}
                      style={{ minHeight: "52px" }}
                    >
                      Next Card
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}
        </main>

        {/* End-of-Day Summary Panel */}
        <section className="max-w-4xl mx-auto w-full px-4 sm:px-6 md:px-8 pb-3">
          <button
            type="button"
            onClick={() => setSummaryOpen((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-3 rounded-lg font-semibold text-sm transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer hover:border-[#00f0ff]/40"
            style={{
              background: "rgba(18, 19, 28, 0.85)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              color: "var(--muted)",
            }}
          >
            <span className="label-caps">Fair Summary Telemetry</span>
            <span>{summaryOpen ? "▲" : "▼"}</span>
          </button>

          {summaryOpen && (
            <div className="mt-2 card p-4 grid grid-cols-2 md:grid-cols-3 gap-3 animate-panel-in">
              {[
                { label: "Cash Collected", value: `₱${Math.round((analytics.totalRechargedCoins ?? 0) / 50)}`, color: "var(--ok)" },
                { label: "Coins Loaded", value: analytics.totalRechargedCoins ?? 0, color: "var(--coin)" },
                { label: "Total Plays", value: analytics.totalPlays ?? 0, color: "var(--primary)" },
                { label: "Coins Spent", value: analytics.totalCoinsSpent ?? 0, color: "var(--coin)" },
                { label: "Tickets Awarded", value: analytics.totalTicketsAwarded ?? 0, color: "var(--secondary)" },
                { label: "Tickets Redeemed", value: analytics.totalTicketsRedeemed ?? 0, color: "var(--err)" },
              ].map(({ label, value, color }) => (
                <div
                  key={label}
                  className="flex flex-col gap-0.5 p-3 rounded-lg"
                  style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.06)" }}
                >
                  <span className="font-mono font-bold text-lg sm:text-xl" style={{ color }}>
                    {value}
                  </span>
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    {label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Session Recharge Log */}
        <section className="max-w-4xl mx-auto w-full px-4 sm:px-6 md:px-8 pb-8">
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-3 rounded-lg font-semibold text-sm transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer hover:border-[#00f0ff]/40"
            style={{
              background: "rgba(18, 19, 28, 0.85)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              color: "var(--muted)",
            }}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="label-caps">Session Shift Summary &amp; Log</span>
              {rechargeLog.length > 0 && (
                <>
                  <span
                    className="font-mono text-xs px-2 py-0.5 rounded-full"
                    style={{ background: "rgba(57, 255, 20, 0.14)", color: "var(--ok)" }}
                  >
                    ₱{rechargeLog.reduce((s, e) => s + e.pesos, 0).toLocaleString()}
                  </span>
                  <span
                    className="font-mono text-xs px-2 py-0.5 rounded-full"
                    style={{ background: "rgba(255, 184, 0, 0.14)", color: "var(--coin)" }}
                  >
                    +{rechargeLog.reduce((s, e) => s + e.coins, 0).toLocaleString()}c
                  </span>
                  <span
                    className="font-mono text-xs px-2 py-0.5 rounded-full"
                    style={{ background: "rgba(0, 240, 255, 0.16)", color: "var(--primary)" }}
                  >
                    {rechargeLog.length} txns
                  </span>
                </>
              )}
            </div>
            <span>{logOpen ? "▲" : "▼"}</span>
          </button>

          {/* Low-Stock Prize Notice for Cashiers */}
          {(() => {
            const lowItems = (rewardsData as { id: string; name: string; icon: string; stock?: number }[])
              .map((p) => ({ ...p, rem: inventory[p.id] ?? p.stock ?? 0 }))
              .filter((p) => p.rem <= 3);
            if (lowItems.length === 0) return null;
            return (
              <div
                className="mt-2 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center gap-2 border text-xs"
                style={{ background: "rgba(255, 184, 0, 0.08)", borderColor: "rgba(255, 184, 0, 0.35)" }}
              >
                <span className="label-caps" style={{ fontSize: "9px", color: "var(--coin)" }}>
                  ⚠️ Prize Counter Low Stock:
                </span>
                {lowItems.map((p) => (
                  <span key={p.id} className="font-mono" style={{ color: p.rem === 0 ? "var(--err)" : "var(--coin)" }}>
                    {p.icon} {p.name} ({p.rem === 0 ? "OUT" : `${p.rem} left`})
                  </span>
                ))}
              </div>
            );
          })()}

          {logOpen && (
            <div className="mt-2 card p-4 flex flex-col gap-3 animate-panel-in">
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Latest recharges during this session
                </span>
                {rechargeLog.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRechargeLog([])}
                    className="label-caps px-2 py-1 rounded cursor-pointer"
                    style={{ color: "var(--err)" }}
                  >
                    Clear Log
                  </button>
                )}
              </div>

              {rechargeLog.length === 0 ? (
                <p className="text-xs italic py-2 text-center" style={{ color: "var(--dim)" }}>
                  No recharges recorded yet this session.
                </p>
              ) : (
                <ul className="divide-y max-h-60 overflow-y-auto" style={{ borderColor: "rgba(255, 255, 255, 0.06)" }}>
                  {rechargeLog.map((entry, idx) => (
                    <li key={idx} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-white truncate">{entry.name}</span>
                          <span className="font-mono text-[10px] shrink-0" style={{ color: "var(--dim)" }}>
                            #{entry.cardId.slice(0, 8).toUpperCase()}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono" style={{ color: "var(--dim)" }}>
                          {entry.time}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 font-mono shrink-0">
                        <span className="font-bold" style={{ color: "var(--ok)" }}>
                          ₱{entry.pesos}
                        </span>
                        <span className="font-bold" style={{ color: "var(--coin)" }}>
                          +{entry.coins}c
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <QrCameraScanner
          isOpen={isCameraOpen}
          onClose={() => setIsCameraOpen(false)}
          onScan={(code) => handleScan(code)}
          title="Cashier — Scan Player Card"
        />
      </>
    </HostLock>
  );
}
