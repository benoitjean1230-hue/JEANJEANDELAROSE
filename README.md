# claudeverstradingview

Un serveur **MCP** (Model Context Protocol) qui donne à Claude des outils de graphiques : cours, indicateurs techniques, stratégies enregistrées et backtests.

- Cours **gratuits et différés** (Yahoo Finance, avec Stooq en secours). Aucune clé d'API n'est nécessaire.
- **Aucun ordre n'est passé** : le serveur lit, calcule et simule, c'est tout.
- Les stratégies sont de simples fichiers JSON rangés dans `strategies/`.

## Installation

```powershell
cd $HOME\claudeverstradingview
npm install
npm test
```

Node 20 ou plus récent est requis.

## Brancher sur Claude

### Claude Code

```powershell
claude mcp add claudeverstradingview -- node C:\Users\benoi\claudeverstradingview\src\server.js
```

### Claude Desktop

Ajouter ceci dans `%APPDATA%\Claude\claude_desktop_config.json`, puis redémarrer Claude Desktop :

```json
{
  "mcpServers": {
    "claudeverstradingview": {
      "command": "node",
      "args": ["C:\\Users\\benoi\\claudeverstradingview\\src\\server.js"]
    }
  }
}
```

## Outils

| Outil | Rôle |
|---|---|
| `get_quote` | Dernier cours et variation du jour |
| `get_history` | Bougies OHLCV (`range` : 1mo à max ; `interval` : 1d, 1wk, 1mo) |
| `compute_indicators` | SMA, EMA, RSI, MACD, Bollinger, ATR (dernières valeurs, ou séries) |
| `list_strategy_types` | Types de stratégies disponibles et leurs paramètres |
| `list_strategies` / `get_strategy` / `save_strategy` | Gérer tes stratégies (JSON dans `strategies/`) |
| `backtest_strategy` | Simuler une stratégie sur un symbole : rendement, comparaison avec l'achat-conservation, drawdown maximal, taux de réussite, liste des trades |

### Types de stratégies

- `sma_cross` : croisement de moyennes mobiles (`fast`, `slow`, `ma` = `sma` ou `ema`)
- `rsi_reversion` : retour à la moyenne sur le RSI (`period`, `buy_below`, `sell_above`)
- `breakout` : cassure du plus haut (`lookback`, `exit_lookback`)

Règles du backtest : position longue uniquement, signal pris à la clôture et exécuté à l'ouverture de la barre suivante, tout le capital investi à chaque entrée, frais en % par transaction (0,1 % par défaut).

### Exemples de demandes à Claude

- « Quel est le RSI et le MACD d'Apple ? »
- « Enregistre une stratégie croisement EMA 9/21 et backteste-la sur SPY sur 5 ans. »
- « Compare un breakout 20/10 et un RSI 30/70 sur NVDA depuis 2 ans. »

## Tests

- `npm test` : tests unitaires des indicateurs et du backtest (hors ligne).
- `node test/smoke.mjs` : test de bout en bout via un vrai client MCP (réseau requis).

## Avertissement

Données différées, fournies à titre indicatif. Un backtest décrit le passé et ne garantit aucun résultat futur. Ce projet n'est pas un conseil en investissement.
