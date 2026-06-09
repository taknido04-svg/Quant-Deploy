---
name: FINxQUANT architecture
description: Stack, data flow, key decisions for the FINxQUANT trading terminal.
---

## Stack
- **Frontend**: React + Vite (`artifacts/finxquant`), preview path `/`, port from `$PORT`
- **API server**: Express + TypeScript (`artifacts/api-server`), port 8080, preview path `/api`
- **Monorepo**: pnpm workspace

## Data flow
- Frontend calls `/api/broker/*` and `/api/data/*` — proxied by Express to Alpaca
- `AgentContext.jsx` is the shared state: phase, tradeHistory, tradeReturns, signals, account, positions, orders
- `AgentControlPanel.jsx` runs the autonomous trading loop (Markov, Kelly, DOT score, TP/SL/time exit)

## Dashboard panels (top → bottom)
1. AgentHeader — identity, clock, live positions
2. AccountStats — session P&L, win rate, trades, all-time return, R/R, streak, LIQ risk, sparkline
3. PnLBlock — portfolio equity, BTC candlestick chart, order book, positions/orders tabs
4. BiggestWinPanel — ×multiplier, entry, Sharpe, APY, hold time, wins 7D, best day, win rate
5. LivePnLChart — recharts ComposedChart: green/red bars per trade + yellow cumulative line
6. AgentControlPanel — start/stop, trading loop, console log
7. ExecutionCycle — phase indicators
8. ForceGraphPanel — MIROFISH D3 force graph
9. RobustnessMatrix — 7×6 asset/timeframe grid
10. MonteCarloPanel — 7854-path histogram
11. TickerBar — auto-scrolling live BTC/ETH/SOL/XRP/DOGE prices

## Trading engine features
- RSI, MA cross, ADX, ATR, Bollinger Z-score, volume surge (all in `scanSymbol`)
- **Hurst exponent** (log-log regression): H>0.6=trending, H<0.4=mean-reverting
- **GARCH-style vol** (EWMA λ=0.94 RiskMetrics): live volatility forecast
- Both feed into regime detection + size multiplier

## Persistence
- `tradeHistory` and `tradeReturns` auto-persisted to localStorage (`fxq_trade_history`, `fxq_trade_returns`)
- Strategy config persisted to `fxq_strategy`

## Key constraints
- 401 errors from broker endpoints are expected until ALPACA_API_KEY / ALPACA_SECRET_KEY are set in env
- `PHASES` is exported from AgentContext — causes Vite Fast Refresh "incompatible" warning (harmless, not an error)
- TickerBar fetches from `/api/data/v1beta3/crypto/us/snapshots` every 8s (no auth needed for crypto data)
