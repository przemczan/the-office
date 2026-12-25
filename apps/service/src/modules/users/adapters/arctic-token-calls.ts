import {
  ArcticFetchError,
  OAuth2RequestError,
  UnexpectedErrorResponseBodyError,
  UnexpectedResponseError,
  type OAuth2Tokens,
} from "arctic";
import {
  ANSWERED,
  failedCall,
  outcomeOfError,
  outcomeOfHttp,
  type CallOutcome,
} from "../../../platform/external-calls/call-outcome.js";
import type { ExternalOperation } from "../../../platform/external-calls/external-call-names.js";
import type { ExternalCalls } from "../../../platform/external-calls/external-calls.js";

/** Runs `arctic`'s request for tokens as a call to the sign-in provider, its errors unchanged. */
export function requestTokens(
  externalCalls: ExternalCalls,
  operation: ExternalOperation<"Sign-in provider">,
  request: () => Promise<OAuth2Tokens>,
): Promise<OAuth2Tokens> {
  return externalCalls.run({ service: "Sign-in provider", operation }, async (sayOutcome) => {
    try {
      return await request();
    } catch (error) {
      sayOutcome(outcomeOfArcticError(error));
      throw error;
    }
  });
}

/** How a token request that threw counts: a refused code is an answer. */
export function outcomeOfArcticError(error: unknown): CallOutcome {
  if (error instanceof OAuth2RequestError) {
    // arctic drops the status; this is the code of a 401 (RFC 6749 5.2).
    return error.code === "invalid_client" ? failedCall("refused sign-in") : ANSWERED;
  }
  if (error instanceof ArcticFetchError) return outcomeOfError(error.cause);
  if (
    error instanceof UnexpectedResponseError ||
    error instanceof UnexpectedErrorResponseBodyError
  ) {
    return outcomeOfHttp({ status: error.status, headers: new Headers() });
  }
  return outcomeOfError(error);
}
