import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, X, ImageUp, SwitchCamera } from 'lucide-react';

/**
 * Extracts a clean StockPilot traceability code from raw QR content:
 * handles full URLs like https://.../trace/BAT-101, #/trace/BAT-101, ?code=BAT-101, or plain codes.
 */
export function extractTraceCode(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  const fromQuery = s.match(/[?&]code=([^&#]+)/i);
  if (fromQuery) return decodeURIComponent(fromQuery[1]).trim();
  const fromTrace = s.match(/#?\/?trace\/([^?&#]+)/i);
  if (fromTrace) return decodeURIComponent(fromTrace[1]).trim();
  return s;
}

/**
 * Mobile-ready live camera QR scanner + photo QR upload fallback.
 * Uses pure-JS jsQR on canvas frames so it works on iPhone Safari (iOS), Android Chrome,
 * Edge, and desktop webcams — zero dependency on BarcodeDetector API!
 */
export default function MobileQRScanner({ open, onClose, onDetected }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(0);
  const activeRef = useRef(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('Starting camera…');

  useEffect(() => {
    if (!open) return undefined;
    activeRef.current = true;
    setErr('');
    setStatus('Opening camera…');

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Live camera access is unavailable on this browser/HTTP context. Use HTTPS or upload a photo of the QR sticker.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!activeRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true'); // Required for iPhone Safari inline video
          await video.play();
          setStatus('Point camera at the QR sticker…');
          scanFrame();
        }
      } catch (e) {
        setErr(
          e?.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in browser settings, or upload a photo of the QR below.'
            : (e?.message || 'Unable to start camera. Try uploading a QR photo instead.'),
        );
        setStatus('');
      }
    }

    function scanFrame() {
      if (!activeRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        const w = Math.min(720, video.videoWidth);
        const h = Math.round((video.videoHeight / video.videoWidth) * w);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          const hit = jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' });
          if (hit?.data) {
            const code = extractTraceCode(hit.data);
            if (code) {
              try { navigator.vibrate?.(60); } catch {}
              activeRef.current = false;
              stopCamera();
              onDetected?.(code);
              onClose?.();
              return;
            }
          }
        }
      }
      rafRef.current = window.requestAnimationFrame(scanFrame);
    }

    function stopCamera() {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    }

    void start();
    return () => {
      activeRef.current = false;
      stopCamera();
    };
  }, [open, facingMode]);

  function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const hit = jsQR(data.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
        if (hit?.data) {
          const code = extractTraceCode(hit.data);
          onDetected?.(code);
          onClose?.();
        } else {
          setErr('Could not find a clear QR code in that photo. Move closer, improve lighting, and try again.');
        }
      };
      img.onerror = () => setErr('Could not read that image file.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  if (!open) return null;

  return (
    <div className="sp-qr-backdrop" role="dialog" aria-modal="true" aria-label="Scan QR Code" onClick={onClose}>
      <div className="sp-qr-modal" onClick={(e) => e.stopPropagation()}>
        <div className="sp-qr-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Camera size={18} />
            <strong>Scan Part / Batch QR</strong>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="sp-qr-iconbtn"
              title="Switch front/rear camera"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            >
              <SwitchCamera size={16} />
            </button>
            <button type="button" className="sp-qr-iconbtn" onClick={onClose} aria-label="Close scanner">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="sp-qr-viewport">
          <video ref={videoRef} muted playsInline autoPlay className="sp-qr-video" />
          <div className="sp-qr-frame" aria-hidden="true">
            <span /><span /><span /><span />
          </div>
          <canvas ref={canvasRef} style={{ display: 'none' }} />
        </div>

        {status && !err && <p className="sp-qr-status">{status}</p>}
        {err && <div className="error" style={{ margin: '10px 14px 0' }}>{err}</div>}

        <div className="sp-qr-foot">
          <label className="btn sp-qr-upload">
            <ImageUp size={16} />
            <span>Upload / Capture Photo</span>
            <input type="file" accept="image/*" capture="environment" onChange={handleFile} hidden />
          </label>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
