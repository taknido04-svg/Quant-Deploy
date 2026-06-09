import React, { useState, useCallback, useRef } from 'react';
import { useAgent } from '@/lib/AgentContext';
import { MAX_SLOTS, MIN_SCORE_ADD, MIN_SCORE_KEEP, scoreTier } from '@/lib/PortfolioManager';

// ── Helpers ──────────────────────────────────────────────────────────────────

function ScoreBar({ score }) {
  const tier = scoreTier(score);
  const color = score >= MIN_SCORE_ADD ? 'bg-green-500'
              : score >= MIN_SCORE_KEEP ? 'bg-yellow-500'
              : 'bg-red-500';
  return (
    <div className="flex items-center gap-1">
      <div className="flex-1 bg-border/20 rounded-sm h-1.5">
        <div className={`h-1.5 rounded-sm ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className={`text-[8px] font-black tabular-nums ${tier.color}`}>{score}</span>
    </div>
  );
}

function SlotCard({ slot, onRemove }) {
  const tier = scoreTier(slot?.score ?? 0);
  const isEmpty = !slot;

  if (isEmpty) {
    return (
      <div className="flex flex-col items-center justify-center rounded border border-dashed border-border/30 p-2 gap-0.5" style={{ minHeight: 68 }}>
        <span className="text-[7px] text-muted-foreground/40 uppercase tracking-wider">SLOT AVAILABLE</span>
      </div>
    );
  }

  const pctUp = (slot.pctChange ?? 0) >= 0;
  return (
    <div className={`flex flex-col gap-0.5 rounded border p-2 ${tier.border} bg-[hsl(220,15%,7%)]`} style={{ minHeight: 68 }}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          <span className="text-[9px] font-black text-foreground">{slot.symbol?.replace('/USD','')}</span>
          <span className={`text-[8px] ${pctUp ? 'text-green-400' : 'text-red-400'}`}>{pctUp ? '▲' : '▼'}</span>
          {slot.manual && (
            <span className="text-[6px] px-0.5 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded">MAN</span>
          )}
        </div>
        <button
          className="text-[7px] text-muted-foreground/40 hover:text-red-400 leading-none px-0.5"
          onClick={() => onRemove(slot.symbol)}
          title={`Remove ${slot.symbol}`}
        >✕</button>
      </div>
      <ScoreBar score={slot.score ?? 0} />
      <div className="flex justify-between mt-0.5">
        <span className={`text-[7px] font-bold tabular-nums ${pctUp ? 'text-green-400' : 'text-red-400'}`}>
          {(slot.pctChange ?? 0) >= 0 ? '+' : ''}{(slot.pctChange ?? 0).toFixed(2)}%
        </span>
        <span className="text-[7px] text-muted-foreground">{slot.regime?.replace('_',' ').slice(0,10) ?? '—'}</span>
      </div>
      {slot.addedAt && (
        <span className="text-[6px] text-muted-foreground/40">
          {new Date(slot.addedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
        </span>
      )}
    </div>
  );
}

function ChangelogEntry({ entry }) {
  const isAdd = entry.type === 'ADDED';
  return (
    <div className={`flex items-center gap-2 px-2 py-0.5 border-b border-border/15 text-[7px] ${isAdd ? 'bg-green-500/5' : 'bg-red-500/5'}`}>
      <span className={`font-black w-14 shrink-0 ${isAdd ? 'text-green-400' : 'text-red-400'}`}>
        {isAdd ? '+ AUTO-ADD' : '− AUTO-REM'}
      </span>
      <span className="text-primary font-bold w-10 shrink-0">{entry.symbol?.replace('/USD','') ?? '—'}</span>
      <span className={`font-bold w-8 shrink-0 tabular-nums ${isAdd ? 'text-green-400' : 'text-red-400'}`}>{entry.score}</span>
      <span className="text-muted-foreground/60 flex-1 truncate">{entry.reason?.replace('_', ' ')}</span>
      <span className="text-muted-foreground/40 shrink-0">
        {new Date(entry.ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
      </span>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function PortfolioScannerPanel() {
  const {
    portfolioSlots = [],
    scanResults    = [],
    scannerStatus  = {},
    portfolioChangelog = [],
    manualAddSlot,
    manualRemoveSlot,
    triggerImmediateScan,
  } = useAgent();

  const [view,       setView]       = useState('slots');   // 'slots' | 'leaderboard' | 'log'
  const [addInput,   setAddInput]   = useState('');
  const [addPending, setAddPending] = useState(false);

  const slotsUsed = portfolioSlots.length;
  const slotsMax  = MAX_SLOTS;
  const canAdd    = slotsUsed < slotsMax;

  const handleManualAdd = useCallback(() => {
    const sym = addInput.trim().toUpperCase();
    if (!sym) return;
    manualAddSlot?.(sym);
    setAddInput('');
  }, [addInput, manualAddSlot]);

  const { isScanning, lastScanTime, totalScanned, nextScanIn } = scannerStatus;

  // Format next-scan countdown
  const nextFmt = nextScanIn > 0
    ? `${Math.floor(nextScanIn / 60)}m ${nextScanIn % 60}s`
    : '—';

  return (
    <div className="font-mono bg-[hsl(220,15%,5%)] border-t border-border/60 shrink-0">

      {/* ── Header / Scanner Status ────────────────────────────────────── */}
      <div className="flex items-center justify-between px-2 py-0.5 border-b border-border/40 bg-[hsl(220,15%,7%)]">
        <div className="flex items-center gap-2">
          <span className="text-[8px] text-muted-foreground uppercase tracking-wider">
            ◈ DYNAMIC PORTFOLIO ·
          </span>
          <span className="text-[8px] text-primary font-black">{slotsUsed}/{slotsMax} SLOTS</span>
          {isScanning ? (
            <span className="text-[7px] text-yellow-400 animate-pulse font-bold">⟳ SCANNING {totalScanned ?? '…'} SYMBOLS…</span>
          ) : lastScanTime ? (
            <span className="text-[7px] text-muted-foreground">
              LAST SCAN {new Date(lastScanTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
              {nextScanIn > 0 && <span className="ml-1 text-primary/60">· NEXT {nextFmt}</span>}
            </span>
          ) : (
            <span className="text-[7px] text-muted-foreground/50">NO SCAN YET — start agent to activate</span>
          )}
          {isScanning && (
            <div className="flex-1 max-w-32 bg-border/20 rounded-sm h-1">
              <div className="h-1 bg-yellow-400 rounded-sm animate-pulse w-1/2" />
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {['slots', 'leaderboard', 'log'].map(v => (
            <button
              key={v}
              className={`text-[7px] px-1 border rounded uppercase ${view === v ? 'bg-primary/20 border-primary/40 text-primary' : 'border-border/30 text-muted-foreground hover:text-foreground'}`}
              onClick={() => setView(v)}
            >
              {v === 'slots' ? 'SLOTS' : v === 'leaderboard' ? 'SCAN' : 'LOG'}
            </button>
          ))}
          <button
            className="text-[7px] px-1 border border-border/30 rounded text-muted-foreground hover:text-yellow-400 ml-1"
            onClick={() => triggerImmediateScan?.()}
            disabled={isScanning}
            title="Trigger immediate re-scan"
          >
            ⟳ NOW
          </button>
        </div>
      </div>

      {/* ── SLOTS VIEW ─────────────────────────────────────────────────── */}
      {view === 'slots' && (
        <div className="flex flex-col gap-1 p-2">
          {/* Manual add bar */}
          <div className="flex items-center gap-1.5 mb-1">
            <input
              className="flex-1 max-w-40 bg-transparent border border-border/40 rounded px-1.5 py-0.5 text-[8px] text-foreground placeholder-muted-foreground/40 focus:outline-none focus:border-primary/50"
              placeholder="Add symbol e.g. NVDA or BTC/USD"
              value={addInput}
              onChange={e => setAddInput(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && handleManualAdd()}
            />
            <button
              className="text-[7px] px-2 py-0.5 bg-primary/20 border border-primary/40 text-primary rounded hover:bg-primary/30 disabled:opacity-40"
              onClick={handleManualAdd}
              disabled={!addInput.trim() || !canAdd}
            >
              + ADD
            </button>
            {!canAdd && <span className="text-[7px] text-yellow-500/70">Portfolio full (10/10)</span>}
          </div>

          {/* 5-column slot grid */}
          <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
            {Array.from({ length: MAX_SLOTS }).map((_, i) => (
              <SlotCard
                key={i}
                slot={portfolioSlots[i] ?? null}
                onRemove={(sym) => manualRemoveSlot?.(sym)}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── LEADERBOARD VIEW ───────────────────────────────────────────── */}
      {view === 'leaderboard' && (
        <div className="overflow-y-auto" style={{ maxHeight: 220 }}>
          {scanResults.length === 0 ? (
            <div className="flex items-center justify-center py-6 text-[8px] text-muted-foreground/40 italic">
              No scan results yet — start agent and wait for first scan (≤15 min)
            </div>
          ) : (
            <table className="w-full text-[7px]">
              <thead className="sticky top-0 bg-[hsl(220,15%,7%)] border-b border-border/40">
                <tr>
                  {['#','SYMBOL','SCORE','RTN%','REGIME','STATUS'].map(h => (
                    <th key={h} className="text-left px-2 py-0.5 text-muted-foreground/60 font-normal">{h}</th>
                  ))}
                  <th className="text-right px-2 py-0.5 text-muted-foreground/60 font-normal">ACTION</th>
                </tr>
              </thead>
              <tbody>
                {scanResults.slice(0, 25).map((row, i) => {
                  const tier = scoreTier(row.score);
                  const inPort = portfolioSlots.some(s => s.symbol === row.symbol);
                  const pctUp = (row.scan?.pctChange ?? 0) >= 0;
                  return (
                    <tr key={row.symbol} className="border-b border-border/15 hover:bg-white/[0.02]">
                      <td className="px-2 py-0.5 text-muted-foreground/40">{i + 1}</td>
                      <td className="px-2 py-0.5 font-bold text-foreground">{row.symbol?.replace('/USD','')}</td>
                      <td className="px-2 py-0.5">
                        <div className="flex items-center gap-1">
                          <div className="w-10 bg-border/20 rounded-sm h-1">
                            <div
                              className={`h-1 rounded-sm ${row.score >= MIN_SCORE_ADD ? 'bg-green-500' : row.score >= MIN_SCORE_KEEP ? 'bg-yellow-500' : 'bg-red-500'}`}
                              style={{ width: `${row.score}%` }}
                            />
                          </div>
                          <span className={`font-black tabular-nums ${tier.color}`}>{row.score}</span>
                        </div>
                      </td>
                      <td className={`px-2 py-0.5 font-bold tabular-nums ${pctUp ? 'text-green-400' : 'text-red-400'}`}>
                        {pctUp ? '+' : ''}{(row.scan?.pctChange ?? 0).toFixed(2)}%
                      </td>
                      <td className="px-2 py-0.5 text-muted-foreground/60">{row.scan?.regime?.replace('_',' ').slice(0,12) ?? '—'}</td>
                      <td className="px-2 py-0.5">
                        <span className={`px-1 py-px rounded text-[6px] font-bold ${row.score >= MIN_SCORE_ADD ? 'bg-green-500/20 text-green-400' : row.score >= MIN_SCORE_KEEP ? 'bg-yellow-500/20 text-yellow-400' : 'bg-red-500/20 text-red-400'}`}>
                          {tier.label}
                        </span>
                      </td>
                      <td className="px-2 py-0.5 text-right">
                        {inPort ? (
                          <span className="text-[6px] px-1 py-px bg-primary/20 text-primary border border-primary/30 rounded">IN PORTFOLIO</span>
                        ) : canAdd && row.score >= MIN_SCORE_ADD ? (
                          <button
                            className="text-[6px] px-1 py-px bg-green-500/20 text-green-400 border border-green-500/30 rounded hover:bg-green-500/30"
                            onClick={() => manualAddSlot?.(row.symbol)}
                          >
                            + ADD
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ── CHANGELOG VIEW ─────────────────────────────────────────────── */}
      {view === 'log' && (
        <div className="overflow-y-auto" style={{ maxHeight: 220 }}>
          {portfolioChangelog.length === 0 ? (
            <div className="flex items-center justify-center py-6 text-[8px] text-muted-foreground/40 italic">
              No portfolio changes yet — auto-add/remove events will appear here
            </div>
          ) : (
            [...portfolioChangelog].reverse().map((entry, i) => (
              <ChangelogEntry key={`${entry.ts}-${i}`} entry={entry} />
            ))
          )}
        </div>
      )}

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-2 py-0.5 border-t border-border/30 bg-[hsl(220,15%,6%)]">
        <span className="text-[7px] text-muted-foreground">MAX SLOTS <span className="text-primary font-bold">{MAX_SLOTS}</span></span>
        <span className="text-[7px] text-muted-foreground">ADD THRESH <span className="text-green-400 font-bold">{MIN_SCORE_ADD}</span></span>
        <span className="text-[7px] text-muted-foreground">KEEP THRESH <span className="text-yellow-400 font-bold">{MIN_SCORE_KEEP}</span></span>
        <span className="text-[7px] text-muted-foreground">SCAN EVERY <span className="text-primary font-bold">15M</span></span>
        <span className="text-[7px] text-muted-foreground">UNIVERSE <span className="text-primary font-bold">25 SYMBOLS</span></span>
        <span className="ml-auto text-[7px] text-primary font-bold">DYNAMIC PORTFOLIO</span>
      </div>
    </div>
  );
}
