export interface FixtureSiteOptions {
  /** Size of the /big page in bytes (default 300000). */
  bigBytes?: number;
  /** Delay of the /slow page in ms (default 1500). */
  slowMs?: number;
}

export interface FixtureSite {
  /** The internal site, http://127.0.0.1:<port>. */
  url: string;
  /** The same server under another host, http://localhost:<port>. */
  external: string;
  port: number;
  /** Requests so far per pathname (query ignored, HEAD counted). */
  hits(): Record<string, number>;
  close(): Promise<void>;
}

export function startFixtureSite(options?: FixtureSiteOptions): Promise<FixtureSite>;
