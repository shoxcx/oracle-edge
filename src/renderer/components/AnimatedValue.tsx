import React, { useEffect, useRef, useState } from 'react';

interface AnimatedValueProps {
  value: number;
  format?: (val: number) => string;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  /** True = upward move flashes green (default for odds, win prob, prices). False = downward move flashes green (e.g. loss prob). */
  goodWhenUp?: boolean;
  /** Show a floating micro-delta badge (+0.08 / -0.4%) when value changes */
  showDelta?: boolean;
  /** Minimum absolute delta required to trigger animation */
  minDelta?: number;
}

/**
 * Smoothly rolls numbers between live updates, pulses with directional emerald/rose glow,
 * and shows a floating delta badge whenever live odds, win probabilities, or prices move.
 */
export const AnimatedValue: React.FC<AnimatedValueProps> = ({
  value,
  format,
  decimals = 2,
  prefix = '',
  suffix = '',
  className = '',
  goodWhenUp = true,
  showDelta = true,
  minDelta = 0.005,
}) => {
  const safeVal = Number.isFinite(value) ? value : 0;
  const [displayVal, setDisplayVal] = useState<number>(safeVal);
  const [flashDir, setFlashDir] = useState<'GOOD' | 'BAD' | null>(null);
  const [deltaInfo, setDeltaInfo] = useState<{ text: string; isGood: boolean; key: number } | null>(null);

  const prevRef = useRef<number>(safeVal);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    const diff = safeVal - prev;

    if (Math.abs(diff) < minDelta) {
      setDisplayVal(safeVal);
      prevRef.current = safeVal;
      return;
    }

    const wentUp = diff > 0;
    const isGood = goodWhenUp ? wentUp : !wentUp;
    setFlashDir(isGood ? 'GOOD' : 'BAD');

    if (showDelta) {
      const arrow = wentUp ? '▲' : '▼';
      const absStr =
        Math.abs(diff) >= 10
          ? Math.abs(diff).toFixed(0)
          : Math.abs(diff) >= 1
            ? Math.abs(diff).toFixed(decimals > 1 ? 2 : 1)
            : Math.abs(diff).toFixed(decimals);
      setDeltaInfo({
        text: `${arrow} ${wentUp ? '+' : '-'}${absStr}${suffix === '%' ? '%' : ''}`,
        isGood,
        key: Date.now() + Math.random(),
      });
    }

    // Smooth 340ms cubic ease-out rolling interpolation
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const start = performance.now();
    const duration = 340;
    const fromVal = prev;
    const toVal = safeVal;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayVal(fromVal + (toVal - fromVal) * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setDisplayVal(toVal);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    prevRef.current = safeVal;

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setFlashDir(null);
      setDeltaInfo(null);
    }, 1850);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [safeVal, goodWhenUp, showDelta, minDelta, decimals, suffix]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const formatted = format ? format(displayVal) : `${prefix}${displayVal.toFixed(decimals)}${suffix}`;

  const flashClass =
    flashDir === 'GOOD'
      ? 'animate-value-flash-up'
      : flashDir === 'BAD'
        ? 'animate-value-flash-down'
        : '';

  return (
    <span className={`relative inline-flex items-baseline tabular-nums rounded-md px-0.5 transition-colors ${flashClass} ${className}`}>
      <span>{formatted}</span>
      {deltaInfo && (
        <span
          key={deltaInfo.key}
          className={`pointer-events-none absolute -top-4 right-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-extrabold shadow-lg animate-delta-float z-20 ${
            deltaInfo.isGood
              ? 'bg-emerald-500 text-black'
              : 'bg-rose-500 text-white'
          }`}
        >
          {deltaInfo.text}
        </span>
      )}
    </span>
  );
};
