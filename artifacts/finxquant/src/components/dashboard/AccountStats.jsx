import React, { useMemo } from 'react';
import { useAgent } from '@/lib/AgentContext';

function Metric({ label, value, color = 'text-foreground', sub }) {
  return (
    <div className="flex flex-col justify-center px-3 border-r border-border/40 last:border-r-0 shrink-0">
      <div className="text-[7px] text-muted-foreground uppercase tracking-wider leading-none">{label}</div>
      <div className={`text-[13px] font-black leading-tight tabular-nums ${color}`}>{value}</div>
      {sub && <div className="text-[7px] text-muted-foreground leading-none">{sub}</div>}
    </div>
  );
}

function LiqRisk({ score }) {
  const color = score >= 7 ? 'bg-red-500' : score >= 4 ? 'bg-yellow-500' : 'bg-green-500';
  const label = score >= 7 ? 'HIGH' : score >= 4 ? 'MED' : 'SAFE';
  const textColor = score >= 7 ? 'text-red-400' : score >= 4 ? 'text-yellow-400' : 'text-green-400';
  return (
    <div className="flex flex-col justify-center px-3 border-r border-border/40 shrink-0">
      <div className="text-[7px] text-muted-foreground uppercase tracking-wider leading-none">LIQ RISK</div>
      <div className="flex items-center gap-1 mt-0.5">
        <div className="flex gap-px">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className={`w-1.5 h-2.5 rounded-sm ${i < score ? color : 'bg-border/40'}`}
            />
          ))}
        </div>
        <span className={`text-[8px] font-black ${textColor}`}>{label}</span>
      </div>
    </div>
  );
}

export default function AccountStats() {
  const { tradeHistory, sessionPnl, account, tradeCount, streak, tradeReturns, isRunning } = useAgent();

  const stats = useMemo(() => {
    const wins   = tradeHistory.filter(t => t.isWin);
    const losses = tradeHistory.filter(t => !t.isWin);
    const n      = tradeHistory.length;
    const winRate = n > 0 ? wins.length / n : null;

    const avgWin  = wins.length   > 0 ? wins.reduce((s, t) => s + Math.abs(t.pnlPct), 0) / wins.length   : 0;
    const avgLoss = losses.length > 0 ? losses.reduce((s, t) => s + Math.abs(t.pnlPct), 0) / losses.length : 1;
    const rr      = avgLoss > 0 ? avgWin / avgLoss : 0;

    const equity  = account?.equity ? parseFloat(account.equity) : null;
    const cash    = account?.cash   ? parseFloat(account.cash)   : null;
    const allTimeReturn = equity && cash ? ((equity - 100000) / 100000) * 100 : null;

    let consecLoss = 0;
    let maxConsec  = 0;
    for (let i = tradeHistory.length - 1; i >= 0; i--) {
      if (!tradeHistory[i].isWin) { consecLoss++; maxConsec = Math.max(maxConsec, consecLoss); }
      else break;
    }
    const drawdownScore = Math.min(10, Math.round(consecLoss * 2));
    const pnlScore      = sessionPnl < -200 ? 4 : sessionPnl < -100 ? 2 : 0;
    const liqRisk       = Math.min(10, drawdownScore + pnlScore);

    return { winRate, rr, allTimeReturn, liqRisk, n, consecLoss, equity };
  }, [tradeHistory, sessionPnl, account]);

  const pnlColor = sessionPnl > 0 ? 'text-green-400' : sessionPnl < 0 ? 'text-red-400' : 'text-foreground';
  const rrColor  = stats.rr >= 1.5 ? 'text-green-400' : stats.rr >= 1 ? 'text-yellow-400' : 'text-foreground';
  const atColor  = stats.allTimeReturn == null ? 'text-muted-foreground' : stats.allTimeReturn >= 0 ? 'text-green-400' : 'text-red-400';

  return (
    <div className="shrink-0 border-b border-border/60 bg-[hsl(220,15%,6%)]">
      <div className="flex items-stretch h-10 overflow-x-auto">
        <Metric
          label="SESSION P&L"
          value={sessionPnl === 0 ? '—' : `${sessionPnl >= 0 ? '+' : ''}$${Math.abs(sessionPnl).toFixed(2)}`}
          color={pnlColor}
        />
        <Metric
          label="WIN RATE"
          value={stats.winRate == null ? '—' : `${(stats.winRate * 100).toFixed(1)}%`}
          color={stats.winRate == null ? 'text-muted-foreground' : stats.winRate >= 0.5 ? 'text-green-400' : 'text-yellow-400'}
          sub={stats.n > 0 ? `${tradeHistory.filter(t=>t.isWin).length}/${stats.n}` : undefined}
        />
        <Metric
          label="TRADES"
          value={stats.n || tradeCount || 0}
          sub={isRunning ? 'LIVE' : undefined}
        />
        <Metric
          label="ALL-TIME RTN"
          value={stats.allTimeReturn == null ? '—' : `${stats.allTimeReturn >= 0 ? '+' : ''}${stats.allTimeReturn.toFixed(2)}%`}
          color={atColor}
          sub={stats.equity ? `$${Math.round(stats.equity).toLocaleString()}` : undefined}
        />
        <Metric
          label="AVG R/R"
          value={stats.rr > 0 ? stats.rr.toFixed(2) : '—'}
          color={rrColor}
        />
        <Metric
          label="STREAK"
          value={streak >= 0 ? `+${streak}` : `${streak}`}
          color={streak >= 3 ? 'text-green-400' : streak <= -2 ? 'text-red-400' : 'text-foreground'}
        />
        <LiqRisk score={stats.liqRisk} />
        <div className="flex-1 flex items-center px-3">
          <div className="flex gap-1 items-center">
            {tradeReturns.slice(-20).map((r, i) => (
              <div
                key={i}
                className={`w-1 rounded-sm ${r >= 0 ? 'bg-green-500' : 'bg-red-500'}`}
                style={{ height: `${Math.min(20, Math.max(4, Math.abs(r) * 800 + 4))}px` }}
              />
            ))}
            {tradeReturns.length === 0 && (
              <span className="text-[7px] text-muted-foreground/50 italic">Equity sparkline — run agent to populate</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
