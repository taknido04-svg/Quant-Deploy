/**
 * TradingMemory — browser-native MemPalace equivalent.
 *
 * Stores every closed trade as a feature vector in localStorage.
 * Semantic recall = cosine similarity on a 12-dim feature vector extracted
 * from each trade's market context (regime, signals, momentum, volatility, etc.)
 *
 * Spec reference: MemPalace self-learn with 96.6% recall (LongMemEval).
 * Uses: wings=agents, rooms=symbols, drawers=trades
 */

const MEMORY_KEY  = 'fxq_memory_bank';
const MAX_RECORDS = 1000;

// ── Feature extraction ──────────────────────────────────────────────────────

const REGIME_IDX = {
  LOW_VOL_TRENDING: 0, LOW_VOL_RANGING: 1,
  HIGH_VOL_TRENDING: 2, HIGH_VOL_RANGING: 3,
};

const SYMBOL_IDX = {
  'BTC/USD': 0, 'ETH/USD': 1, 'SOL/USD': 2, 'XRP/USD': 3,
  'ADA/USD': 4, 'DOT/USD': 5, 'BNB/USD': 6,
  'NVDA': 7, 'AAPL': 8, 'TSLA': 9, 'MSFT': 10,
};

/**
 * Extract a 14-dim feature vector from a scan result + trade metadata.
 * All dimensions normalised 0–1.
 */
export function extractFeatureVector(scan, trade) {
  const regimeVec = [0, 0, 0, 0];
  const ri = REGIME_IDX[scan?.regime] ?? 0;
  regimeVec[ri] = 1;

  const symVec = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const si = SYMBOL_IDX[scan?.symbol ?? trade?.symbol] ?? 0;
  symVec[si % symVec.length] = 1;

  const hurst        = Math.min(1, Math.max(0, scan?.hurst        ?? 0.5));
  const garchVol     = Math.min(1, (scan?.garchVol     ?? 0) * 50);
  const atrPct       = Math.min(1, (scan?.atrPct       ?? 0) * 50);
  const pctChange    = Math.min(1, Math.max(0, ((scan?.pctChange ?? 0) + 5) / 10));
  const momentum     = Math.min(1, Math.max(0, scan?.scores?.momentum?.score  ?? 0.5));
  const trendScore   = Math.min(1, Math.max(0, scan?.scores?.trend?.score     ?? 0.5));
  const volumeScore  = Math.min(1, Math.max(0, scan?.scores?.volume?.score    ?? 0.5));
  const volScore     = Math.min(1, Math.max(0, scan?.scores?.volatility?.score ?? 0.5));
  const sideVal      = (trade?.side === 'buy' || scan?.side === 'buy') ? 1 : 0;
  const strengthVal  = Math.min(1, scan?.strength ?? 0.5);

  return [
    ...regimeVec,    // [0–3]  one-hot regime (4 dims)
    hurst,           // [4]    Hurst exponent
    garchVol,        // [5]    GARCH volatility
    atrPct,          // [6]    ATR%
    pctChange,       // [7]    5-min price change (normalised)
    momentum,        // [8]    RSI/momentum score
    trendScore,      // [9]    MA cross / trend score
    volumeScore,     // [10]   volume surge score
    volScore,        // [11]   ATR volatility score
    sideVal,         // [12]   buy=1 / sell=0
    strengthVal,     // [13]   signal strength
  ];
}

// ── Cosine similarity ───────────────────────────────────────────────────────

function dotProduct(a, b) {
  return a.reduce((s, v, i) => s + v * (b[i] ?? 0), 0);
}
function magnitude(a) {
  return Math.sqrt(a.reduce((s, v) => s + v * v, 0)) || 1e-10;
}
export function cosineSim(a, b) {
  return dotProduct(a, b) / (magnitude(a) * magnitude(b));
}

// ── Storage ─────────────────────────────────────────────────────────────────

function loadBank() {
  try {
    return JSON.parse(localStorage.getItem(MEMORY_KEY) || '[]');
  } catch { return []; }
}

function saveBank(bank) {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(bank.slice(-MAX_RECORDS)));
  } catch {}
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Store a completed trade in the memory bank.
 *
 * @param {object} trade  — trade record from AgentContext.tradeHistory
 * @param {object} scan   — result of scanSymbol at entry time
 */
export function storeTrade(trade, scan) {
  const bank = loadBank();
  const vec  = extractFeatureVector(scan, trade);
  bank.push({
    id:      `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts:      trade.ts ?? Date.now(),
    symbol:  trade.symbol,
    side:    trade.side,
    regime:  scan?.regime   ?? trade.regime,
    hurst:   scan?.hurst    ?? null,
    garchVol: scan?.garchVol ?? null,
    hurstRegime: scan?.hurstRegime ?? null,
    pnl:     trade.pnl,
    pnlPct:  trade.pnlPct,
    holdMs:  trade.holdMs,
    isWin:   trade.isWin,
    entryPx: trade.entryPx,
    dotScore: trade.dotScore,
    vec,
  });
  saveBank(bank);
}

/**
 * Retrieve the top-K most similar past trades to the current setup.
 * Returns [{record, similarity}] sorted descending by similarity.
 *
 * @param {object} scan   — current scanSymbol result
 * @param {object} trade  — partial trade (side, symbol)
 * @param {number} topK
 */
export function recallSimilar(scan, trade, topK = 5) {
  const bank = loadBank();
  if (bank.length === 0) return [];
  const queryVec = extractFeatureVector(scan, trade);
  return bank
    .map(rec => ({ rec, sim: cosineSim(queryVec, rec.vec ?? []) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, topK);
}

/**
 * Full stats from the memory bank.
 */
export function getMemoryStats() {
  const bank = loadBank();
  if (bank.length === 0) return { total: 0, wins: 0, winRate: 0, biggestWin: null, avgPnl: 0, bySymbol: {} };

  const wins    = bank.filter(r => r.isWin);
  const totalPnl = bank.reduce((s, r) => s + (r.pnl ?? 0), 0);
  const bySymbol = {};
  bank.forEach(r => {
    if (!bySymbol[r.symbol]) bySymbol[r.symbol] = { wins: 0, total: 0, pnl: 0 };
    bySymbol[r.symbol].total++;
    if (r.isWin) bySymbol[r.symbol].wins++;
    bySymbol[r.symbol].pnl += r.pnl ?? 0;
  });

  const biggestWin = bank.reduce((best, r) => (!best || (r.pnl ?? 0) > (best.pnl ?? 0)) ? r : best, null);

  return {
    total:      bank.length,
    wins:       wins.length,
    winRate:    wins.length / bank.length,
    avgPnl:     totalPnl / bank.length,
    biggestWin,
    bySymbol,
  };
}

/**
 * Wipe the memory bank (called on explicit user reset).
 */
export function clearMemory() {
  try { localStorage.removeItem(MEMORY_KEY); } catch {}
}

export function getBank() { return loadBank(); }
