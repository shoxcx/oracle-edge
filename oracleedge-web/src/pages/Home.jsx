import React from 'react';
import { motion } from 'framer-motion';
import {
  Download,
  TrendingUp,
  Trophy,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  ORACLE_EDGE_LOGO_URL,
  useOracleEdgeRelease,
} from '../utils/download';

const MotionDiv = motion.div;

const MODULES = [
  {
    id: 'markets',
    code: '01',
    title: 'Bourse & Packages IA',
    desc: 'Flux temps réel Yahoo Finance & Binance, 6 packages clés en main adaptés au budget, moteur quantitatif 5 facteurs et backtest Walk-Forward 1 an.',
    tags: ['Actions & ETF', '6 Packages', 'Backtest 1 an'],
    icon: TrendingUp,
  },
  {
    id: 'sports',
    code: '02',
    title: 'Paris Sportifs & Combinés',
    desc: '6 sports suivis (Foot, NBA, NHL, NFL, Tennis, Rugby), modèles Dixon-Coles & Elo, Value Bets (+EV), 20+ combinés IA et comparateur multi-sites.',
    tags: ['6 Sports', 'Value Bets +EV', '20+ Combinés IA'],
    icon: Trophy,
  },
  {
    id: 'autopilot',
    code: '03',
    title: 'AutoPilot & Coffre-Fort',
    desc: 'Mode Paper Trading actif par défaut, connecteurs API Alpaca, Binance & IBKR chiffrés nativement par Windows (DPAPI), Stop-Loss ATR et Kill Switch.',
    tags: ['Paper Trading', 'Windows DPAPI', 'Kill Switch'],
    icon: ShieldCheck,
  },
];

export default function Home() {
  const release = useOracleEdgeRelease();

  return (
    <MotionDiv
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      className="w-full"
    >
      {/* Above-the-fold Spatial Stage */}
      <section className="w-full max-w-[1380px] mx-auto px-[clamp(20px,4vw,54px)] pt-6 pb-10 flex flex-col justify-between min-h-[calc(100vh-84px)]">
        <div className="hero-spatial-columns">
          {/* Left Editorial Column */}
          <div className="hero-left-col">
            <div>
              <span className="band-eyebrow mb-4">
                <Sparkles size={12} />
                Analyse quantitative Bourse &amp; Paris Sportifs
              </span>
              <h1 className="hero-editorial-h1">
                Prenez l&apos;avantage
                <br />
                avec Oracle Edge.
              </h1>
            </div>

            <p className="hero-micro-copy">
              Signaux boursiers 5 facteurs, packages d&apos;investissement, détection de Value Bets
              (+EV), combinés IA et AutoPilot sécurisé — le tout sur des données 100 % réelles sous
              Windows.
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={release.url}
                download={release.filename}
                className="frosted-primary-btn"
              >
                <Download size={16} />
                <span>Télécharger Gratuitement</span>
              </a>
              <Link to="/free" className="frosted-secondary-btn">
                <Sparkles size={15} />
                <span>Abonnement Free</span>
              </Link>
            </div>

            <p className="hero-bottom-line">100 % données réelles. Gratuit pour l&apos;instant.</p>
          </div>

          {/* Floating Subject */}
          <div className="hero-center-figure">
            <img
              src={ORACLE_EDGE_LOGO_URL}
              alt="Oracle Edge App"
              className="hero-cutout-subject"
            />
          </div>
        </div>

        <div className="hero-bottom-meta">
          <span>Oracle Edge v{release.version} • Windows 10 / 11 (64-bit)</span>
          <span>Yahoo Finance, Binance, ESPN &amp; The Odds API</span>
        </div>
      </section>

      {/* Below-the-fold Smoked Glass Feature Grid */}
      <section className="silver-below-fold studio-band">
        <div className="band-inner">
          <div className="band-head">
            <span className="band-eyebrow">Modules Principaux</span>
            <h2 className="band-h2">Pensé pour des décisions calibrées</h2>
            <p className="band-sub">
              Chaque moteur d&apos;Oracle Edge analyse les marchés financiers et sportifs en continu
              pour transformer des données brutes en opportunités claires.
            </p>
          </div>

          <div className="frosted-grid-3">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div key={mod.id} className="smoked-glass-panel service-panel">
                  <div className="service-panel-top">
                    <span className="panel-icon-circle">
                      <Icon size={19} />
                    </span>
                    <span className="panel-code-num">{mod.code}</span>
                  </div>
                  <h3 className="panel-title">{mod.title}</h3>
                  <p className="panel-desc">{mod.desc}</p>
                  <div className="panel-tags">
                    {mod.tags.map((tag) => (
                      <span key={tag} className="panel-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </MotionDiv>
  );
}
