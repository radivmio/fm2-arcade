"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { playTabSound, playTapSound, unlockAudio } from "@/lib/audio";

const ROUTE_CHORDS: { key: string; label: string; href: string }[] = [
  { key: "h", label: "Hub", href: "/" },
  { key: "l", label: "Live Board", href: "/live" },
  { key: "j", label: "Jumbotron TV", href: "/live?tv=1" },
  { key: "p", label: "Player Passport", href: "/player" },
  { key: "b", label: "Game Booth", href: "/booth" },
  { key: "c", label: "Cashier", href: "/cashier" },
  { key: "r", label: "Prize Counter", href: "/prizes" },
  { key: "a", label: "Admin", href: "/admin" },
  { key: "g", label: "Games", href: "/games" },
  { key: "k", label: "Cards", href: "/cards" },
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function focusPrimarySearch(): boolean {
  const selectors = [
    'input[data-keybind-search="true"]',
    'input[type="search"]',
    'input[placeholder*="Search" i]',
    'input[placeholder*="Card ID" i]',
    'input[placeholder*="Scan" i]',
    'input[placeholder*="Paste or type" i]',
  ];
  for (const sel of selectors) {
    const candidates = Array.from(document.querySelectorAll<HTMLInputElement>(sel));
    const visible = candidates.find((el) => !el.disabled && el.offsetParent !== null);
    if (visible) {
      visible.focus();
      visible.select();
      return true;
    }
  }
  return false;
}

export default function GlobalKeybinds() {
  const router = useRouter();
  const pathname = usePathname();
  const [chordPending, setChordPending] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const chordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setShowHelp(false);
    setChordPending(false);
  }, [pathname]);

  // Unlock Web Audio on first user gesture + provide subtle tactile clicks on .btn controls
  useEffect(() => {
    const onFirstGesture = () => {
      unlockAudio();
    };
    const onDelegatedClick = (e: MouseEvent) => {
      unlockAudio();
      const target = e.target;
      if (!(target instanceof Element)) return;
      const btn = target.closest("button.btn, a.btn");
      if (!btn) return;
      if ((btn as HTMLButtonElement).disabled || btn.getAttribute("aria-disabled") === "true") return;
      playTapSound();
    };
    window.addEventListener("pointerdown", onFirstGesture, { once: true, passive: true });
    window.addEventListener("keydown", onFirstGesture, { once: true });
    document.addEventListener("click", onDelegatedClick);
    return () => {
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("keydown", onFirstGesture);
      document.removeEventListener("click", onDelegatedClick);
    };
  }, []);

  useEffect(() => {
    const clearChord = () => {
      setChordPending(false);
      if (chordTimerRef.current) {
        clearTimeout(chordTimerRef.current);
        chordTimerRef.current = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Esc blurs active input or closes the global shortcut modal
      if (e.key === "Escape") {
        clearChord();
        if (isEditableElement(e.target)) {
          (e.target as HTMLElement).blur();
          return;
        }
        if (showHelp) {
          e.preventDefault();
          setShowHelp(false);
        }
        return;
      }

      if (isEditableElement(e.target)) return;

      const key = e.key.toLowerCase();

      // Complete a pending `g + <key>` navigation chord
      if (chordPending) {
        const match = ROUTE_CHORDS.find((r) => r.key === key);
        clearChord();
        if (match) {
          e.preventDefault();
          playTabSound();
          router.push(match.href);
        }
        return;
      }

      // Start `g` navigation chord
      if (key === "g") {
        e.preventDefault();
        setChordPending(true);
        chordTimerRef.current = setTimeout(() => {
          setChordPending(false);
          chordTimerRef.current = null;
        }, 900);
        return;
      }

      // Focus primary search / card lookup input
      if (e.key === "/") {
        if (focusPrimarySearch()) {
          e.preventDefault();
        }
        return;
      }

      // /live owns its own `?` shortcut modal with TV-mode controls
      if (e.key === "?" && pathname !== "/live") {
        e.preventDefault();
        setShowHelp((v) => !v);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (chordTimerRef.current) clearTimeout(chordTimerRef.current);
    };
  }, [chordPending, showHelp, pathname, router]);

  return (
    <>
      {chordPending && (
        <div
          className="fixed bottom-4 right-4 z-50 card-elevated px-3.5 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 max-w-[calc(100vw-2rem)] pointer-events-none"
          style={{ borderColor: "var(--primary)" }}
        >
          <span className="label-caps text-xs" style={{ color: "var(--primary-text)" }}>
            G →
          </span>
          <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
            H Hub · L Live · J TV · P Player · B Booth · C Cashier · R Prizes · A Admin
          </span>
        </div>
      )}

      {showHelp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(253, 244, 227, 0.9)" }}
          onClick={() => setShowHelp(false)}
        >
          <div
            className="card-elevated p-5 w-full max-w-md max-h-[85dvh] overflow-y-auto flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b pb-2"
              style={{ borderColor: "var(--border)" }}
            >
              <span className="label-caps" style={{ color: "var(--primary)" }}>
                Keyboard Navigation
              </span>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="label-caps px-2 py-0.5 rounded border cursor-pointer"
                style={{ borderColor: "var(--border)", color: "var(--muted)" }}
              >
                ESC
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <span className="label-caps text-[10px]" style={{ color: "var(--dim-text)" }}>
                Global Actions
              </span>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                <dt className="font-mono text-text">/</dt>
                <dd style={{ color: "var(--muted)" }}>Focus search or card lookup</dd>
                <dt className="font-mono text-text">Esc</dt>
                <dd style={{ color: "var(--muted)" }}>Blur input or close modal</dd>
                <dt className="font-mono text-text">?</dt>
                <dd style={{ color: "var(--muted)" }}>Toggle this shortcut guide</dd>
              </dl>
            </div>

            {pathname === "/admin" && (
              <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                <span className="label-caps text-[10px]" style={{ color: "var(--dim-text)" }}>
                  Admin Tabs
                </span>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                  <dt className="font-mono text-text">← / →</dt>
                  <dd style={{ color: "var(--muted)" }}>Previous / next admin tab</dd>
                  <dt className="font-mono text-text">1 – 6</dt>
                  <dd style={{ color: "var(--muted)" }}>Jump to tab (Cards → Export)</dd>
                </dl>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
              <span className="label-caps text-[10px]" style={{ color: "var(--dim-text)" }}>
                Go To Route (press G, then key)
              </span>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {ROUTE_CHORDS.map((r) => (
                  <div key={r.key} className="flex items-center gap-2">
                    <kbd className="font-mono text-text">G {r.key.toUpperCase()}</kbd>
                    <span style={{ color: "var(--muted)" }}>{r.label}</span>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

