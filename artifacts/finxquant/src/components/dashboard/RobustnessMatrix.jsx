import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAgent } from '@/lib/AgentContext';
import { getBars, getCryptoBars, isCryptoSymbol, hasKeys } from '@/lib/alpacaApi';

const TF_MAP = [
  { label: '5M',  alpaca: '5Min',  limit: 2 },
  { label: '1H',  alpaca: '1Hour', limit: 2 },
  { label: '4H',  alpaca: '4Hour', limit: 2 },
  { label: '1D',  alpaca: '1Day',  limit: 2 },
];
const TF_LABELS = [...TF_MAP.map(t => t.label), 'AVG'];

function cellBg(v) {
  if (v === null) return 'hsl(220,15%,12%)';
  if (v >= 8)   return '#16a34a';
  if (v >= 4)   return '#22c55e80';
  if (v >= 1)   return '#22c55e40';
  if (v >= -1)  return '#eab30860';
  if (v >= -4)  return '#ef444450';
  if (v >= -8)  return '#ef444480';
  return '#dc2626';
}
function cellText(v) {
  if (v === null) return '#555';
  if (v >= 4)  return '#fff';
  if (v >= 1)  return '#86efac';
  if (v >= -1) return '#fde68a';
  return '#fca5a5';
}

function pctChange(bars) {
  if (!bars || bars.length < 2) return null;
  const prev = bars[bars.length - 2].c;
  const last = bars[bars.length - 1].c;
  if (!prev) return null;
  return parseFloat(((last - prev) / prev * 100).toFixed(2));
}

export default function RobustnessMatrix() {
  const { watchlist, strategy } = useAgent();
  const [matrix,    setMatrix]  = useState({});
  const [loading,   setLoading] = useState(false);
  const [horizon,   setHorizon] = useState(70);
  const [lastFetch, setLastFetch] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const fetchMatrix = useCallback(async () => {
    if (!hasKeys() || watchlist.length === 0) {
      // No keys: clear matrix data to avoid showing stale random data
      setMatrix({});
      setLastFetch(Date.now());
      return;
    }

    setLoading(true);
    const result = {};
    const assets = watchlist.slice(0, 8); // limit to 8

    const allPromises = [];
    for (const asset of assets) {
      result[asset] = {};
      const crypto = isCryptoSymbol(asset);
      for (const { label, alpaca, limit } of TF_MAP) {
        const p = (crypto ? getCryptoBars(asset, alpaca, limit) : getBars(asset, alpaca, limit))
          .then(bars => {
            if (!mountedRef.current) return;
            result[asset][label] = pctChange(bars);
          })
          .catch(() => {
            if (mountedRef.current) result[asset][label] = null;
          });
        allPromises.push(p);
      }
    }

    await Promise.all(allPromises);
    if (!mountedRef.current) return;

    // Compute AVG per asset
    for (const asset of assets) {
      const vals = TF_MAP.map(t => result[asset][t.label]).filter(v => v !== null);
      result[asset]['AVG'] = vals.length > 0
        ? parseFloat((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
        : null;
    }

    setMatrix(result);
    setLastFetch(Date.now());
    setLoading(false);
    // Advance horizon based on how many cells have real data
    const filledCells = Object.values(result).flatMap(r => Object.values(r)).filter(v => v !== null).length;
    setHorizon(Math.min(100, 40 + filledCells * 2));
  }, [watchlist]);

  useEffect(() => {
    fetchMatrix();
    const t = setInterval(fetchMatrix, 30000);
    return () => clearInterval(t);
  }, [fetchMatrix]);

  const circumference = 2 * Math.PI * 22;
  const dash = (horizon / 100) * circumference;

  const assets = watchlist.slice(0, 8);
  const noKeys = !hasKeys();

  // Compute sidebar stats from real matrix data
  const allVals  = Object.values(matrix).flatMap(r => TF_MAP.map(t => r[t.label])).filter(v => v !== null);
  const bullCount = allVals.filter(v => v > 0).length;
  const bearCount = allVals.filter(v => v < 0).length;
  const perpScore = allVals.length > 0 ? Math.round((bullCount / allVals.length) * 100) : null;
  const riskScore = allVals.length > 0 ? Math.round(Math.max(0, 100 - Math.abs(allVals.reduce((a, b) => a + b, 0) / allVals.length) * 10)) : null;

  return (
    <div className="font-mono text-[9px] h-full flex flex-col bg-[hsl(220,15%,5%)]">
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-0.5 border-b border-border/40 bg-[hsl(220,15%,7%)] shrink-0">
        <span className="text-[8px] text-muted-foreground uppercase tracking-wider">
          ◉ ROBUSTNESS MATRIX · {assets.length} ASSETS · {TF_MAP.length} TF
          {loading && <span className="ml-2 text-primary animate-pulse">REFRESHING</span>}
          {noKeys && <span className="ml-2 text-yellow-500">· ADD API KEYS TO SEE LIVE DATA</span>}
        </span>
        <span className="text-[8px]">
          HORIZON <span className="text-primary font-bold">{horizon}/100</span>
          {lastFetch && <span className="text-muted-foreground ml-2">{new Date(lastFetch).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
        </span>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-[8px]">
            <thead>
              <tr className="border-b border-border/30">
                <th className="text-left px-2 py-0.5 text-muted-foreground font-normal w-20">ASSET</th>
                {TF_LABELS.map(tf => (
                  <th key={tf} className={`text-center px-0.5 py-0.5 font-normal ${tf === 'AVG' ? 'text-primary' : 'text-muted-foreground'}`}>{tf}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {assets.map(asset => {
                const row = matrix[asset] || {};
                const shortAsset = asset.replace('/USD', '').replace('USD', '');
                return (
                  <tr key={asset} className="border-t border-border/20">
                    <td className="px-2 py-0.5 text-[8px] text-foreground font-medium">{shortAsset}</td>
                    {TF_LABELS.map((tf, i) => {
                      const v = row[tf] ?? null;
                      return (
                        <td key={tf} className="px-0.5 py-0.5 text-center">
                          <span
                            className={`inline-block w-full text-center px-0.5 rounded-sm text-[8px] ${tf === 'AVG' ? 'font-black' : 'font-bold'}`}
                            style={{ background: cellBg(v), color: cellText(v) }}
                          >
                            {v === null
                              ? (noKeys ? '—' : loading ? '…' : '—')
                              : `${v > 0 ? '+' : ''}${v}%`
                            }
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {noKeys && (
            <div className="px-2 py-1.5 text-[7px] text-yellow-500/70 border-t border-border/20">
              Enter Alpaca API keys via ⚙️ Settings to load real market data
            </div>
          )}
        </div>

        {/* Right sidebar: ring + stats */}
        <div className="w-16 border-l border-border/40 flex flex-col items-center justify-around py-2 px-1 shrink-0">
          <svg width={52} height={52} viewBox="0 0 52 52">
            <circle cx={26} cy={26} r={22} fill="none" stroke="hsl(220,15%,15%)" strokeWidth={5} />
            <circle
              cx={26} cy={26} r={22} fill="none"
              stroke="hsl(35,100%,50%)" strokeWidth={5}
              strokeDasharray={`${dash} ${circumference}`}
              strokeLinecap="round"
              transform="rotate(-90 26 26)"
            />
            <text x={26} y={30} textAnchor="middle" fontSize={10} fontWeight="bold" fill="hsl(35,100%,50%)" fontFamily="JetBrains Mono, monospace">
              {horizon}
            </text>
          </svg>
          {[
            { label: 'BULL',  val: perpScore !== null ? perpScore : '—', color: '#22c55e' },
            { label: 'BEAR',  val: riskScore !== null ? riskScore : '—', color: '#eab308' },
            { label: 'CELLS', val: allVals.length || '—', color: 'hsl(35,100%,50%)' },
          ].map(s => (
            <div key={s.label} className="text-center">
              <div className="text-[7px] text-muted-foreground">{s.label}</div>
              <div className="font-black text-sm" style={{ color: s.color }}>{s.val}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
