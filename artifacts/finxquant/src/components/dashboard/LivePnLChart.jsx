import React, { useMemo } from 'react';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, ResponsiveContainer,
  Cell, ReferenceLine, Tooltip,
} from 'recharts';
import { useAgent } from '@/lib/AgentContext';

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="bg-[hsl(220,15%,10%)] border border-border/60 rounded px-2 py-1 text-[8px] font-mono">
      <div className="text-foreground font-bold">{d.sym ?? `#${d.idx}`}</div>
      <div className={d.pnl >= 0 ? 'text-green-400' : 'text-red-400'}>
        P&L: {d.pnl >= 0 ? '+' : ''}${Math.abs(d.pnl).toFixed(2)}
      </div>
      <div className="text-muted-foreground">Cum: ${d.cum.toFixed(2)}</div>
    </div>
  );
};

function staticBars() {
  const items = [];
  let cum = 0;
  for (let i = 0; i < 20; i++) {
    const pnl = (Math.random() > 0.45 ? 1 : -1) * (Math.random() * 80 + 10);
    cum += pnl;
    items.push({ idx: i, pnl, cum, sym: '—' });
  }
  return items;
}

export default function LivePnLChart() {
  const { tradeHistory, isRunning } = useAgent();

  const data = useMemo(() => {
    if (!tradeHistory || tradeHistory.length === 0) return null;
    let cum = 0;
    return tradeHistory.map((t, i) => {
      cum += t.pnl ?? 0;
      return {
        idx: i,
        pnl: t.pnl ?? 0,
        cum,
        sym: t.symbol?.replace('/USD', '') ?? '—',
        isWin: t.isWin,
      };
    });
  }, [tradeHistory]);

  const placeholder = useMemo(() => staticBars(), []);
  const chartData = data ?? placeholder;

  const cumExtent = chartData.length > 0
    ? [Math.min(...chartData.map(d => d.cum)), Math.max(...chartData.map(d => d.cum))]
    : [-100, 200];

  return (
    <div className="font-mono bg-[hsl(220,15%,5%)] border-t border-border/60 shrink-0" style={{ height: 140 }}>
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-0.5 border-b border-border/40 bg-[hsl(220,15%,7%)] shrink-0">
        <span className="text-[8px] text-muted-foreground uppercase tracking-wider">
          ⬛ LIVE P&amp;L · PER TRADE
          {data
            ? <span className="ml-2 text-green-400 font-bold"> REAL DATA · {data.length} TRADES</span>
            : <span className="ml-2 text-yellow-500/60"> BASELINE — run agent to fill</span>
          }
        </span>
        <div className="flex items-center gap-3 text-[7px]">
          <span className="flex items-center gap-1">
            <span className="inline-block w-2 h-2 bg-green-500 rounded-sm" />
            <span className="text-muted-foreground">WIN</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2 h-2 bg-red-500 rounded-sm" />
            <span className="text-muted-foreground">LOSS</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-4 h-px bg-yellow-400" />
            <span className="text-muted-foreground">CUMULATIVE</span>
          </span>
          {isRunning && (
            <span className="px-1 py-px bg-green-500/20 border border-green-500/40 text-green-300 text-[7px] font-black animate-pulse">LIVE</span>
          )}
        </div>
      </div>

      {/* Chart */}
      <div style={{ height: 108 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
            <XAxis dataKey="idx" tick={false} axisLine={false} tickLine={false} />
            <YAxis yAxisId="bar" hide domain={['auto', 'auto']} />
            <YAxis yAxisId="cum" hide domain={[cumExtent[0] * 1.15, cumExtent[1] * 1.15]} />
            <ReferenceLine yAxisId="bar" y={0} stroke="hsl(220,10%,30%)" strokeWidth={0.5} />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
            <Bar
              yAxisId="bar"
              dataKey="pnl"
              maxBarSize={18}
              radius={[2, 2, 0, 0]}
              isAnimationActive={!!data}
              animationDuration={400}
            >
              {chartData.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.pnl >= 0 ? '#22c55e' : '#ef4444'}
                  opacity={data ? 1 : 0.25}
                />
              ))}
            </Bar>
            <Line
              yAxisId="cum"
              type="monotone"
              dataKey="cum"
              stroke="#facc15"
              strokeWidth={1.5}
              dot={false}
              isAnimationActive={!!data}
              animationDuration={400}
              opacity={data ? 1 : 0.3}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
