"use client";

import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { hapticError, hapticSuccess } from "@/lib/audio";

interface QrCameraScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
  continuous?: boolean;
  inline?: boolean;
  paused?: boolean;
  pauseMessage?: string;
  cooldownMs?: number;
  viewfinderClassName?: string;
}

function computeQrBox(viewfinderWidth: number, viewfinderHeight: number) {
  const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
  const size = Math.max(50, Math.floor(minEdge * 0.75));
  return { width: size, height: size };
}

export default function QrCameraScanner({
  isOpen,
  onClose,
  onScan,
  title = "Scan Player Card QR",
  continuous = false,
  inline = false,
  paused = false,
  pauseMessage = "Scanner paused — finish current action",
  cooldownMs = 5000,
  viewfinderClassName,
}: QrCameraScannerProps) {
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isLockedRef = useRef(false);
  const pausedRef = useRef(paused);
  const onScanRef = useRef(onScan);
  const recentCodesRef = useRef<Map<string, number>>(new Map());
  const duplicateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readerId = inline ? "arcade-qr-reader-inline" : "arcade-qr-reader";

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  // Play crisp high-tech arcade chime on successful scan
  function playBeep() {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // Primary tone
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(659.25, now); // E5
      osc1.frequency.exponentialRampToValueAtTime(1046.5, now + 0.09); // C6
      gain1.gain.setValueAtTime(0.25, now);
      gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.18);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.18);

      // Harmonizing overtone
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(1318.5, now + 0.05); // E6
      gain2.gain.setValueAtTime(0.12, now + 0.05);
      gain2.gain.exponentialRampToValueAtTime(0.005, now + 0.2);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.05);
      osc2.stop(now + 0.2);
    } catch {
      // Audio context might be restricted, ignore safely
    }
  }

  function handleScanSuccess(decodedText: string) {
    const now = Date.now();
    // Debounce guard: Ignore if scanner is locked or paused
    if (isLockedRef.current || pausedRef.current) return;

    // Anti-double/triple scan guard: per-code cooldown in continuous mode
    const lastSeen = recentCodesRef.current.get(decodedText) ?? 0;
    if (now - lastSeen < cooldownMs) {
      if (continuous) {
        setDuplicateNotice(`#${decodedText.slice(0, 8).toUpperCase()} already scanned — present next card`);
        if (duplicateTimerRef.current) clearTimeout(duplicateTimerRef.current);
        duplicateTimerRef.current = setTimeout(() => setDuplicateNotice(null), 1600);
      }
      return;
    }

    isLockedRef.current = true;
    recentCodesRef.current.set(decodedText, now);
    setDuplicateNotice(null);

    setScanResult(decodedText);
    playBeep();
    hapticSuccess();

    if (continuous) {
      // In continuous mode: trigger onScan immediately, show success HUD for 900ms, then reset for next scan
      onScanRef.current(decodedText);
      setTimeout(() => {
        setScanResult(null);
        isLockedRef.current = false;
      }, 900);
    } else {
      // Single scan mode: Brief 420ms lock sequence to show the green confirmation HUD before closing
      setTimeout(() => {
        onScanRef.current(decodedText);
        onClose();
        isLockedRef.current = false;
      }, 420);
    }
  }

  function detectTorchCapability() {
    try {
      const videoEl = document.querySelector(`#${readerId} video`) as HTMLVideoElement | null;
      const stream = videoEl?.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks()[0] as (MediaStreamTrack & { getCapabilities?: () => Record<string, unknown> }) | undefined;
      if (!track) return;

      const capabilities = track.getCapabilities?.();
      if (capabilities && "torch" in capabilities) {
        setTorchAvailable(true);
      } else {
        setTorchAvailable(false);
      }
    } catch {
      setTorchAvailable(false);
    }
  }

  async function toggleTorch() {
    try {
      const videoEl = document.querySelector(`#${readerId} video`) as HTMLVideoElement | null;
      const stream = videoEl?.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks()[0] as (MediaStreamTrack & { applyConstraints?: (constraints: MediaTrackConstraints) => Promise<void> }) | undefined;
      if (track?.applyConstraints) {
        const nextState = !torchOn;
        await track.applyConstraints({
          // @ts-ignore MediaTrackConstraints torch
          advanced: [{ torch: nextState }],
        });
        setTorchOn(nextState);
      }
    } catch {
      // Torch not supported on this track
    }
  }

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setError(null);
    setStarting(true);
    setScanResult(null);
    setDuplicateNotice(null);
    setTorchOn(false);
    setTorchAvailable(false);
    isLockedRef.current = false;
    recentCodesRef.current.clear();

    const scanner = new Html5Qrcode(readerId, {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      verbose: false,
    });
    scannerRef.current = scanner;

    async function startScanner() {
      try {
        const devices = await Html5Qrcode.getCameras();
        if (!isMounted) return;

        if (devices && devices.length > 0) {
          setCameras(devices);
          const backCam = devices.find((d) => /back|rear|environment/i.test(d.label));
          const camId = backCam ? backCam.id : devices[0].id;
          setSelectedCameraId(camId);

          await scanner.start(
            camId,
            {
              fps: 20,
              qrbox: computeQrBox,
              aspectRatio: 1.0,
            },
            (decodedText) => {
              if (isMounted) handleScanSuccess(decodedText);
            },
            () => {}
          );
        } else {
          await scanner.start(
            { facingMode: "environment" },
            {
              fps: 20,
              qrbox: { width: 250, height: 250 },
              aspectRatio: 1.0,
            },
            (decodedText) => {
              if (isMounted) handleScanSuccess(decodedText);
            },
            () => {}
          );
        }

        if (isMounted) {
          setTimeout(detectTorchCapability, 800);
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        hapticError();
        const msg = err instanceof Error ? err.message : String(err);
        if (/NotAllowedError|Permission/i.test(msg)) {
          setError(
            "Camera permission was denied. Please allow camera access in your browser settings and try again."
          );
        } else if (/NotFoundError|device/i.test(msg)) {
          setError("No camera found on this device.");
        } else if (/secure context|https/i.test(msg)) {
          setError("Camera access requires a secure connection (HTTPS or localhost).");
        } else {
          setError(`Unable to start camera: ${msg}`);
        }
      } finally {
        if (isMounted) {
          setStarting(false);
        }
      }
    }

    startScanner();

    return () => {
      isMounted = false;
      if (scanner.isScanning) {
        scanner
          .stop()
          .then(() => scanner.clear())
          .catch(() => {});
      } else {
        try {
          scanner.clear();
        } catch {}
      }
      scannerRef.current = null;
    };
  }, [isOpen, retryCount]);

  async function switchCamera(camId: string) {
    if (!scannerRef.current || !scannerRef.current.isScanning) return;
    try {
      setStarting(true);
      setSelectedCameraId(camId);
      setTorchOn(false);
      await scannerRef.current.stop();
      await scannerRef.current.start(
        camId,
        {
          fps: 20,
          qrbox: computeQrBox,
          aspectRatio: 1.0,
        },
        (decodedText) => {
          handleScanSuccess(decodedText);
        },
        () => {}
      );
      setTimeout(detectTorchCapability, 800);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to switch camera");
    } finally {
      setStarting(false);
    }
  }

  async function handleFlipCamera() {
    if (cameras.length <= 1) return;
    const currentIndex = cameras.findIndex((c) => c.id === selectedCameraId);
    const nextIndex = (currentIndex + 1) % cameras.length;
    await switchCamera(cameras[nextIndex].id);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !scannerRef.current) return;
    try {
      setStarting(true);
      const decoded = await scannerRef.current.scanFile(file, true);
      handleScanSuccess(decoded);
    } catch {
      setError("No valid QR code recognized in this photo. Try another image or scan directly.");
    } finally {
      setStarting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  if (!isOpen) return null;

  const scannerCard = (
      <div
        className={`w-full ${inline ? "" : "max-w-sm"} rounded-xl overflow-hidden flex flex-col shadow-2xl relative border`}
        style={{
          background: "var(--surface)",
          borderColor: scanResult ? "var(--ok)" : paused ? "var(--coin)" : "var(--border)",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: "var(--border)", background: "var(--bg)" }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                scanResult
                  ? "bg-emerald-400"
                  : paused
                  ? "bg-amber-400"
                  : starting
                  ? "bg-amber-400 animate-pulse"
                  : "bg-sky-400 animate-pulse"
              }`}
            />
            <span
              className="label-caps truncate"
              style={{ color: scanResult ? "var(--ok)" : paused ? "var(--coin)" : "var(--text)" }}
            >
              {scanResult ? "CARD SCANNED" : paused ? "SCANNER PAUSED" : title}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold transition-colors hover:bg-[var(--raised)] cursor-pointer shrink-0"
            style={{
              background: "var(--surface-2)",
              color: "var(--muted)",
              border: "1px solid var(--border)",
            }}
            aria-label="Close scanner"
          >
            ✕
          </button>
        </div>

        {/* Viewfinder Container */}
        <div
          className={`relative w-full ${
            viewfinderClassName ?? (inline ? "h-56 sm:h-64" : "aspect-square")
          } bg-black overflow-hidden flex items-center justify-center`}
        >
          {/* HTML5 QR Container */}
          <div id={readerId} className="w-full h-full" />

          {/* Paused Overlay */}
          {paused && !starting && !error && (
            <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center p-4 text-center gap-2 z-20">
              <span className="text-2xl">⏸</span>
              <span className="label-caps text-xs" style={{ color: "var(--coin)" }}>
                {pauseMessage}
              </span>
            </div>
          )}

          {/* Futuristic Cyberpunk HUD Reticle */}
          {!error && !starting && !paused && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              {/* Outer target box with dark vignette surround */}
              <div
                className="relative w-64 h-64 rounded-lg flex items-center justify-center transition-[transform,background-color,border-color,color,opacity,box-shadow] duration-300"
                style={{
                  boxShadow: "0 0 0 9999px rgba(10, 11, 16, 0.72)",
                }}
              >
                {/* 4 Crisp Corner Brackets */}
                <div
                  className="absolute -top-1 -left-1 w-7 h-7 border-t-2 border-l-2 rounded-tl"
                  style={{ borderColor: scanResult ? "var(--ok)" : "var(--primary)" }}
                />
                <div
                  className="absolute -top-1 -right-1 w-7 h-7 border-t-2 border-r-2 rounded-tr"
                  style={{ borderColor: scanResult ? "var(--ok)" : "var(--primary)" }}
                />
                <div
                  className="absolute -bottom-1 -left-1 w-7 h-7 border-b-2 border-l-2 rounded-bl"
                  style={{ borderColor: scanResult ? "var(--ok)" : "var(--primary)" }}
                />
                <div
                  className="absolute -bottom-1 -right-1 w-7 h-7 border-b-2 border-r-2 rounded-br"
                  style={{ borderColor: scanResult ? "var(--ok)" : "var(--primary)" }}
                />

                {/* Center Crosshair Tick Marks */}
                <div
                  className="absolute w-3 h-0.5 opacity-40"
                  style={{ background: scanResult ? "var(--ok)" : "var(--primary)" }}
                />
                <div
                  className="absolute h-3 w-0.5 opacity-40"
                  style={{ background: scanResult ? "var(--ok)" : "var(--primary)" }}
                />

                {/* Scan Sweep Line */}
                {!scanResult && (
                  <div
                    className="absolute left-3 right-3 h-0.5 animate-laser rounded-full"
                    style={{
                      background: "linear-gradient(90deg, transparent 0%, var(--primary) 50%, transparent 100%)",
                    }}
                  />
                )}

                {/* Success Card Identified Pop */}
                {scanResult && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 rounded-lg animate-success-pop z-20">
                    <div
                      className="w-14 h-14 rounded-full flex items-center justify-center text-2xl font-bold"
                      style={{
                        background: "var(--ok)",
                        color: "var(--bg)",
                      }}
                    >
                      ✓
                    </div>
                    <span
                      className="label-caps mt-3 px-3 py-1 rounded"
                      style={{
                        background: "rgba(34, 197, 94, 0.16)",
                        color: "var(--ok)",
                        border: "1px solid var(--ok)",
                      }}
                    >
                      CARD VERIFIED
                    </span>
                    <span className="font-mono text-xs mt-1" style={{ color: "var(--text)" }}>
                      #{scanResult.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Loading state */}
          {starting && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 z-10">
              <div
                className="w-10 h-10 rounded-full border-3 border-t-transparent animate-spin"
                style={{ borderColor: "var(--primary)", borderTopColor: "transparent" }}
              />
              <span className="font-arcade text-xs text-center" style={{ color: "var(--primary)" }}>
                INITIALIZING OPTICS…
              </span>
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Accessing camera feed
              </span>
            </div>
          )}

          {/* Error state */}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3 bg-black/95 z-20">
              <span className="text-4xl">⚠</span>
              <p className="text-sm font-semibold leading-relaxed" style={{ color: "var(--err)" }}>
                {error}
              </p>
              <div className="flex flex-col gap-2 w-full mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStarting(true);
                    setRetryCount((c) => c + 1);
                  }}
                  className="btn btn-secondary text-xs py-2.5"
                >
                  🔄 Retry Camera
                </button>
                <button onClick={onClose} className="btn btn-primary text-xs py-2.5">
                  ⌨️ Switch to Manual Entry
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Guidance Hint */}
        <div
          className="py-2 text-center text-xs font-semibold tracking-wide border-t"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border)",
            color: scanResult ? "var(--ok)" : duplicateNotice ? "var(--coin)" : "var(--muted)",
          }}
        >
          {scanResult
            ? "✓ Card Scanned!"
            : duplicateNotice
            ? `⏳ ${duplicateNotice}`
            : continuous
            ? "Multi-Scan Active (5s anti-repeat lock) · Present cards"
            : "Align Player Pass QR within frame"}
        </div>

        {/* Action Toolbar */}
        <div
          className="flex items-center justify-between px-4 py-3 border-t"
          style={{ borderColor: "var(--border)", background: "var(--bg)" }}
        >
          {/* Torch Toggle */}
          <button
            type="button"
            onClick={toggleTorch}
            disabled={!torchAvailable || starting || !!error}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
            style={{
              background: torchOn ? "rgba(255,210,31,0.25)" : "var(--raised)",
              color: torchOn ? "var(--coin)" : "var(--muted)",
              border: `1px solid ${torchOn ? "var(--coin)" : "var(--border)"}`,
              opacity: torchAvailable ? 1 : 0.4,
            }}
            title={torchAvailable ? "Toggle Torch Light" : "Torch not supported on this camera"}
          >
            <span>{torchOn ? "⚡" : "🔦"}</span>
            <span>{torchOn ? "Flash ON" : "Flash"}</span>
          </button>

          {/* Camera Flip (if multiple cameras) */}
          {cameras.length > 1 && (
            <button
              type="button"
              onClick={handleFlipCamera}
              disabled={starting || !!error}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] active:scale-[0.96]"
              style={{
                background: "var(--raised)",
                color: "var(--text)",
                border: "1px solid var(--border)",
              }}
              title="Flip to next camera"
            >
              <span>🔄</span>
              <span>Flip Cam</span>
            </button>
          )}

          {/* Photo upload fallback */}
          <label
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer"
            style={{
              background: "var(--raised)",
              color: "var(--primary)",
              border: "1px solid var(--border)",
            }}
            title="Scan from a photo file"
          >
            <span>📁</span>
            <span>Photo</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
          </label>
        </div>
      </div>
  );

  if (inline) {
    return scannerCard;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md transition-opacity"
      role="dialog"
      aria-modal="true"
    >
      {scannerCard}
    </div>
  );
}
