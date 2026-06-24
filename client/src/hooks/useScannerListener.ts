import { useEffect, useRef } from 'react';

const SCANNER_CHAR_GAP = 40;
const SCANNER_FLUSH_TIMEOUT = 1000;

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useScannerListener(onScan: (uuid: string) => void) {
  const bufferRef = useRef('');
  const lastCharTimeRef = useRef(0);
  const charTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Enter') {
        e.preventDefault();

        const full = bufferRef.current;
        bufferRef.current = '';
        lastCharTimeRef.current = 0;
        if (charTimerRef.current) clearTimeout(charTimerRef.current);
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);

        const cleaned = full.replace(/[^0-9a-f-]/gi, '');
        if (uuidRegex.test(cleaned)) {
          onScanRef.current(cleaned.toLowerCase());
        }
        return;
      }

      if (e.key.length === 1) {
        e.preventDefault();

        const now = Date.now();

        if (lastCharTimeRef.current > 0 && now - lastCharTimeRef.current > 100) {
          bufferRef.current = '';
        }
        lastCharTimeRef.current = now;

        if (charTimerRef.current) clearTimeout(charTimerRef.current);
        charTimerRef.current = setTimeout(() => {
        }, SCANNER_CHAR_GAP);

        bufferRef.current += e.key;

        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = setTimeout(() => {
          bufferRef.current = '';
          lastCharTimeRef.current = 0;
        }, SCANNER_FLUSH_TIMEOUT);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (charTimerRef.current) clearTimeout(charTimerRef.current);
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    };
  }, []);
}
