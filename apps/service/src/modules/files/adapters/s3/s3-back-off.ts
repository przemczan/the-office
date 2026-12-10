import type { RetryErrorInfo, RetryStrategyV2, RetryToken } from "@smithy/types";

// When the S3 client sends a request again (spec §2.17, "S3-compatible providers"): R2 allows one
// write a second to a key and answers a faster one 429, so a throttled request waits with an
// exponential back-off long enough to outlast that second; a request lost on the way or answered
// with a server error is sent again sooner, a few times only, so an unreachable provider fails
// fast. A client error is never sent again.

export interface BackOff {
  /** The wait before the first retry of a throttled request, doubled for each retry after it. */
  readonly firstThrottledDelayMs: number;
  /** How many times a throttled request is sent again before the client gives up. */
  readonly throttledRetries: number;
}

const DEFAULT_BACK_OFF: BackOff = { firstThrottledDelayMs: 1000, throttledRetries: 5 };

/** Retries of a request lost on the way or answered with a server error. */
const OTHER_RETRIES = 2;
const FIRST_OTHER_DELAY_MS = 100;
const LONGEST_DELAY_MS = 20_000;

interface BackOffToken extends RetryToken {
  readonly throttled: number;
  readonly other: number;
}

export class S3BackOff implements RetryStrategyV2 {
  constructor(private readonly backOff: BackOff = DEFAULT_BACK_OFF) {}

  acquireInitialRetryToken(): Promise<RetryToken> {
    return Promise.resolve(token(0, 0, 0));
  }

  refreshRetryTokenForRetry(
    tokenToRenew: RetryToken,
    errorInfo: RetryErrorInfo,
  ): Promise<RetryToken> {
    const { throttled, other } = tokenToRenew as BackOffToken;
    switch (errorInfo.errorType) {
      case "THROTTLING": {
        if (throttled >= this.backOff.throttledRetries) return giveUp();
        const delay = this.backOff.firstThrottledDelayMs * 2 ** throttled;
        return Promise.resolve(token(throttled + 1, other, delay));
      }
      case "TRANSIENT":
      case "SERVER_ERROR": {
        if (other >= OTHER_RETRIES) return giveUp();
        return Promise.resolve(token(throttled, other + 1, FIRST_OTHER_DELAY_MS * 2 ** other));
      }
      default:
        return giveUp();
    }
  }

  recordSuccess(): void {}
}

function token(throttled: number, other: number, delayMs: number): BackOffToken {
  return {
    throttled,
    other,
    getRetryCount: () => throttled + other,
    getRetryDelay: () => Math.min(delayMs, LONGEST_DELAY_MS),
  };
}

/** The SDK answers the request's last error when a refresh fails. */
function giveUp(): Promise<never> {
  return Promise.reject(new Error("No retries left."));
}
