// Northstar Crypto Momentum — live race bot for predicted-crypto-race-02.
//
// Idea: the race is scored by MPPM(gamma=10) over two UTC day splits, which
// punishes variance hard and pays only for beating cash. With a few hours of
// race left and spot-only, long-only crypto, the edge available is relative
// momentum: hold a diversified basket of the coins already trending up on
// 4h/12h horizons, size it well under full equity, split entries into
// tranches (which also clears the >=10 fill gate), and lock in or cut the
// basket on a symmetric band instead of riding it into the deadline.
//
// predicted.gg serves no quotes, so momentum comes from Binance public
// hourly klines; orders go to predicted.gg tagged mf1.<commit8>.<n>.
//
// Env: CT_API_KEY, RACE_COMMIT8 (required). Optional: TOTAL_FRAC (default
// 0.60), TOP_N (5), TRANCHES (3), TAKE_PROFIT (0.008), STOP_LOSS (0.008),
// EXIT_AT (ISO time; flatten then), POLL_SEC (60), MODE (enter|watch|flatten).

const API = process.env.PREDICTED_API_URL ?? "https://api.predicted.gg";
const KEY = process.env.CT_API_KEY;
const COMMIT8 = (process.env.RACE_COMMIT8 ?? "").toLowerCase();
if (!KEY) throw new Error("CT_API_KEY is required");
if (!/^[0-9a-f]{8}$/.test(COMMIT8)) throw new Error("RACE_COMMIT8 must be 8 hex chars");

const TOTAL_FRAC = Number(process.env.TOTAL_FRAC ?? "0.60");
const TOP_N = Number(process.env.TOP_N ?? "5");
const TRANCHES = Number(process.env.TRANCHES ?? "3");
const TAKE_PROFIT = Number(process.env.TAKE_PROFIT ?? "0.008");
const STOP_LOSS = Number(process.env.STOP_LOSS ?? "0.008");
const POLL_SEC = Number(process.env.POLL_SEC ?? "60");
const MODE = process.env.MODE ?? "enter";
const EXIT_AT = process.env.EXIT_AT ? Date.parse(process.env.EXIT_AT) : null;

// Spot universe listed on predicted.gg that also trades on Binance.
const UNIVERSE = [
  "AAVE", "ADA", "ALGO", "AVAX", "BTC", "DOGE", "ENA", "ETH", "HYPE", "INJ",
  "LINK", "LTC", "NEAR", "PEPE", "QNT", "SOL", "STRK", "SUI", "TAO", "TRX",
  "UNI", "XLM", "XMR", "XRP", "ZEC",
];

let seq = Number(process.env.SEQ_START ?? "0");
const nextId = () => `mf1.${COMMIT8}.${++seq}`;

async function api(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0",
      authorization: `Bearer ${KEY}`,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function momentum(symbol) {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}USDT&interval=1h&limit=25`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!res.ok) return null;
  const closes = (await res.json()).map((k) => Number(k[4]));
  if (closes.length < 13) return null;
  const ret = (n) => closes.at(-1) / closes.at(-1 - n) - 1;
  const hourly = closes.slice(1).map((c, i) => c / closes[i] - 1);
  const mean = hourly.reduce((a, b) => a + b, 0) / hourly.length;
  const vol = Math.sqrt(hourly.reduce((a, r) => a + (r - mean) ** 2, 0) / hourly.length);
  // Trend first, then a variance haircut: gamma=10 makes wild coins expensive.
  const score = 0.5 * ret(4) + 0.3 * ret(12) + 0.2 * ret(1) - 1.5 * vol;
  return { symbol, price: closes.at(-1), r1: ret(1), r4: ret(4), r12: ret(12), vol, score };
}

async function placeOrder(body) {
  const out = await api("/v1/orders", { method: "POST", body: JSON.stringify(body) });
  const o = out.order ?? {};
  console.log(
    `${body.client_order_id} ${body.side} ${body.symbol} ` +
      `${body.notional ? "$" + body.notional : body.qty} status=${o.status} ` +
      `filled=${o.filled_qty ?? "?"} avg=${o.avg_fill_price ?? o.fill_price ?? "?"}`,
  );
  return out;
}

// predicted.gg caps each order at 10% of the symbol's last-minute traded
// volume, so a tranche in a thin coin has to walk in under the cap: on a
// volume_cap refusal, resend at 90% of the stated max quantity and repeat
// until the tranche is filled or the sub-order budget runs out.
async function buyNotional(symbol, price, targetUsd) {
  let remaining = targetUsd;
  for (let attempt = 0; attempt < 8 && remaining > 25; attempt++) {
    try {
      await placeOrder({
        client_order_id: nextId(),
        symbol: `${symbol}-USD`,
        asset_class: "crypto",
        side: "buy",
        type: "market",
        notional: remaining.toFixed(2),
        time_in_force: "gtc",
      });
      remaining = 0;
    } catch (err) {
      const cap = /"max_qty":"([0-9.]+)"/.exec(err.message);
      if (!cap) throw err;
      const qty = Number(cap[1]) * 0.9;
      await placeOrder({
        client_order_id: nextId(),
        symbol: `${symbol}-USD`,
        asset_class: "crypto",
        side: "buy",
        type: "market",
        qty: qty.toFixed(8),
        time_in_force: "gtc",
      });
      remaining -= qty * price;
      console.log(`${symbol} volume-capped, ~$${Math.max(0, remaining).toFixed(0)} of tranche left`);
    }
  }
  return targetUsd - Math.max(0, remaining);
}

async function enter() {
  const account = await api("/v1/account");
  const equity = Number(account.equity);
  const scored = (await Promise.all(UNIVERSE.map(momentum))).filter(Boolean);
  scored.sort((a, b) => b.score - a.score);
  for (const s of scored.slice(0, 8)) {
    console.log(
      `${s.symbol} score=${(s.score * 100).toFixed(2)} 1h=${(s.r1 * 100).toFixed(2)}% ` +
        `4h=${(s.r4 * 100).toFixed(2)}% 12h=${(s.r12 * 100).toFixed(2)}% vol=${(s.vol * 100).toFixed(2)}%`,
    );
  }
  // Skip coins already rolling over hard in the last hour; momentum that has
  // flipped is just catching a falling knife with extra steps.
  const picks = scored.filter((s) => s.r1 > -0.015).slice(0, TOP_N);
  if (picks.length === 0) throw new Error("no momentum picks");
  // Relative momentum: tilt by rank, floored so the basket stays diversified
  // even when only one or two coins have a positive absolute score.
  const tilts = picks.map((s) => Math.max(0.25, s.score + 1.25));
  const totalTilt = tilts.reduce((a, b) => a + b, 0);
  const budget = equity * TOTAL_FRAC;
  for (const [i, pick] of picks.entries()) {
    const weight = Math.min(0.4, tilts[i] / totalTilt);
    const notional = budget * weight;
    for (let t = 0; t < TRANCHES; t++) {
      await buyNotional(pick.symbol, pick.price, notional / TRANCHES);
    }
  }
  const after = await api("/v1/account");
  console.log(`equity=${after.equity} cash=${after.cash} fees=${after.fees_total} seq=${seq}`);
}

async function flatten(reason) {
  const positions = await api("/v1/positions");
  for (const p of positions.items ?? []) {
    if (Number(p.qty) <= 0) continue;
    await placeOrder({
      client_order_id: nextId(),
      symbol: p.symbol,
      asset_class: "crypto",
      side: "sell",
      type: "market",
      qty: String(p.qty),
      time_in_force: "gtc",
    });
  }
  const account = await api("/v1/account");
  console.log(`flattened (${reason}) equity=${account.equity} realized=${account.realized_pnl} fees=${account.fees_total} seq=${seq}`);
}

async function watch() {
  const start = await api("/v1/account");
  const startEquity = Number(start.equity);
  console.log(`watching from equity=${startEquity} tp=+${TAKE_PROFIT * 100}% sl=-${STOP_LOSS * 100}%`);
  for (;;) {
    await new Promise((r) => setTimeout(r, POLL_SEC * 1000));
    const account = await api("/v1/account");
    const equity = Number(account.equity);
    const change = equity / startEquity - 1;
    console.log(`${new Date().toISOString()} equity=${equity.toFixed(2)} change=${(change * 100).toFixed(3)}% unrealized=${account.unrealized_pnl}`);
    if (change >= TAKE_PROFIT) return flatten("take-profit");
    if (change <= -STOP_LOSS) return flatten("stop-loss");
    if (EXIT_AT && Date.now() >= EXIT_AT) return flatten("time-exit");
  }
}

if (MODE === "enter") await enter();
else if (MODE === "watch") await watch();
else if (MODE === "flatten") await flatten("manual");
else throw new Error(`unknown MODE ${MODE}`);
