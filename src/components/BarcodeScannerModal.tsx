import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Keyboard,
  RefreshCw,
  ScanBarcode,
  X,
} from 'lucide-react';
import { playScanBeep } from '../utils/bulkImport';

export interface ScanFeedback {
  code: string;
  ok: boolean;
  label: string;
  sublabel?: string;
  at: number;
  actionLabel?: string;
  onAction?: () => void;
}

interface Props {
  open: boolean;
  title?: string;
  /** Continuous mode stays open after each scan (great for POS billing). */
  continuous?: boolean;
  /** Optional feedback banner shown inside the modal after each scan in continuous mode. */
  lastFeedback?: ScanFeedback | null;
  /** Number of items currently in the active bill (shown in POS continuous mode). */
  cartItemCount?: number;
  onClose: () => void;
  onScan: (code: string) => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export function BarcodeScannerModal({
  open,
  title = 'Scan Barcode',
  continuous = false,
  lastFeedback,
  cartItemCount,
  onClose,
  onScan,
}: Props) {
  const reactId = useId();
  const readerId = `barcode-reader-${reactId.replace(/[^a-zA-Z0-9]/g, '')}`;

  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [manualCode, setManualCode] = useState('');
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const closedRef = useRef(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    setMode('camera');
    setManualCode('');
    setTorchOn(false);
    setTorchSupported(false);
    lastScanRef.current = { code: '', time: 0 };
    closedRef.current = false;
  }, [open]);

  useEffect(() => {
    if (!open || mode !== 'camera') return;
    let cancelled = false;
    setCameraStatus('starting');
    setCameraError('');
    setTorchOn(false);
    setTorchSupported(false);

    const stopScanner = async (instance: Html5Qrcode | null) => {
      if (!instance) return;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors during unmount
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors
      }
    };

    const startTimer = window.setTimeout(async () => {
      if (cancelled) return;
      const el = document.getElementById(readerId);
      if (!el) return;

      const scanner = new Html5Qrcode(readerId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      scannerRef.current = scanner;

      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: (viewW: number, viewH: number) => {
              const w = Math.max(180, Math.min(Math.floor(viewW * 0.82), 340));
              const h = Math.max(110, Math.min(Math.floor(viewH * 0.48), 200));
              return { width: w, height: h };
            },
            aspectRatio: 4 / 3,
          },
          (decodedText) => {
            if (cancelled || closedRef.current) return;
            const clean = decodedText.trim();
            if (!clean) return;
            const now = Date.now();
            // 1.3s cooldown prevents double-billing the same item in one pass
            if (
              lastScanRef.current.code === clean &&
              now - lastScanRef.current.time < 1300
            ) {
              return;
            }
            lastScanRef.current = { code: clean, time: now };
            if (!continuous) {
              closedRef.current = true;
              playScanBeep('success');
              onScanRef.current(clean);
              void stopScanner(scanner).finally(() => onCloseRef.current());
            } else {
              onScanRef.current(clean);
            }
          },
          () => {
            // Ignore frame-level decode misses
          }
        );

        if (cancelled) {
          await stopScanner(scanner);
          return;
        }

        setCameraStatus('active');

        try {
          const caps = scanner.getRunningTrackCameraCapabilities();
          if (caps && caps.torchFeature && caps.torchFeature().isSupported()) {
            setTorchSupported(true);
          }
        } catch {
          // Torch not supported on this device/browser
        }
      } catch (err) {
        if (cancelled) return;
        const raw = err instanceof Error ? err.message : String(err);
        let msg = 'Could not start camera. Allow camera access or use Manual / USB Scanner below.';
        if (/notallowed|permission/i.test(raw)) {
          msg = 'Camera permission denied. Allow camera access in browser settings or use Manual / USB Scanner.';
        } else if (/notfound|no camera|requested device not found/i.test(raw)) {
          msg = 'No camera detected on this device. Use a USB/Bluetooth scanner or type the code below.';
        } else if (/https|secure/i.test(raw)) {
          msg = 'Camera scanning requires a secure HTTPS connection.';
        }
        setCameraError(msg);
        setCameraStatus('error');
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      const current = scannerRef.current;
      scannerRef.current = null;
      void stopScanner(current);
    };
  }, [open, mode, readerId, continuous, retryCount]);

  const handleToggleTorch = async () => {
    const scanner = scannerRef.current;
    if (!scanner || !torchSupported) return;
    try {
      const next = !torchOn;
      await scanner.getRunningTrackCameraCapabilities().torchFeature().apply(next);
      setTorchOn(next);
    } catch {
      // Ignore torch toggle failures
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    onScan(clean);
    setManualCode('');
    if (!continuous) {
      onClose();
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/70 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-xl flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-5 h-5 text-[#15803D]" />
            <div>
              <h3 className="text-sm font-bold text-[#172033]">{title}</h3>
              {continuous && typeof cartItemCount === 'number' && (
                <p className="text-[11px] text-[#64748B]">
                  {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'} in bill · auto-closes after scan
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-1.5 text-[#64748B] hover:text-[#172033] rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="px-4 pt-3">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('camera')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                mode === 'camera'
                  ? 'bg-white text-[#15803D] shadow-sm'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              Camera Scan
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white text-[#15803D] shadow-sm'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              USB / Type Code
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 overflow-y-auto">
          {mode === 'camera' ? (
            <div className="space-y-3">
              <div className="relative bg-slate-950 rounded-xl overflow-hidden min-h-[240px] flex items-center justify-center">
                <div id={readerId} className="w-full" />

                {cameraStatus === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 text-white gap-2 px-4 text-center">
                    <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
                    <span className="text-xs font-medium">Opening rear camera...</span>
                  </div>
                )}

                {cameraStatus === 'error' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-white gap-3 px-6 text-center">
                    <CameraOff className="w-8 h-8 text-amber-400" />
                    <p className="text-xs leading-relaxed text-slate-200">{cameraError}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRetryCount((c) => c + 1)}
                        className="px-3 py-1.5 text-xs font-semibold bg-white/15 hover:bg-white/25 rounded-lg cursor-pointer"
                      >
                        Retry Camera
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('manual')}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                      >
                        Type / USB Scan
                      </button>
                    </div>
                  </div>
                )}

                {cameraStatus === 'active' && torchSupported && (
                  <button
                    type="button"
                    onClick={handleToggleTorch}
                    aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                    className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/70 text-white hover:bg-slate-900 cursor-pointer"
                  >
                    {torchOn ? (
                      <FlashlightOff className="w-4 h-4 text-amber-300" />
                    ) : (
                      <Flashlight className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>

              <p className="text-[11px] text-center text-[#64748B]">
                Hold barcode inside the frame (supports EAN-13, EAN-8, UPC, Code-128 & QR).
              </p>
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-3 py-2">
              <p className="text-xs text-[#64748B]">
                Keep cursor in the box below and scan with a USB/Bluetooth scanner, or enter the
                EAN/SKU number manually.
              </p>
              <input
                type="text"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="e.g. 8901725121112"
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
              />
              <button
                type="submit"
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                {continuous ? 'Add Item to Bill' : 'Use This Barcode'}
              </button>
            </form>
          )}

          {/* Live feedback banner in continuous POS scan mode */}
          {continuous && lastFeedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 border flex items-start gap-2.5 text-xs ${
                lastFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  lastFeedback.ok ? 'text-[#15803D]' : 'text-red-600'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{lastFeedback.label}</div>
                <div className="text-[11px] opacity-80 font-mono truncate">
                  {lastFeedback.sublabel || lastFeedback.code}
                </div>
              </div>
              {lastFeedback.actionLabel && lastFeedback.onAction && (
                <button
                  type="button"
                  onClick={lastFeedback.onAction}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md shrink-0 cursor-pointer"
                >
                  {lastFeedback.actionLabel}
                </button>
              )}
            </div>
          )}

          {continuous && (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
            >
              Done Scanning{typeof cartItemCount === 'number' ? ` (${cartItemCount} in Bill)` : ''}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
