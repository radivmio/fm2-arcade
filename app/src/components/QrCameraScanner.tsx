"use client";

import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { hapticError, hapticSuccess, playScanSound } from "@/lib/audio";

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

// html5-qrcode sizes its decode canvas to the on-screen viewfinder, so a QR that
// is small in the room (a card shown on another phone's screen) reaches the
// decoder only a few pixels wide per module. Laying the reader out at 3x and
// scaling it back down with a transform gives the decoder a ~1000px frame while
// the operator still sees a normal-sized preview.
const DECODE_SCALE = 3;

// Photo-of-a-screen scanning needs pixels: without this the browser hands back
// a 640x480 stream and the QR is smeared before it is ever cropped.
const MAX_RESOLUTION = { width: { ideal: 1920 }, height: { ideal: 1440 } } as const;

function scanConstraints(
  target: string | { facingMode: "environment" }
): MediaTrackConstraints {
  return typeof target === "string"
    ? { deviceId: { exact: target }, ...MAX_RESOLUTION }
    : { facingMode: "environment", ...MAX_RESOLUTION };
}

function scanConfig(target: string | { facingMode: "environment" }) {
  return {
    fps: 20,
    // No qrbox: the whole visible frame is decoded, so the code does not have to
    // be lined up inside the reticle — only somewhere in view.
    disableFlip: true,
    videoConstraints: scanConstraints(target),
  };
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
  const [videoAspect, setVideoAspect] = useState(4 / 3);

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

  function playBeep() {
    playScanSound();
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

  function syncVideoSurface() {
    const videoEl = document.querySelector(`#${readerId} video`) as HTMLVideoElement | null;
    if (videoEl?.videoWidth && videoEl.videoHeight) {
      setVideoAspect(videoEl.videoWidth / videoEl.videoHeight);
    }
    detectTorchCapability();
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
      // Android/Chrome ship a native decoder that is far better at reading a
      // code off a bright, slightly blurry screen. It silently falls back to the
      // bundled ZXing decoder where the API is missing (iOS Safari).
      useBarCodeDetectorIfSupported: true,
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
            scanConfig(camId),
            (decodedText) => {
              if (isMounted) handleScanSuccess(decodedText);
            },
            () => {}
          );
        } else {
          await scanner.start(
            { facingMode: "environment" },
            scanConfig({ facingMode: "environment" }),
            (decodedText) => {
              if (isMounted) handleScanSuccess(decodedText);
            },
            () => {}
          );
        }

        if (isMounted) {
          setTimeout(syncVideoSurface, 800);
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
        scanConfig(camId),
        (decodedText) => {
          handleScanSuccess(decodedText);
        },
        () => {}
      );
      setTimeout(syncVideoSurface, 800);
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
    const scanner = scannerRef.current;
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file || !scanner) return;

    setError(null);
    setStarting(true);

    // html5-qrcode only allows scanFile() from the NOT_STARTED state, so a live
    // camera has to be parked first and brought back afterwards.
    const wasScanning = scanner.isScanning;
    let decoded: string | null = null;
    try {
      if (wasScanning) await scanner.stop();
      decoded = await scanner.scanFile(file, true);
    } catch {
      setError(
        "No QR code found in that photo. Move closer, avoid glare, and keep the whole code in frame."
      );
    } finally {
      setStarting(false);
      // Restart the camera unless this photo completed a single-scan hand-off.
      if (wasScanning && (!decoded || continuous)) setRetryCount((c) => c + 1);
    }

    if (decoded) handleScanSuccess(decoded);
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
              className={`w-2 h-2 rounded-full shrink-0 ${scanResult || paused || starting ? "" : "animate-pulse"}`}
              style={{
                background: scanResult ? "var(--ok)" : paused || starting ? "var(--coin)" : "var(--primary)",
              }}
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
          className={`relative w-full ${viewfinderClassName ?? ""} bg-black overflow-hidden`}
          style={{ aspectRatio: videoAspect }}
        >
          {/* Camera feed. The reader is laid out DECODE_SCALE times wider than the
              viewfinder and scaled back with a transform, so html5-qrcode decodes
              a large frame instead of the few hundred pixels on screen. */}
          <div className="absolute inset-0 overflow-hidden flex items-center justify-center">
            <div
              className="shrink-0"
              style={{
                width: `${DECODE_SCALE * 100}%`,
                transform: `scale(${1 / DECODE_SCALE})`,
              }}
            >
              <div id={readerId} className="w-full" />
            </div>
          </div>

          {/* Paused Overlay */}
          {paused && !starting && !error && (
            <div className="absolute inset-0 bg-[rgba(26,10,0,0.72)] backdrop-blur-xs flex flex-col items-center justify-center p-4 text-center gap-2 z-20">
              <span className="text-2xl">⏸</span>
              <span className="label-caps text-xs" style={{ color: "#FFE2A8" }}>
                {pauseMessage}
              </span>
            </div>
          )}

          {/* Carnival scan reticle */}
          {!error && !starting && !paused && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              {/* Outer target box with dark vignette surround */}
              <div
                className="relative rounded-lg flex items-center justify-center transition-[transform,background-color,border-color,color,opacity,box-shadow] duration-300"
                style={{
                  width: "min(62%, 15rem)",
                  aspectRatio: "1",
                  boxShadow: "0 0 0 9999px rgba(253, 244, 227, 0.72)",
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
                    className="absolute left-3 right-3 h-0.5 animate-scan-sweep rounded-full"
                    style={{
                      background: "linear-gradient(90deg, transparent 0%, var(--primary) 50%, transparent 100%)",
                    }}
                  />
                )}

                {/* Success Card Identified Pop */}
                {scanResult && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[rgba(26,10,0,0.72)] rounded-lg animate-success-pop z-20">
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
                        background: "rgba(46, 125, 50, 0.16)",
                        color: "var(--ok)",
                        border: "1px solid var(--ok)",
                      }}
                    >
                      CARD VERIFIED
                    </span>
                    <span className="font-mono text-xs mt-1" style={{ color: "#FFF8EC" }}>
                      #{scanResult.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Loading state */}
          {starting && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[rgba(26,10,0,0.88)] z-10">
              <div
                className="w-10 h-10 rounded-full border-3 border-t-transparent animate-spin"
                style={{ borderColor: "var(--coin)", borderTopColor: "transparent" }}
              />
              <span className="font-arcade text-xs text-center" style={{ color: "#FFE2A8" }}>
                INITIALIZING OPTICS…
              </span>
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                Accessing camera feed
              </span>
            </div>
          )}

          {/* Error state */}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3 bg-[rgba(26,10,0,0.92)] z-20">
              <span className="text-4xl">⚠</span>
              <p className="text-sm font-semibold leading-relaxed" style={{ color: "#FFD6D6" }}>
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
            : "Align QR in frame — phone screens scan too"}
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
              background: torchOn ? "rgba(245, 166, 35, 0.25)" : "var(--raised)",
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
              color: "var(--primary-text)",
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[rgba(26,10,0,0.72)] backdrop-blur-md transition-opacity"
      role="dialog"
      aria-modal="true"
    >
      {scannerCard}
    </div>
  );
}


