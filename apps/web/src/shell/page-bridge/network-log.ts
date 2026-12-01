import type { NetworkEntry, readNetworkParamsSchema } from "@the-office/contracts";
import type { z } from "zod";
import { newestFirstPage } from "./paging.ts";
import { redactedUrl } from "./redaction.ts";

const NETWORK_ENTRIES = 300;

type ReadParams = z.infer<typeof readNetworkParamsSchema>;

/** The page's requests as the browser's resource timing lists them: no bodies, no headers. */
export class NetworkLog {
  private entries: NetworkEntry[] = [];
  private next = 0;

  add(entry: PerformanceResourceTiming): void {
    this.entries.push({
      sequence: this.next++,
      url: redactedUrl(entry.name),
      initiatorType: entry.initiatorType,
      // responseStatus is 0 when the browser doesn't say, as for a cross-origin response.
      status: (entry as { responseStatus?: number }).responseStatus ?? 0,
      startedAtMs: Math.round(entry.startTime),
      durationMs: Math.round(entry.duration),
      transferSize: entry.transferSize ?? 0,
    });
    if (this.entries.length > NETWORK_ENTRIES) {
      this.entries.splice(0, this.entries.length - NETWORK_ENTRIES);
    }
  }

  read(params: ReadParams) {
    return newestFirstPage(this.entries, params);
  }
}

export const networkLog = new NetworkLog();

let observing = false;

/** Starts hearing resource timings, the ones before it included (`buffered`); once. */
export function observeNetwork(log: NetworkLog = networkLog): void {
  if (observing || typeof PerformanceObserver === "undefined") return;
  observing = true;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) log.add(entry as PerformanceResourceTiming);
    }).observe({ type: "resource", buffered: true });
  } catch {
    observing = false;
  }
}
