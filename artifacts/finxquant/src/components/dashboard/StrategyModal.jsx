import React, { useState } from 'react';
import { X, Zap, ChevronRight } from 'lucide-react';
import { useAgent, STRATEGIES } from '@/lib/AgentContext';

const ALGORITHMS = [
  { id: 'MOMENTUM',     label: 'MOMENTUM',     desc: 'Trend-following, fast entries' },
  { id: 'MEAN_REVERT',  label: 'MEAN REVERT',  desc: 'Buy dips, sell rips' },
  { id: 'BREAKOUT',     label: 'BREAKOUT',     desc: 'Range break + volume confirmation' },
  { id: 'MARKOV_KELLY', label: 'MARKOV+KELLY', desc: 'AI-weighted (default)' },
];

const TIMEFRAMES = [
  { id: 'SCALP',    label: 'Scalp',    desc: '1M–5M' },
  { id: 'INTRADAY', label: 'Intraday', desc: '5M–1H' },
  { id: 'SWING',    label: 'Swing',    desc: '4H–1D' },
];

const QUICK_ADD = {
  Mag7:        ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'GOOGL', 'TSLA'],
  'S&P Top10': ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'GOOGL', 'TSLA', 'BRK.B', 'LLY', 'JPM'],
  'Crypto 7':  ['BTC/USD', 'ETH/USD', 'SOL/USD', 'XRP/USD', 'ADA/USD', 'DOT/USD', 'BNB/USD'],
};

export default function StrategyModal({ onClose }) {
  const agent = useAgent();

  const [strategyId, setStrategyIdLocal] = useState(agent.strategyId);
  const [watchlistStr, setWatchlistStr]  = useState(agent.watchlist.join(', '));
  const [algorithm,    setAlgorithmLocal] = useState(agent.algorithm);
  const [timeframe,    setTimeframeLocal] = useState(agent.timeframe);
  const [riskConfig,   setRiskConfigLocal] = useState({ ...agent.riskConfig });
  const [polyConfig,   setPolyConfig]    = useState({ polygonKey: '', clobKey: '', minEdge: 5, maxBet: 50 });

  function handleStrategyChange(id) {
    setStrategyIdLocal(id);
    setWatchlistStr(STRATEGIES[id].defaultWatchlist.join(', '));
  }

  function handleQuickAdd(preset) {
    const existing = watchlistStr.split(',').map(s => s.trim()).filter(Boolean);
    const toAdd    = QUICK_ADD[preset] || [];
    const merged   = [...new Set([...existing, ...toAdd])];
    setWatchlistStr(merged.join(', '));
  }

  function handleApply() {
    const wl = watchlistStr.split(',').map(s => s.trim()).filter(Boolean);
    agent.setStrategyId(strategyId);
    agent.setWatchlist(wl);
    agent.setAlgorithm(algorithm);
    agent.setTimeframe(timeframe);
    agent.setRiskConfig(riskConfig);
    onClose?.();
  }

  const isPolymarket = strategyId === 'POLYMARKET';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="relative w-full max-w-xl font-mono bg-[hsl(220,15%,8%)] border border-border rounded-sm shadow-2xl overflow-y-auto max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-[hsl(220,15%,11%)] sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-primary" />
            <span className="text-[11px] font-black text-white tracking-widest">AGENT STRATEGY CONFIGURATION</span>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-5">

          {/* Market type */}
          <div>
            <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-2">Market Type (select one)</div>
            <div className="space-y-1">
              {Object.values(STRATEGIES).map(s => (
                <label key={s.id} className="flex items-center gap-3 px-3 py-2 border border-border/40 rounded-sm cursor-pointer hover:border-primary/50 transition-colors"
                  style={{ background: strategyId === s.id ? 'hsl(220,15%,13%)' : 'transparent' }}>
                  <input
                    type="radio"
                    checked={strategyId === s.id}
                    onChange={() => handleStrategyChange(s.id)}
                    className="accent-primary"
                  />
                  <span className="text-base leading-none">{s.icon}</span>
                  <div>
                    <div className={`text-[10px] font-bold ${strategyId === s.id ? 'text-white' : 'text-muted-foreground'}`}>{s.name}</div>
                    <div className="text-[8px] text-muted-foreground">{s.desc}</div>
                  </div>
                  {strategyId === s.id && <ChevronRight className="w-3 h-3 text-primary ml-auto" />}
                </label>
              ))}
            </div>
          </div>

          {/* Watchlist */}
          {!isPolymarket && (
            <div>
              <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-1.5">Watchlist (comma-separated)</div>
              <textarea
                value={watchlistStr}
                onChange={e => setWatchlistStr(e.target.value)}
                rows={2}
                className="w-full bg-[hsl(220,15%,5%)] border border-border text-[10px] text-white px-2 py-1.5 font-mono rounded-sm focus:border-primary outline-none resize-none"
                placeholder="NVDA, AAPL, TSLA, MSFT..."
              />
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="text-[8px] text-muted-foreground">Quick-add:</span>
                {Object.keys(QUICK_ADD).map(preset => (
                  <button
                    key={preset}
                    onClick={() => handleQuickAdd(preset)}
                    className="px-2 py-0.5 text-[8px] border border-border/50 rounded-sm text-muted-foreground hover:text-white hover:border-primary/50 transition-colors"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Algorithm */}
          <div>
            <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-2">Strategy Algorithm</div>
            <div className="grid grid-cols-2 gap-1.5">
              {ALGORITHMS.map(a => (
                <label key={a.id} className="flex items-start gap-2 px-2 py-1.5 border border-border/40 rounded-sm cursor-pointer hover:border-primary/50 transition-colors"
                  style={{ background: algorithm === a.id ? 'hsl(220,15%,13%)' : 'transparent' }}>
                  <input type="radio" checked={algorithm === a.id} onChange={() => setAlgorithmLocal(a.id)} className="accent-primary mt-0.5" />
                  <div>
                    <div className={`text-[9px] font-bold ${algorithm === a.id ? 'text-primary' : 'text-muted-foreground'}`}>{a.label}</div>
                    <div className="text-[7px] text-muted-foreground">{a.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Timeframe */}
          <div>
            <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-2">Timeframe</div>
            <div className="flex gap-2">
              {TIMEFRAMES.map(tf => (
                <label key={tf.id} className="flex-1 flex items-center gap-2 px-3 py-1.5 border border-border/40 rounded-sm cursor-pointer hover:border-primary/50 transition-colors"
                  style={{ background: timeframe === tf.id ? 'hsl(220,15%,13%)' : 'transparent' }}>
                  <input type="radio" checked={timeframe === tf.id} onChange={() => setTimeframeLocal(tf.id)} className="accent-primary" />
                  <div>
                    <div className={`text-[9px] font-bold ${timeframe === tf.id ? 'text-white' : 'text-muted-foreground'}`}>{tf.label}</div>
                    <div className="text-[7px] text-muted-foreground">{tf.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Kelly mode */}
          <div>
            <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-2">Kelly Criterion Sizing</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'FULL',    label: 'Full Kelly',    desc: 'Max growth, high risk' },
                { id: 'HALF',    label: 'Half Kelly',    desc: 'Conservative (default)' },
                { id: 'QUARTER', label: 'Quarter Kelly', desc: 'Ultra-safe sizing' },
              ].map(k => (
                <label key={k.id}
                  className="flex flex-col gap-0.5 px-2 py-1.5 border border-border/40 rounded-sm cursor-pointer hover:border-primary/50 transition-colors"
                  style={{ background: (riskConfig.kellyMode ?? 'HALF') === k.id ? 'hsl(220,15%,13%)' : 'transparent' }}>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      checked={(riskConfig.kellyMode ?? 'HALF') === k.id}
                      onChange={() => setRiskConfigLocal(prev => ({ ...prev, kellyMode: k.id }))}
                      className="accent-primary"
                    />
                    <span className={`text-[9px] font-bold ${(riskConfig.kellyMode ?? 'HALF') === k.id ? 'text-primary' : 'text-muted-foreground'}`}>{k.label}</span>
                  </div>
                  <span className="text-[7px] text-muted-foreground pl-4">{k.desc}</span>
                </label>
              ))}
            </div>
            <div className="mt-1.5 text-[7px] text-muted-foreground/60">
              Size is further scaled by Regime multiplier (×0.6–1.1) and DOT conviction score.
            </div>
          </div>

          {/* Exit rules */}
          <div>
            <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-2">Exit Rules (per position)</div>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Take profit', key: 'profitTargetPct', suffix: '% gain → sell', step: 0.5, min: 0.5, max: 50, color: 'text-green-400' },
                { label: 'Stop loss',   key: 'stopLossPct',     suffix: '% loss → exit', step: 0.5, min: 0.5, max: 20, color: 'text-red-400'   },
              ].map(({ label, key, suffix, step, min, max, color }) => (
                <div key={key}>
                  <div className={`text-[7px] mb-1 font-bold ${color}`}>{label}</div>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={riskConfig[key] ?? (key === 'profitTargetPct' ? 2.5 : 1.5)}
                      onChange={e => setRiskConfigLocal(prev => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }))}
                      step={step} min={min} max={max}
                      className="w-16 bg-[hsl(220,15%,5%)] border border-border text-[10px] text-white px-1.5 py-1 font-mono rounded-sm focus:border-primary outline-none"
                    />
                    <span className="text-[7px] text-muted-foreground">{suffix}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-1.5 text-[7px] text-muted-foreground/60">
              Agent checks real bar prices every 30s and exits automatically when either threshold is reached.
            </div>
          </div>

          {/* Risk settings */}
          <div>
            <div className="text-[9px] text-muted-foreground uppercase tracking-widest mb-2">Risk Per Trade</div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Max loss / trade', key: 'maxLossPct', suffix: '% equity', step: 0.1, min: 0.1, max: 10 },
                { label: 'Max positions', key: 'maxPositions', suffix: 'concurrent', step: 1, min: 1, max: 20 },
                { label: 'Daily loss limit', key: 'dailyLossLimit', suffix: '% → auto-halt', step: 0.1, min: 0.5, max: 20 },
              ].map(({ label, key, suffix, step, min, max }) => (
                <div key={key}>
                  <div className="text-[7px] text-muted-foreground mb-1">{label}</div>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={riskConfig[key]}
                      onChange={e => setRiskConfigLocal(prev => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }))}
                      step={step} min={min} max={max}
                      className="w-16 bg-[hsl(220,15%,5%)] border border-border text-[10px] text-white px-1.5 py-1 font-mono rounded-sm focus:border-primary outline-none"
                    />
                    <span className="text-[7px] text-muted-foreground">{suffix}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Polymarket config */}
          {isPolymarket && (
            <div className="border border-yellow-600/40 bg-yellow-900/10 rounded-sm p-3">
              <div className="text-[9px] text-yellow-400 font-bold mb-2">🎲 POLYMARKET CONFIG</div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Polygon.io API Key', key: 'polygonKey', placeholder: 'pk_...' },
                  { label: 'CLOB API Key', key: 'clobKey', placeholder: 'clob_...' },
                ].map(({ label, key, placeholder }) => (
                  <div key={key}>
                    <div className="text-[7px] text-muted-foreground mb-1">{label}</div>
                    <input
                      type="password"
                      value={polyConfig[key]}
                      onChange={e => setPolyConfig(p => ({ ...p, [key]: e.target.value }))}
                      placeholder={placeholder}
                      className="w-full bg-[hsl(220,15%,5%)] border border-border text-[9px] text-white px-1.5 py-1 font-mono rounded-sm focus:border-primary outline-none placeholder:text-muted-foreground/40"
                    />
                  </div>
                ))}
                <div>
                  <div className="text-[7px] text-muted-foreground mb-1">Min Edge %</div>
                  <input type="number" value={polyConfig.minEdge} onChange={e => setPolyConfig(p => ({ ...p, minEdge: +e.target.value }))}
                    min={1} max={50} step={0.5}
                    className="w-16 bg-[hsl(220,15%,5%)] border border-border text-[10px] text-white px-1.5 py-1 font-mono rounded-sm focus:border-primary outline-none" />
                </div>
                <div>
                  <div className="text-[7px] text-muted-foreground mb-1">Max Bet ($)</div>
                  <input type="number" value={polyConfig.maxBet} onChange={e => setPolyConfig(p => ({ ...p, maxBet: +e.target.value }))}
                    min={1} max={10000} step={1}
                    className="w-16 bg-[hsl(220,15%,5%)] border border-border text-[10px] text-white px-1.5 py-1 font-mono rounded-sm focus:border-primary outline-none" />
                </div>
              </div>
            </div>
          )}

          {/* Buttons */}
          <div className="flex gap-2 pt-1 border-t border-border/40">
            <button
              onClick={onClose}
              className="flex-1 px-3 py-2 text-[9px] font-bold text-muted-foreground border border-border hover:border-foreground/30 rounded-sm transition-colors"
            >
              CANCEL
            </button>
            <button
              onClick={handleApply}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-[9px] font-black bg-primary text-black hover:bg-primary/90 rounded-sm transition-colors"
            >
              <Zap className="w-3 h-3" />
              APPLY STRATEGY →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
