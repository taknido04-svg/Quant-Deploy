import { Router, type Request, type Response } from "express";

const router = Router();

const PAPER_TRADE = "https://paper-api.alpaca.markets";
const LIVE_TRADE  = "https://api.alpaca.markets";
const DATA_BASE   = "https://data.alpaca.markets";

// ── In-memory key store — initialised from env, overrideable at runtime ────────
interface AlpacaConfig { apiKey: string; secretKey: string; paper: boolean; baseUrl?: string; }

let cfg: AlpacaConfig = {
  apiKey:    process.env["ALPACA_API_KEY"]    ?? "",
  secretKey: process.env["ALPACA_SECRET_KEY"] ?? "",
  paper:     process.env["ALPACA_PAPER"] !== "false",
  baseUrl:   undefined,
};

const hasKeys = () => !!(cfg.apiKey && cfg.secretKey);
const tradeBase = () => cfg.baseUrl || (cfg.paper ? PAPER_TRADE : LIVE_TRADE);
const buildHeaders = () => ({
  "APCA-API-KEY-ID":     cfg.apiKey,
  "APCA-API-SECRET-KEY": cfg.secretKey,
  "Content-Type":        "application/json",
});

// ── POST /api/config — save API keys from UI ───────────────────────────────────
router.post("/config", (req: Request, res: Response): void => {
  const { apiKey, secretKey, paper, baseUrl } = req.body as Partial<AlpacaConfig>;
  if (!apiKey || !secretKey) {
    res.status(400).json({ error: "apiKey and secretKey are required" });
    return;
  }
  cfg = {
    apiKey,
    secretKey,
    paper: paper !== false,
    baseUrl: baseUrl && baseUrl.trim() ? baseUrl.trim().replace(/\/$/, "") : undefined,
  };
  res.json({ success: true, paper: cfg.paper, baseUrl: tradeBase() });
});

// ── GET /api/config/status — check if keys are loaded ─────────────────────────
router.get("/config/status", (_req: Request, res: Response): void => {
  res.json({ hasKeys: hasKeys(), paper: cfg.paper });
});

// ── Generic upstream proxy ─────────────────────────────────────────────────────
async function proxy(
  req: Request,
  res: Response,
  target: string,
  opts: { requireKeys?: boolean; includeContentType?: boolean } = {},
): Promise<void> {
  const { requireKeys = true, includeContentType = true } = opts;

  if (requireKeys && !hasKeys()) {
    res.status(401).json({
      error: "Alpaca API keys not configured",
      hint:  "Open ⚙️ Settings, enter your Alpaca API Key + Secret, and click SAVE.",
    });
    return;
  }
  try {
    // Include auth headers only when keys are available
    const headers: Record<string, string> = {};
    if (hasKeys()) {
      headers["APCA-API-KEY-ID"]     = cfg.apiKey;
      headers["APCA-API-SECRET-KEY"] = cfg.secretKey;
    }
    if (includeContentType) headers["Content-Type"] = "application/json";

    const init: RequestInit = { method: req.method, headers };
    if (req.method !== "GET" && req.method !== "HEAD") {
      init.body = JSON.stringify(req.body);
    }
    const up   = await fetch(target, init);
    const body = await up.text();
    res
      .status(up.status)
      .set("Content-Type", up.headers.get("content-type") ?? "application/json")
      .send(body);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(503).json({ error: "Alpaca unreachable", detail: msg });
  }
}

// ── /api/broker/* → Alpaca trading API (/v2/...) — requires keys ──────────────
router.all(/^\/broker(\/.*)?$/, async (req: Request, res: Response): Promise<void> => {
  const sub = req.path.replace(/^\/broker/, "") || "/";
  const qs  = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  await proxy(req, res, `${tradeBase()}/v2${sub}${qs}`, { requireKeys: true });
});

// ── /api/data/* → Alpaca Data API — crypto works without keys ─────────────────
// Crypto endpoints (/v2/crypto/us/*) are public; stocks need keys.
// We pass keys when available for higher rate limits, but don't block without them.
router.all(/^\/data(\/.*)?$/, async (req: Request, res: Response): Promise<void> => {
  const sub = req.path.replace(/^\/data/, "") || "/";
  const qs  = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  const isCrypto = sub.includes("/crypto/") || sub.startsWith("/v1beta3/");
  await proxy(req, res, `${DATA_BASE}${sub}${qs}`, {
    requireKeys:        !isCrypto,
    includeContentType: false,
  });
});

// ── /api/alpaca/* → legacy compat (smart-route data vs broker) ───────────────
const DATA_PATH_RE = /^\/(crypto|stocks(\/[^/]+)?\/bars|bars|quotes|snapshots|trades)(\/|$|\?)/;
router.all(/^\/alpaca(\/.*)?$/, async (req: Request, res: Response): Promise<void> => {
  const sub  = req.path.replace(/^\/alpaca/, "") || "/";
  const qs   = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  const base = DATA_PATH_RE.test(sub) ? DATA_BASE : tradeBase();
  await proxy(req, res, `${base}/v2${sub}${qs}`);
});

export default router;
