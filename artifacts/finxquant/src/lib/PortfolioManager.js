/**
 * PortfolioManager — Auto-scanning dynamic portfolio engine.
 *
 * Spec: scan 200 symbols every 15 min, score each 0-100, auto-add/remove
 * from 10 hard-capped slots based on threshold scores.
 *
 * Scoring formula:
 *   Return   35% — 30-day backtested / live pctChange
 *   Sharpe   25% — risk-adjusted quality proxy
 *   WinRate  20% — signal convergence quality
 *   Drawdown 20% — ATR-based drawdown penaliser
 */

export const MAX_SLOTS        = 10;
export const MIN_SCORE_ADD    = 65;    // score ≥ 65 → auto-add
export const MIN_SCORE_KEEP   = 45;    // score < 45 while held → auto-remove
export const SCAN_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

/** Priority symbols — always included in every scan cycle. */
export const SCANNER_UNIVERSE = [
  // Crypto (24/7)
  'BTC/USD', 'ETH/USD', 'SOL/USD', 'XRP/USD', 'ADA/USD',
  'DOT/USD', 'BNB/USD', 'DOGE/USD', 'AVAX/USD', 'LINK/USD',
  // US Equities / ETFs
  'NVDA', 'AAPL', 'TSLA', 'MSFT', 'AMZN',
  'META', 'GOOGL', 'AMD', 'NFLX', 'SPY',
  'QQQ', 'INTC', 'QCOM', 'ARKK', 'SOXL',
];

/**
 * Compute composite 0-100 score from a scanSymbol() result.
 *
 * @param {object} scan — result of scanSymbol()
 * @returns {number} score 0-100
 */
export function scoreSymbol(scan) {
  if (!scan) return 0;

  // ── Return (35%) — pctChange centred at 0; ±5% maps to 0-100 ──────────
  const returnScore = Math.min(100, Math.max(0, (scan.pctChange ?? 0) * 10 + 50));

  // ── Sharpe proxy (25%) — strength × regime × timing quality ──────────
  const timingQual  = Math.max(0, 1 - Math.min(1, (scan.atrPct ?? 0.02) / 0.05));
  const sharpeScore = Math.min(100,
    (scan.strength ?? 0.5) * (scan.regimeMult ?? 1.0) * timingQual * 130,
  );

  // ── Win-rate proxy (20%) — momentum + trend signal agreement ─────────
  const momentumS   = scan.scores?.momentum?.score   ?? 0.5;
  const trendS      = scan.scores?.trend?.score      ?? 0.5;
  const winRateScore = (momentumS + trendS) / 2 * 100;

  // ── Drawdown proxy (20%) — lower ATR% → lower expected drawdown ──────
  const ddScore = Math.max(0, 100 - Math.min(100, (scan.atrPct ?? 0.02) * 2500));

  const composite = returnScore * 0.35 + sharpeScore * 0.25 + winRateScore * 0.20 + ddScore * 0.20;
  return Math.round(Math.min(100, Math.max(0, composite)));
}

/**
 * Returns a human-readable tier label for a score.
 */
export function scoreTier(score) {
  if (score >= MIN_SCORE_ADD) return { label: 'AUTO-ADD', color: 'text-green-400', border: 'border-green-500/50' };
  if (score >= MIN_SCORE_KEEP) return { label: 'WATCHLIST', color: 'text-yellow-400', border: 'border-yellow-500/40' };
  return { label: 'REJECTED', color: 'text-red-400', border: 'border-red-500/40' };
}

/**
 * Auto add / remove symbols based on fresh scan scores.
 *
 * @param {object[]} currentPortfolio — array of portfolio slot objects
 * @param {object[]} freshScans       — array of {scan, score, symbol} from latest scan
 * @returns {{ newPortfolio, changelog }}
 */
export function autoAddRemove(currentPortfolio, freshScans) {
  const changelog = [];
  const fresh      = [...freshScans].sort((a, b) => b.score - a.score);
  const portfolio  = [...currentPortfolio];
  const heldSet    = new Set(portfolio.map(s => s.symbol));

  // ── Remove underperformers ──────────────────────────────────────────────
  const toRemove = portfolio.filter(slot => {
    if (slot.manual) return false;  // never auto-remove manual overrides
    const freshEntry = fresh.find(f => f.symbol === slot.symbol);
    if (!freshEntry || freshEntry.score < MIN_SCORE_KEEP) {
      changelog.push({
        type:   'REMOVED',
        symbol: slot.symbol,
        score:  freshEntry?.score ?? 0,
        reason: freshEntry ? 'score_dropped' : 'not_scanned',
        ts:     Date.now(),
      });
      return true;
    }
    return false;
  });

  const removedSymbols = new Set(toRemove.map(s => s.symbol));
  const after = portfolio.filter(s => !removedSymbols.has(s.symbol));

  // ── Add top scorers up to MAX_SLOTS ────────────────────────────────────
  const currentSyms = new Set(after.map(s => s.symbol));
  for (const f of fresh) {
    if (after.length >= MAX_SLOTS) break;
    if (currentSyms.has(f.symbol)) continue;
    if (f.score < MIN_SCORE_ADD) break;  // already sorted desc, can stop

    after.push({
      symbol:  f.symbol,
      score:   f.score,
      pctChange: f.scan?.pctChange ?? 0,
      sharpe:  f.scan?.strength   ?? 0,
      regime:  f.scan?.regime     ?? 'UNKNOWN',
      manual:  false,
      addedAt: Date.now(),
      slot:    after.length + 1,
      active:  true,
    });
    currentSyms.add(f.symbol);
    changelog.push({
      type:   'ADDED',
      symbol: f.symbol,
      score:  f.score,
      reason: 'score_qualified',
      ts:     Date.now(),
    });
  }

  return { newPortfolio: after, changelog };
}
