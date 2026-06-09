import React, { useEffect, useState, useRef } from 'react';

const SYMBOLS = [
  { sym: 'BTC/USD', label: 'BTC' },
  { sym: 'ETH/USD', label: 'ETH' },
  { sym: 'SOL/USD', label: 'SOL' },
  { sym: 'XRP/USD', label: 'XRP' },
  { sym: 'DOGE/USD', label: 'DOGE' },
  { sym: 'ADA/USD', label: 'ADA' },
  { sym: 'DOT/USD', label: 'DOT' },
  { sym: 'BNB/USD', label: 'BNB' },
];

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, '') || '';

async function fetchSnapshots() {
  try {
    const syms = SYMBOLS.map(s => s.sym).join(',');
    const res = await fetch(`${BASE}/api/data/v1beta3/crypto/us/snapshots?symbols=${encodeURIComponent(syms)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.snapshots ?? json;
  } catch { return null; }
}

export default function TickerBar() {
  const [prices, setPrices] = useState({});
  const [prev,   setPrev]   = useState({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    const poll = async () => {
      const data = await fetchSnapshots();
      if (!data || !mountedRef.current) return;
      setPrev(p => ({ ...p, ...prices }));
      const next = {};
      SYMBOLS.forEach(({ sym }) => {
        const snap = data[sym];
        if (snap) {
          next[sym] = {
            price:  snap.latestTrade?.p  ?? snap.latestQuote?.ap ?? snap.dailyBar?.c ?? 0,
            change: snap.dailyBar ? ((snap.latestTrade?.p ?? snap.dailyBar?.c) - snap.dailyBar?.o) / (snap.dailyBar?.o || 1) * 100 : 0,
          };
        }
      });
      if (mountedRef.current) setPrices(next);
    };

    poll();
    const id = setInterval(poll, 8000);
    return () => { mountedRef.current = false; clearInterval(id); };
  }, []);

  const items = SYMBOLS.map(({ sym, label }) => {
    const d = prices[sym];
    const p = prev[sym];
    const flash = d && p && d.price !== p.price;
    const up    = d && p ? d.price > p.price : null;
    return { sym, label, d, flash, up };
  });

  const doubled = [...items, ...items];

  return (
    <div className="shrink-0 h-7 border-t border-border/60 bg-[hsl(220,15%,4%)] overflow-hidden relative">
      <div className="flex items-center h-full animate-ticker whitespace-nowrap" style={{ width: 'max-content' }}>
        {doubled.map(({ sym, label, d, flash, up }, i) => (
          <span key={`${sym}-${i}`} className="inline-flex items-center gap-1.5 px-4 font-mono text-[9px]">
            <span className="text-muted-foreground font-bold tracking-wider">{label}</span>
            {d ? (
              <>
                <span className={`font-black tabular-nums transition-colors duration-300 ${flash ? (up ? 'text-green-300' : 'text-red-300') : 'text-foreground'}`}>
                  ${d.price >= 1000
                    ? d.price.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
                    : d.price >= 1
                    ? d.price.toFixed(3)
                    : d.price.toFixed(5)}
                </span>
                <span className={`text-[8px] font-bold ${d.change >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {d.change >= 0 ? '▲' : '▼'} {Math.abs(d.change).toFixed(2)}%
                </span>
              </>
            ) : (
              <span className="text-muted-foreground/40">—</span>
            )}
            <span className="text-border/40 mx-1">·</span>
          </span>
        ))}
      </div>
    </div>
  );
}
