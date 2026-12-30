import React, { useEffect, useRef, useState } from 'react';

interface AnimatedValueProps {
  value: number;
  format?: (val: number) => string;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  /** True = upward move tints soft emerald (default for odds, win prob, prices). False = downward move tints emerald (e.g. loss prob). */
  goodWhenUp?: boolean;
  /** Kept for API compatibility; subtle tint mode renders zero floating badges. */
  showDelta?: boolean;
  /** Minimum absolute delta required to trigger color tint */
  minDelta?: number;
}

/**
 * Ultra-subtle live value indicator (Apple / Linear style):
 * Zero movement, zero box flash, zero floating pill.
 * Simply tints the text softly emerald (good) or coral-rose (bad) for ~1.1s,
 * then fades smoothly back to its natural color.
 */
export const AnimatedValue: React.FC<AnimatedValueProps> = ({
  value,
  format,
  decimals = 2,
  prefix = '',
  suffix = '',
  className = '',
  goodWhenUp = true,
  minDelta = 0.005,
}) => {
  const safeVal = Number.isFinite(value) ? value : 0;
  const [tint, setTint] = useState<{ dir: 'GOOD' | 'BAD'; key: number } | null>(null);
  const prevRef = useRef<number>(safeVal);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    const diff = safeVal - prev;

    if (Math.abs(diff) < minDelta) {
      prevRef.current = safeVal;
      return;
    }

    const wentUp = diff > 0;
    const isGood = goodWhenUp ? wentUp : !wentUp;
    prevRef.current = safeVal;

    setTint({ dir: isGood ? 'GOOD' : 'BAD', key: Date.now() + Math.random() });

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setTint(null);
    }, 1150);
  }, [safeVal, goodWhenUp, minDelta]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const formatted = format ? format(safeVal) : `${prefix}${safeVal.toFixed(decimals)}${suffix}`;

  const tintClass =
    tint?.dir === 'GOOD'
      ? 'animate-tint-up'
      : tint?.dir === 'BAD'
        ? 'animate-tint-down'
        : '';

  return (
    <span
      key={tint ? tint.key : 'idle'}
      className={`inline-block tabular-nums ${tintClass} ${className}`}
    >
      {formatted}
    </span>
  );
};
