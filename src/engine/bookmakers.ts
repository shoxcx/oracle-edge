import { BookmakerId, BookmakerPerk, SportKey } from '../shared/types';

export interface BookmakerProfile {
  id: BookmakerId;
  name: string;
  shortName: string;
  country: 'FR' | 'INTL' | 'US';
  accentColor: string;
  tagline: string;
  requiresOddsApiKey: boolean;
  oddsApiKeys: string[]; // matching The Odds API bookmaker.key values
  perks: BookmakerPerk[];
}

export const BOOKMAKER_CATALOG: BookmakerProfile[] = [
  {
    id: 'ALL',
    name: 'Meilleure Cote (Tous sites)',
    shortName: 'Tous sites',
    country: 'INTL',
    accentColor: '#FF6B1A',
    tagline: 'Sélectionne automatiquement la cote réelle la plus élevée parmi les sites disponibles',
    requiresOddsApiKey: false,
    oddsApiKeys: [],
    perks: [],
  },
  {
    id: 'winamax_fr',
    name: 'Winamax',
    shortName: 'Winamax',
    country: 'FR',
    accentColor: '#EF4444',
    tagline: 'Leader FR — Early Payout 2 buts & Combo Booster puissant',
    requiresOddsApiKey: true,
    oddsApiKeys: ['winamax_fr', 'winamax_de'],
    perks: [
      {
        id: 'wina-2goals',
        bookmakerId: 'winamax_fr',
        title: '2 Buts d’avance = Pari Gagné (Foot)',
        description:
          'En 1X2 Football, si votre équipe mène de 2 buts à n’importe quel moment du match, votre pari est payé gagnant immédiatement (même en cas de remontada).',
        sports: ['FOOT'],
        markets: ['1X2'],
        earlyPayoutProbBoostPct: 3.1,
        badge: '2 BUTS = WIN',
      },
      {
        id: 'wina-nba20',
        bookmakerId: 'winamax_fr',
        title: '+20 pts d’avance = Pari Gagné (NBA)',
        description:
          'Paiement anticipé immédiat sur le vainqueur NBA dès qu’une équipe prend 20 points d’avance.',
        sports: ['BASKET'],
        markets: ['Vainqueur (Moneyline)'],
        earlyPayoutProbBoostPct: 1.9,
        badge: '+20 PTS = WIN',
      },
      {
        id: 'wina-booster',
        bookmakerId: 'winamax_fr',
        title: 'Combo Booster jusqu’à +100%',
        description:
          'Bonus cash automatique sur vos combinés dès 4 sélections éligibles (cotes ≥ 1.10), progressif jusqu’à +100%.',
        sports: ['FOOT', 'BASKET', 'NHL', 'NFL', 'TENNIS', 'RUGBY'],
        markets: ['COMBINE'],
        minLegs: 4,
        comboBoostPct: 5,
        badge: 'COMBO BOOSTER',
      },
      {
        id: 'wina-tennis',
        bookmakerId: 'winamax_fr',
        title: 'Garantie Abandon Tennis',
        description: 'Protection spécifique en cas d’abandon joueur selon les conditions Winamax.',
        sports: ['TENNIS'],
        markets: ['Vainqueur Match'],
        badge: 'GARANTIE TENNIS',
      },
    ],
  },
  {
    id: 'betclic_fr',
    name: 'Betclic',
    shortName: 'Betclic',
    country: 'FR',
    accentColor: '#DC2626',
    tagline: 'Multi+ combinés, Early Win Foot & Assurance Buteur',
    requiresOddsApiKey: true,
    oddsApiKeys: ['betclic_fr', 'betclic'],
    perks: [
      {
        id: 'betclic-2goals',
        bookmakerId: 'betclic_fr',
        title: '2 Buts d’avance (Early Win Foot)',
        description:
          'Sur les grandes compétitions Foot éligibles, 2 buts d’écart déclenchent le paiement anticipé du pari vainqueur.',
        sports: ['FOOT'],
        markets: ['1X2'],
        earlyPayoutProbBoostPct: 2.9,
        badge: '2 BUTS = WIN',
      },
      {
        id: 'betclic-multiplus',
        bookmakerId: 'betclic_fr',
        title: 'Multi+ jusqu’à +100% Cash',
        description:
          'Boost automatique des gains nets sur les combinés à partir de 5 sélections (cotes ≥ 1.25).',
        sports: ['FOOT', 'BASKET', 'NHL', 'NFL', 'TENNIS', 'RUGBY'],
        markets: ['COMBINE'],
        minLegs: 5,
        comboBoostPct: 5,
        badge: 'MULTI+ BOOST',
      },
      {
        id: 'betclic-sub',
        bookmakerId: 'betclic_fr',
        title: 'Assurance Remplaçant & Cashout',
        description: 'Cashout total ou partiel disponible + relais remplaçant sur marchés buteurs.',
        sports: ['FOOT', 'RUGBY'],
        markets: ['1X2', 'Over/Under 2.5 buts', 'BTTS'],
        badge: 'CASHOUT PRO',
      },
    ],
  },
  {
    id: 'unibet_fr',
    name: 'Unibet',
    shortName: 'Unibet',
    country: 'FR',
    accentColor: '#16A34A',
    tagline: 'MultiMax dès 4 matchs, Streaming Unibet TV & Prolongations NBA',
    requiresOddsApiKey: true,
    oddsApiKeys: ['unibet_fr', 'unibet_eu', 'unibet'],
    perks: [
      {
        id: 'unibet-multimax',
        bookmakerId: 'unibet_fr',
        title: 'MultiMax +5% à +50% (dès 4 matchs)',
        description: 'Gains cash augmentés sur les combinés à partir de 4 sélections.',
        sports: ['FOOT', 'BASKET', 'NHL', 'NFL', 'TENNIS', 'RUGBY'],
        markets: ['COMBINE'],
        minLegs: 4,
        comboBoostPct: 5,
        badge: 'MULTIMAX',
      },
      {
        id: 'unibet-ot',
        bookmakerId: 'unibet_fr',
        title: 'Prolongations incluses Basket / Hockey',
        description: 'Couverture claire sur les marchés Moneyline US + streaming live Unibet TV.',
        sports: ['BASKET', 'NHL', 'NFL'],
        markets: ['Vainqueur (Moneyline)', 'Moneyline (OT inclus)'],
        badge: 'OT INCLUS + TV',
      },
    ],
  },
  {
    id: 'parionssport_fr',
    name: 'ParionsSport',
    shortName: 'ParionsSport',
    country: 'FR',
    accentColor: '#2563EB',
    tagline: 'FDJ — Combi Boosté, Cotes Boostées & Top 14 / Ligue 1',
    requiresOddsApiKey: true,
    oddsApiKeys: ['parionssport_fr', 'parionssport'],
    perks: [
      {
        id: 'psel-combi',
        bookmakerId: 'parionssport_fr',
        title: 'Combi Boosté jusqu’à +50%',
        description: 'Bonus cash progressif sur vos tickets combinés à partir de 4 sélections.',
        sports: ['FOOT', 'BASKET', 'NHL', 'NFL', 'TENNIS', 'RUGBY'],
        markets: ['COMBINE'],
        minLegs: 4,
        comboBoostPct: 5,
        badge: 'COMBI BOOSTÉ',
      },
      {
        id: 'psel-rugby',
        bookmakerId: 'parionssport_fr',
        title: 'Spécial Top 14 & Ligue 1 (Cotes Boostées)',
        description: 'Promotions régulières et cotes boostées quotidiennes sur les championnats français.',
        sports: ['FOOT', 'RUGBY'],
        markets: ['1X2', 'Vainqueur (Moneyline)'],
        badge: 'BOOST FR',
      },
    ],
  },
  {
    id: 'pinnacle',
    name: 'Pinnacle (Sharp)',
    shortName: 'Pinnacle',
    country: 'INTL',
    accentColor: '#F59E0B',
    tagline: 'Marges ultra-basses (~2% vig) — référence mondiale +EV',
    requiresOddsApiKey: true,
    oddsApiKeys: ['pinnacle'],
    perks: [
      {
        id: 'pinnacle-sharp',
        bookmakerId: 'pinnacle',
        title: 'Marges les plus faibles (~2% vig)',
        description:
          'Cotes structurellement supérieures de 4 à 7% aux opérateurs classiques, aucune limitation de joueurs gagnants.',
        sports: ['FOOT', 'BASKET', 'NHL', 'NFL', 'TENNIS', 'RUGBY'],
        markets: ['1X2', 'Vainqueur (Moneyline)', 'Moneyline (OT inclus)'],
        badge: 'SHARP ~2% VIG',
      },
    ],
  },
  {
    id: 'draftkings',
    name: 'DraftKings / ESPN (Live Gratuit)',
    shortName: 'DraftKings',
    country: 'US',
    accentColor: '#22C55E',
    tagline: 'Cotes réelles temps réel incluses gratuitement sans clé API',
    requiresOddsApiKey: false,
    oddsApiKeys: ['draftkings'],
    perks: [
      {
        id: 'dk-live-free',
        bookmakerId: 'draftkings',
        title: 'Flux Cotes Live Gratuit (ESPN)',
        description:
          'Cotes réelles de marché fournies en direct sur Football, NBA, NFL et ligues majeures sans aucune clé API.',
        sports: ['FOOT', 'BASKET', 'NFL', 'NHL'],
        markets: ['1X2', 'Vainqueur (Moneyline)', 'Over/Under 2.5 buts'],
        badge: 'LIVE GRATUIT',
      },
    ],
  },
];

export function getBookmakerProfile(id: BookmakerId): BookmakerProfile {
  return BOOKMAKER_CATALOG.find((b) => b.id === id) || BOOKMAKER_CATALOG[0];
}

export function mapOddsApiKeyToBookmakerId(apiKey: string): BookmakerId | null {
  const k = apiKey.toLowerCase();
  for (const bm of BOOKMAKER_CATALOG) {
    if (bm.oddsApiKeys.includes(k)) return bm.id;
  }
  return null;
}

// Compute applicable perks & early-payout real win probability boost for a single pick or combo
export function getApplicablePerks(
  bookmakerId: BookmakerId,
  sport: SportKey,
  marketType: string,
  selection: string,
  legCount = 1
): { perks: BookmakerPerk[]; earlyPayoutBoostPct: number; comboBoostPct: number } {
  const candidates =
    bookmakerId === 'ALL'
      ? BOOKMAKER_CATALOG.filter((b) => b.id === 'winamax_fr' || b.id === 'betclic_fr' || b.id === 'unibet_fr')
      : [getBookmakerProfile(bookmakerId)];

  const perks: BookmakerPerk[] = [];
  let earlyPayoutBoostPct = 0;
  let comboBoostPct = 0;

  const isDrawSelection = selection.toLowerCase().includes('nul');

  for (const bm of candidates) {
    for (const perk of bm.perks) {
      if (!perk.sports.includes(sport)) continue;

      if (perk.markets.includes('COMBINE')) {
        if (legCount >= (perk.minLegs || 4)) {
          perks.push(perk);
          if (perk.comboBoostPct) {
            const scaled = Math.min(50, perk.comboBoostPct + (legCount - (perk.minLegs || 4)) * 4);
            comboBoostPct = Math.max(comboBoostPct, scaled);
          }
        }
        continue;
      }

      const marketMatches = perk.markets.some(
        (m) => marketType.toLowerCase().includes(m.toLowerCase()) || m.toLowerCase() === marketType.toLowerCase()
      );
      if (!marketMatches) continue;
      if (isDrawSelection && perk.earlyPayoutProbBoostPct) continue; // 2-goal early payout applies to team win, not Draw!

      perks.push(perk);
      if (perk.earlyPayoutProbBoostPct) {
        earlyPayoutBoostPct = Math.max(earlyPayoutBoostPct, perk.earlyPayoutProbBoostPct);
      }
    }
  }

  return { perks, earlyPayoutBoostPct, comboBoostPct };
}
