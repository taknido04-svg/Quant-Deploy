import React, { useRef, useEffect, useState, useCallback } from 'react';
import { X } from 'lucide-react';
import {
  getAccount, getPositions, getOrders,
  getCryptoBars, getCryptoSnapshots,
  closePosition as closePositionApi,
  hasKeys,
} from '@/lib/alpacaApi';

function MiniCandleChart({ candles, livePrice }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !candles || candles.length === 0) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;

    const highs = candles.map(c => c.high);
    const lows  = candles.map(c => c.low);
    const maxP  = Math.max(...highs), minP = Math.min(...lows);
    const range = maxP - minP || 1;
    const toY   = p => h - ((p - minP) / range) * (h * 0.85) - h * 0.05;

    ctx.clearRect(0, 0, w, h);
    const cw = w / candles.length;

    candles.forEach((c, i) => {
      const x     = i * cw + cw / 2;
      const isUp  = c.close >= c.open;
      const color = isUp ? '#22c55e' : '#ef4444';
      const bodyTop = toY(Math.max(c.open, c.close));
      const bodyBot = toY(Math.min(c.open, c.close));
      const bodyH   = Math.max(1, bodyBot - bodyTop);

      ctx.strokeStyle = color; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(x, toY(c.high)); ctx.lineTo(x, toY(c.low)); ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(x - cw * 0.35, bodyTop, cw * 0.7, bodyH);
    });

    const lastClose = livePrice ?? candles[candles.length - 1].close;
    const py = toY(lastClose);
    ctx.strokeStyle = 'rgba(250,204,21,0.8)'; ctx.lineWidth = 0.5; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 8px JetBrains Mono, monospace';
    ctx.fillText(`$${Math.round(lastClose).toLocaleString()}`, w - 54, py - 2);
  }, [candles, livePrice]);

  return <canvas ref={canvasRef} width={200} height={130} className="w-full h-full" style={{ display: 'block' }} />;
}

function OrderBookMini({ snapshot }) {
  const mid  = snapshot?.latestTrade?.p ?? snapshot?.latestQuote?.ap ?? 77680;
  const step = mid * 0.00003;
  const asks = Array.from({ length: 8 }, (_, i) => ({ price: mid + (i + 1) * step, size: Math.floor(200 + Math.random() * 800) })).reverse();
  const bids = Array.from({ length: 8 }, (_, i) => ({ price: mid - (i + 1) * step, size: Math.floor(200 + Math.random() * 800) }));

  return (
    <div className="text-[7px] font-mono h-full overflow-hidden flex flex-col justify-center px-1">
      {asks.map((r, i) => (
        <div key={`a${i}`} className="flex justify-between py-px text-red-400">
          <span>{r.price.toFixed(1)}</span><span className="text-muted-foreground">{r.size}</span>
        </div>
      ))}
      <div className="text-[8px] text-yellow-400 font-bold text-center py-0.5 border-y border-border/30 my-0.5">
        {Math.round(mid).toLocaleString()}
      </div>
      {bids.map((r, i) => (
        <div key={`b${i}`} className="flex justify-between py-px text-green-400">
          <span>{r.price.toFixed(1)}</span><span className="text-muted-foreground">{r.size}</span>
        </div>
      ))}
    </div>
  );
}

function OrderStatusBadge({ status }) {
  const colors = {
    filled:   'text-green-400 border-green-400/40 bg-green-400/10',
    canceled:  'text-muted-foreground border-border/40 bg-transparent',
    pending_new: 'text-yellow-400 border-yellow-400/40 bg-yellow-400/10',
    accepted:  'text-blue-400 border-blue-400/40 bg-blue-400/10',
    rejected:  'text-red-400 border-red-400/40 bg-red-400/10',
    new:       'text-yellow-400 border-yellow-400/40 bg-yellow-400/10',
  };
  const cls = colors[status] || 'text-muted-foreground border-border/40';
  return (
    <span className={`inline px-1 py-px text-[6px] font-bold border rounded-sm ${cls}`}>
      {status?.toUpperCase().replace('_', ' ')}
    </span>
  );
}

export default function PnLBlock() {
  const [candles,   setCandles]   = useState([]);
  const [snapshot,  setSnapshot]  = useState(null);
  const [account,   setAccount]   = useState(null);
  const [positions, setPositions] = useState([]);
  const [orders,    setOrders]    = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [activeTab, setActiveTab] = useState('positions'); // 'positions' | 'orders'
  const [closingPos, setClosingPos] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const results = await Promise.allSettled([
        getCryptoBars('BTC/USD', '5Min', 60),
        getCryptoSnapshots('BTC/USD'),
        getAccount(),
        getPositions(),
        getOrders({ limit: '20' }),
      ]);

      const [barsR, snapR, acctR, posR, ordersR] = results;

      if (barsR.status === 'fulfilled' && barsR.value?.length) {
        setCandles(barsR.value.map(b => ({ open: b.o, high: b.h, low: b.l, close: b.c, vol: b.v })));
      }

      if (snapR.status === 'fulfilled') {
        const snap = snapR.value?.['BTC/USD'] ?? snapR.value?.['BTC/USD'] ?? null;
        setSnapshot(snap || Object.values(snapR.value || {})[0] || null);
      }

      if (acctR.status === 'fulfilled' && acctR.value?.equity) {
        setAccount(acctR.value);
      }

      if (posR.status === 'fulfilled' && Array.isArray(posR.value)) {
        setPositions(posR.value);
      }

      if (ordersR.status === 'fulfilled' && Array.isArray(ordersR.value)) {
        setOrders(ordersR.value.slice(0, 20));
      }
    } catch (_) {}
    finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const id = setInterval(fetchData, 15000);
    return () => clearInterval(id);
  }, [fetchData]);

  async function handleClosePosition(symbol) {
    if (!hasKeys()) return;
    setClosingPos(symbol);
    try {
      await closePositionApi(symbol);
      await fetchData();
    } catch {}
    setClosingPos(null);
  }

  const livePrice    = snapshot?.latestTrade?.p ?? snapshot?.latestQuote?.ap ?? null;
  const dailyBar     = snapshot?.dailyBar;
  const prevDaily    = snapshot?.prevDailyBar;
  const dayChange    = dailyBar && prevDaily ? dailyBar.c - prevDaily.c : null;
  const dayChangePct = prevDaily?.c ? ((dayChange / prevDaily.c) * 100) : null;

  const equity      = account ? parseFloat(account.equity)       : null;
  const lastEquity  = account ? parseFloat(account.last_equity)  : null;
  const sessionPnL  = equity && lastEquity ? equity - lastEquity : null;
  const buyingPower = account ? parseFloat(account.buying_power) : null;
  const cash        = account ? parseFloat(account.cash)         : null;

  const fmt = (n, d = 0) => n != null ? `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}` : '—';
  const sign = n => n >= 0 ? '+' : '-';

  const winPos  = positions.filter(p => parseFloat(p.unrealized_pl) > 0).length;
  const winRate = positions.length > 0 ? ((winPos / positions.length) * 100).toFixed(1) : null;

  return (
    <div className="shrink-0 border-b border-border/60 bg-[hsl(220,15%,5%)] flex font-mono" style={{ minHeight: 175 }}>

      {/* LEFT: Account + PnL stats */}
      <div className="flex flex-col justify-between p-2 border-r border-border/50" style={{ minWidth: 185 }}>
        <div>
          <div className="text-[8px] text-green-400 font-bold">
            ◉ ALPACA {account?.paper !== false ? 'PAPER' : 'LIVE'}{' '}
            <span className="ml-1 px-1 py-px bg-green-500/20 border border-green-500/40 text-green-300 text-[7px]">LIVE</span>
          </div>
          <div className="text-[7px] text-muted-foreground mb-1">
            {account?.paper !== false ? 'paper-api.alpaca.markets · PAPER TRADING' : 'api.alpaca.markets · LIVE TRADING'}
          </div>
          {loading ? (
            <div className="text-3xl font-black text-green-400/40 leading-none tracking-tight animate-pulse">$——,———</div>
          ) : (
            <div className="text-3xl font-black text-green-400 leading-none tracking-tight">{fmt(equity)}</div>
          )}
          <div className="text-[8px] text-muted-foreground mt-0.5">
            PORTFOLIO EQUITY ·{' '}
            {sessionPnL != null && (
              <span className={sessionPnL >= 0 ? 'text-green-400 font-bold' : 'text-red-400 font-bold'}>
                {sign(sessionPnL)}{fmt(Math.abs(sessionPnL), 2)} TODAY
              </span>
            )}
          </div>
        </div>
        <div>
          <div className="grid grid-cols-3 gap-1 mt-1.5 mb-1.5">
            <div>
              <div className="text-[7px] text-muted-foreground">POSITIONS</div>
              <div className="text-sm font-black text-foreground">{positions.length}</div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">WIN POS</div>
              <div className="text-sm font-black text-green-400">{winRate != null ? `${winRate}%` : '—'}</div>
            </div>
            <div>
              <div className="text-[7px] text-muted-foreground">BUYING PWR</div>
              <div className="text-[9px] font-black text-primary">{fmt(buyingPower)}</div>
            </div>
          </div>
          {cash != null && (
            <div className="text-[7px] text-muted-foreground mb-1">
              CASH <span className="text-foreground">{fmt(cash)}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <span className="text-[7px] text-muted-foreground">ACCOUNT</span>
            <span className="text-[8px] font-bold text-foreground">{account?.paper !== false ? 'PAPER' : 'LIVE'}</span>
            <span className="px-1 py-px bg-green-500/20 border border-green-500/40 text-green-400 text-[7px] font-black">SAFE</span>
          </div>
          <div className="w-full h-0.5 bg-secondary mt-1 rounded">
            <div className="h-full bg-green-500 rounded" style={{ width: `${Math.min(100, (positions.length / 10) * 100)}%` }} />
          </div>
        </div>
      </div>

      {/* CENTER: Positions + Orders tabs */}
      <div className="flex flex-col border-r border-border/50" style={{ minWidth: 220, maxWidth: 240 }}>
        {/* Tabs */}
        <div className="flex border-b border-border/40 shrink-0">
          {[
            { id: 'positions', label: `POSITIONS (${positions.length})` },
            { id: 'orders',    label: `ORDERS (${orders.length})` },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 px-2 py-0.5 text-[7px] font-bold transition-colors ${
                activeTab === tab.id
                  ? 'text-primary border-b-2 border-primary bg-[hsl(220,15%,7%)]'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Positions pane */}
        {activeTab === 'positions' && (
          <div className="flex-1 overflow-y-auto p-1.5">
            {positions.length === 0 && !loading && (
              <div className="text-[7px] text-muted-foreground mt-2 text-center">
                No open positions.<br />Start the agent to begin trading.
              </div>
            )}
            {positions.slice(0, 5).map((pos, i) => {
              const pl    = parseFloat(pos.unrealized_pl);
              const plPct = parseFloat(pos.unrealized_plpc) * 100;
              const isUp  = pl >= 0;
              const entry = parseFloat(pos.avg_entry_price);
              const cur   = parseFloat(pos.current_price);
              return (
                <div key={i} className="border border-border/30 rounded-sm p-1 mb-1 relative">
                  <div className="flex justify-between items-center">
                    <div>
                      <span className="text-[8px] font-black text-foreground">{pos.symbol}</span>
                      <span className="ml-1.5 text-[7px] text-muted-foreground">{parseFloat(pos.qty).toFixed(4)} · {pos.side?.toUpperCase()}</span>
                    </div>
                    <span className={`text-[8px] font-bold ${isUp ? 'text-green-400' : 'text-red-400'}`}>
                      {isUp ? '+' : ''}{pl.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[7px] text-muted-foreground mt-0.5">
                    <span>Entry ${entry.toFixed(2)} → ${cur.toFixed(2)}</span>
                    <span className={isUp ? 'text-green-400' : 'text-red-400'}>{isUp ? '+' : ''}{plPct.toFixed(2)}%</span>
                  </div>
                  {hasKeys() && (
                    <button
                      onClick={() => handleClosePosition(pos.symbol)}
                      disabled={closingPos === pos.symbol}
                      className="absolute top-1 right-1 w-4 h-4 flex items-center justify-center rounded-sm bg-red-900/30 hover:bg-red-700/50 text-red-400 text-[8px] transition-colors disabled:opacity-50"
                    >
                      {closingPos === pos.symbol ? '…' : <X className="w-2.5 h-2.5" />}
                    </button>
                  )}
                </div>
              );
            })}
            {loading && <div className="text-[7px] text-muted-foreground animate-pulse mt-2">Loading...</div>}
          </div>
        )}

        {/* Orders pane */}
        {activeTab === 'orders' && (
          <div className="flex-1 overflow-y-auto">
            {orders.length === 0 && !loading && (
              <div className="text-[7px] text-muted-foreground mt-4 text-center px-2">
                {hasKeys() ? 'No orders yet.' : 'Add API keys to see order history.'}
              </div>
            )}
            {orders.map((order, i) => {
              const fillPx  = order.filled_avg_price ? parseFloat(order.filled_avg_price) : null;
              const time    = order.filled_at || order.submitted_at;
              const timeStr = time ? new Date(time).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '—';
              const isBuy   = order.side === 'buy';
              return (
                <div key={i} className="flex items-center gap-1.5 px-1.5 py-0.5 border-b border-border/20 text-[7px]">
                  <span className="text-muted-foreground shrink-0 w-8">{timeStr}</span>
                  <span className="font-bold text-foreground shrink-0 w-12 truncate">{order.symbol?.replace('/USD', '')}</span>
                  <span className={`font-bold shrink-0 w-6 ${isBuy ? 'text-green-400' : 'text-red-400'}`}>
                    {isBuy ? 'BUY' : 'SELL'}
                  </span>
                  <span className="text-muted-foreground shrink-0">{order.filled_qty || order.qty}</span>
                  <span className="text-foreground ml-auto shrink-0">
                    {fillPx ? `$${fillPx.toFixed(2)}` : '—'}
                  </span>
                  <OrderStatusBadge status={order.status} />
                </div>
              );
            })}
            {loading && <div className="text-[7px] text-muted-foreground animate-pulse mt-2 px-2">Loading orders...</div>}
          </div>
        )}
      </div>

      {/* RIGHT: BTC Chart */}
      <div className="flex flex-1 min-w-0">
        <div className="flex flex-col flex-1 min-w-0 border-r border-border/50">
          <div className="flex items-center gap-2 px-2 py-0.5 border-b border-border/30 shrink-0">
            <span className="text-[8px] text-primary font-bold">⊕ BTC/USD · 5M</span>
            {livePrice != null && (
              <>
                <span className="text-[9px] text-green-400 font-bold">
                  ${Math.round(livePrice).toLocaleString()} {dayChange != null && (dayChange >= 0 ? '▲' : '▼')}
                </span>
                {dayChangePct != null && (
                  <span className={`text-[8px] ${dayChangePct >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {dayChangePct >= 0 ? '+' : ''}{dayChangePct.toFixed(2)}%
                  </span>
                )}
              </>
            )}
            {livePrice == null && !loading && (
              <span className="text-[9px] text-muted-foreground">
                {hasKeys() ? 'Fetching price...' : 'Add API keys to see live price'}
              </span>
            )}
            <span className="ml-auto text-[7px] text-muted-foreground">{loading ? 'LOADING' : 'LIVE'}</span>
          </div>
          <div className="flex-1 min-h-0">
            {candles.length > 0
              ? <MiniCandleChart candles={candles} livePrice={livePrice} />
              : (
                <div className="w-full h-full flex flex-col items-center justify-center text-[8px] text-muted-foreground gap-1">
                  {loading ? 'Loading chart data...' : hasKeys() ? 'No candle data' : 'Add API keys in ⚙️ SETTINGS to see chart'}
                </div>
              )
            }
          </div>
        </div>
        {/* Order book */}
        <div className="w-16 shrink-0">
          <div className="text-[7px] text-muted-foreground text-center py-0.5 border-b border-border/30">BID/ASK</div>
          <OrderBookMini snapshot={snapshot} />
        </div>
      </div>
    </div>
  );
}
