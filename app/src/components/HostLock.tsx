"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { playErrorSound, playMinorWinSound, playTapSound } from "@/lib/audio";
import {
  MASTER_STORAGE_KEY,
  SCREEN_AUTH_CONFIG,
  ScreenKey,
  getStorageKey,
  resolveScreenKey,
  verifyScreenPin,
  verifyScreenToken,
} from "@/lib/screenAuth";

interface HostLockProps {
  children: React.ReactNode;
  screenTitle: string;
  screenKey?: ScreenKey;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15;

export default function HostLock({ children, screenTitle, screenKey }: HostLockProps) {
  const resolvedKey = resolveScreenKey(screenKey, screenTitle);
  const config = SCREEN_AUTH_CONFIG[resolvedKey];

  const [pin, setPin] = useState("");
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isMasterSession, setIsMasterSession] = useState(false);
  const [errorShake, setErrorShake] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  // Check URL ?auth=<token> (Crew Pass QR/Link) and per-screen sessionStorage on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get("auth");
      if (token && verifyScreenToken(resolvedKey, token)) {
        sessionStorage.setItem(getStorageKey(resolvedKey), "true");
        setIsUnlocked(true);
        params.delete("auth");
        const cleanSearch = params.toString();
        const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", nextUrl);
        return;
      }

      if (sessionStorage.getItem(MASTER_STORAGE_KEY) === "true") {
        setIsUnlocked(true);
        setIsMasterSession(true);
        return;
      }

      if (sessionStorage.getItem(getStorageKey(resolvedKey)) === "true") {
        setIsUnlocked(true);
      }
    } catch {
      // Session storage or URL API restricted
    }
  }, [resolvedKey]);

  // Cooldown countdown after too many failed attempts
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          setFailedAttempts(0);
          setErrorMessage("");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
  }, []);

  const handleDigit = useCallback(
    (digit: string) => {
      if (cooldownSeconds > 0 || pin.length >= 4) return;
      playTapSound();
      const nextPin = pin + digit;
      setPin(nextPin);
      setErrorMessage("");

      if (nextPin.length === 4) {
        const result = verifyScreenPin(resolvedKey, nextPin);
        if (result.valid) {
          playMinorWinSound();
          setIsUnlocked(true);
          setIsMasterSession(result.isMaster);
          setFailedAttempts(0);
          try {
            if (result.isMaster) {
              sessionStorage.setItem(MASTER_STORAGE_KEY, "true");
            } else {
              sessionStorage.setItem(getStorageKey(resolvedKey), "true");
            }
          } catch {
            // Storage restricted
          }
          setPin("");
        } else {
          playErrorSound();
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          setErrorShake(true);

          if (nextAttempts >= MAX_ATTEMPTS) {
            setCooldownSeconds(LOCKOUT_SECONDS);
            setErrorMessage(`Too many attempts · wait ${LOCKOUT_SECONDS}s`);
          } else {
            setErrorMessage(`Incorrect PIN (${MAX_ATTEMPTS - nextAttempts} left)`);
          }

          if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
          shakeTimerRef.current = setTimeout(() => {
            setErrorShake(false);
            setPin("");
          }, 500);
        }
      }
    },
    [pin, cooldownSeconds, resolvedKey, failedAttempts]
  );

  const handleBackspace = useCallback(() => {
    if (cooldownSeconds > 0) return;
    playTapSound();
    setPin((prev) => prev.slice(0, -1));
    setErrorMessage("");
  }, [cooldownSeconds]);

  const handleClear = useCallback(() => {
    if (cooldownSeconds > 0) return;
    playTapSound();
    setPin("");
    setErrorMessage("");
  }, [cooldownSeconds]);

  // Keyboard support for physical keyboards (0-9, Backspace, Escape)
  useEffect(() => {
    if (isUnlocked) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        handleBackspace();
      } else if (e.key === "Escape" || e.key === "Delete") {
        handleClear();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isUnlocked, handleDigit, handleBackspace, handleClear]);

  const handleLock = () => {
    setIsUnlocked(false);
    setIsMasterSession(false);
    try {
      sessionStorage.removeItem(getStorageKey(resolvedKey));
      sessionStorage.removeItem(MASTER_STORAGE_KEY);
    } catch {
      // Storage restricted
    }
    setPin("");
  };

  if (isUnlocked) {
    return (
      <div className="relative animate-panel-in">
        {/* Crew Status Bar */}
        <div
          className="w-full py-2 px-4 flex items-center justify-between text-xs border-b sticky top-0 z-40"
          style={{
            background: "var(--bg)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ background: "var(--ok)" }}
            />
            <span className="label-caps" style={{ color: "var(--muted)" }}>
              {isMasterSession ? "Master Access" : "Crew Active"}
            </span>
            <span
              className="label-caps px-2 py-0.5 rounded"
              style={{
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                color: config.accentColor,
              }}
            >
              {screenTitle}
            </span>
          </div>

          <button
            type="button"
            onClick={handleLock}
            className="btn btn-danger text-xs px-3 py-1"
            style={{ minHeight: "28px" }}
            title="Lock screen immediately"
          >
            Lock
          </button>
        </div>

        {children}
      </div>
    );
  }

  const isLockedOut = cooldownSeconds > 0;

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center p-4 animate-panel-in">
      <div className="w-full max-w-xs flex justify-start mb-4">
        <Link
          href="/"
          className="btn btn-secondary text-xs px-3 py-1.5"
          style={{ minHeight: "36px" }}
        >
          ← Exit to Hub
        </Link>
      </div>

      <div
        className={`w-full max-w-xs card-elevated p-6 flex flex-col items-center gap-5 transition-[transform,background-color,border-color,color,opacity,box-shadow] ${
          errorShake ? "animate-shake" : ""
        }`}
        style={{
          borderColor: errorShake ? "var(--err)" : "var(--border)",
        }}
      >
        {/* Header & Station Badge */}
        <div className="flex flex-col items-center text-center gap-2 w-full">
          <div
            className="label-caps px-2.5 py-1 rounded"
            style={{
              background: "var(--bg)",
              border: "1px solid var(--border)",
              color: config.accentColor,
            }}
          >
            {screenTitle}
          </div>
          <h1 className="font-arcade text-xl tracking-tight text-white">
            Crew Authorization
          </h1>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            Enter your 4-digit station PIN to unlock
          </p>
        </div>

        {/* PIN Indicators */}
        <div className="flex items-center gap-3.5 py-1">
          {[0, 1, 2, 3].map((idx) => {
            const isFilled = pin.length > idx;
            const activeColor = errorShake ? "var(--err)" : config.accentColor;
            return (
              <div
                key={idx}
                className="w-3.5 h-3.5 rounded-full transition-[transform,background-color,border-color,color,opacity,box-shadow] duration-150"
                style={{
                  background: isFilled ? activeColor : "transparent",
                  border: `2px solid ${isFilled || errorShake ? activeColor : "var(--raised)"}`,
                  transform: isFilled ? "scale(1.1)" : "scale(1)",
                }}
              />
            );
          })}
        </div>

        {/* Error / Cooldown Slot */}
        <div className="h-4 flex items-center justify-center">
          {isLockedOut ? (
            <span className="label-caps" style={{ color: "var(--err)" }}>
              Locked · Retry in {cooldownSeconds}s
            </span>
          ) : errorMessage ? (
            <span className="text-xs font-semibold" style={{ color: "var(--err)" }}>
              {errorMessage}
            </span>
          ) : null}
        </div>

        {/* 3x4 Tactile Numpad */}
        <div className="grid grid-cols-3 gap-2 w-full">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
            <button
              key={num}
              type="button"
              disabled={isLockedOut}
              onClick={() => handleDigit(num)}
              className="py-3 rounded-lg text-lg font-bold font-mono transition-colors active:scale-[0.96] hover:bg-[var(--raised)] disabled:opacity-35 cursor-pointer"
              style={{
                background: "var(--bg)",
                border: "1px solid var(--border)",
                color: "var(--text)",
              }}
            >
              {num}
            </button>
          ))}

          <button
            type="button"
            disabled={isLockedOut}
            onClick={handleClear}
            className="py-3 rounded-lg label-caps transition-colors active:scale-[0.96] hover:bg-[var(--raised)] disabled:opacity-35 cursor-pointer"
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--muted)",
            }}
          >
            CLR
          </button>

          <button
            type="button"
            disabled={isLockedOut}
            onClick={() => handleDigit("0")}
            className="py-3 rounded-lg text-lg font-bold font-mono transition-colors active:scale-[0.96] hover:bg-[var(--raised)] disabled:opacity-35 cursor-pointer"
            style={{
              background: "var(--bg)",
              border: "1px solid var(--border)",
              color: "var(--text)",
            }}
          >
            0
          </button>

          <button
            type="button"
            disabled={isLockedOut}
            onClick={handleBackspace}
            className="py-3 rounded-lg text-sm font-bold transition-colors active:scale-[0.96] hover:bg-[var(--raised)] disabled:opacity-35 cursor-pointer"
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--muted)",
            }}
            title="Backspace"
          >
            ⌫
          </button>
        </div>

        <p className="text-[11px] text-center" style={{ color: "var(--dim)" }}>
          Station-scoped access · Ask event lead if locked
        </p>
      </div>
    </div>
  );
}
