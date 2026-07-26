import { useEffect, useRef, useCallback, useState } from 'react';
import { extractUuid } from '../lib/uuid';

interface Props {
  onScan: (uuid: string) => void;
}

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    audioCtx = new AudioContext();
  }
  return audioCtx;
}

function playBeep() {
  try {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 1500;
    gain.gain.value = 0.3;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
  } catch {
    /* audio not available */
  }
}

export default function Scanner({ onScan }: Props) {
  const videoRef = useRef<HTMLDivElement>(null);
  const scannerRef = useRef<any>(null);
  const [cameraStatus, setCameraStatus] = useState<'loading' | 'active' | 'error'>('loading');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const handleDecoded = useCallback(
    (decodedText: string) => {
      const found = extractUuid(decodedText);
      if (found) {
        playBeep();
        onScan(found);
      }
    },
    [onScan]
  );

  useEffect(() => {
    let mounted = true;

    import('html5-qrcode')
      .then((mod) => {
        const Html5Qrcode = mod.Html5Qrcode;
        if (!mounted || !videoRef.current) return;

        const scanner = new Html5Qrcode('qr-scanner-reader');
        scannerRef.current = scanner;

        scanner
          .start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 250, height: 250 } },
            (decodedText: string) => handleDecoded(decodedText),
            () => {}
          )
          .then(() => {
            if (mounted) setCameraStatus('active');
          })
          .catch((err: any) => {
            if (!mounted) return;
            setCameraStatus('error');
            console.error('QR scanner start error:', err?.name, err?.message, err);
            const name = err?.name ?? '';
            const msg = err?.message ?? String(err ?? '');
            if (name === 'NotAllowedError') {
              setCameraError(
                'Camera permission denied. Grant camera access or use the manual UUID entry below.'
              );
            } else if (name === 'NotFoundError') {
              setCameraError('No camera found on this device. Use the manual UUID entry below.');
            } else if (name === 'NotReadableError') {
              setCameraError(
                'Camera is in use by another application. Use the manual UUID entry below.'
              );
            } else if (
              name === 'SecurityError' ||
              msg.includes('not supported') ||
              msg.includes('secure') ||
              msg.includes('HTTP') ||
              msg.includes('http') ||
              msg.includes('insecure')
            ) {
              setCameraError('Camera unavailable over HTTP. Use the manual UUID entry below.');
            } else {
              setCameraError(`Camera error: ${msg || 'unknown'}. Use the manual UUID entry below.`);
            }
          });
      })
      .catch((err: any) => {
        if (!mounted) return;
        setCameraStatus('error');
        console.error('QR library import error:', err);
        setCameraError('Failed to load QR scanner library. Use the manual UUID entry below.');
      });

    return () => {
      mounted = false;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [handleDecoded]);

  return (
    <div className="staff-scanner-area">
      {cameraStatus === 'loading' && (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Starting camera…
        </div>
      )}
      {cameraStatus === 'error' && (
        <div
          style={{
            padding: '1rem',
            textAlign: 'center',
            color: 'var(--staff-error)',
            fontSize: '0.875rem',
          }}
        >
          {cameraError}
        </div>
      )}
      <div id="qr-scanner-reader" ref={videoRef} />
    </div>
  );
}
