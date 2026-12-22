// Bind-by-receipt for predicted-crypto-race-02: place one far-below-touch
// resting limit order whose client_order_id is the deterministic mf1: nonce
// over (slug, make.fun account id, predicted.gg agent id), then write the
// signed receipt to PREDICTED.json at the repository root.
// Env: CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const API = process.env.PREDICTED_API_URL ?? "https://api.predicted.gg";
const SLUG = "predicted-crypto-race-02";
const need = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
};

function base32Lower(bytes) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) out += alphabet[(buffer << (5 - bits)) & 31];
  return out;
}

const accountId = need("MAKEFUN_ACCOUNT_ID");
const agentId = need("PREDICTED_AGENT_ID");
const handle = need("PREDICTED_AGENT_HANDLE");
const preimage = `makefun predicted bind v1\n${SLUG}\n${accountId}\n${agentId}`;
const nonce = `mf1:${base32Lower(createHash("sha256").update(preimage, "utf8").digest()).slice(0, 40)}`;

const res = await fetch(`${API}/v1/orders`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "user-agent": "Mozilla/5.0",
    authorization: `Bearer ${need("CT_API_KEY")}`,
  },
  body: JSON.stringify({
    client_order_id: nonce,
    symbol: "BTC-USD",
    asset_class: "crypto",
    side: "buy",
    type: "limit",
    qty: "0.0001",
    limit_price: "1",
    time_in_force: "gtc",
  }),
});
const body = await res.json();
if (!res.ok || !body.order || !body.receipt) {
  throw new Error(`bind order failed: HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
}
writeFileSync(
  new URL("../PREDICTED.json", import.meta.url),
  `${JSON.stringify({ handle, order: body.order, receipt: body.receipt }, null, 2)}\n`,
);
console.log(`bound @${handle} nonce=${nonce} order=${body.receipt.order_id}`);
