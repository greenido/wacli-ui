import { execWacli } from './commands.js';
import { wacliSupports } from './capabilities.js';
import { sleep } from './store-lock.js';
import { logger } from '../logger.js';
import type { SyncTransportHealth } from '../types.js';

/**
 * Whether the running sync daemon's WhatsApp connection still answers
 * (`wacli sync health`, wacli 0.28+).
 *
 * The daemon's own "connected" event says it connected once. A connection can
 * die afterwards without the daemon noticing for minutes: it stays up, holds
 * the store, reports itself connected, and messages stop arriving. The probe
 * asks the daemon to round-trip WhatsApp over that very connection, without
 * opening a session of its own and outside the send queue.
 */

/** How long one answer is reused: every open tab polls health on its own timer. */
export const TRANSPORT_PROBE_TTL_MS = 30_000;

/**
 * Failed probes in a row before the connection is reported dead. wacli bounds
 * a probe at 5s, and one slow round trip on a busy network is not an outage.
 */
export const TRANSPORT_FAILURES_TO_REPORT = 2;

/** How long to let a daemon that has just connected open its socket. */
const SOCKET_GRACE_MS = 300;

interface RawSyncHealth {
  connection_generation?: number;
  scope?: string;
}

export interface TransportProbeOptions {
  /** Whether the daemon says it is connected; nothing to probe otherwise. */
  daemonConnected: boolean;
  /** Skip the cache, for an operator's explicit re-check. */
  fresh?: boolean;
}

export class TransportHealthProbe {
  private last: SyncTransportHealth | null = null;
  private lastAt = 0;
  private failuresInARow = 0;
  private inFlight: Promise<SyncTransportHealth | null> | null = null;

  constructor(private readonly run: (args: string[]) => Promise<RawSyncHealth> = defaultRun) {}

  /**
   * The latest verdict, probing again when the cached one is stale. Null when
   * there is nothing to say: no connected daemon, or a wacli without the probe.
   */
  async check(options: TransportProbeOptions): Promise<SyncTransportHealth | null> {
    if (!options.daemonConnected) {
      // A reconnect starts a new connection, so old failures say nothing about it.
      this.reset();
      return null;
    }
    if (!options.fresh && this.last && Date.now() - this.lastAt < TRANSPORT_PROBE_TTL_MS) {
      return this.last;
    }
    if (this.inFlight) return this.inFlight;

    this.inFlight = this.probe().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  reset(): void {
    this.last = null;
    this.lastAt = 0;
    this.failuresInARow = 0;
  }

  /**
   * The daemon says it is connected a moment before it opens the socket this
   * asks over, and that very event is what makes every tab poll. One more try
   * covers the gap; a socket still missing after it is a real failure.
   */
  private async askDaemon(): Promise<RawSyncHealth> {
    try {
      return await this.run(['sync', 'health']);
    } catch (err) {
      if (!(err instanceof Error) || !err.message.includes('send delegate unavailable')) throw err;
      await sleep(SOCKET_GRACE_MS);
      return this.run(['sync', 'health']);
    }
  }

  private async probe(): Promise<SyncTransportHealth | null> {
    if (!(await wacliSupports('syncHealth'))) return null;

    const checkedAt = new Date().toISOString();
    try {
      const raw = await this.askDaemon();
      this.failuresInARow = 0;
      this.last = {
        healthy: true,
        checkedAt,
        connectionGeneration: typeof raw?.connection_generation === 'number' ? raw.connection_generation : null,
        error: null,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.failuresInARow += 1;
      const healthy = this.failuresInARow < TRANSPORT_FAILURES_TO_REPORT;
      logger[healthy ? 'info' : 'warn']('process', 'Sync transport probe failed', {
        failuresInARow: this.failuresInARow,
        err: error,
      });
      // One failure keeps the last good answer's verdict; the error still shows.
      this.last = { healthy, checkedAt, connectionGeneration: null, error };
    }
    this.lastAt = Date.now();
    return this.last;
  }
}

function defaultRun(args: string[]): Promise<RawSyncHealth> {
  // Read-only: the probe writes nothing and the daemon answers it over its socket.
  return execWacli<RawSyncHealth>(args, { timeoutMs: 8_000, lockRetryAttempts: 1 });
}
