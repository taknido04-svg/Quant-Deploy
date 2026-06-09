/**
 * alpacaApi.js — ALL calls go through the backend proxy (no direct browser→Alpaca).
 *
 * API surface:
 *   Broker (paper/live trading):  /api/broker/*  → paper-api.alpaca.markets/v2/*
 *   Market data:                  /api/data/*    → data.alpaca.markets/*
 *   Key config:                   POST /api/config
 *   Key status:                   GET  /api/config/status
 *
 * Keys are stored server-side in memory after POST /api/config.
 * localStorage stores a flag only (not actual key strings).
 */

// ── Settings ─────────────────────────────────────────────────────────────────

const SETTINGS_KEY = 'fxq_alpaca';

export function loadSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); }
  catch { return {}; }
}

/** Save keys to the backend proxy AND set a localStorage flag. */
export async function saveSettings({ apiKey, secretKey, paper = true, baseUrl = '' }) {
  // 1. Push to server memory so all proxy calls work immediately
  const res = await fetch('/api/config', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ apiKey, secretKey, paper, baseUrl }),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error || `Config save failed: HTTP ${res.status}`);
  }

  // 2. Store flag in localStorage (NOT the actual key strings)
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ paper, hasKeys: true }));
}

/** Synchronous local flag — set after saveSettings() succeeds. */
export function hasKeys() {
  const s = loadSettings();
  return s.hasKeys === true;
}

/** Async check — queries the server (env keys may be configured without UI). */
export async function checkKeysServer() {
  try {
    const r = await fetch('/api/config/status');
    if (!r.ok) return false;
    const d = await r.json();
    if (d.hasKeys) {
      // Server has keys (from env); update local flag so hasKeys() returns true
      const s = loadSettings();
      if (!s.hasKeys) {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...s, hasKeys: true, paper: d.paper }));
      }
      return true;
    }
    return false;
  } catch { return false; }
}

// ── Internal helpers ──────────────────────────────────────────────────────────

async function brokerRequest(method, path, body) {
  const qs = typeof path === 'object' ? '' : '';
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const r = await fetch(`/api/broker${path}`, opts);
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || e.message || `HTTP ${r.status}`);
  }
  if (r.status === 204) return null;
  return r.json();
}

async function dataRequest(path) {
  const r = await fetch(`/api/data${path}`);
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || e.message || `HTTP ${r.status}`);
  }
  return r.json();
}

// ── Broker / Trading API ──────────────────────────────────────────────────────

export async function getAccount() {
  return brokerRequest('GET', '/account');
}

export async function getClock() {
  return brokerRequest('GET', '/clock');
}

export async function getPositions() {
  return brokerRequest('GET', '/positions');
}

export async function getOrders(params = {}) {
  const defaults = { status: 'all', limit: '100', direction: 'desc' };
  const qs = new URLSearchParams({ ...defaults, ...params }).toString();
  return brokerRequest('GET', `/orders?${qs}`);
}

export async function submitOrder(body) {
  return brokerRequest('POST', '/orders', body);
}

export async function getOrder(id) {
  return brokerRequest('GET', `/orders/${id}`);
}

export async function cancelOrder(id) {
  const r = await fetch(`/api/broker/orders/${id}`, { method: 'DELETE' });
  return r.status === 204 ? null : r.json().catch(() => null);
}

export async function closePosition(symbol) {
  const r = await fetch(`/api/broker/positions/${encodeURIComponent(symbol)}`, { method: 'DELETE' });
  return r.status === 204 ? null : r.json().catch(() => null);
}

export async function waitForFill(orderId, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(600);
    try {
      const o = await getOrder(orderId);
      if (o.status === 'filled') return o;
      if (['canceled', 'expired', 'rejected'].includes(o.status)) return o;
    } catch {}
  }
  return null;
}

// ── Data API ──────────────────────────────────────────────────────────────────

/**
 * Historical bars for a single equity symbol.
 * Returns array of { t, o, h, l, c, v }.
 * Throws on error — callers should handle individually.
 */
export async function getBars(symbol, timeframe = '5Min', limit = 60) {
  const d = await dataRequest(
    `/v2/stocks/${encodeURIComponent(symbol)}/bars?timeframe=${timeframe}&limit=${limit}&adjustment=raw&feed=iex`,
  );
  return d.bars || [];
}

/**
 * Historical bars for a single crypto pair (e.g. 'BTC/USD').
 * Returns array of { t, o, h, l, c, v }.
 * Throws on error.
 */
export async function getCryptoBars(symbol = 'BTC/USD', timeframe = '5Min', limit = 60) {
  const d = await dataRequest(
    `/v1beta3/crypto/us/bars?symbols=${encodeURIComponent(symbol)}&timeframe=${timeframe}&limit=${limit}`,
  );
  return d.bars?.[symbol] || [];
}

/**
 * Latest bar for each equity symbol in the list.
 * Returns { SYMBOL: {t,o,h,l,c,v}, … } — returns {} on any error.
 */
export async function getLatestBars(symbols) {
  if (!symbols?.length) return {};
  try {
    const syms = Array.isArray(symbols) ? symbols.join(',') : symbols;
    const d    = await dataRequest(
      `/v2/stocks/bars/latest?symbols=${encodeURIComponent(syms)}&feed=iex`,
    );
    return d.bars || {};
  } catch { return {}; }
}

/**
 * Latest bar for each crypto pair in the list.
 * Returns { 'BTC/USD': {t,o,h,l,c,v}, … } — returns {} on any error.
 */
export async function getCryptoLatestBars(symbols) {
  if (!symbols?.length) return {};
  try {
    const syms = Array.isArray(symbols) ? symbols.join(',') : symbols;
    const d    = await dataRequest(
      `/v1beta3/crypto/us/latest/bars?symbols=${encodeURIComponent(syms)}`,
    );
    return d.bars || {};
  } catch { return {}; }
}

/**
 * Crypto snapshots (latestTrade, latestQuote, dailyBar, prevDailyBar).
 * Returns {} on error.
 */
export async function getCryptoSnapshots(symbols) {
  try {
    const syms = Array.isArray(symbols) ? symbols.join(',') : symbols;
    const d    = await dataRequest(
      `/v1beta3/crypto/us/snapshots?symbols=${encodeURIComponent(syms)}`,
    );
    return d.snapshots || {};
  } catch { return {}; }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export const isCryptoSymbol = (s) => s.includes('/');
export const sleep          = (ms) => new Promise(r => setTimeout(r, ms));
