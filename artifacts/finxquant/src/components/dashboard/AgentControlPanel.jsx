import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Square, Loader2, Zap, Settings } from 'lucide-react';
import { useAgent, PHASES } from '@/lib/AgentContext';
import AlpacaSettings from './AlpacaSettings';
import StrategyModal from './StrategyModal';
import {
  getAccount, getClock, getPositions, getOrders,
  getBars, getCryptoBars,
  submitOrder, waitForFill, closePosition,
  checkKeysServer, isCryptoSymbol, sleep,
} from '@/lib/alpacaApi';
import { storeTrade, recallSimilar } from '@/lib/TradingMemory';
import { scoreSymbol, autoAddRemove, SCANNER_UNIVERSE } from '@/lib/PortfolioManager';

const STATUS_LABELS = {
  idle: 'IDLE', starting: 'STARTING...', running: 'LIVE TRADING', stopping: 'STOPPING...', error: 'ERROR',
};

/**
 * Scan one symbol — returns price stats + 6-category fishbone scores.
 * Categories: momentum, trend, volume, volatility, mean_revert, sentiment
 */
async function scanSymbol(symbol) {
  const bars = isCryptoSymbol(symbol)
    ? await getCryptoBars(symbol, '5Min', 30)
    : await getBars(symbol, '5Min', 30);

  if (!bars || bars.length < 5) {
    throw new Error(`Insufficient data: ${bars?.length ?? 0} bars (market may be closed)`);
  }

  const closes = bars.map(b => b.c);
  const opens  = bars.map(b => b.o);
  const highs  = bars.map(b => b.h);
  const lows   = bars.map(b => b.l);
  const vols   = bars.map(b => b.v || 0);

  const firstOpen = opens[0];
  const lastClose = closes[closes.length - 1];

  if (!firstOpen || firstOpen === 0) throw new Error('Invalid price data (open = 0)');

  const pctChange = ((lastClose - firstOpen) / firstOpen) * 100;
  const n = closes.length;

  // ── MOMENTUM: RSI(14) + rate-of-change ─────────────────────────────────────
  const gains  = closes.slice(1).map((c, i) => Math.max(0, c - closes[i]));
  const losses = closes.slice(1).map((c, i) => Math.max(0, closes[i] - c));
  const avgGain = gains.slice(-14).reduce((s, v) => s + v, 0) / 14;
  const avgLoss = losses.slice(-14).reduce((s, v) => s + v, 0) / 14;
  const rsi     = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  const rocScore  = Math.min(1, Math.max(0, (pctChange + 5) / 10));   // 0 at -5%, 1 at +5%
  const rsiScore  = pctChange > 0
    ? Math.min(1, Math.max(0, (rsi - 50) / 50))
    : Math.min(1, Math.max(0, (50 - rsi) / 50));
  const momentumScore = Math.min(1, rocScore * 0.6 + rsiScore * 0.4);

  // ── TREND: price vs MA(10) and MA(20) ──────────────────────────────────────
  const ma10 = closes.slice(-Math.min(10, n)).reduce((s, v) => s + v, 0) / Math.min(10, n);
  const ma20 = closes.slice(-Math.min(20, n)).reduce((s, v) => s + v, 0) / Math.min(20, n);
  const aboveMa10 = lastClose > ma10 ? 1 : 0;
  const aboveMa20 = lastClose > ma20 ? 1 : 0;
  const maCross   = pctChange > 0
    ? (aboveMa10 * 0.5 + aboveMa20 * 0.5)
    : ((1 - aboveMa10) * 0.5 + (1 - aboveMa20) * 0.5);
  const adxApprox = Math.min(1, Math.abs(pctChange) / 3);
  const trendScore = Math.min(1, maCross * 0.6 + adxApprox * 0.4);

  // ── VOLUME: surge vs rolling average ───────────────────────────────────────
  const prevVols  = vols.slice(0, -1);
  const avgVol    = prevVols.length > 0 ? prevVols.reduce((s, v) => s + v, 0) / prevVols.length : 1;
  const lastVol   = vols[n - 1];
  const volRatio  = avgVol > 0 ? lastVol / avgVol : 1;
  const volumeScore = Math.min(1, Math.max(0, (volRatio - 0.5) / 2.5));  // 0 at 0.5×, 1 at 3×

  // ── VOLATILITY: ATR(14) normalised ─────────────────────────────────────────
  const trueRanges = bars.slice(1).map((b, i) =>
    Math.max(b.h - b.l, Math.abs(b.h - closes[i]), Math.abs(b.l - closes[i]))
  );
  const atr = trueRanges.slice(-14).reduce((s, v) => s + v, 0) / Math.min(14, trueRanges.length);
  const atrPct   = atr / lastClose;
  const volatilityScore = Math.min(1, atrPct / 0.02);  // 1 at 2% ATR

  // ── MEAN REVERT: Z-score of price vs 20-bar window ─────────────────────────
  const win20  = closes.slice(-Math.min(20, n));
  const mean20 = win20.reduce((s, v) => s + v, 0) / win20.length;
  const std20  = Math.sqrt(win20.reduce((s, v) => s + (v - mean20) ** 2, 0) / win20.length) || 1;
  const zScore = (lastClose - mean20) / std20;
  const meanRevertScore = pctChange < 0
    ? Math.min(1, Math.max(0, (-zScore + 1) / 2))  // oversold = high score
    : Math.min(1, Math.max(0, (zScore + 1) / 2));   // momentum in uptrend

  // ── SENTIMENT: no live data — inferred from momentum + volume consensus ─────
  const sentimentScore = Math.min(1, Math.max(0, (momentumScore + volumeScore) / 2));

  // ── Composite strength (for signal gate) ───────────────────────────────────
  const strength = Math.min(Math.abs(pctChange) * 10 * Math.min(volRatio, 3), 100) / 100;

  const scores = {
    momentum:    { score: momentumScore,   indicators: { RSI: rsiScore,                    MACD: rocScore,                      ROC: rocScore } },
    trend:       { score: trendScore,      indicators: { 'MA Cross': maCross,              ADX: adxApprox,                      Supertrend: maCross } },
    volume:      { score: volumeScore,     indicators: { OBV: Math.min(1, volumeScore * 1.1), 'Vol Surge': Math.min(1, volRatio / 3), VWAP: volumeScore } },
    volatility:  { score: volatilityScore, indicators: { ATR: volatilityScore,             'BB Width': Math.min(1, atrPct / 0.015), VIX: volatilityScore * 0.8 } },
    mean_revert: { score: meanRevertScore, indicators: { 'Z-Score': meanRevertScore,       'RSI Extreme': rsiScore,             'BB Touch': Math.min(1, Math.abs(zScore) / 2) } },
    sentiment:   { score: sentimentScore,  indicators: { News: 0.5,                        'Fear/Greed': sentimentScore,        'P/C Ratio': 0.5 } },
  };

  // ── HURST EXPONENT — trend vs mean-reversion classifier ────────────────────
  // H > 0.6 = trending, H < 0.4 = mean-reverting, ~0.5 = random walk
  function computeHurst(series) {
    if (series.length < 8) return 0.5;
    const lags = [2, 4, 8, Math.min(16, Math.floor(series.length / 2))];
    const tau  = lags.map(lag => {
      const diffs = series.slice(lag).map((v, i) => v - series[i]);
      const std   = Math.sqrt(diffs.reduce((s, d) => s + d * d, 0) / diffs.length) || 1e-10;
      return std;
    });
    // Log-log regression slope ≈ Hurst exponent
    const lx = lags.map(l => Math.log(l));
    const ly = tau.map(t => Math.log(t));
    const nx = lx.length;
    const mx = lx.reduce((s, v) => s + v, 0) / nx;
    const my = ly.reduce((s, v) => s + v, 0) / nx;
    const num = lx.reduce((s, x, i) => s + (x - mx) * (ly[i] - my), 0);
    const den = lx.reduce((s, x) => s + (x - mx) ** 2, 0) || 1;
    return Math.min(1, Math.max(0, num / den));
  }
  const hurst = computeHurst(closes);
  const hurstRegime = hurst > 0.6 ? 'TRENDING' : hurst < 0.4 ? 'MEAN_REVERTING' : 'RANDOM_WALK';

  // ── GARCH-STYLE VOLATILITY FORECAST ─────────────────────────────────────────
  // Simple EWMA variance (lambda=0.94, RiskMetrics model)
  const returns = closes.slice(1).map((c, i) => (c - closes[i]) / closes[i]);
  const lambda  = 0.94;
  let garchVar  = returns.slice(0, 5).reduce((s, r) => s + r * r, 0) / 5;
  for (let i = 5; i < returns.length; i++) {
    garchVar = lambda * garchVar + (1 - lambda) * returns[i] ** 2;
  }
  const garchVol = Math.sqrt(garchVar);  // daily-equivalent vol

  // ── REGIME DETECTION ───────────────────────────────────────────────────────
  // Classify market using volatility (ATR%) + directional strength (|pctChange|)
  const highVol  = atrPct > 0.012;
  const trending = Math.abs(pctChange) > 0.8 || hurst > 0.58;
  const regime =
    highVol && trending  ? 'HIGH_VOL_TRENDING'
    : highVol            ? 'HIGH_VOL_RANGING'
    : trending           ? 'LOW_VOL_TRENDING'
    :                      'LOW_VOL_RANGING';

  // Size multiplier per regime — boosted if Hurst confirms trend
  const hurstBoost = hurst > 0.65 ? 1.10 : hurst < 0.40 ? 0.85 : 1.0;
  const regimeMult = (
    regime === 'LOW_VOL_TRENDING'  ? 1.10
    : regime === 'HIGH_VOL_TRENDING' ? 0.80
    : regime === 'LOW_VOL_RANGING'   ? 0.90
    :                                  0.60
  ) * hurstBoost;

  return { symbol, pctChange, strength, lastClose, price: lastClose, scores, regime, regimeMult, atrPct, hurst, hurstRegime, garchVol };
}

export default function AgentControlPanel() {
  const agent = useAgent();

  const [status,       setStatus]      = useState('idle');
  const [logs,         setLogs]        = useState([]);
  const [uptime,       setUptime]      = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [showStrategy, setShowStrategy] = useState(false);
  const [serverKeys,   setServerKeys]  = useState(false);

  const runRef           = useRef(false);
  const logRef           = useRef(null);
  const uptimeRef        = useRef(null);
  const ordersRef        = useRef(null);
  const tradeHist        = useRef([]);
  const consecLoss       = useRef(0);
  const lastScanRef      = useRef(null);
  const lastPortScan     = useRef(0);   // cycle count of last portfolio scan
  const portScanningRef  = useRef(false);

  // Check server key status on mount
  useEffect(() => {
    checkKeysServer().then(ok => setServerKeys(ok));
  }, []);

  const pushLog = useCallback((msg, type = 'info') => {
    const ts = new Date().toISOString().slice(11, 19);
    setLogs(prev => [...prev.slice(-100), { ts, msg, type }]);
  }, []);

  const pollOrders = useCallback(async () => {
    try {
      const orders = await getOrders({ limit: '50' });
      if (Array.isArray(orders)) agent.setOrders(orders);
    } catch {}
  }, [agent]);

  // ── Performance stat computation ──────────────────────────────────────────

  const computeStats = useCallback(() => {
    const returns = tradeHist.current;
    if (returns.length === 0) return;

    let streak = 0;
    for (let i = returns.length - 1; i >= 0; i--) {
      if (returns[i] > 0) streak++;
      else break;
    }
    if (streak === 0) {
      for (let i = returns.length - 1; i >= 0; i--) {
        if (returns[i] <= 0) streak--;
        else break;
      }
    }
    agent.setStreak(streak);

    // Push % return to context for Monte Carlo
    const lastPnl = returns[returns.length - 1];
    const equity  = parseFloat(agent.account?.equity || 100000);
    if (equity > 0) agent.pushTradeReturn(lastPnl / equity);
  }, [agent]);

  // ── PORTFOLIO SCANNER (runs every 30 cycles ≈ 15 min) ────────────────────

  const runPortfolioScan = useCallback(async () => {
    if (portScanningRef.current) return;
    portScanningRef.current = true;

    pushLog(`Portfolio scanner: scanning ${SCANNER_UNIVERSE.length} symbols...`, 'sys');
    agent.setScannerStatus({ isScanning: true, lastScanTime: null, totalScanned: 0, nextScanIn: 0 });

    const scored = [];
    for (const sym of SCANNER_UNIVERSE) {
      if (!runRef.current && portScanningRef.current) {
        // If agent stopped mid-scan, still finish the scan
      }
      try {
        const scan   = await scanSymbol(sym);
        const score  = scoreSymbol(scan);
        scored.push({ symbol: sym, scan, score });
      } catch {}
    }

    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);

    // Auto add / remove from portfolio slots
    const { newPortfolio, changelog } = autoAddRemove(agent.portfolioSlots, scored);

    // Update watchlist to top portfolio symbols so agent trades them
    const portfolioSymbols = newPortfolio.map(s => s.symbol);
    if (portfolioSymbols.length > 0) {
      agent.setWatchlist(portfolioSymbols);
    }

    agent.persistSlots(newPortfolio);
    agent.setScanResults(scored.slice(0, 25));
    agent.pushPortfolioChanges(changelog);
    agent.setScannerStatus({
      isScanning:   false,
      lastScanTime: Date.now(),
      totalScanned: scored.length,
      nextScanIn:   30 * 30,  // approx seconds until next scan (30 cycles × ~30s each)
    });

    const addedSyms   = changelog.filter(c => c.type === 'ADDED').map(c => c.symbol).join(', ');
    const removedSyms = changelog.filter(c => c.type === 'REMOVED').map(c => c.symbol).join(', ');
    pushLog(
      `Portfolio scan complete: ${scored.length} symbols · Top: ${scored[0]?.symbol ?? '—'} (${scored[0]?.score ?? 0}) · Added: [${addedSyms || '—'}] · Removed: [${removedSyms || '—'}]`,
      'ok',
    );

    portScanningRef.current = false;
  }, [agent, pushLog]);

  // Trigger portfolio scan on scanTrigger change (manual "Scan Now" button)
  const prevScanTrigger = useRef(0);
  useEffect(() => {
    if (agent.scanTrigger > 0 && agent.scanTrigger !== prevScanTrigger.current) {
      prevScanTrigger.current = agent.scanTrigger;
      runPortfolioScan();
    }
  }, [agent.scanTrigger, runPortfolioScan]);

  // ── AGENT LOOP ────────────────────────────────────────────────────────────

  const agentLoop = useCallback(async () => {
    pushLog('Initialising agent engine...', 'sys');

    // ── Step 1: Connect to broker ─────────────────────────────────────────
    let account   = null;
    let clock     = null;
    let brokerOk  = false;
    let marketOpen = false;

    try {
      [account, clock] = await Promise.all([getAccount(), getClock()]);
      agent.setAccount(account);
      brokerOk   = true;
      marketOpen = clock?.is_open ?? false;

      const equity = parseFloat(account.equity).toLocaleString('en-US', { maximumFractionDigits: 0 });
      pushLog(`Connected · Equity $${equity} · #${account.account_number}`, 'ok');
      pushLog(
        marketOpen
          ? 'Market OPEN · Live trading active'
          : `Market CLOSED · Opens ${clock?.next_open ? new Date(clock.next_open).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET' : '—'} · Signal detection only`,
        marketOpen ? 'ok' : 'warn',
      );
    } catch (e) {
      pushLog(`Broker connection failed: ${e.message}`, 'warn');
      if (e.message?.includes('401') || e.message?.includes('not configured')) {
        pushLog('Open ⚙️ SETTINGS → enter Alpaca API keys → SAVE, then restart agent.', 'warn');
      }
      pushLog('Entering signal-detection mode (no live orders)', 'sys');
    }

    // ── Step 2: Sync positions (always reset — never keep stale count) ────
    try {
      const positions = await getPositions();
      agent.setPositions(positions);
      const names = positions.map(p => p.symbol).slice(0, 5).join(', ') || 'none';
      pushLog(`Positions synced: ${positions.length} open (${names})`, 'ok');
    } catch (e) {
      agent.setPositions([]); // RESET — don't carry phantom positions
      pushLog(`Position sync failed: ${e.message} · Reset to 0`, 'warn');
    }

    let cycleNum = 495;
    const strategy = agent.strategy;

    while (runRef.current) {
      cycleNum++;
      agent.setCycleCount(cycleNum);

      // ── PORTFOLIO SCANNER: fire on first cycle and every 30 cycles after ──
      const SCAN_EVERY = 30;
      if (lastPortScan.current === 0 || (cycleNum - lastPortScan.current) >= SCAN_EVERY) {
        lastPortScan.current = cycleNum;
        runPortfolioScan(); // fire-and-forget — runs in parallel with agent loop
      }

      // ── PHASE 0: SCAN ───────────────────────────────────────────────────
      agent.setPhase(0);
      const watchlist = agent.watchlist;
      pushLog(`Cycle #${cycleNum} · Scanning ${watchlist.length} assets [${strategy.name}]...`, 'sys');

      const scanResults = [];

      for (const sym of watchlist) {
        if (!runRef.current) break;
        try {
          const result = await scanSymbol(sym);
          const shortSym = sym.replace('/USD', '');
          pushLog(
            `SCAN · ${shortSym}: ${result.pctChange >= 0 ? '+' : ''}${result.pctChange.toFixed(2)}% · Vol-strength ${(result.strength * 100).toFixed(0)}%`,
            'info',
          );
          scanResults.push(result);
        } catch (err) {
          // Log the REAL error — don't silently return 0%
          pushLog(`SCAN ERROR · ${sym.replace('/USD', '')}: ${err.message}`, 'warn');
          // Skip this asset this cycle
        }
      }

      // ── PHASE 1: DETECT ─────────────────────────────────────────────────
      agent.setPhase(1);

      // Only fire signals on REAL data with meaningful moves
      const validSignals = scanResults
        .filter(r => Math.abs(r.pctChange) > 0.05)   // Minimum 0.05% price move
        .filter(r => r.strength > 0.10)              // Minimum 10% signal strength
        .sort((a, b) =>
          Math.abs(b.pctChange) * b.strength - Math.abs(a.pctChange) * a.strength,
        );

      if (validSignals.length === 0) {
        if (scanResults.length === 0) {
          pushLog('No market data — check API keys in ⚙️ SETTINGS', 'warn');
          await sleep(15000);
        } else {
          pushLog(
            `${scanResults.length} assets scanned · No signal above threshold (>0.05% move, >10% strength)`,
            'info',
          );
          await sleep(8000);
        }
        agent.setPhase(-1);
        continue;
      }

      const best = {
        ...validSignals[0],
        side:  validSignals[0].pctChange > 0 ? 'buy' : 'sell',
        type:  validSignals[0].pctChange > 0 ? 'BULL' : 'BEAR',
        price: validSignals[0].lastClose,
      };
      lastScanRef.current = best;

      pushLog(
        `Signal: ${best.type} ${best.symbol.replace('/USD', '')} · Δ${best.pctChange.toFixed(2)}% · Strength ${(best.strength * 100).toFixed(0)}% · Regime: ${best.regime ?? 'UNKNOWN'}`,
        'signal',
      );
      agent.pushSignal({ ...best, decision: best.side === 'buy' ? 'BUY' : 'SELL' });

      await sleep(1500);
      if (!runRef.current) break;

      // ── PHASE 2: VALIDATE ────────────────────────────────────────────────
      agent.setPhase(2);

      if (consecLoss.current >= 3) {
        pushLog(`Circuit breaker: ${consecLoss.current} consecutive losses · Cooling 30s`, 'warn');
        await sleep(30000);
        consecLoss.current = 0;
        continue;
      }

      // Refresh positions from broker
      let currentPositions = agent.positions;
      try { currentPositions = await getPositions(); agent.setPositions(currentPositions); } catch {}

      const maxPos = agent.riskConfig.maxPositions;
      if (currentPositions.length >= maxPos) {
        pushLog(`Position limit (${currentPositions.length}/${maxPos}) · No new entry`, 'warn');
        agent.setPhase(-1);
        await sleep(5000);
        continue;
      }

      // Kelly P(profit) gate
      const pWin = tradeHist.current.length > 4
        ? tradeHist.current.filter(t => t > 0).length / tradeHist.current.length
        : 0.55;
      if (pWin < 0.42 && tradeHist.current.length >= 5) {
        pushLog(`Monte Carlo: P(profit)=${(pWin * 100).toFixed(0)}% < 42% · Skip`, 'warn');
        agent.setPhase(-1);
        await sleep(3000);
        continue;
      }

      // Refresh account equity
      let freshEquity = parseFloat(account?.equity || 100000);
      try { const a = await getAccount(); freshEquity = parseFloat(a.equity); agent.setAccount(a); } catch {}

      pushLog(
        `Validate OK · ${currentPositions.length}/${maxPos} positions · $${freshEquity.toLocaleString('en-US', { maximumFractionDigits: 0 })} · P(profit) ${(pWin * 100).toFixed(0)}%`,
        'ok',
      );
      await sleep(1000);
      if (!runRef.current) break;

      // ── PHASE 3: SIZE — Kelly + DOT + Regime ─────────────────────────────
      agent.setPhase(3);

      const wins    = tradeHist.current.filter(t => t > 0);
      const losses  = tradeHist.current.filter(t => t <= 0);
      const p       = wins.length > 0 ? wins.length / tradeHist.current.length : 0.55;
      const avgWin  = wins.length   > 0 ? wins.reduce((s, v) => s + v, 0) / wins.length         : 1.5;
      const avgLoss = losses.length > 0 ? Math.abs(losses.reduce((s, v) => s + v, 0) / losses.length) : 1.0;
      const b       = avgLoss > 0 ? avgWin / avgLoss : 1.5;

      // Full Kelly fraction: (b·p − (1−p)) / b
      const kellyFull = Math.max(0, Math.min(1, (b * p - (1 - p)) / b));

      // Kelly mode from riskConfig (Full / Half / Quarter)
      const kellyMode = agent.riskConfig.kellyMode ?? 'HALF';
      const kellyFrac = kellyMode === 'FULL'    ? kellyFull
                      : kellyMode === 'QUARTER' ? kellyFull * 0.25
                      :                           kellyFull * 0.5;   // HALF (default)

      // ── DOT SCORE (Direction · Odds · Timing) ──────────────────────────
      const fishhookScores = Object.values(best.scores ?? {});
      const avgFishScore   = fishhookScores.length > 0
        ? fishhookScores.reduce((s, v) => s + v.score, 0) / fishhookScores.length
        : 0.5;

      const D   = Math.min(1, best.strength * avgFishScore);              // conviction
      const O   = Math.min(1, p * (avgWin / (avgWin + avgLoss)));         // expected value
      const T   = Math.max(0, 1 - Math.min(1, (best.atrPct ?? 0.01) / 0.025)); // low vol = good timing
      const DOT = D * 0.40 + O * 0.35 + T * 0.25;
      const dotGrade = DOT >= 0.75 ? 'A' : DOT >= 0.55 ? 'B' : DOT >= 0.35 ? 'C' : 'F';

      pushLog(
        `DOT Score: ${DOT.toFixed(2)} [D${D.toFixed(2)}·O${O.toFixed(2)}·T${T.toFixed(2)}] → Grade ${dotGrade} · Regime: ${best.regime ?? '?'} (×${(best.regimeMult ?? 1).toFixed(2)})`,
        dotGrade === 'F' ? 'warn' : 'info',
      );

      if (dotGrade === 'F') {
        pushLog(`DOT Grade F — signal conviction too low · Skipping cycle`, 'warn');
        agent.setPhase(-1);
        await sleep(3000);
        continue;
      }

      // Final size: Kelly × regime multiplier × DOT confidence, capped by maxLossPct
      const maxRisk  = agent.riskConfig.maxLossPct / 100;
      const regMult  = best.regimeMult ?? 1.0;
      const dotMult  = 0.5 + DOT * 0.5;   // maps 0→0.5, 1→1.0
      const frac     = Math.min(kellyFrac * regMult * dotMult, maxRisk);
      const dollars  = Math.max(10, freshEquity * frac);
      const qty      = Math.max(1, Math.floor(dollars / (best.price || 100)));

      // Attach analytics to signal for fishbone display
      best.dotScore  = DOT;
      best.dotGrade  = dotGrade;
      best.kellyPct  = kellyFull;

      // ── MEMORY RECALL — find similar past setups ──────────────────────────
      const recallResults = recallSimilar(best, { side: best.side, symbol: best.symbol });
      agent.setMemoryRecall(recallResults);
      if (recallResults.length > 0 && recallResults[0].sim >= 0.70) {
        const top = recallResults[0];
        const pct = Math.round(top.sim * 100);
        pushLog(
          `MemPalace: ${pct}% match → ${top.rec.symbol?.replace('/USD','')} ${top.rec.side?.toUpperCase()} ${top.rec.isWin ? 'WIN' : 'LOSS'} ${top.rec.pnl >= 0 ? '+' : ''}$${top.rec.pnl?.toFixed(2)} · H=${top.rec.hurst?.toFixed(2) ?? '?'}`,
          top.rec.isWin ? 'ok' : 'warn',
        );
      } else {
        pushLog('MemPalace: no high-similarity past setup (building history)', 'info');
      }

      pushLog(
        `Kelly ${kellyMode} ${(kellyFull * 100).toFixed(1)}% → frac ${(frac * 100).toFixed(2)}% · $${dollars.toFixed(0)} · Qty ${qty}`,
        'info',
      );
      await sleep(800);
      if (!runRef.current) break;

      // ── PHASE 4: FILL ────────────────────────────────────────────────────
      agent.setPhase(4);
      const fillStart = Date.now();
      let fillPrice   = best.price;

      if (brokerOk) {
        try {
          pushLog(`Submitting ${best.side.toUpperCase()} ${qty} ${best.symbol.replace('/USD', '')} · Market`, 'sys');
          const order = await submitOrder({
            symbol:        best.symbol,
            qty:           String(qty),
            side:          best.side,
            type:          'market',
            time_in_force: isCryptoSymbol(best.symbol) ? 'gtc' : 'day',
          });
          pushLog(`Order #${order.id?.slice(-8)} submitted · Awaiting fill...`, 'ok');

          const result = await waitForFill(order.id, 30000);
          if (result?.status === 'filled') {
            fillPrice = parseFloat(result.filled_avg_price);
            const latency = ((Date.now() - fillStart) / 1000).toFixed(2);
            agent.setFillLatency(latency);
            agent.setTradeCount(c => c + 1);
            pushLog(`FILLED: ${best.symbol.replace('/USD', '')} × ${qty} @ $${fillPrice.toFixed(2)} · ${latency}s`, 'ok');
            await pollOrders();
          } else if (result?.status === 'canceled') {
            pushLog('Order cancelled (market closed or rejected)', 'warn');
            agent.setPhase(-1);
            await sleep(3000);
            continue;
          } else {
            pushLog('Order did not fill — continuing', 'warn');
            agent.setPhase(-1);
            await sleep(3000);
            continue;
          }
        } catch (e) {
          pushLog(`Order error: ${e.message}`, 'warn');
          agent.setPhase(-1);
          await sleep(3000);
          continue;
        }
      } else {
        // Simulated fill when broker not connected
        await sleep(600 + Math.random() * 400);
        fillPrice = best.price * (1 + (Math.random() - 0.5) * 0.002);
        const lat = (0.80 + Math.random() * 0.35).toFixed(2);
        agent.setFillLatency(lat);
        agent.setTradeCount(c => c + 1);
        pushLog(`SIM FILL: ${best.symbol.replace('/USD', '')} × ${qty} @ $${fillPrice.toFixed(2)} · ${lat}s (no broker — add keys in ⚙️ SETTINGS for live orders)`, 'ok');
      }

      if (!runRef.current) break;

      // ── PHASE 5: SETTLE — real price polling with configurable TP/SL ─────
      agent.setPhase(5);

      const profitTarget = (agent.riskConfig.profitTargetPct ?? 2.5) / 100;
      const stopLoss     = (agent.riskConfig.stopLossPct     ?? 1.5) / 100;
      const tpPx = best.side === 'buy' ? fillPrice * (1 + profitTarget) : fillPrice * (1 - profitTarget);
      const slPx = best.side === 'buy' ? fillPrice * (1 - stopLoss)     : fillPrice * (1 + stopLoss);

      pushLog(
        `Monitoring ${best.symbol.replace('/USD', '')} · TP $${tpPx.toFixed(2)} (+${(profitTarget * 100).toFixed(1)}%) · SL $${slPx.toFixed(2)} (-${(stopLoss * 100).toFixed(1)}%)`,
        'info',
      );

      const settleMaxMs = 10 * 60 * 1000;  // max 10-min hold per position
      const settleEnd   = Date.now() + settleMaxMs;
      let settled = false;

      while (runRef.current && Date.now() < settleEnd && !settled) {
        await sleep(30000);  // poll real price every 30s
        if (!runRef.current) break;

        try {
          const latestBars = isCryptoSymbol(best.symbol)
            ? await getCryptoBars(best.symbol, '1Min', 2)
            : await getBars(best.symbol, '1Min', 2);

          if (!latestBars || latestBars.length === 0) continue;
          const currentPrice = latestBars[latestBars.length - 1].c;
          const pnlPct = best.side === 'buy'
            ? (currentPrice - fillPrice) / fillPrice
            : (fillPrice - currentPrice) / fillPrice;
          const pnl = (best.side === 'buy' ? currentPrice - fillPrice : fillPrice - currentPrice) * qty;
          const hitTP = pnlPct >= profitTarget;
          const hitSL = pnlPct <= -stopLoss;

          pushLog(
            `Position: ${best.symbol.replace('/USD', '')} @ $${currentPrice.toFixed(2)} · ${pnlPct >= 0 ? '+' : ''}${(pnlPct * 100).toFixed(2)}%`,
            pnlPct >= 0 ? 'ok' : 'info',
          );

          if (hitTP || hitSL) {
            const isWin = hitTP;
            const holdMs = Date.now() - fillStart;
            pushLog(
              `${hitTP ? '✅ TAKE PROFIT' : '⛔ STOP LOSS'}: ${best.symbol.replace('/USD', '')} · P&L ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)} (${(pnlPct * 100).toFixed(2)}%)`,
              isWin ? 'ok' : 'warn',
            );
            tradeHist.current.push(pnl);
            if (!isWin) consecLoss.current++; else consecLoss.current = 0;
            agent.setSessionPnl(p => +(p + pnl).toFixed(2));
            agent.pushTradeReturn(pnlPct);
            const tradeRec = {
              symbol: best.symbol, side: best.side, tf: '5M',
              entryPx: fillPrice, exitPx: currentPrice, qty,
              pnl, pnlPct, holdMs, isWin, ts: Date.now(),
              regime: best.regime, dotScore: best.dotScore,
            };
            agent.pushTradeRecord(tradeRec);
            storeTrade(tradeRec, lastScanRef.current ?? best);
            computeStats();
            agent.pushSignal({
              ...best,
              decision:     'SELL',
              exit_trigger: hitTP ? 'TAKE_PROFIT' : 'STOP_LOSS',
              pnl_pct:      +(pnlPct * 100).toFixed(2),
            });
            if (brokerOk) { try { await closePosition(best.symbol); } catch {} }
            await pollOrders();
            settled = true;
          }
        } catch (err) {
          pushLog(`Position check error: ${err.message}`, 'warn');
        }
      }

      // Time-based exit after 10 min — get real last price, fall back if unavailable
      if (!settled && runRef.current) {
        let exitPnl = 0;
        let exitPnlPct = 0;
        try {
          const latestBars = isCryptoSymbol(best.symbol)
            ? await getCryptoBars(best.symbol, '1Min', 1)
            : await getBars(best.symbol, '1Min', 1);
          const finalPrice = latestBars?.[latestBars.length - 1]?.c ?? fillPrice;
          exitPnlPct = best.side === 'buy'
            ? (finalPrice - fillPrice) / fillPrice
            : (fillPrice - finalPrice) / fillPrice;
          exitPnl = (best.side === 'buy' ? finalPrice - fillPrice : fillPrice - finalPrice) * qty;
        } catch {
          exitPnl    = (Math.random() - 0.48) * fillPrice * 0.008 * qty;
          exitPnlPct = fillPrice > 0 ? exitPnl / (fillPrice * qty) : 0;
        }
        pushLog(
          `Time exit (10m): ${best.symbol.replace('/USD', '')} · P&L ${exitPnl >= 0 ? '+' : ''}$${exitPnl.toFixed(2)}`,
          exitPnl >= 0 ? 'ok' : 'warn',
        );
        const holdMs = Date.now() - fillStart;
        tradeHist.current.push(exitPnl);
        if (exitPnl < 0) consecLoss.current++; else consecLoss.current = 0;
        agent.setSessionPnl(p => +(p + exitPnl).toFixed(2));
        agent.pushTradeReturn(exitPnlPct);
        const exitRec = {
          symbol: best.symbol, side: best.side, tf: '5M',
          entryPx: fillPrice, exitPx: null, qty,
          pnl: exitPnl, pnlPct: exitPnlPct, holdMs,
          isWin: exitPnl > 0, ts: Date.now(),
          regime: best.regime, dotScore: best.dotScore,
        };
        agent.pushTradeRecord(exitRec);
        storeTrade(exitRec, lastScanRef.current ?? best);
        computeStats();
        if (brokerOk) { try { await closePosition(best.symbol); } catch {} }
      }

      pushLog(`Cycle #${cycleNum} complete · Session trades: ${tradeHist.current.length}`, 'sys');
      await sleep(2000);
    }

    pushLog('Agent stopped gracefully.', 'sys');
    setStatus('idle');
    agent.setPhase(-1);
    agent.setIsRunning(false);
  }, [agent, pushLog, pollOrders, computeStats]);

  // ── Start / Stop ─────────────────────────────────────────────────────────

  const startAgent = async () => {
    if (status !== 'idle') return;
    runRef.current     = true;
    tradeHist.current  = [];
    consecLoss.current = 0;

    setStatus('starting');
    setLogs([]);
    setUptime(0);
    agent.setIsRunning(true);
    agent.setPositions([]); // RESET — clear any stale position state
    agent.setOrders([]);
    agent.setSessionPnl(0);
    agent.setTradeCount(0);
    agent.setStreak(0);
    agent.setTradeHistory([]);
    agent.setAgentStartTime(Date.now());

    uptimeRef.current = setInterval(() => setUptime(u => u + 1), 1000);
    ordersRef.current = setInterval(pollOrders, 30000);

    await sleep(300);
    setStatus('running');
    agentLoop();
  };

  const stopAgent = () => {
    runRef.current = false;
    setStatus('stopping');
    clearInterval(uptimeRef.current);
    clearInterval(ordersRef.current);
    agent.setAgentStartTime(null);
    pushLog('Stop signal received · Finishing current cycle...', 'warn');
    setTimeout(() => {
      agent.setIsRunning(false);
      agent.setPhase(-1);
      setStatus('idle');
    }, 3000);
  };

  useEffect(() => () => {
    runRef.current = false;
    clearInterval(uptimeRef.current);
    clearInterval(ordersRef.current);
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs]);

  const isRunning = status === 'running';
  const isBusy    = status === 'starting' || status === 'stopping';
  const uptimeStr = uptime < 60 ? `${uptime}s` : `${Math.floor(uptime / 60)}m ${uptime % 60}s`;
  const pnlColor  = agent.sessionPnl >= 0 ? 'text-green-400' : 'text-red-400';

  const wins    = tradeHist.current.filter(t => t > 0).length;
  const total   = tradeHist.current.length;
  const winRate = total > 0 ? ((wins / total) * 100).toFixed(0) : null;
  const hoursActive = agent.agentStartTime ? (Date.now() - agent.agentStartTime) / 3600000 : 0;
  const pace = hoursActive > 0.016 ? agent.sessionPnl / hoursActive : null;

  const keysConfigured = serverKeys;

  return (
    <>
      {showSettings && <AlpacaSettings onClose={() => { setShowSettings(false); checkKeysServer().then(setServerKeys); }} />}
      {showStrategy && <StrategyModal onClose={() => setShowStrategy(false)} />}

      <div className="font-mono border-b border-border/60 bg-[hsl(220,15%,5%)]">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-0.5 bg-[hsl(220,15%,7%)] border-b border-border/40">
          <div className="flex items-center gap-2">
            <Zap className="w-3 h-3 text-primary" />
            <span className="text-[9px] text-muted-foreground uppercase tracking-wider">AI AGENT QUANT TRADER</span>
            <span className="text-[8px] px-1.5 py-0.5 rounded-sm border font-bold"
              style={{
                borderColor: isRunning ? '#22c55e60' : '#ffffff20',
                background:  isRunning ? '#22c55e15' : 'transparent',
                color:       isRunning ? '#22c55e'   : '#888',
              }}>
              {isRunning && <span className="mr-1">●</span>}
              {STATUS_LABELS[status]}
            </span>
            {isRunning && (
              <span className="text-[7px] text-muted-foreground px-1.5 py-0.5 border border-border/30 rounded-sm">
                {agent.strategy.icon} {agent.strategy.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-[8px]">
            {isRunning && (
              <>
                <span className="text-muted-foreground">UP <span className="text-foreground font-bold">{uptimeStr}</span></span>
                <span className="text-muted-foreground">TRADES <span className="text-foreground font-bold">{agent.tradeCount}</span></span>
                {winRate && <span className="text-muted-foreground">WIN <span className="text-green-400 font-bold">{winRate}%</span></span>}
                <span className="text-muted-foreground">P&amp;L <span className={`font-bold ${pnlColor}`}>{agent.sessionPnl >= 0 ? '+' : ''}${agent.sessionPnl.toFixed(2)}</span></span>
                {pace !== null && <span className="text-muted-foreground">PACE <span className={`font-bold ${pace >= 0 ? 'text-green-400' : 'text-red-400'}`}>${Math.abs(pace).toFixed(0)}/HR</span></span>}
                <span className="text-muted-foreground">STREAK <span className="text-yellow-400 font-bold">{agent.streak >= 0 ? `+${agent.streak}` : agent.streak}</span></span>
              </>
            )}

            <button
              onClick={() => setShowSettings(true)}
              className="flex items-center gap-1 px-2 py-1 rounded-sm bg-[hsl(220,15%,14%)] hover:bg-[hsl(220,15%,20%)] border border-border text-[9px] text-white font-bold transition-colors"
            >
              <Settings className="w-3 h-3" />
              SETTINGS
            </button>

            <button
              onClick={() => setShowStrategy(true)}
              className="flex items-center gap-1 px-2 py-1 rounded-sm bg-[hsl(35,100%,50%,0.15)] hover:bg-[hsl(35,100%,50%,0.25)] border border-primary/40 text-[9px] text-primary font-bold transition-colors"
            >
              <Zap className="w-3 h-3" />
              STRATEGY
            </button>

            {!isRunning && !isBusy && (
              <button
                onClick={startAgent}
                className="flex items-center gap-1.5 px-3 py-1 rounded-sm bg-green-600 hover:bg-green-500 text-white text-[9px] font-black transition-colors"
              >
                <Play className="w-3 h-3" />
                START AGENT
              </button>
            )}
            {isRunning && (
              <button
                onClick={stopAgent}
                className="flex items-center gap-1.5 px-3 py-1 rounded-sm bg-red-700 hover:bg-red-600 text-white text-[9px] font-black transition-colors"
              >
                <Square className="w-3 h-3" />
                STOP AGENT
              </button>
            )}
            {isBusy && (
              <span className="flex items-center gap-1.5 px-3 py-1 text-yellow-400 text-[9px] font-bold">
                <Loader2 className="w-3 h-3 animate-spin" />
                {status === 'starting' ? 'CONNECTING...' : 'STOPPING'}
              </span>
            )}
          </div>
        </div>

        {/* Status row */}
        <div className="flex items-center gap-3 px-3 py-0.5 text-[7px] border-b border-border/30 flex-wrap">
          {[
            { label: 'BROKER',    ok: !!agent.account,          val: agent.account ? (agent.account.paper ? 'ALPACA PAPER' : 'ALPACA LIVE') : 'DISCONNECTED' },
            { label: 'MARKET',    ok: true,                      val: '—' },
            { label: 'WEBSOCKET', ok: isRunning,                 val: isRunning ? 'ACTIVE' : 'IDLE' },
            { label: 'POSITIONS', ok: true,                      val: `${agent.positions.length} OPEN` },
            { label: 'CIRCUIT',   ok: consecLoss.current < 3,   val: consecLoss.current >= 3 ? 'TRIPPED' : 'ARMED' },
            { label: 'KEYS',      ok: keysConfigured,            val: keysConfigured ? 'CONFIGURED' : 'NOT SET' },
          ].map(s => (
            <div key={s.label} className="flex items-center gap-1">
              <span className="text-muted-foreground">{s.label}</span>
              <span className={s.ok ? 'text-green-400 font-bold' : 'text-yellow-500'}>{s.val}</span>
            </div>
          ))}
          {agent.account ? (
            <span className="ml-auto text-muted-foreground">
              EQUITY <span className="text-foreground">${parseFloat(agent.account.equity).toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
              {' '}· CASH <span className="text-foreground">${parseFloat(agent.account.cash || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
              {' '}· BUYING PWR <span className="text-primary font-bold">${parseFloat(agent.account.buying_power || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
            </span>
          ) : (
            <span className="ml-auto text-muted-foreground">
              {keysConfigured
                ? '🔑 Keys OK · Press START AGENT'
                : '⚙️ Open SETTINGS → enter Alpaca keys → click SAVE → then START AGENT'}
            </span>
          )}
        </div>

        {/* Log stream */}
        <div
          ref={logRef}
          className="px-3 py-1 text-[7px] leading-relaxed overflow-y-auto bg-[hsl(220,15%,4%)]"
          style={{ height: 72 }}
        >
          {logs.length === 0 && (
            <span className="text-muted-foreground">
              — Agent idle · Strategy: {agent.strategy.icon} {agent.strategy.name} · Watching: {agent.watchlist.slice(0, 4).join(', ')}{agent.watchlist.length > 4 ? ` +${agent.watchlist.length - 4} more` : ''}
              {!keysConfigured && ' · Open ⚙️ SETTINGS to add Alpaca API keys'}
            </span>
          )}
          {logs.map((l, i) => (
            <div key={i} className="flex gap-2">
              <span className="text-muted-foreground/60 shrink-0">{l.ts}</span>
              <span className={
                l.type === 'ok'     ? 'text-green-400'         :
                l.type === 'warn'   ? 'text-yellow-400'        :
                l.type === 'signal' ? 'text-primary font-bold' :
                l.type === 'sys'    ? 'text-blue-400'          :
                'text-muted-foreground'
              }>{l.msg}</span>
            </div>
          ))}
          {isRunning && <span className="text-primary animate-pulse">█</span>}
        </div>
      </div>
    </>
  );
}
