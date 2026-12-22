import type { ConnectionStatus } from '../../types/market';
import type { BybitRawTicker } from './bybitNormalizer';

export const BYBIT_WS_URL =
  import.meta.env.VITE_BYBIT_WS_URL || 'wss://stream.bybit.com/v5/public/option';

export interface BybitOrderBookTop {
  symbol: string;
  bid: number | null;
  bidSize: number | null;
  ask: number | null;
  askSize: number | null;
  timestampMs: number;
}

export interface BybitWsCallbacks {
  onStatus: (status: ConnectionStatus, error?: string) => void;
  onTicker: (ticker: BybitRawTicker, timestampMs: number) => void;
  onOrderBookTop: (top: BybitOrderBookTop) => void;
  onReconnect: () => void;
}

interface LocalOrderBook {
  bids: Map<string, number>;
  asks: Map<string, number>;
}

/**
 * Bybit V5 Public Options WebSocket client.
 * Handles:
 * - Chunked topic subscriptions (respecting Bybit arg limits)
 * - orderbook.25 snapshots (full reset) & deltas (size 0 deletes level)
 * - tickers.<symbol> live updates
 * - 20s ping keepalive & exponential backoff reconnect
 */
export class BybitWebSocketClient {
  private ws: WebSocket | null = null;
  private callbacks: BybitWsCallbacks;
  private tickerSymbols: string[] = [];
  private orderbookSymbols: string[] = [];
  private sentTickerSymbols = new Set<string>();
  private sentOrderbookSymbols = new Set<string>();
  private orderBooks = new Map<string, LocalOrderBook>();
  private intentionallyClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastMsgAt = 0;
  private lastStatus: ConnectionStatus = 'DISCONNECTED';

  constructor(callbacks: BybitWsCallbacks) {
    this.callbacks = callbacks;
  }

  public get topicCount(): number {
    return this.tickerSymbols.length + this.orderbookSymbols.length;
  }

  public get isStarted(): boolean {
    return this.ws !== null || this.reconnectTimer !== null;
  }

  public connect(tickerSymbols: string[], orderbookSymbols: string[] = []): void {
    const nextTickers = [...new Set(tickerSymbols)];
    const nextObs = [...new Set(orderbookSymbols)];
    this.intentionallyClosed = false;

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.updateSubscriptions(nextTickers, nextObs);
      } else {
        this.tickerSymbols = nextTickers;
        this.orderbookSymbols = nextObs;
      }
      return;
    }

    this.tickerSymbols = nextTickers;
    this.orderbookSymbols = nextObs;
    this.openSocket();
  }

  public updateSubscriptions(tickerSymbols: string[], orderbookSymbols: string[]): void {
    const nextTickers = new Set(tickerSymbols);
    const nextObs = new Set(orderbookSymbols);

    this.tickerSymbols = [...nextTickers];
    this.orderbookSymbols = [...nextObs];

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const toUnsub: string[] = [];
    const toSub: string[] = [];

    for (const s of this.sentTickerSymbols) {
      if (!nextTickers.has(s)) {
        toUnsub.push(`tickers.${s}`);
        this.sentTickerSymbols.delete(s);
      }
    }
    for (const s of this.sentOrderbookSymbols) {
      if (!nextObs.has(s)) {
        toUnsub.push(`orderbook.25.${s}`);
        this.sentOrderbookSymbols.delete(s);
        this.orderBooks.delete(s);
      }
    }
    for (const s of nextTickers) {
      if (!this.sentTickerSymbols.has(s)) {
        toSub.push(`tickers.${s}`);
        this.sentTickerSymbols.add(s);
      }
    }
    for (const s of nextObs) {
      if (!this.sentOrderbookSymbols.has(s)) {
        toSub.push(`orderbook.25.${s}`);
        this.sentOrderbookSymbols.add(s);
      }
    }

    if (toUnsub.length > 0) this.sendTopicBatches('unsubscribe', toUnsub);
    if (toSub.length > 0) this.sendTopicBatches('subscribe', toSub);
  }

  public close(): void {
    this.intentionallyClosed = true;
    this.clearTimers();
    this.sentTickerSymbols.clear();
    this.sentOrderbookSymbols.clear();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client closed');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.orderBooks.clear();
    this.emitStatus('DISCONNECTED');
  }

  private emitStatus(status: ConnectionStatus, error?: string): void {
    this.lastStatus = status;
    this.callbacks.onStatus(status, error);
  }

  private openSocket(): void {
    this.clearTimers();
    this.sentTickerSymbols.clear();
    this.sentOrderbookSymbols.clear();
    this.emitStatus(this.reconnectAttempts > 0 ? 'RECONNECTING' : 'CONNECTING');

    try {
      const ws = new WebSocket(BYBIT_WS_URL);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.reconnectAttempts = 0;
        this.lastMsgAt = Date.now();
        this.emitStatus('LIVE');
        this.sendAllSubscriptions();
        this.startPingLoop();
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        this.lastMsgAt = Date.now();
        try {
          const msg = JSON.parse(String(event.data)) as {
            op?: string;
            type?: 'snapshot' | 'delta' | 'COMMAND_RESP';
            success?: boolean;
            ret_msg?: string;
            topic?: string;
            ts?: number;
            data?: Record<string, unknown> & { failTopics?: string[] };
          };
          if (!msg || typeof msg !== 'object') return;
          if (msg.op === 'pong' || msg.ret_msg === 'pong') return;

          if (msg.type === 'COMMAND_RESP' || msg.op === 'subscribe' || msg.op === 'unsubscribe') {
            if (msg.success === false) {
              const failInfo =
                msg.ret_msg ||
                (Array.isArray(msg.data?.failTopics) && msg.data.failTopics.length > 0
                  ? `Rejected topics: ${msg.data.failTopics.slice(0, 3).join(', ')}`
                  : 'Subscription rejected');
              this.callbacks.onStatus(this.lastStatus, `Bybit WS subscribe error: ${failInfo}`);
            } else if (Array.isArray(msg.data?.failTopics) && msg.data.failTopics.length > 0) {
              this.callbacks.onStatus(
                this.lastStatus,
                `Bybit WS skipped ${msg.data.failTopics.length} topic(s): ${msg.data.failTopics.slice(0, 2).join(', ')}`,
              );
            }
            return;
          }

          const ts = typeof msg.ts === 'number' ? msg.ts : Date.now();

          if (msg.topic?.startsWith('tickers.') && msg.data) {
            if (this.lastStatus !== 'LIVE') {
              this.reconnectAttempts = 0;
              this.emitStatus('LIVE');
            }
            const symbol = msg.topic.slice('tickers.'.length);
            this.callbacks.onTicker({ ...(msg.data as BybitRawTicker), symbol }, ts);
            return;
          }

          if (msg.topic?.startsWith('orderbook.25.') && msg.data) {
            if (this.lastStatus !== 'LIVE') {
              this.reconnectAttempts = 0;
              this.emitStatus('LIVE');
            }
            const symbol = msg.topic.slice('orderbook.25.'.length);
            this.handleOrderBookMessage(symbol, msg.type === 'delta' ? 'delta' : 'snapshot', msg.data, ts);
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        // Let onclose schedule reconnect; just record diagnostic error message
        this.emitStatus('RECONNECTING', 'Direct Bybit WebSocket error (blocked or unreachable)');
      };

      ws.onclose = (event) => {
        if (this.ws !== ws) return;
        this.clearTimers();
        this.ws = null;
        this.sentTickerSymbols.clear();
        this.sentOrderbookSymbols.clear();
        if (this.intentionallyClosed) {
          this.emitStatus('DISCONNECTED');
          return;
        }
        const detail = event.reason ? `: ${event.reason}` : '';
        const hint =
          event.code === 1006
            ? ' — direct browser stream may be blocked; using REST updates'
            : '';
        this.scheduleReconnect(`Bybit WS closed (code ${event.code}${detail})${hint}`);
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to open Bybit WebSocket';
      this.scheduleReconnect(message);
    }
  }

  private handleOrderBookMessage(
    symbol: string,
    type: 'snapshot' | 'delta',
    data: Record<string, unknown>,
    ts: number,
  ): void {
    let book = this.orderBooks.get(symbol);
    if (type === 'snapshot' || !book) {
      book = { bids: new Map<string, number>(), asks: new Map<string, number>() };
      this.orderBooks.set(symbol, book);
    }

    const applyLevels = (target: Map<string, number>, rawLevels: unknown) => {
      if (!Array.isArray(rawLevels)) return;
      for (const entry of rawLevels) {
        if (!Array.isArray(entry) || entry.length < 2) continue;
        const priceKey = String(entry[0]);
        const sizeNum = Number(entry[1]);
        if (!Number.isFinite(sizeNum) || sizeNum <= 0) {
          target.delete(priceKey);
        } else {
          target.set(priceKey, sizeNum);
        }
      }
    };

    applyLevels(book.bids, data.b);
    applyLevels(book.asks, data.a);

    let bestBid: number | null = null;
    let bestBidSize: number | null = null;
    for (const [pStr, sz] of book.bids.entries()) {
      const p = Number(pStr);
      if (Number.isFinite(p) && p > 0 && (bestBid === null || p > bestBid)) {
        bestBid = p;
        bestBidSize = sz;
      }
    }

    let bestAsk: number | null = null;
    let bestAskSize: number | null = null;
    for (const [pStr, sz] of book.asks.entries()) {
      const p = Number(pStr);
      if (Number.isFinite(p) && p > 0 && (bestAsk === null || p < bestAsk)) {
        bestAsk = p;
        bestAskSize = sz;
      }
    }

    this.callbacks.onOrderBookTop({
      symbol,
      bid: bestBid,
      bidSize: bestBidSize,
      ask: bestAsk,
      askSize: bestAskSize,
      timestampMs: ts,
    });
  }

  private sendAllSubscriptions(): void {
    const topics: string[] = [];
    for (const s of this.tickerSymbols) {
      topics.push(`tickers.${s}`);
      this.sentTickerSymbols.add(s);
    }
    for (const s of this.orderbookSymbols) {
      topics.push(`orderbook.25.${s}`);
      this.sentOrderbookSymbols.add(s);
    }
    this.sendTopicBatches('subscribe', topics);
  }

  private sendTopicBatches(op: 'subscribe' | 'unsubscribe', topics: string[]): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || topics.length === 0) return;
    // Bybit V5 allows up to 10 args per message on option channels; batch safely by 10.
    const batchSize = 10;
    for (let i = 0; i < topics.length; i += batchSize) {
      const args = topics.slice(i, i + batchSize);
      this.ws.send(JSON.stringify({ op, args }));
    }
  }

  private startPingLoop(): void {
    this.pingTimer = window.setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastMsgAt > 60_000) {
        try {
          this.ws.close(4000, 'Ping timeout');
        } catch {
          // ignore
        }
        return;
      }
      this.ws.send(JSON.stringify({ op: 'ping' }));
    }, 20_000);
  }

  private scheduleReconnect(reason: string): void {
    this.reconnectAttempts += 1;
    // Gentle backoff (2s, 4s, 8s, 16s, 30s) so blocked networks aren't hammered
    const delay =
      this.reconnectAttempts >= 5
        ? 30_000
        : Math.min(30_000, 1000 * Math.pow(2, this.reconnectAttempts));
    this.emitStatus('RECONNECTING', reason);
    this.callbacks.onReconnect();

    this.reconnectTimer = window.setTimeout(() => {
      if (!this.intentionallyClosed) {
        this.openSocket();
      }
    }, delay);
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
