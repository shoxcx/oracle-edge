import React, { useEffect, useState } from 'react';
import oracleLogo from '../assets/oracle-o-orange.png';

interface SplashOverlayProps {
  version: string;
}

const TITLE_CHARS = Array.from('ORACLE EDGE');

export const SplashOverlay: React.FC<SplashOverlayProps> = ({ version }) => {
  const [visible, setVisible] = useState(true);
  const [unmounted, setUnmounted] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setVisible(false), 2350);
    const removeTimer = setTimeout(() => setUnmounted(true), 3100);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, []);

  if (unmounted) return null;

  return (
    <div
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center transition-opacity duration-700 pointer-events-none select-none ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Pure dark obsidian backdrop */}
      <div className="absolute inset-0 bg-[#070709]" />

      {/* Giant rotating glowing orange blurred ellipse (matching reference oracle-app) */}
      <div className="absolute inset-0 flex items-center justify-center overflow-hidden pointer-events-none">
        <div
          className="animate-splash-ring absolute rounded-[100%] w-[680px] h-[380px] md:w-[1180px] md:h-[660px] border-[90px] md:border-[150px] border-[#FF6B1A] blur-[75px] md:blur-[105px] mix-blend-screen"
        />
      </div>

      {/* Centered Logo + Letter-by-letter masked wordmark + subtitle */}
      <div
        className={`relative z-10 flex flex-col items-center justify-center transition-all duration-700 ${
          visible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
        }`}
      >
        <img
          src={oracleLogo}
          alt="Oracle Edge"
          className="animate-splash-logo w-20 h-20 md:w-24 md:h-24 object-contain mb-6 drop-shadow-[0_0_32px_rgba(255,107,26,0.7)]"
        />

        <div className="flex items-center overflow-hidden py-2 text-5xl md:text-7xl font-black uppercase tracking-[0.26em] text-white drop-shadow-[0_0_28px_rgba(255,107,26,0.65)]">
          {TITLE_CHARS.map((char, idx) => (
            <span
              key={idx}
              style={{ animationDelay: `${0.18 + idx * 0.065}s` }}
              className={`animate-splash-char ${char === ' ' ? 'w-5 md:w-8' : ''} ${
                idx >= 7 ? 'text-[#FF8A3D]' : 'text-white'
              }`}
            >
              {char === ' ' ? '\u00A0' : char}
            </span>
          ))}
        </div>

        <p className="animate-splash-subtitle text-zinc-400 font-medium tracking-[0.22em] mt-7 text-xs md:text-sm uppercase">
          Bon retour... <span className="text-zinc-600 mx-2">•</span>{' '}
          <span className="text-orange-300/80 font-mono">v{version}</span>
        </p>
      </div>
    </div>
  );
};
