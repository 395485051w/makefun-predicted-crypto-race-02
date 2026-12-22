// Northstar Crypto Momentum — sandbox entrypoint for predicted-crypto-race-02.
// The grader runs this offline; it only validates and copies PREDICTED.json,
// the bind-by-receipt file that links this entry to the live predicted.gg agent.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const botDir = process.env.MAKEFUN_BOT_DIR ?? ".";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const source = join(botDir, "PREDICTED.json");

const parsed = JSON.parse(readFileSync(source, "utf8"));
if (typeof parsed.handle !== "string" || parsed.handle.length === 0) {
  throw new Error("PREDICTED.json: missing agent handle");
}
const nonce = parsed.order?.client_order_id;
if (typeof nonce !== "string" || !/^mf1:[a-z2-7]{40}$/.test(nonce)) {
  throw new Error("PREDICTED.json: bind nonce has the wrong shape");
}
if (typeof parsed.receipt?.signature !== "string" || !parsed.receipt.signature) {
  throw new Error("PREDICTED.json: receipt is not signed");
}
if (!parsed.receipt.agent_id || parsed.receipt.agent_id !== parsed.order?.agent_id) {
  throw new Error("PREDICTED.json: receipt and order name different agents");
}
if (parsed.receipt.client_order_id !== nonce) {
  throw new Error("PREDICTED.json: receipt does not carry the bind nonce");
}

mkdirSync(outputDir, { recursive: true });
copyFileSync(source, join(outputDir, "PREDICTED.json"));
console.log(`bound agent @${parsed.handle} via ${nonce}`);
