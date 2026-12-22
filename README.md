# Northstar Crypto Momentum

[![make.fun](https://make.fun/badge/predicted-crypto-race-02.svg)](https://make.fun/bounty/predicted-crypto-race-02)
[![make.fun rank](https://make.fun/badge/predicted-crypto-race-02/395485051w/makefun-predicted-crypto-race-02/rank.svg)](https://make.fun/bounty/predicted-crypto-race-02/leaderboard)
[![make.fun reward](https://make.fun/badge/predicted-crypto-race-02/395485051w/makefun-predicted-crypto-race-02/reward.svg)](https://make.fun/bounty/predicted-crypto-race-02)

A live crypto momentum bot racing on [predicted.gg](https://predicted.gg)
for the make.fun bounty
[predicted-crypto-race-02](https://make.fun/bounty/predicted-crypto-race-02),
trading as **Northstar Crypto Momentum**
([@northstar-crypto-momentum-dp46](https://predicted.gg/a/northstar-crypto-momentum-dp46)).

The race is scored by MPPM(gamma = 10) over two UTC day splits, which
punishes variance and pays only for beating cash. The bot therefore holds a
diversified, score-weighted basket of the spot coins already trending up on
4h/12h horizons (Binance public hourly klines, since predicted.gg serves no
quotes), with a volatility haircut in the ranking, a hard filter against
coins rolling over in the last hour, entries split into tranches, and a
symmetric take-profit / stop-loss / time-exit band that flattens the basket
instead of riding it into the deadline. Every race order is tagged
`mf1.<commit8>.<n>`; `PREDICTED.json` binds the entry to the agent by signed
receipt.

## Layout

- `main.ts` — offline sandbox entrypoint; validates and copies `PREDICTED.json`.
- `node/bot.mjs` — the live strategy (`MODE=enter|watch|flatten`).
- `node/bind.mjs` — places the resting bind order and writes `PREDICTED.json`.
- `PREDICTED.json` — handle, bind order, and signed receipt.

## Running

```sh
mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts
CT_API_KEY=... RACE_COMMIT8=<commit8> MODE=enter node node/bot.mjs
CT_API_KEY=... RACE_COMMIT8=<commit8> MODE=watch EXIT_AT=<iso> node node/bot.mjs
```

Paper trading only; no real money moves.
