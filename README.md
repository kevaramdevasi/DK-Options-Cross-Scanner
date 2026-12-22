# Options Cross Scanner — Delta Exchange India vs Bybit

A real-time, read-only crypto options comparison and arbitrage scanner built with **React, TypeScript, Vite, and Tailwind CSS**. It connects directly to official public market data feeds from **Delta Exchange India** and **Bybit V5** — no API keys required and no simulated prices.

## Key Features

- **Compact Dark Trading Terminal**: Exact single-screen layout — Title/Subtitle → Horizontal 9-control Filter Bar → Five Summary Cards → Exchange Status Line → 12-column Comparison Table.
- **Live Market Data Only**:
  - **Delta Exchange India**: `GET /v2/products`, `GET /v2/tickers`, and `wss://public-socket.india.delta.exchange` (`ob_l1` option chain streams).
  - **Bybit V5**: `GET /v5/market/instruments-info`, `GET /v5/market/tickers`, `GET /v5/market/orderbook`, and `wss://stream.bybit.com/v5/public/option` (`tickers.<symbol>` + `orderbook.25.<symbol>` with full snapshot/delta local book state).
- **Contract Matching Engine**:
  - Discovers mutually supported assets automatically (e.g., `BTC`, `ETH`, `XAUT` currently overlap; Bybit-only coins like `SOL`, `XRP`, `DOGE` are surfaced in Diagnostics as unmatched).
  - Supports **Exact UTC Timestamp** mode (strict 0ms offset) and **Same Date (+4h/+8h basis)** mode (because Delta India settles BTC/ETH at `12:00 UTC` and XAUT at `16:00 UTC`, while Bybit settles at `08:00 UTC`).
  - Explicitly surfaces settlement currency differences (`USD` vs `USDT`) and exact expiry timestamps.
- **Executable Bid/Ask Arbitrage Calculation**:
  - **Direction A**: Buy Delta Ask → Sell Bybit Bid (`Bybit Bid − Delta Ask`)
  - **Direction B**: Buy Bybit Ask → Sell Delta Bid (`Delta Bid − Bybit Ask`)
  - Never uses LTP or Mark Price to calculate spreads.
  - Normalizes quantities to **base coin units** (Delta contract sizes multiplied by `contract_value`; Bybit sizes already in base units).
- **Fee & Conversion Settings**:
  - Defaults to `N/A` for Net Edge so no unverified fee values are ever invented.
  - Pre-fills Delta's live API commission metadata (`0.01%` / `3.5%` premium cap) inside the **Fees** modal so you can enable Net Edge once you confirm your actual account tier rates.
- **Pause / Resume, Flash Animations & Diagnostics**:
  - Pause freezes table display updates while keeping WebSocket connections alive.
  - Brief green/red flashes highlight live bid/ask moves.
  - **Diagnostics** modal displays live REST/WS latency, topic counts, reconnect counts, errors, and unmatched contracts with exact reasons.

## Architecture (Vercel Ready)

| Component | Where It Runs | Purpose |
| --- | --- | --- |
| React + Vite SPA (`src/`) | Browser (Vercel CDN) | UI, filtering, matching, spread calculation, direct public WebSockets |
| `/api/delta/*` & `/api/bybit/*` (`api/`) | Vercel Serverless Functions | Short-lived, read-only, allowlisted HTTP proxy routes (avoids browser CORS) |
| `server.ts` | Local Dev / Standalone Node | Same `/api/*` routes + Vite middleware for local development and single-container hosting |

No persistent WebSocket process runs inside Vercel serverless functions; live streaming WebSockets connect directly from the browser to the exchanges' public endpoints.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Environment Variables (`.env.example`)

No private API keys or secrets are required. Optional public URL overrides:

```env
DELTA_REST_BASE=https://api.india.delta.exchange
BYBIT_REST_BASE=https://api.bybit.com
VITE_DELTA_WS_URL=wss://public-socket.india.delta.exchange
VITE_BYBIT_WS_URL=wss://stream.bybit.com/v5/public/option
```

## Deploying to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the project in Vercel.
3. Framework Preset: **Vite** (`Build Command`: `npm run build`, `Output Directory`: `dist`).
4. `vercel.json` routes `/api/*` to the serverless functions in `api/` and all other paths to `index.html`.
5. Deploy — no exchange API keys or secrets needed.

## Verification Checklist

- [x] Delta option products & tickers load live from `api.india.delta.exchange`
- [x] Bybit option instruments & tickers load live from `api.bybit.com`
- [x] Browser WebSockets subscribe to Delta `ob_l1` and Bybit `tickers` / `orderbook.25`
- [x] Matching engine compares exact timestamps (`Exact UTC` mode) or same UTC date with explicit `+4h`/`+8h` offset flags (`Same Date` mode)
- [x] Both arbitrage directions use executable `Buy Ask` and `Sell Bid` only
- [x] Delta contract multipliers normalized before computing max executable quantity
- [x] Net Edge defaults to `N/A` until user enables verified fee schedule
- [x] Pause / Resume freezes table display without tearing down connections
- [x] All filters, column sorting, expandable row details, and Diagnostics modal work
- [x] No private credentials or trading endpoints anywhere in the app

*Disclaimer: This application is a read-only market scanner for informational purposes only. Displayed spread differences are not guaranteed arbitrage profits due to settlement-time offsets, USD/USDT basis risk, slippage, fees, and execution latency.*
