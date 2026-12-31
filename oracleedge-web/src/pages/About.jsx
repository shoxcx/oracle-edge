import React from 'react';
import { motion } from 'framer-motion';
import {
  TrendingUp,
  Layers,
  Trophy,
  Scale,
  Newspaper,
  Lock,
  Download,
} from 'lucide-react';
import { useOracleEdgeRelease } from '../utils/download';

const MotionDiv = motion.div;

export default function About() {
  const release = useOracleEdgeRelease();

  const infoCards = [
    {
      code: '01',
      icon: <TrendingUp size={19} />,
      title: 'Moteur Bourse 5 Facteurs',
      desc: 'EMA, RSI, MACD, Bollinger, ATR, ADX, OBV, Hurst et ratios Sharpe/Sortino combinés à un backtest Walk-Forward sur 1 an et au taux EUR/USD en direct.',
      tags: ['Yahoo Finance', 'Binance'],
    },
    {
      code: '02',
      icon: <Layers size={19} />,
      title: '6 Packages d’Investissement',
      desc: 'Portefeuilles clés en main calibrés selon votre budget (Défensif, Équilibré A/A+, Europe PEA, Tech & IA, Dynamique + Crypto, Offensif) avec projections 1M / 3M / 1A.',
      tags: ['6 Profils', 'Projections'],
    },
    {
      code: '03',
      icon: <Trophy size={19} />,
      title: 'Modèles Paris Sportifs',
      desc: 'Flux officiels ESPN actualisés toutes les 15s, modèles Dixon-Coles Poisson, Elo, Distribution Normale et Double Chance (1X/X2) pour détecter les vrais Value Bets (+EV).',
      tags: ['ESPN 15s', 'The Odds API'],
    },
    {
      code: '04',
      icon: <Scale size={19} />,
      title: 'Combinés IA & Multi-Sites',
      desc: '20+ combinés IA filtrables (mode Safe ≥ 45% Win), Combiné Sur-Mesure et comparateur valorisant les bonus Winamax, Betclic, Unibet, ParionsSport et Pinnacle.',
      tags: ['Winamax & Betclic', 'Mode Safe'],
    },
    {
      code: '05',
      icon: <Newspaper size={19} />,
      title: 'Actus, Infirmerie & Outils',
      desc: 'Alertes blessures et news CEO en direct, plan de soirée, calculateur de couverture (Hedge), détection d’arbitrage, intérêts composés et simulations Monte-Carlo.',
      tags: ['Alertes Live', 'Monte-Carlo'],
    },
    {
      code: '06',
      icon: <Lock size={19} />,
      title: 'AutoPilot & Coffre-Fort DPAPI',
      desc: 'Simulation Paper Trading active par défaut, connecteurs Alpaca, Binance & IBKR chiffrés localement par Windows (safeStorage / DPAPI), Stop-Loss ATR et Kill Switch.',
      tags: ['Zéro Clé Cloud', 'Kill Switch'],
    },
  ];

  return (
    <MotionDiv
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35 }}
      className="w-full"
    >
      <section className="studio-band">
        <div className="band-inner">
          {/* Split Header matching Flores Studio About section */}
          <div className="about-header-split">
            <div>
              <span className="band-eyebrow">La Genèse</span>
              <h1 className="band-h2-left">C&apos;est quoi Oracle Edge ?</h1>
              <p className="band-sub-left">
                Oracle Edge est une application desktop Windows d&apos;analyse quantitative continue
                dédiée à la Bourse et aux Paris Sportifs. Développée par Flores Studio sur des
                données 100 % réelles, elle allie rigueur mathématique et lisibilité immédiate.
              </p>
            </div>

            <div className="about-stat-trio">
              <div className="smoked-glass-panel about-stat-cell">
                <strong>100%</strong>
                <span>Données réelles live</span>
              </div>
              <div className="smoked-glass-panel about-stat-cell">
                <strong>6 Sports</strong>
                <span>Foot, NBA, NHL, NFL…</span>
              </div>
              <div className="smoked-glass-panel about-stat-cell">
                <strong>5 Facteurs</strong>
                <span>Moteur quantitatif</span>
              </div>
            </div>
          </div>

          {/* 3-column Frosted Grid */}
          <div className="frosted-grid-3">
            {infoCards.map((card) => (
              <div key={card.code} className="smoked-glass-panel service-panel">
                <div className="service-panel-top">
                  <span className="panel-icon-circle">{card.icon}</span>
                  <span className="panel-code-num">{card.code}</span>
                </div>
                <h3 className="panel-title">{card.title}</h3>
                <p className="panel-desc">{card.desc}</p>
                <div className="panel-tags">
                  {card.tags.map((tag) => (
                    <span key={tag} className="panel-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Bottom CTA Panel */}
          <div className="smoked-glass-panel mt-10 p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
            <div>
              <h2 className="text-xl font-medium text-white m-0">
                Prêt à passer à l&apos;analyse quantitative ?
              </h2>
              <p className="text-sm text-white/70 mt-1 mb-0">
                Téléchargez l&apos;installeur Windows (abonnement Free 0€) et lancez votre premier
                scan en direct.
              </p>
            </div>
            <a
              href={release.url}
              download={release.filename}
              className="frosted-primary-btn shrink-0"
            >
              <Download size={16} />
              <span>Télécharger Oracle Edge</span>
            </a>
          </div>
        </div>
      </section>
    </MotionDiv>
  );
}
