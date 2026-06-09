import React, { useMemo } from 'react';
import { useAgent } from '@/lib/AgentContext';

function fmt$(n, d = 2) {
  if (n == null) return '—';
  return `${n >= 0 ? '' : '-'}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

function fmtHold(ms) {
  if (!ms || ms <= 0) return '—';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}H ${m}M`;
  if (m > 0) return `${m}M ${s}S`;
  return `${s}S`;
}

function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export default function BiggestWinPanel() {
  const { tradeHistory, tradeReturns, tradeCount } = useAgent();

  const stats = useMemo(() => {
    if (!tradeHistory || tradeHistory.length === 0) return null;

    const wins   = tradeHistory.filter(t => t.isWin);
    const losses = tradeHistory.filter(t => !t.isWin);
    const winRate = tradeHistory.length > 0 ? wins.length / tradeHistory.length : 0;

    const best = wins.length > 0
      ? wins.reduce((a, b) => (b.pnlPct > a.pnlPct ? b : a))
      : tradeHistory.reduce((a, b) => (b.pnlPct > a.pnlPct ? b : a));

    const multiplier = 1 + Math.abs(best.pnlPct ?? 0);

    const now7d = Date.now() - 7 * 24 * 3600 * 1000;
    const wins7d = wins.filter(t => t.ts >= now7d).length;

    const dayPnl = {};
    tradeHistory.forEach(t => {
      const k = dayKey(t.ts);
      dayPnl[k] = (dayPnl[k] || 0) + (t.pnl ?? 0);
    });
    const bestDay = Object.values(dayPnl).length > 0
      ? Math.max(...Object.values(dayPnl))
      : null;

    const allPcts = tradeHistory.map(t => t.pnlPct ?? 0);
    const meanR   = allPcts.reduce((s, v) => s + v, 0) / allPcts.length;
    const stdR    = Math.sqrt(allPcts.reduce((s, v) => s + (v - meanR) ** 2, 0) / allPcts.length) || 0.001;
    const sharpe  = (meanR / stdR) * Math.sqrt(252);

    const apyPct = best.holdMs > 0
      ? ((multiplier ** (365 * 24 * 3600 * 1000 / best.holdMs)) - 1) * 100
      : null;

    const sessionPnl = tradeHistory.reduce((s, t) => s + (t.pnl ?? 0), 0);
    const avgWin  = wins.length   > 0 ? wins.reduce((s, t) => s + t.pnlPct, 0) / wins.length   : 0;
    const avgLoss = losses.length > 0 ? Math.abs(losses.reduce((s, t) => s + t.pnlPct, 0) / losses.length) : 1;
    const rr      = avgLoss > 0 ? avgWin / avgLoss : 0;

    return { best, wins7d, bestDay, winRate, sharpe, apyPct, multiplier, sessionPnl, rr };
  }, [tradeHistory]);

  const totalTrades = tradeHistory.length || tradeCount || 0;

  return (
    <div className="font-mono bg-[hsl(220,15%,5%)] border-t border-border/60 shrink-0" style={{ minHeight: 110 }}>
      <div className="flex h-full">

        {/* LEFT: Biggest Win Badge */}
        <div className="flex flex-col justify-center items-center border-r border-border/40 px-3 py-2 shrink-0" style={{ minWidth: 120 }}>
          <div className="text-[7px] text-muted-foreground uppercase tracking-wider mb-1">BIGGEST WIN</div>
          {stats ? (
            <>
              <div className="text-3xl font-black text-green-400 leading-none tracking-tight">
                ×{stats.multiplier >= 100
                  ? Math.round(stats.multiplier)
                  : stats.multiplier.toFixed(3).replace(/\.?0+$/, '')}
              </div>
              <div className="text-[7px] text-green-300 font-bold mt-0.5">
                {stats.best.symbol?.replace('/USD', '') ?? '—'}:{stats.best.tf ?? '5M'}
              </div>
              <div className="text-[8px] text-green-400 font-bold">
                {fmt$(stats.best.pnl, 2)}
              </div>
              <div className="text-[7px] text-muted-foreground mt-0.5">
                {stats.best.ts ? new Date(stats.best.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
              </div>
            </>
          ) : (
            <>
              <div className="text-3xl font-black text-green-400/20 leading-none">×—</div>
              <div className="text-[7px] text-muted-foreground mt-1">No trades yet</div>
            </>
          )}
        </div>

        {/* CENTER LEFT: Trade stats */}
        <div className="flex flex-col justify-center border-r border-border/40 px-3 py-2 gap-1.5 shrink-0" style={{ minWidth: 120 }}>
          <div>
            <div className="text-[7px] text-muted-foreground">ENTRY</div>
            <div className="text-[11px] font-black text-foreground">{stats ? fmt$(stats.best.entryPx, 2) : '—'}</div>
          </div>
          <div>
            <div className="text-[7px] text-muted-foreground">HOLD TIME</div>
            <div className="text-[11px] font-black text-primary">{stats ? fmtHold(stats.best.holdMs) : '—'}</div>
          </div>
          <div>
            <div className="text-[7px] text-muted-foreground">ALPHA SRC</div>
            <div className="text-[9px] font-bold text-yellow-400">
              {stats ? `${stats.best.symbol?.replace('/USD','') ?? '—'}:${stats.best.tf ?? '5M'}` : '—'}
            </div>
          </div>
        </div>

        {/* CENTER: Sharpe + APY */}
        <div className="flex flex-col justify-center border-r border-border/40 px-3 py-2 gap-1.5 shrink-0" style={{ minWidth: 100 }}>
          <div>
            <div className="text-[7px] text-muted-foreground">SHARPE (SESSION)</div>
            <div className={`text-base font-black leading-none ${stats && stats.sharpe >= 1.5 ? 'text-green-400' : stats && stats.sharpe >= 0 ? 'text-yellow-400' : 'text-red-400'}`}>
              {stats ? stats.sharpe.toFixed(2) : '—'}
            </div>
          </div>
          <div>
            <div className="text-[7px] text-muted-foreground">APY EQUIV</div>
            <div className="text-base font-black leading-none text-green-400">
              {stats && stats.apyPct != null && isFinite(stats.apyPct)
                ? stats.apyPct > 9999
                  ? '>9999%'
                  : `${stats.apyPct.toFixed(0)}%`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-[7px] text-muted-foreground">R/R RATIO</div>
            <div className="text-[11px] font-black text-foreground">{stats ? stats.rr.toFixed(2) : '—'}</div>
          </div>
        </div>

        {/* RIGHT: Win stats */}
        <div className="flex flex-col justify-center px-3 py-2 gap-1.5 flex-1 min-w-0">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            <div>
              <div className="text-[7px] text-muted-foreground">WIN RATE</div>
              <div className={`text-base font-black leading-none ${stats && stats.winRate >= 0.5 ? 'text-green-400' : 'text-yellow-400'}`}>
                {stats ? `${(stats.winRate * 100).toFixed(1)}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">WINS 7D</div>
              <div className="text-base font-black leading-none text-green-400">
                {stats ? stats.wins7d : '—'}
              </div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">BEST DAY</div>
              <div className="text-[11px] font-black text-green-400">
                {stats && stats.bestDay != null ? fmt$(stats.bestDay, 0) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">SESSION P&amp;L</div>
              <div className={`text-[11px] font-black ${stats && stats.sessionPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {stats ? fmt$(stats.sessionPnl, 2) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">TOTAL TRADES</div>
              <div className="text-[11px] font-black text-foreground">{totalTrades}</div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">STATUS</div>
              <div className="text-[8px] font-black text-primary">
                {stats ? 'TRACKING' : 'WAITING'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
