import type { ConnectionStatus } from '../../types/market';
import type { DeltaWsObL1Message } from './deltaNormalizer';

export const DELTA_WS_URL =
  import.meta.env.VITE_DELTA_WS_URL || 'wss://public-socket.india.delta.exchange';

export interface DeltaWsCallbacks {
  onStatus: (status: ConnectionStatus, error?: string) => void;
  onMessage: (msg: DeltaWsObL1Message) => void;
  onReconnect: () => void;
}

export class DeltaWebSocketClient {
  private ws: WebSocket | null = null;
  private callbacks: DeltaWsCallbacks;
  private subscribedSymbols: string[] = [];
  private sentSymbols = new Set<string>();
  private intentionallyClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private lastMsgAt = 0;
  private lastStatus: ConnectionStatus = 'DISCONNECTED';

  constructor(callbacks: DeltaWsCallbacks) {
    this.callbacks = callbacks;
  }

  public get lastMessageTime(): number {
    return this.lastMsgAt;
  }

  public get topicCount(): number {
    return this.subscribedSymbols.length;
  }

  public connect(symbols: string[]): void {
    const next = [...new Set(symbols)];
    this.intentionallyClosed = false;

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.updateSubscriptions(next);
      } else {
        this.subscribedSymbols = next;
      }
      return;
    }

    this.subscribedSymbols = next;
    this.openSocket();
  }

  public updateSubscriptions(symbols: string[]): void {
    const next = [...new Set(symbols)];
    const nextSet = new Set(next);
    this.subscribedSymbols = next;

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const toUnsub: string[] = [];
    const toSub: string[] = [];
    for (const s of this.sentSymbols) {
      if (!nextSet.has(s)) {
        toUnsub.push(s);
        this.sentSymbols.delete(s);
      }
    }
    for (const s of next) {
      if (!this.sentSymbols.has(s)) {
        toSub.push(s);
        this.sentSymbols.add(s);
      }
    }

    if (toUnsub.length > 0) {
      this.sendJson({
        type: 'unsubscribe',
        payload: {
          channels: [{ name: 'ob_l1', symbols: toUnsub }],
        },
      });
    }
    if (toSub.length > 0) {
      this.sendJson({
        type: 'subscribe',
        payload: {
          channels: [{ name: 'ob_l1', symbols: toSub }],
        },
      });
    }
  }

  public close(): void {
    this.intentionallyClosed = true;
    this.clearTimers();
    this.sentSymbols.clear();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client closed');
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
    this.emitStatus('DISCONNECTED');
  }

  private emitStatus(status: ConnectionStatus, error?: string): void {
    this.lastStatus = status;
    this.callbacks.onStatus(status, error);
  }

  private openSocket(): void {
    this.clearTimers();
    this.sentSymbols.clear();
    this.emitStatus(this.reconnectAttempts > 0 ? 'RECONNECTING' : 'CONNECTING');

    try {
      const ws = new WebSocket(DELTA_WS_URL);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.reconnectAttempts = 0;
        this.lastMsgAt = Date.now();
        this.emitStatus('LIVE');

        // Request server heartbeats (Delta official WS pattern)
        this.sendJson({ type: 'enable_heartbeat' });
        this.sendSubscriptions();
        this.startHeartbeatMonitor();
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        this.lastMsgAt = Date.now();
        try {
          const data = JSON.parse(String(event.data)) as DeltaWsObL1Message;
          if (!data || typeof data !== 'object') return;
          if (data.type === 'heartbeat' || data.type === 'subscriptions' || data.type === 'pong') {
            return;
          }
          if (data.type === 'ob_l1' || data.sy || data.symbol) {
            if (this.lastStatus !== 'LIVE') {
              this.reconnectAttempts = 0;
              this.emitStatus('LIVE');
            }
            this.callbacks.onMessage(data);
          }
        } catch {
          // ignore malformed non-JSON frame
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        this.emitStatus('RECONNECTING', 'Delta WebSocket stream error');
      };

      ws.onclose = (event) => {
        if (this.ws !== ws) return;
        this.clearTimers();
        this.ws = null;
        this.sentSymbols.clear();
        if (this.intentionallyClosed) {
          this.emitStatus('DISCONNECTED');
          return;
        }
        this.scheduleReconnect(`Delta WS closed (code ${event.code})`);
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to open Delta WebSocket';
      this.scheduleReconnect(message);
    }
  }

  private sendSubscriptions(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.subscribedSymbols.length === 0) return;

    // Subscribe in modest chunks to avoid frame size limits
    const chunkSize = 40;
    for (let i = 0; i < this.subscribedSymbols.length; i += chunkSize) {
      const chunk = this.subscribedSymbols.slice(i, i + chunkSize);
      for (const s of chunk) this.sentSymbols.add(s);
      this.sendJson({
        type: 'subscribe',
        payload: {
          channels: [{ name: 'ob_l1', symbols: chunk }],
        },
      });
    }
  }

  private startHeartbeatMonitor(): void {
    this.heartbeatTimer = window.setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const idleMs = Date.now() - this.lastMsgAt;
      if (idleMs > 45_000) {
        // Reconnect if silent too long
        try {
          this.ws.close(4000, 'Heartbeat timeout');
        } catch {
          // ignore
        }
      }
    }, 10_000);
  }

  private scheduleReconnect(reason: string): void {
    this.reconnectAttempts += 1;
    const delay = Math.min(30_000, 1000 * Math.pow(1.7, Math.min(this.reconnectAttempts, 8)));
    this.callbacks.onStatus('RECONNECTING', reason);
    this.callbacks.onReconnect();

    this.reconnectTimer = window.setTimeout(() => {
      if (!this.intentionallyClosed) {
        this.openSocket();
      }
    }, delay);
  }

  private sendJson(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
