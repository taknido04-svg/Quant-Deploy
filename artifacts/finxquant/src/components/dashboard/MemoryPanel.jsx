import React, { useEffect, useState, useCallback } from 'react';
import { useAgent } from '@/lib/AgentContext';
import { getMemoryStats, getBank, clearMemory } from '@/lib/TradingMemory';

function fmt$(n) {
  if (n == null || isNaN(n)) return '—';
  return `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(2)}`;
}

function SimBar({ sim }) {
  const pct = Math.round(sim * 100);
  return (
    <div className="flex items-center gap-1">
      <div className="flex-1 bg-border/20 rounded-sm h-1">
        <div
          className={`h-1 rounded-sm ${pct >= 85 ? 'bg-green-400' : pct >= 70 ? 'bg-yellow-400' : 'bg-blue-400'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={`text-[7px] font-bold tabular-nums ${pct >= 85 ? 'text-green-400' : pct >= 70 ? 'text-yellow-400' : 'text-muted-foreground'}`}>
        {pct}%
      </span>
    </div>
  );
}

function RecallCard({ item, rank }) {
  const { rec, sim } = item;
  const pct = Math.round(sim * 100);
  if (pct < 40) return null;
  const fmtHold = (ms) => {
    if (!ms) return '—';
    const s = Math.floor(ms / 1000);
    return s >= 3600 ? `${Math.floor(s/3600)}h${Math.floor((s%3600)/60)}m` :
           s >= 60   ? `${Math.floor(s/60)}m${s%60}s` : `${s}s`;
  };
  return (
    <div className={`flex items-stretch gap-2 px-2 py-1 border-b border-border/20 last:border-b-0 ${rec.isWin ? 'bg-green-500/5' : 'bg-red-500/5'}`}>
      <div className="flex flex-col justify-center items-center w-5 shrink-0">
        <span className="text-[7px] text-muted-foreground">#{rank}</span>
        <span className={`text-[8px] font-black ${rec.isWin ? 'text-green-400' : 'text-red-400'}`}>
          {rec.isWin ? 'WIN' : 'LOSS'}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[8px] font-bold text-foreground">{rec.symbol?.replace('/USD','') ?? '—'}</span>
          <span className="text-[7px] text-muted-foreground">{rec.side?.toUpperCase()}</span>
          <span className="text-[7px] text-muted-foreground">{rec.regime?.replace('_', ' ') ?? '—'}</span>
        </div>
        <SimBar sim={sim} />
        <div className="flex gap-2 mt-0.5">
          <span className={`text-[7px] font-bold ${rec.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>{fmt$(rec.pnl)}</span>
          <span className="text-[7px] text-muted-foreground">hold {fmtHold(rec.holdMs)}</span>
          <span className="text-[7px] text-muted-foreground">
            {rec.ts ? new Date(rec.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
          </span>
        </div>
      </div>
      <div className="flex flex-col justify-center items-end shrink-0">
        <span className={`text-[9px] font-black ${rec.pnlPct >= 0 ? 'text-green-400' : 'text-red-400'}`}>
          {rec.pnlPct != null ? `${(rec.pnlPct * 100).toFixed(2)}%` : '—'}
        </span>
        <span className="text-[7px] text-muted-foreground">H={rec.hurst?.toFixed(2) ?? '—'}</span>
      </div>
    </div>
  );
}

export default function MemoryPanel() {
  const { memoryRecall, isRunning } = useAgent();
  const [stats,    setStats]   = useState(null);
  const [showBank, setShowBank] = useState(false);
  const [bank,     setBank]    = useState([]);
  const [clearing, setClearing] = useState(false);

  const refresh = useCallback(() => {
    setStats(getMemoryStats());
    if (showBank) setBank(getBank().slice(-20).reverse());
  }, [showBank]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [refresh]);

  const handleClear = () => {
    setClearing(true);
    clearMemory();
    setTimeout(() => { refresh(); setClearing(false); }, 300);
  };

  const recall = memoryRecall ?? [];
  const hasRecall = recall.length > 0 && recall[0]?.sim >= 0.4;

  const topSymbols = stats
    ? Object.entries(stats.bySymbol)
        .sort((a, b) => b[1].total - a[1].total)
        .slice(0, 5)
    : [];

  return (
    <div className="font-mono bg-[hsl(220,15%,5%)] border-t border-border/60 shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-0.5 border-b border-border/40 bg-[hsl(220,15%,7%)]">
        <span className="text-[8px] text-muted-foreground uppercase tracking-wider">
          ◈ MEMORY PALACE · SELF-LEARN
          {stats && stats.total > 0
            ? <span className="ml-2 text-primary font-bold">{stats.total} RECORDS</span>
            : <span className="ml-2 text-yellow-500/60">EMPTY — run agent to build memory</span>
          }
        </span>
        <div className="flex items-center gap-2">
          {isRunning && hasRecall && (
            <span className="px-1 py-px bg-blue-500/20 border border-blue-500/40 text-blue-300 text-[7px] font-black animate-pulse">
              RECALLED
            </span>
          )}
          <button
            className="text-[7px] text-muted-foreground hover:text-foreground px-1 border border-border/30 rounded"
            onClick={() => { setShowBank(b => !b); if (!showBank) setBank(getBank().slice(-20).reverse()); }}
          >
            {showBank ? 'STATS' : 'BANK'}
          </button>
          <button
            className="text-[7px] text-red-400/60 hover:text-red-400 px-1 border border-red-500/20 rounded"
            onClick={handleClear}
            disabled={clearing}
          >
            {clearing ? 'CLEARING…' : 'CLEAR'}
          </button>
        </div>
      </div>

      <div className="flex">
        {/* LEFT: Stats */}
        <div className="flex flex-col border-r border-border/40 px-3 py-1.5 gap-1.5 shrink-0" style={{ minWidth: 160 }}>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
            <div>
              <div className="text-[7px] text-muted-foreground">STORED</div>
              <div className="text-sm font-black text-foreground">{stats?.total ?? 0}</div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">WIN RATE</div>
              <div className={`text-sm font-black ${stats && stats.winRate >= 0.5 ? 'text-green-400' : 'text-yellow-400'}`}>
                {stats ? `${(stats.winRate * 100).toFixed(1)}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">AVG P&L</div>
              <div className={`text-sm font-black ${stats && stats.avgPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {stats ? fmt$(stats.avgPnl) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">BEST WIN</div>
              <div className="text-sm font-black text-green-400">
                {stats?.biggestWin ? fmt$(stats.biggestWin.pnl) : '—'}
              </div>
            </div>
          </div>

          {/* Symbol breakdown */}
          {topSymbols.length > 0 && (
            <div className="border-t border-border/30 pt-1 mt-0.5">
              <div className="text-[6px] text-muted-foreground uppercase tracking-wider mb-0.5">BY SYMBOL</div>
              {topSymbols.map(([sym, s]) => (
                <div key={sym} className="flex items-center gap-1.5 py-px">
                  <span className="text-[7px] text-primary font-bold w-8 shrink-0">{sym.replace('/USD','')}</span>
                  <div className="flex-1 bg-border/20 rounded-sm h-1">
                    <div
                      className={`h-1 rounded-sm ${s.wins/s.total >= 0.5 ? 'bg-green-500' : 'bg-yellow-500'}`}
                      style={{ width: `${(s.wins/s.total)*100}%` }}
                    />
                  </div>
                  <span className="text-[6px] text-muted-foreground">{s.total}</span>
                  <span className={`text-[7px] font-bold ${s.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {fmt$(s.pnl)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Recall or Bank */}
        <div className="flex-1 min-w-0 overflow-hidden">
          {!showBank ? (
            <>
              <div className="px-2 py-0.5 border-b border-border/20">
                <span className="text-[7px] text-muted-foreground uppercase tracking-wider">
                  {hasRecall ? `TOP ${recall.length} SIMILAR PAST SETUPS` : 'AWAITING NEXT RECALL…'}
                </span>
              </div>
              {hasRecall ? (
                <div className="overflow-y-auto" style={{ maxHeight: 140 }}>
                  {recall.slice(0, 5).map((item, i) => (
                    <RecallCard key={item.rec?.id ?? i} item={item} rank={i + 1} />
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-center py-4 text-[8px] text-muted-foreground/40 italic">
                  {stats?.total > 0
                    ? 'Recall fires when agent enters SIZE phase'
                    : 'Memory builds as agent closes trades — first recall after trade #1'
                  }
                </div>
              )}
            </>
          ) : (
            <>
              <div className="px-2 py-0.5 border-b border-border/20">
                <span className="text-[7px] text-muted-foreground uppercase tracking-wider">
                  LAST 20 RECORDS (newest first)
                </span>
              </div>
              <div className="overflow-y-auto" style={{ maxHeight: 140 }}>
                {bank.length === 0 ? (
                  <div className="flex items-center justify-center py-4 text-[8px] text-muted-foreground/40 italic">No trades stored yet</div>
                ) : bank.map((rec, i) => (
                  <div key={rec.id ?? i} className="flex items-center gap-2 px-2 py-0.5 border-b border-border/15 text-[7px]">
                    <span className={`font-bold w-6 shrink-0 ${rec.isWin ? 'text-green-400' : 'text-red-400'}`}>{rec.isWin ? 'WIN' : 'LOS'}</span>
                    <span className="text-primary font-bold w-8 shrink-0">{rec.symbol?.replace('/USD','') ?? '—'}</span>
                    <span className="text-muted-foreground w-12 shrink-0">{rec.side?.toUpperCase()}</span>
                    <span className={`font-bold tabular-nums flex-1 ${rec.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>{fmt$(rec.pnl)}</span>
                    <span className="text-muted-foreground shrink-0">{rec.regime?.replace('_',' ') ?? '—'}</span>
                    <span className="text-muted-foreground/50 shrink-0">
                      {rec.ts ? new Date(rec.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Footer: self-learn status */}
      <div className="flex items-center gap-3 px-2 py-0.5 border-t border-border/30 bg-[hsl(220,15%,6%)]">
        <span className="text-[7px] text-muted-foreground">
          VEC DIM <span className="text-primary font-bold">14</span>
        </span>
        <span className="text-[7px] text-muted-foreground">
          SIM ALGO <span className="text-primary font-bold">COSINE</span>
        </span>
        <span className="text-[7px] text-muted-foreground">
          RECALL TOP-K <span className="text-primary font-bold">5</span>
        </span>
        {stats && stats.total >= 50 && (
          <span className="px-1 py-px bg-green-500/20 border border-green-500/40 text-green-300 text-[7px] font-black">
            SELF-LEARN ACTIVE
          </span>
        )}
        {stats && stats.total > 0 && stats.total < 50 && (
          <span className="text-[7px] text-yellow-500/70">{50 - stats.total} more trades to activate self-learn</span>
        )}
        <span className="ml-auto text-[7px] text-primary font-bold">MEMPALACE</span>
      </div>
    </div>
  );
}
