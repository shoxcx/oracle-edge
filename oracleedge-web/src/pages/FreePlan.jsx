import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles, Check, ShieldCheck, RefreshCw, Download } from 'lucide-react';
import { useOracleEdgeRelease } from '../utils/download';

const MotionDiv = motion.div;

export default function FreePlan() {
  const release = useOracleEdgeRelease();

  const freeFeatures = [
    'Moteur Bourse 5 facteurs & 6 packages d’investissement',
    '6 sports couverts, Value Bets (+EV) & 20+ combinés IA',
    'Combiné Sur-Mesure & comparateur Winamax, Betclic, Unibet',
    'Alertes marchés, infirmerie live, Hedge & simulations Monte-Carlo',
    'AutoPilot Paper Trading & coffre-fort chiffré Windows (DPAPI)',
    'Mises à jour automatiques incluses sous Windows',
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
          <div className="band-head">
            <span className="band-eyebrow">
              <Sparkles size={12} />
              Abonnement Unique
            </span>
            <h1 className="band-h2">Un seul abonnement : 100 % Free</h1>
            <p className="band-sub">
              Aucun paiement ni carte bancaire requis. Pour l&apos;instant, Oracle Edge est proposé
              avec un unique abonnement Free donnant accès à l&apos;intégralité de l&apos;application.
            </p>
          </div>

          <div className="portfolio-2-grid items-stretch">
            {/* Single Free Plan Smoked Glass Card */}
            <div className="smoked-glass-panel project-panel justify-between">
              <div>
                <div className="project-panel-top mb-4">
                  <span className="panel-icon-circle">
                    <Sparkles size={19} />
                  </span>
                  <span className="panel-status-pill">Offre Unique • Gratuit pour l&apos;instant</span>
                </div>

                <span className="panel-category">Abonnement Free</span>
                <div className="flex items-baseline gap-2 mt-2 mb-6">
                  <span className="text-5xl font-semibold tracking-tight text-white">0€</span>
                  <span className="text-sm text-white/60">/ mois</span>
                </div>

                <ul className="panel-features mb-8">
                  {freeFeatures.map((feat, i) => (
                    <li key={i}>
                      <Check size={16} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <a
                  href={release.url}
                  download={release.filename}
                  className="frosted-primary-btn w-full"
                >
                  <Download size={15} />
                  <span>Télécharger et profiter gratuitement</span>
                </a>
                <p className="text-center text-xs text-white/55 mt-3">
                  Aucun paiement requis — accès complet immédiatement après installation.
                </p>
              </div>
            </div>

            {/* Right Column: Two Stacked Benefit Panels */}
            <div className="flex flex-col gap-6 justify-between">
              <div className="smoked-glass-panel service-panel flex-1">
                <div className="service-panel-top">
                  <span className="panel-icon-circle">
                    <ShieldCheck size={19} />
                  </span>
                  <span className="panel-code-num">01</span>
                </div>
                <h3 className="panel-title">Accès Complet, Zéro Paiement</h3>
                <p className="panel-desc">
                  Toutes les fonctionnalités quantitatives Bourse, Paris Sportifs, Outils et
                  AutoPilot sont débloquées dans cet unique abonnement Free, sans bridage ni carte
                  bancaire.
                </p>
                <div className="panel-tags">
                  <span className="panel-tag">0€ / mois</span>
                  <span className="panel-tag">Sans CB</span>
                  <span className="panel-tag">Complet</span>
                </div>
              </div>

              <div className="smoked-glass-panel service-panel flex-1">
                <div className="service-panel-top">
                  <span className="panel-icon-circle">
                    <RefreshCw size={19} />
                  </span>
                  <span className="panel-code-num">02</span>
                </div>
                <h3 className="panel-title">Toujours à Jour sous Windows</h3>
                <p className="panel-desc">
                  Profitez dès aujourd&apos;hui de toutes les améliorations et mises à jour
                  automatiques d&apos;Oracle Edge. D&apos;éventuelles offres complémentaires ne
                  seront envisagées que plus tard.
                </p>
                <div className="panel-tags">
                  <span className="panel-tag">Mises à jour Auto</span>
                  <span className="panel-tag">Windows x64</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </MotionDiv>
  );
}
