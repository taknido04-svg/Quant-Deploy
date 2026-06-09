import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';

const TRADE_HISTORY_KEY = 'fxq_trade_history';

export const PHASES = ['Scan', 'Detect', 'Validate', 'Size', 'Fill', 'Settle'];

export const STRATEGIES = {
  CRYPTO: {
    id: 'CRYPTO',
    name: 'Crypto',
    icon: '🪙',
    desc: 'Alpaca — 24/7 Digital Assets',
    defaultWatchlist: ['BTC/USD', 'ETH/USD', 'SOL/USD', 'XRP/USD', 'ADA/USD', 'DOT/USD', 'BNB/USD'],
    requiresMarketOpen: false,
    matrixTimeframes: ['5M', '1H', '4H', '1D'],
  },
  US_STOCKS: {
    id: 'US_STOCKS',
    name: 'US Stocks',
    icon: '📈',
    desc: 'Alpaca — Equities & ETFs',
    defaultWatchlist: ['NVDA', 'AAPL', 'TSLA', 'MSFT', 'AMZN', 'META', 'GOOGL'],
    requiresMarketOpen: true,
    matrixTimeframes: ['5M', '1H', '4H', '1D'],
  },
  MIXED: {
    id: 'MIXED',
    name: 'Mixed',
    icon: '🔀',
    desc: 'Stocks + Crypto — Multi-Asset',
    defaultWatchlist: ['NVDA', 'AAPL', 'TSLA', 'BTC/USD', 'ETH/USD', 'SOL/USD', 'MSFT'],
    requiresMarketOpen: false,
    matrixTimeframes: ['5M', '1H', '4H', '1D'],
  },
  POLYMARKET: {
    id: 'POLYMARKET',
    name: 'Polymarket',
    icon: '🎲',
    desc: 'Prediction Markets — On-Chain',
    defaultWatchlist: [],
    requiresMarketOpen: false,
    matrixTimeframes: ['1H', '4H', '1D', '1W'],
  },
};

const STRATEGY_LS_KEY = 'fxq_strategy';

function loadStrategyConfig() {
  try {
    return JSON.parse(localStorage.getItem(STRATEGY_LS_KEY) || '{}');
  } catch { return {}; }
}

const AgentContext = createContext(null);

export function AgentProvider({ children }) {
  const [phase,          setPhase]          = useState(-1);
  const [isRunning,      setIsRunning]      = useState(false);
  const [cycleCount,     setCycleCount]     = useState(495);
  const [fillLatency,    setFillLatency]    = useState(0.94);
  const [tradeCount,     setTradeCount]     = useState(0);
  const [sessionPnl,     setSessionPnl]     = useState(0);
  const [streak,         setStreak]         = useState(0);
  const [signals,        setSignals]        = useState([]);
  const [agentStats,     setAgentStats]     = useState({ conv: 98.1, bear: 0, bull: 0, hub: 0, sig: 0 });
  const [account,        setAccount]        = useState(null);
  const [positions,      setPositions]      = useState([]);
  const [orders,         setOrders]         = useState([]);
  const [agentStartTime, setAgentStartTime] = useState(null);
  const [memoryRecall,        setMemoryRecall]        = useState([]);

  // ── Dynamic Portfolio Manager state ──────────────────────────────────────
  const [portfolioSlots,      setPortfolioSlots]      = useState(() => {
    try { return JSON.parse(localStorage.getItem('fxq_portfolio_slots') || '[]'); } catch { return []; }
  });
  const [scanResults,         setScanResults]         = useState([]);
  const [scannerStatus,       setScannerStatus]       = useState({ isScanning: false, lastScanTime: null, totalScanned: 0, nextScanIn: 0 });
  const [portfolioChangelog,  setPortfolioChangelog]  = useState([]);
  const [scanTrigger,         setScanTrigger]         = useState(0);

  const pushPortfolioChanges = useCallback((entries) => {
    if (!entries?.length) return;
    setPortfolioChangelog(prev => [...prev.slice(-100), ...entries]);
  }, []);

  const manualAddSlot = useCallback((symbol) => {
    setPortfolioSlots(prev => {
      if (prev.length >= 10) return prev;
      if (prev.some(s => s.symbol === symbol)) return prev;
      const next = [...prev, {
        symbol, score: 50, pctChange: 0, regime: 'UNKNOWN', manual: true,
        addedAt: Date.now(), slot: prev.length + 1, active: true,
      }];
      try { localStorage.setItem('fxq_portfolio_slots', JSON.stringify(next)); } catch {}
      return next;
    });
    setPortfolioChangelog(prev => [...prev.slice(-100), {
      type: 'ADDED', symbol, score: 50, reason: 'manual_override', ts: Date.now(),
    }]);
  }, []);

  const manualRemoveSlot = useCallback((symbol) => {
    setPortfolioSlots(prev => {
      const next = prev.filter(s => s.symbol !== symbol);
      try { localStorage.setItem('fxq_portfolio_slots', JSON.stringify(next)); } catch {}
      return next;
    });
    setPortfolioChangelog(prev => [...prev.slice(-100), {
      type: 'REMOVED', symbol, score: 0, reason: 'manual_remove', ts: Date.now(),
    }]);
  }, []);

  const triggerImmediateScan = useCallback(() => {
    setScanTrigger(n => n + 1);
  }, []);

  // Persist portfolio slots whenever they change
  const persistSlots = useCallback((slots) => {
    setPortfolioSlots(slots);
    try { localStorage.setItem('fxq_portfolio_slots', JSON.stringify(slots)); } catch {}
  }, []);

  const [tradeReturns,   setTradeReturns]   = useState(() => {
    try { return JSON.parse(localStorage.getItem('fxq_trade_returns') || '[]'); } catch { return []; }
  });
  const [tradeHistory,   setTradeHistory]   = useState(() => {
    try { return JSON.parse(localStorage.getItem(TRADE_HISTORY_KEY) || '[]'); } catch { return []; }
  });

  // Strategy + watchlist — load from localStorage
  const savedConfig = loadStrategyConfig();
  const [strategyId, setStrategyId] = useState(savedConfig.strategyId || 'CRYPTO');
  const [watchlist,  setWatchlistState] = useState(
    savedConfig.watchlist || STRATEGIES.CRYPTO.defaultWatchlist,
  );
  const [algorithm,  setAlgorithm]  = useState(savedConfig.algorithm  || 'MARKOV_KELLY');
  const [timeframe,  setTimeframe]  = useState(savedConfig.timeframe  || 'INTRADAY');
  const [riskConfig, setRiskConfig] = useState(savedConfig.riskConfig || {
    maxLossPct:       1.5,
    maxPositions:     5,
    dailyLossLimit:   3.0,
    profitTargetPct:  2.5,   // % gain → take profit
    stopLossPct:      1.5,   // % loss → stop loss
  });

  const setWatchlist = useCallback((wl) => {
    setWatchlistState(wl);
  }, []);

  // Persist strategy to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(STRATEGY_LS_KEY, JSON.stringify({
        strategyId, watchlist, algorithm, timeframe, riskConfig,
      }));
    } catch {}
  }, [strategyId, watchlist, algorithm, timeframe, riskConfig]);

  const pushSignal = useCallback((sig) => {
    setSignals(prev => [...prev.slice(-20), sig]);
    setAgentStats(prev => ({
      ...prev,
      bull: sig.side === 'buy'  ? prev.bull + 1 : prev.bull,
      bear: sig.side === 'sell' ? prev.bear + 1 : prev.bear,
      sig:  prev.sig + 1,
      conv: Math.min(100, prev.conv + 0.1),
    }));
  }, []);

  const pushTradeReturn = useCallback((returnPct) => {
    setTradeReturns(prev => {
      const next = [...prev.slice(-500), returnPct];
      try { localStorage.setItem('fxq_trade_returns', JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const pushTradeRecord = useCallback((record) => {
    setTradeHistory(prev => {
      const next = [...prev.slice(-500), { ...record, ts: record.ts ?? Date.now() }];
      try { localStorage.setItem(TRADE_HISTORY_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const strategy = STRATEGIES[strategyId] || STRATEGIES.CRYPTO;

  return (
    <AgentContext.Provider value={{
      phase, setPhase,
      isRunning, setIsRunning,
      cycleCount, setCycleCount,
      fillLatency, setFillLatency,
      tradeCount, setTradeCount,
      sessionPnl, setSessionPnl,
      streak, setStreak,
      signals, pushSignal,
      agentStats,
      account, setAccount,
      positions, setPositions,
      orders, setOrders,
      agentStartTime, setAgentStartTime,
      tradeReturns, pushTradeReturn,
      tradeHistory, setTradeHistory, pushTradeRecord,
      memoryRecall, setMemoryRecall,
      portfolioSlots, setScanResults, setScannerStatus, persistSlots,
      scanResults, scannerStatus, portfolioChangelog,
      pushPortfolioChanges, manualAddSlot, manualRemoveSlot,
      triggerImmediateScan, scanTrigger,
      strategyId, setStrategyId,
      strategy,
      watchlist, setWatchlist,
      algorithm, setAlgorithm,
      timeframe, setTimeframe,
      riskConfig, setRiskConfig,
    }}>
      {children}
    </AgentContext.Provider>
  );
}

export const useAgent = () => {
  const ctx = useContext(AgentContext);
  if (!ctx) throw new Error('useAgent must be used inside <AgentProvider>');
  return ctx;
};
