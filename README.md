# Oracle Edge

Application Desktop Windows d'analyse quantitative continue **Bourse & Paris Sportifs** basée sur des **données 100 % réelles**, packagée en `.exe` avec mises à jour automatiques via **GitHub Releases**.

## Fonctionnalités clés

- **Bourse & Packages d'Investissement** :
  - Flux temps réel Yahoo Finance & Binance + taux FX `EUR/USD` en direct.
  - 6 packages clés en main adaptés au budget (Défensif, Équilibré A/A+, Europe PEA, Tech & IA, Dynamique + Crypto, Offensif) avec projections à 1 mois / 3 mois / 1 an.
  - Moteur quantitatif 5 facteurs (EMA, RSI, MACD, Bollinger, ATR, ADX, OBV, Hurst, Sharpe/Sortino) + Backtest Walk-Forward 1 an.
- **Paris Sportifs (6 Sports : Foot, NBA, NHL, NFL, Tennis, Rugby)** :
  - Flux officiels ESPN (cotes actualisées toutes les 15s) + intégration optionnelle **The Odds API** pour les cotes exactes Winamax, Betclic, Unibet, ParionsSport et Pinnacle.
  - Modèles Dixon-Coles Poisson, Elo, Distribution Normale, Double Chance (`1X`/`X2`) et détection Value Bets (`+EV`).
  - **20+ Propositions de Combinés IA** filtrables par plus-value minimum (`+15%` à `+250%`), mode **Safe ≥ 45% Win**, et type de pari (Victoire, Double Chance, Buts, BTTS, Handicap).
  - **Combiné Sur-Mesure** avec probabilités de gain & perte, détection du maillon faible et optimisation en 1 clic.
  - **Comparateur Multi-Sites** mettant en avant les avantages plateformes (ex. Winamax *2 buts d'avance = pari gagné*, *+20 pts NBA*, *Combo Booster*).
- **AutoPilot, Courtiers API & Sécurité** :
  - Mode Simulation (Paper Trading) actif par défaut + connecteurs API Alpaca, Binance et IBKR.
  - Coffre-fort chiffré nativement par Windows (`safeStorage` / DPAPI) — **aucune clé API n'est stockée dans le dépôt**.
  - Garde-fous stricts : Stop-Loss ATR, perte max journalière, arrêt automatique à l'objectif et Kill Switch.
- **Mises à jour automatiques** :
  - Propulsé par `electron-updater` connecté aux **GitHub Releases** de `shoxcx/oracle-edge`.

## Développement & Build Windows

```bash
npm install
npm run typecheck
npm run test:engines
npm run build
npm run dist:win
```

Pour publier une nouvelle mise à jour détectée automatiquement par les utilisateurs :
1. Incrémenter `"version"` dans `package.json` (ex. `1.0.1`).
2. Générer l'installateur (`npm run dist:win`).
3. Créer une GitHub Release `v1.0.1` sur `shoxcx/oracle-edge` en joignant `Oracle-Edge-Setup-1.0.1.exe`, `Oracle-Edge-Setup-1.0.1.exe.blockmap` et `latest.yml`.
