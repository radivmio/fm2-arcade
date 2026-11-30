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
import {
  playTapSound,
  playScanSound,
  playCoinSound,
  hapticSuccess,
  hapticError,
  hapticTap,
} from "@/lib/audio";

type CashierStep = "scan" | "identity" | "load" | "done";

interface RechargeEntry {
  name: string;
  pesos: number;
  coins: number;
  cardId: string;
  time: string;
}

const CASHIER_STEPS: { key: CashierStep; label: string }[] = [
  { key: "scan", label: "Scan" },
  { key: "identity", label: "Identity" },
  { key: "load", label: "Load" },
  { key: "done", label: "Done" },
];

export default function CashierPage() {
  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [step, setStep] = useState<CashierStep>("scan");
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [sectionsList, setSectionsList] = useState<string[]>([]);
  const [sectionSaving, setSectionSaving] = useState(false);
  const [editingSection, setEditingSection] = useState(false);
  const [pesos, setPesos] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [newBalance, setNewBalance] = useState<number | null>(null);
  const [lastReceipt, setLastReceipt] = useState<{
    pesos: number;
    coins: number;
    balance: number;
  } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [keepCameraOpen, setKeepCameraOpen] = useState(false);
  const [analytics, setAnalytics] = useState<Partial<ArcadeAnalytics>>({});
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [rechargeLog, setRechargeLog] = useState<RechargeEntry[]>([]);
  const [promoCode, setPromoCode] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    playTapSound();
    hapticTap();
    setCardId("");
    setCard(null);
    setStep("scan");
    setName("");
    setSection("");
    setEditingSection(false);
    setPesos("");
    setPromoCode("");
    setNewBalance(null);
    setLastReceipt(null);
    setToast(null);
    if (openScanner && !keepCameraOpen) {
      setIsCameraOpen(true);
    }
  }

  async function handleScan(idToLookup?: string) {
    const target = (idToLookup || cardId).trim();
    if (!target) return;
    if (idToLookup) setCardId(idToLookup);
    setNewBalance(null);
    setLastReceipt(null);
    setPesos("");
    setPromoCode("");
    setName("");
    setSection("");
    setEditingSection(false);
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
      playScanSound();
      hapticSuccess();
      setCard(found);
      if (found.section) setSection(found.section);
      if (found.name === null) {
        setStep("identity");
      } else {
        setStep("load");
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterIdentity() {
    if (!name.trim()) return;
    setLoading(true);
    try {
      const trimmedName = name.trim();
      const trimmedSection = section.trim();
      const targetId = cardId.trim();
      await registerCard(targetId, trimmedName, trimmedSection);
      setCard((prev) =>
        prev ? { ...prev, name: trimmedName, section: trimmedSection || undefined } : prev
      );
      hapticSuccess();
      playTapSound();
      showToast(`Registered ${trimmedName}. Now select coin load.`, true);
      setStep("load");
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
      setEditingSection(false);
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
      const addedCoins = Math.round(amount * 50);
      setNewBalance(bal);
      setCard((prev) => (prev ? { ...prev, coins: bal } : prev));
      setLastReceipt({ pesos: amount, coins: addedCoins, balance: bal });
      playCoinSound();
      hapticSuccess();

      setRechargeLog((prev) =>
        [
          {
            name: card?.name ?? "Player",
            pesos: amount,
            coins: addedCoins,
            cardId: cardId.trim(),
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          },
          ...prev,
        ].slice(0, 50)
      );

      showToast(`Loaded ${addedCoins} coins. Balance: ${bal}.`, true);
      setStep("done");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setLoading(false);
    }
  }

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

  const coins = Math.round((parseFloat(pesos) || 0) * 50);
  const stepIndex = CASHIER_STEPS.findIndex((s) => s.key === step);
  const lowItems = (rewardsData as { id: string; name: string; icon: string; stock?: number }[])
    .map((p) => ({ ...p, rem: inventory[p.id] ?? p.stock ?? 0 }))
    .filter((p) => p.rem <= 3);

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
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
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
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setDrawerOpen(true);
                }}
                className="btn btn-secondary text-xs px-3"
                style={{ minHeight: "38px" }}
              >
                📊 Shift {rechargeLog.length > 0 ? `(${rechargeLog.length})` : ""}
              </button>
              {step !== "scan" && (
                <button
                  id="cashier-reset"
                  className="btn btn-danger text-xs px-3 active:scale-[0.96]"
                  onClick={() => reset(false)}
                  style={{ minHeight: "38px" }}
                >
                  New Card
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-4xl w-full mx-auto gap-6 animate-panel-in">
          {/* Step Indicator Strip */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 text-xs font-mono flex-wrap">
            {CASHIER_STEPS.map((s, idx) => {
              const isComplete = idx < stepIndex;
              const isActive = idx === stepIndex;
              return (
                <div key={s.key} className="flex items-center gap-1.5 sm:gap-2">
                  <div
                    className="px-2.5 sm:px-3 py-1.5 rounded-full flex items-center gap-1.5 transition-[background-color,border-color,color]"
                    style={{
                      background: isActive
                        ? "rgba(0, 240, 255, 0.14)"
                        : isComplete
                        ? "rgba(57, 255, 20, 0.1)"
                        : "rgba(255, 255, 255, 0.04)",
                      border: `1px solid ${
                        isActive
                          ? "var(--primary)"
                          : isComplete
                          ? "rgba(57, 255, 20, 0.35)"
                          : "rgba(255, 255, 255, 0.08)"
                      }`,
                      color: isActive
                        ? "var(--primary)"
                        : isComplete
                        ? "var(--ok)"
                        : "var(--dim)",
                    }}
                  >
                    <span className="font-bold">{isComplete ? "✓" : `${idx + 1}.`}</span>
                    <span>{s.label}</span>
                  </div>
                  {idx < CASHIER_STEPS.length - 1 && (
                    <span style={{ color: "var(--dim)" }}>→</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* STEP 1: SCAN */}
          {step === "scan" && (
            <section className="card-elevated p-5 sm:p-6 flex flex-col gap-4 max-w-md w-full mx-auto my-auto animate-panel-in">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="label-caps" style={{ color: "var(--coin)" }}>
                    Step 1 · ₱1 = 50 Coins
                  </span>
                  <h2 className="font-arcade text-lg text-white mt-0.5">
                    Scan Player Card
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    hapticTap();
                    setKeepCameraOpen((v) => !v);
                    setIsCameraOpen(false);
                  }}
                  className="label-caps px-2.5 py-1.5 rounded transition-[transform,background-color,border-color,color] cursor-pointer active:scale-[0.96]"
                  style={{
                    fontSize: "9px",
                    background: keepCameraOpen ? "rgba(0, 240, 255, 0.16)" : "rgba(255, 255, 255, 0.05)",
                    color: keepCameraOpen ? "var(--primary)" : "var(--muted)",
                    border: `1px solid ${keepCameraOpen ? "rgba(0, 240, 255, 0.45)" : "rgba(255, 255, 255, 0.1)"}`,
                  }}
                >
                  {keepCameraOpen ? "📷 Always-On: ON" : "📷 Keep Camera Open"}
                </button>
              </div>

              {keepCameraOpen ? (
                <QrCameraScanner
                  isOpen={true}
                  inline={true}
                  continuous={true}
                  onClose={() => setKeepCameraOpen(false)}
                  onScan={(code) => {
                    if (card && card.id === code) return;
                    handleScan(code);
                  }}
                  title="Cashier — Always-On Scanner"
                />
              ) : (
                <button
                  id="cashier-camera-btn"
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setIsCameraOpen(true);
                  }}
                  className="btn btn-primary w-full cyber-bevel text-base font-bold active:scale-[0.96]"
                  style={{ minHeight: "56px" }}
                >
                  <span>📷 Scan QR with Camera</span>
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
                className="btn btn-secondary w-full active:scale-[0.96]"
                onClick={() => handleScan()}
                disabled={loading || !cardId.trim()}
                style={{ minHeight: "48px" }}
              >
                {loading ? "Looking up…" : "Look Up Card ID"}
              </button>
            </section>
          )}

          {/* STEP 2: IDENTITY (New Card Only) */}
          {step === "identity" && (
            <section className="card-elevated p-5 sm:p-6 flex flex-col gap-4 max-w-md w-full mx-auto animate-panel-in">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="label-caps" style={{ color: "var(--primary)" }}>
                    Step 2 · New Player Pass
                  </span>
                  <h2 className="font-arcade text-lg text-white mt-0.5">
                    Register Identity
                  </h2>
                </div>
                <button
                  type="button"
                  id="cashier-cancel-register"
                  onClick={() => reset(false)}
                  className="label-caps px-2.5 py-1 rounded cursor-pointer active:scale-[0.96]"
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

              <p className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                CARD #{cardId.slice(0, 8).toUpperCase()}
              </p>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="cashier-name" className="label-caps" style={{ color: "var(--muted)" }}>
                  Player Name
                </label>
                <input
                  id="cashier-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleRegisterIdentity()}
                  placeholder="Full name"
                  autoFocus
                  className="w-full px-4 py-3 text-base"
                />
              </div>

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
                  onKeyDown={(e) => e.key === "Enter" && handleRegisterIdentity()}
                  placeholder="Type new section (e.g. 10-Newton)"
                  className="w-full px-4 py-2.5 text-sm"
                />
              </div>

              <button
                id="cashier-register-btn"
                className="btn btn-primary w-full cyber-bevel font-bold active:scale-[0.96]"
                onClick={handleRegisterIdentity}
                disabled={loading || !name.trim()}
                style={{ minHeight: "52px" }}
              >
                {loading ? "Saving…" : "Continue to Load →"}
              </button>
            </section>
          )}

          {/* STEP 3: LOAD COINS + PROMO */}
          {step === "load" && card && (
            <div className="flex flex-col gap-4 max-w-lg w-full mx-auto animate-panel-in">
              {/* Compact Player Context Bar */}
              <section
                className="card-elevated p-4 flex flex-col gap-3"
                style={{ background: "#0a0b10", border: "1px solid rgba(0, 240, 255, 0.35)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-arcade text-xl text-white truncate">{card.name}</p>
                      {card.section && (
                        <span
                          className="px-2 py-0.5 rounded text-[11px] font-bold"
                          style={{
                            background: "rgba(0, 240, 255, 0.14)",
                            border: "1px solid rgba(0, 240, 255, 0.4)",
                            color: "var(--primary)",
                          }}
                        >
                          🏫 {card.section}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setEditingSection((v) => !v);
                        }}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        {editingSection ? "Done" : "Edit section"}
                      </button>
                    </div>
                    <p className="text-xs font-mono mt-0.5" style={{ color: "var(--dim)" }}>
                      ID #{cardId.slice(0, 8).toUpperCase()}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono">
                    <div className="text-right">
                      <span className="font-bold text-xl block leading-none" style={{ color: "var(--coin)" }}>
                        {newBalance ?? card.coins}
                      </span>
                      <span className="label-caps" style={{ fontSize: "8px", color: "var(--muted)" }}>
                        Coins
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-xl block leading-none" style={{ color: "var(--secondary)" }}>
                        {card.tickets}
                      </span>
                      <span className="label-caps" style={{ fontSize: "8px", color: "var(--muted)" }}>
                        Tix
                      </span>
                    </div>
                  </div>
                </div>

                {editingSection && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                    {sectionsList.length > 0 && (
                      <select
                        aria-label="Select section"
                        value={sectionsList.includes(section) ? section : ""}
                        onChange={(e) => {
                          if (e.target.value) handleUpdateSection(e.target.value);
                        }}
                        disabled={sectionSaving}
                        className="px-2 py-1 text-xs rounded max-w-[150px]"
                        style={{
                          background: "var(--bg)",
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
                      className="flex-1 min-w-0 px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateSection(section)}
                      disabled={sectionSaving || section.trim() === (card.section || "")}
                      className="px-3 py-1 rounded text-xs font-bold cursor-pointer disabled:opacity-40 active:scale-[0.96]"
                      style={{
                        background: "rgba(0, 240, 255, 0.15)",
                        border: "1px solid rgba(0, 240, 255, 0.4)",
                        color: "var(--primary)",
                      }}
                    >
                      {sectionSaving ? "…" : "Save"}
                    </button>
                  </div>
                )}
              </section>

              {/* Top-Up Card */}
              <section className="card-elevated p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <label htmlFor="cashier-pesos" className="label-caps" style={{ color: "var(--muted)" }}>
                    Step 3 · Load Coins (₱)
                  </label>
                  <span className="label-caps" style={{ color: "var(--coin)" }}>
                    ₱1 = 50 coins
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[5, 10, 20, 50, 100, 200].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setPesos(String(preset));
                      }}
                      className="py-2.5 px-1 rounded text-xs font-mono font-bold transition-[transform,background-color,border-color,color] cursor-pointer active:scale-[0.96]"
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
                  placeholder="Custom ₱ amount (e.g. 50)"
                  autoFocus
                  className="w-full px-4 py-3 text-base font-mono"
                />

                <div className="flex items-center justify-between px-3.5 py-2.5 rounded bg-[#0a0b10] border border-white/[0.06]">
                  <span className="label-caps" style={{ color: "var(--muted)" }}>
                    Coins to load
                  </span>
                  <span className="font-mono font-bold text-2xl" style={{ color: "var(--coin)" }}>
                    +{coins}
                  </span>
                </div>

                <button
                  id="cashier-load-btn"
                  className="btn btn-coin w-full cyber-bevel font-bold active:scale-[0.96]"
                  onClick={handleRecharge}
                  disabled={loading || !pesos || parseFloat(pesos) <= 0}
                  style={{ minHeight: "52px" }}
                >
                  {loading ? "Loading…" : "Insert Coins →"}
                </button>
              </section>

              {/* Promo / Voucher Code */}
              <section className="card p-4 flex flex-col gap-2">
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
                    className="btn btn-secondary px-4 text-xs shrink-0 active:scale-[0.96]"
                    style={{ minHeight: "38px" }}
                  >
                    {promoLoading ? "..." : "Apply"}
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* STEP 4: DONE RECEIPT */}
          {step === "done" && card && (
            <section className="card-elevated p-6 sm:p-8 flex flex-col justify-center items-center text-center gap-5 max-w-md w-full mx-auto my-auto animate-panel-in">
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center text-2xl font-bold"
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
                <span className="label-caps" style={{ color: "var(--ok)" }}>
                  Step 4 · Receipt
                </span>
                <p className="font-arcade text-xl text-white mt-1">
                  Recharge Complete
                </p>
              </div>

              <div
                className="w-full rounded-xl p-4 flex flex-col gap-2.5 text-sm font-mono"
                style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
              >
                <div className="flex justify-between">
                  <span style={{ color: "var(--muted)" }}>Player</span>
                  <span className="text-white font-bold">{card.name}</span>
                </div>
                {lastReceipt && (
                  <>
                    <div className="flex justify-between">
                      <span style={{ color: "var(--muted)" }}>Cash Paid</span>
                      <span style={{ color: "var(--ok)" }}>₱{lastReceipt.pesos}</span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: "var(--muted)" }}>Coins Loaded</span>
                      <span style={{ color: "var(--coin)" }}>+{lastReceipt.coins}c</span>
                    </div>
                  </>
                )}
                <div
                  className="flex justify-between pt-2 border-t"
                  style={{ borderColor: "rgba(255, 255, 255, 0.08)" }}
                >
                  <span style={{ color: "var(--muted)" }}>New Coin Balance</span>
                  <span className="font-bold text-white">{newBalance ?? card.coins}c</span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 w-full">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                  <button
                    type="button"
                    id="cashier-scan-next-btn"
                    className="btn btn-coin w-full cyber-bevel active:scale-[0.96]"
                    onClick={() => reset(true)}
                    style={{ minHeight: "50px" }}
                  >
                    📷 Scan Next Card
                  </button>
                  <button
                    id="cashier-new-btn"
                    className="btn btn-primary w-full cyber-bevel active:scale-[0.96]"
                    onClick={() => reset(false)}
                    style={{ minHeight: "50px" }}
                  >
                    Next Card
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setPesos("");
                    setStep("load");
                  }}
                  className="btn btn-secondary w-full text-xs active:scale-[0.96]"
                  style={{ minHeight: "40px" }}
                >
                  Load More for {card.name}
                </button>
              </div>
            </section>
          )}
        </main>

        {/* Shift Telemetry & Session Log Drawer */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 flex flex-col overflow-y-auto p-4 sm:p-6 animate-panel-in"
            style={{ background: "rgba(7, 8, 13, 0.96)", backdropFilter: "blur(10px)" }}
          >
            <div className="max-w-3xl w-full mx-auto flex flex-col gap-5 py-2">
              <div
                className="flex items-center justify-between gap-3 border-b pb-4"
                style={{ borderColor: "var(--border)" }}
              >
                <div>
                  <span className="label-caps" style={{ color: "var(--coin)" }}>
                    Operations
                  </span>
                  <h2 className="font-arcade text-xl text-white mt-0.5">
                    Shift Summary &amp; Telemetry
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setDrawerOpen(false);
                  }}
                  className="btn btn-secondary text-xs px-4 active:scale-[0.96]"
                  style={{ minHeight: "38px" }}
                >
                  ✕ Close
                </button>
              </div>

              {lowItems.length > 0 && (
                <div
                  className="rounded-lg px-3.5 py-2.5 flex flex-wrap items-center gap-2 border text-xs"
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
              )}

              <div className="card p-4 grid grid-cols-2 md:grid-cols-3 gap-3">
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

              <div className="card p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="label-caps" style={{ color: "var(--muted)" }}>
                      Session Log
                    </span>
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
                      </>
                    )}
                  </div>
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
                  <p className="text-xs italic py-4 text-center" style={{ color: "var(--dim)" }}>
                    No recharges recorded yet this session.
                  </p>
                ) : (
                  <ul className="divide-y max-h-72 overflow-y-auto" style={{ borderColor: "rgba(255, 255, 255, 0.06)" }}>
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
            </div>
          </div>
        )}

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
