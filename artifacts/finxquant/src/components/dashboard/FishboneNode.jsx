import React from 'react';

const SIGNAL_CATEGORIES = [
  { id: 'momentum',    label: 'Momentum',    color: '#1D9E75', indicators: ['RSI', 'MACD', 'ROC'],           side: 'top' },
  { id: 'trend',       label: 'Trend',       color: '#378ADD', indicators: ['MA Cross', 'ADX', 'Supertrend'], side: 'top' },
  { id: 'volume',      label: 'Volume',      color: '#7F77DD', indicators: ['OBV', 'Vol Surge', 'VWAP'],      side: 'top' },
  { id: 'volatility',  label: 'Volatility',  color: '#BA7517', indicators: ['ATR', 'BB Width', 'VIX'],        side: 'bottom' },
  { id: 'mean_revert', label: 'Mean Revert', color: '#D85A30', indicators: ['Z-Score', 'RSI Ext', 'BB Touch'],side: 'bottom' },
  { id: 'sentiment',   label: 'Sentiment',   color: '#D4537E', indicators: ['News', 'Fear/Greed', 'P/C'],     side: 'bottom' },
];

const TOP_BONES    = SIGNAL_CATEGORIES.filter(c => c.side === 'top');
const BOTTOM_BONES = SIGNAL_CATEGORIES.filter(c => c.side === 'bottom');

function scoreColor(score) {
  if (score >= 0.70) return '#1D9E75';
  if (score >= 0.45) return '#EF9F27';
  return '#E24B4A';
}

export default function FishboneNode({ signal, compact = false }) {
  const W = 800, H = compact ? 260 : 300;
  const SPINE_Y = H / 2;
  const HEAD_X  = W - 70;
  const TAIL_X  = 50;
  const SPINE_X0 = TAIL_X + 30;
  const SPINE_X1 = HEAD_X - 58;

  const decision  = signal?.exit_trigger ?? signal?.decision ?? 'HOLD';
  const pnlPct    = signal?.pnl_pct ?? null;
  const symbol    = signal?.symbol?.replace('/USD', '') ?? '—';
  const confidence = signal
    ? Math.round(
        (Object.values(signal.scores ?? {}).reduce((s, v) => s + (v?.score ?? 0.5), 0) /
          Math.max(1, Object.keys(signal.scores ?? {}).length)) * 100,
      )
    : null;

  const dotScore  = signal?.dotScore ?? null;
  const dotGrade  = signal?.dotGrade ?? null;
  const kellyPct  = signal?.kellyPct ?? null;
  const regime    = signal?.regime ?? null;

  const REGIME_COLOR = {
    LOW_VOL_TRENDING:  '#1D9E75',
    LOW_VOL_RANGING:   '#EF9F27',
    HIGH_VOL_TRENDING: '#EF9F27',
    HIGH_VOL_RANGING:  '#E24B4A',
  };
  const DOT_GRADE_COLOR = { A: '#1D9E75', B: '#22c55e', C: '#EF9F27', F: '#E24B4A' };

  const headColor =
    decision === 'BUY'         ? '#1D9E75'
    : decision === 'SELL'      ? '#E24B4A'
    : decision === 'TAKE_PROFIT' ? '#1D9E75'
    : decision === 'STOP_LOSS'   ? '#E24B4A'
    : '#555860';

  const headLabel =
    decision === 'TAKE_PROFIT' ? '✓ TP'
    : decision === 'STOP_LOSS' ? '⚠ SL'
    : decision;

  return (
    <div className="w-full h-full flex flex-col bg-[hsl(220,15%,6%)]">
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-0.5 border-b border-border/40 bg-[hsl(220,15%,7%)] shrink-0">
        <span className="text-[8px] text-muted-foreground uppercase tracking-wider">
          ◎ ISHIKAWA · SIGNAL ROOT CAUSE
          {signal ? ` · ${symbol}` : ''}
        </span>
        <div className="flex items-center gap-3 text-[8px]">
          {confidence != null && (
            <span>CONF <span className="text-primary font-bold">{confidence}%</span></span>
          )}
          {dotScore != null && (
            <span>
              DOT{' '}
              <span style={{ color: DOT_GRADE_COLOR[dotGrade] ?? '#aaa' }} className="font-bold">
                {dotScore.toFixed(2)} ({dotGrade})
              </span>
            </span>
          )}
          {kellyPct != null && (
            <span>KELLY <span className="text-yellow-400 font-bold">{(kellyPct * 100).toFixed(1)}%</span></span>
          )}
          {regime && (
            <span style={{ color: REGIME_COLOR[regime] ?? '#aaa' }} className="font-bold text-[7px]">
              {regime.replace(/_/g, ' ')}
            </span>
          )}
          {pnlPct != null && (
            <span className={pnlPct >= 0 ? 'text-green-400' : 'text-red-400'}>
              P&L {pnlPct >= 0 ? '+' : ''}{pnlPct}%
            </span>
          )}
        </div>
      </div>

      {/* SVG fishbone */}
      <div className="flex-1 min-h-0 flex items-center justify-center px-2 py-1">
        {!signal ? (
          <div className="text-[9px] text-muted-foreground text-center">
            <div className="text-2xl mb-2 opacity-20">🐟</div>
            Start the agent and generate a signal<br />to see the Ishikawa breakdown
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" style={{ maxHeight: '100%' }}>

            {/* ─── SPINE ─── */}
            <line x1={SPINE_X0} y1={SPINE_Y} x2={SPINE_X1} y2={SPINE_Y}
              stroke="#4a5060" strokeWidth={3} strokeLinecap="round" />

            {/* ─── FISH TAIL ─── */}
            <polygon
              points={`${TAIL_X},${SPINE_Y} ${TAIL_X + 28},${SPINE_Y - 24} ${TAIL_X + 28},${SPINE_Y + 24}`}
              fill="#4a5060" opacity={0.5}
            />
            <text x={TAIL_X - 4} y={SPINE_Y + 4} fontSize={8} fill="#555" textAnchor="end">signals</text>

            {/* ─── FISH HEAD ─── */}
            <ellipse cx={HEAD_X} cy={SPINE_Y} rx={58} ry={40}
              fill={headColor} opacity={0.88} />
            <text x={HEAD_X} y={SPINE_Y - 8}
              textAnchor="middle" fill="white" fontSize={14} fontWeight="700" fontFamily="monospace">
              {headLabel}
            </text>
            <text x={HEAD_X} y={SPINE_Y + 8}
              textAnchor="middle" fill="white" fontSize={10} opacity={0.8} fontFamily="monospace">
              {symbol}
            </text>
            {pnlPct != null && (
              <text x={HEAD_X} y={SPINE_Y + 22}
                textAnchor="middle" fill="white" fontSize={9} opacity={0.75} fontFamily="monospace">
                {pnlPct >= 0 ? '+' : ''}{pnlPct}%
              </text>
            )}

            {/* ─── BONES ─── */}
            {SIGNAL_CATEGORIES.map((cat) => {
              const isTop   = cat.side === 'top';
              const sideArr = isTop ? TOP_BONES : BOTTOM_BONES;
              const idx     = sideArr.findIndex(c => c.id === cat.id);
              const spacing = (SPINE_X1 - SPINE_X0 - 80) / (sideArr.length - 1 || 1);
              const xBase   = SPINE_X0 + 40 + idx * spacing;
              const yBase   = SPINE_Y;
              const boneLen = compact ? 72 : 82;
              const xTip    = xBase + (isTop ? 28 : 28);
              const yTip    = isTop ? yBase - boneLen : yBase + boneLen;

              const catData   = signal?.scores?.[cat.id];
              const catScore  = catData?.score ?? 0.5;
              const bColor    = scoreColor(catScore);
              const indicators = catData?.indicators ?? {};

              return (
                <g key={cat.id}>
                  {/* Main bone */}
                  <line x1={xBase} y1={yBase} x2={xTip} y2={yTip}
                    stroke={bColor} strokeWidth={2.5} strokeLinecap="round" />

                  {/* Score badge pill */}
                  <rect
                    x={xTip - 14} y={isTop ? yTip - 26 : yTip + 10}
                    width={28} height={14} rx={7}
                    fill={bColor} opacity={0.18}
                  />
                  <text
                    x={xTip} y={isTop ? yTip - 16 : yTip + 20}
                    fontSize={9} fill={bColor} textAnchor="middle" fontFamily="monospace">
                    {Math.round(catScore * 100)}%
                  </text>

                  {/* Category label */}
                  <text
                    x={xTip}
                    y={isTop ? yTip - 30 : yTip + 36}
                    fontSize={10} fontWeight="600" fill={cat.color}
                    textAnchor="middle" fontFamily="monospace">
                    {cat.label}
                  </text>

                  {/* Sub-indicator ticks */}
                  {cat.indicators.map((ind, j) => {
                    const t    = 0.25 + j * 0.26;
                    const mx   = xBase + (xTip - xBase) * t;
                    const my   = yBase + (yTip - yBase) * t;
                    const iScore = indicators[ind] ?? 0.5;
                    const iColor = scoreColor(iScore);
                    const d    = isTop ? 1 : -1;
                    const tx   = mx + 22 * d;
                    const ty   = my + 14 * d;
                    return (
                      <g key={ind}>
                        <line x1={mx} y1={my} x2={tx} y2={ty}
                          stroke={iColor} strokeWidth={1.5} opacity={0.75} />
                        <text x={tx + (d > 0 ? 3 : -3)} y={ty + 3}
                          fontSize={7.5} fill={iColor}
                          textAnchor={d > 0 ? 'start' : 'end'}
                          fontFamily="monospace" opacity={0.9}>
                          {ind}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* ─── LEGEND ─── */}
            <g transform={`translate(16, ${H - 18})`}>
              {[['#1D9E75', 'Strong'], ['#EF9F27', 'Neutral'], ['#E24B4A', 'Weak']].map(([c, l], i) => (
                <g key={l} transform={`translate(${i * 90}, 0)`}>
                  <rect width={8} height={8} rx={2} fill={c} y={-8} />
                  <text x={12} fontSize={8} fill="#666" fontFamily="monospace">{l}</text>
                </g>
              ))}
            </g>
          </svg>
        )}
      </div>
    </div>
  );
}
