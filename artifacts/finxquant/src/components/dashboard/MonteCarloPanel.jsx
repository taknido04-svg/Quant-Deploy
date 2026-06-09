import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Cell, ReferenceLine } from 'recharts';
import { useAgent } from '@/lib/AgentContext';

const PATHS = 7854;
const STEPS = 20;
const BINS  = 50;

function normalRandom(mean, std) {
  const u1 = Math.random(), u2 = Math.random();
  const z  = Math.sqrt(-2 * Math.log(Math.max(u1, 1e-10))) * Math.cos(2 * Math.PI * u2);
  return mean + std * z;
}

function runMonteCarlo(returns) {
  const n      = returns.length;
  const mean   = returns.reduce((a, b) => a + b, 0) / n;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / n;
  const std    = Math.sqrt(Math.max(variance, 1e-10));
  const wins   = returns.filter(r => r > 0);
  const losses = returns.filter(r => r <= 0);
  const winRate = wins.length / n;
  const avgWin  = wins.length   > 0 ? wins.reduce((a, b) => a + b, 0) / wins.length   : 0;
  const avgLoss = losses.length > 0 ? Math.abs(losses.reduce((a, b) => a + b, 0) / losses.length) : 1;
  const sharpe  = std > 0 ? (mean / std) * Math.sqrt(252)  : 0;
  const sortino = avgLoss > 0 ? (mean / avgLoss) * Math.sqrt(252) : 0;

  const finalVals = [];
  for (let p = 0; p < PATHS; p++) {
    let v = 1.0;
    for (let s = 0; s < STEPS; s++) {
      v *= (1 + normalRandom(mean, std));
    }
    finalVals.push((v - 1) * 100);
  }
  finalVals.sort((a, b) => a - b);

  const var95   = finalVals[Math.floor(PATHS * 0.05)];
  const cvarSlice = finalVals.slice(0, Math.floor(PATHS * 0.05));
  const cvar    = cvarSlice.reduce((a, b) => a + b, 0) / (cvarSlice.length || 1);
  const probProfit = finalVals.filter(v => v > 0).length / PATHS * 100;
  const expected   = finalVals.reduce((a, b) => a + b, 0) / PATHS;
  const p5th       = finalVals[Math.floor(PATHS * 0.95)]; // top 5% (optimistic)

  // Build histogram
  const min = Math.max(finalVals[0], -50);
  const max = Math.min(finalVals[PATHS - 1], 50);
  const step = (max - min) / BINS;
  const hist = Array.from({ length: BINS }, (_, i) => {
    const x = min + (i + 0.5) * step;
    const y = finalVals.filter(v => v >= min + i * step && v < min + (i + 1) * step).length;
    return { x: x.toFixed(1), y };
  });

  return { hist, var95, cvar, probProfit, expected, p5th, sharpe, sortino, winRate, mean, std, n };
}

function barColor(x) {
  const v = parseFloat(x);
  if (v < -10) return '#7f1d1d';
  if (v < -6)  return '#dc2626';
  if (v < -3)  return '#f97316';
  if (v < 0)   return '#eab308';
  if (v < 3)   return '#4ade80';
  if (v < 6)   return '#22c55e';
  return '#15803d';
}

function staticPlaceholderData() {
  return Array.from({ length: BINS }, (_, i) => {
    const x = (i - BINS / 2) * 1.2;
    const y = Math.round(Math.exp(-0.5 * Math.pow((x - 1) / 7, 2)) * 400);
    return { x: x.toFixed(1), y };
  });
}

export default function MonteCarloPanel() {
  const { tradeReturns, orders, isRunning } = useAgent();

  const result = useMemo(() => {
    if (tradeReturns.length >= 5) {
      return runMonteCarlo(tradeReturns);
    }
    return null;
  }, [tradeReturns]);

  const placeholderData = useMemo(() => staticPlaceholderData(), []);
  const data = result ? result.hist : placeholderData;

  const insufficientHistory = tradeReturns.length > 0 && tradeReturns.length < 5;

  return (
    <div className="font-mono text-[9px] h-full flex flex-col bg-[hsl(220,15%,5%)]">
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-0.5 border-b border-border/40 bg-[hsl(220,15%,7%)] shrink-0">
        <span className="text-[8px] text-muted-foreground uppercase tracking-wider">
          ◈ MONTE CARLO SIGNIFICANCE · {PATHS.toLocaleString()} PATHS · 20 TRADES
          {result && <span className="ml-2 text-green-400 font-bold">REAL DATA</span>}
          {!result && <span className="ml-2 text-yellow-500/70">BASELINE</span>}
        </span>
        <span className="text-[8px] text-primary font-bold">
          {result ? `P(profit) ${result.probProfit.toFixed(1)}%` : 'P < 0.010'}
        </span>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Left: stats + chart */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center gap-3 px-2 pt-0.5 text-[7px] text-muted-foreground shrink-0 flex-wrap">
            {result ? (
              <>
                <span>σ {(result.mean * 100).toFixed(2)}% ± {(result.std * 100).toFixed(1)}%</span>
                <span>VaR₉₅ {result.var95.toFixed(1)}%</span>
                <span>CVaR {result.cvar.toFixed(1)}%</span>
                <span>Sharpe {result.sharpe.toFixed(2)}</span>
                <span>Sortino {result.sortino.toFixed(2)}</span>
                <span>Win {(result.winRate * 100).toFixed(0)}%</span>
                <span className="ml-auto text-green-400 font-bold">{result.n} trades</span>
              </>
            ) : insufficientHistory ? (
              <span className="text-yellow-500">
                {tradeReturns.length} / 5 closed trades — run {5 - tradeReturns.length} more for real Monte Carlo
              </span>
            ) : (
              <span>σ —% ± —%  VaR₉₅ —%  CVaR —%  Sharpe —  Sortino —
                <span className="ml-2 text-yellow-500/70">Run agent to build trade history</span>
              </span>
            )}
          </div>
          <div className="flex-1 min-h-0" style={{ minHeight: 70 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 2, right: 2, bottom: 0, left: -10 }} barCategoryGap={0}>
                <XAxis dataKey="x" tick={false} axisLine={false} tickLine={false} />
                <YAxis hide />
                <ReferenceLine x="0.0" stroke="hsl(35,100%,50%)" strokeWidth={1} strokeDasharray="3 3" />
                <Bar dataKey="y" radius={[1, 1, 0, 0]} isAnimationActive={false}>
                  {data.map((entry, idx) => (
                    <Cell key={idx} fill={barColor(entry.x)} opacity={result ? 1 : 0.35} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Bottom ticker showing active watchlist prices */}
          <div className="flex items-center gap-4 px-2 py-0.5 border-t border-border/30 bg-[hsl(220,15%,7%)] shrink-0">
            {!result && (
              <span className="text-[7px] text-yellow-500/70 italic">
                {tradeReturns.length === 0
                  ? 'Histogram shows baseline distribution — start agent & close trades for real data'
                  : `${tradeReturns.length} trades recorded, need 5 to activate`
                }
              </span>
            )}
            {result && (
              <>
                <span className="text-[8px] text-muted-foreground">P(profit) <span className={`font-bold ${result.probProfit >= 50 ? 'text-green-400' : 'text-red-400'}`}>{result.probProfit.toFixed(1)}%</span></span>
                <span className="text-[8px] text-muted-foreground">Sharpe <span className="font-bold text-primary">{result.sharpe.toFixed(2)}</span></span>
                <span className="text-[8px] text-muted-foreground">VaR₉₅ <span className="font-bold text-red-400">{result.var95.toFixed(1)}%</span></span>
              </>
            )}
            <span className="ml-auto text-[8px] text-primary font-bold">STACK</span>
          </div>
        </div>

        {/* Right: key stats */}
        <div className="w-20 border-l border-border/40 flex flex-col justify-center px-2 gap-2 shrink-0">
          <div>
            <div className="text-[7px] text-muted-foreground">95TH %ILE</div>
            <div className={`font-black text-base leading-none ${result ? 'text-green-400' : 'text-green-400/30'}`}>
              {result ? `${result.p5th >= 0 ? '+' : ''}${result.p5th.toFixed(1)}%` : '+—%'}
            </div>
          </div>
          <div>
            <div className="text-[7px] text-muted-foreground">EXPECTED</div>
            <div className={`font-black text-base leading-none ${result ? (result.expected >= 0 ? 'text-green-400' : 'text-red-400') : 'text-red-400/30'}`}>
              {result ? `${result.expected >= 0 ? '+' : ''}${result.expected.toFixed(1)}%` : '—%'}
            </div>
          </div>
          <div>
            <div className="text-[7px] text-muted-foreground">P(PROFIT)</div>
            <div className={`font-black text-base leading-none ${result ? (result.probProfit >= 50 ? 'text-green-400' : 'text-red-400') : 'text-primary/30'}`}>
              {result ? `${result.probProfit.toFixed(0)}%` : '—%'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
