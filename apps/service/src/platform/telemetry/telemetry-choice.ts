import {
  DEFAULT_REQUEST_TRACES,
  type OwnGrafana,
  type SavedOwnGrafana,
  type SavedTelemetryChoice,
  type TelemetryChoice,
  type TelemetryHeader,
} from "@the-office/contracts";

// An HTTP header name is a token (RFC 9110 §5.6.2).
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
// A value may hold neither a line break nor a NUL, which would end the header.
const HEADER_VALUE_BREAK = /[\r\n\0]/;

/** The choice to save, or why it can't be, in the user's words. */
export type ChoiceToSave =
  | { readonly choice: TelemetryChoice; readonly problems?: undefined }
  | { readonly choice?: undefined; readonly problems: readonly string[] };

/**
 * Checks the choice the user sent and makes it the one to save: an own endpoint must be an http
 * or https URL and its headers valid; `headers` left out keeps the saved ones, and a header sent
 * with an empty value keeps the saved value of the header of that name. Its Grafana, kept alike:
 * left out keeps the saved one, `null` removes it, and an empty read token keeps the saved token.
 * `requestTraces` left out keeps the saved one too, from either place telemetry went to; Off has
 * none.
 */
export function choiceToSave(
  sent: TelemetryChoice,
  saved: TelemetryChoice | undefined,
): ChoiceToSave {
  if (sent.kind === "off") return { choice: sent };
  const savedRequestTraces = saved && saved.kind !== "off" ? saved.requestTraces : undefined;
  const requestTraces = sent.requestTraces ?? savedRequestTraces;
  const kept = requestTraces !== undefined && { requestTraces };
  if (sent.kind === "bundled-grafana") return { choice: { kind: sent.kind, ...kept } };
  const savedOwn = saved?.kind === "own-endpoint" ? saved : undefined;
  const savedHeaders = savedOwn?.headers ?? [];
  const endpoint = sent.endpoint.trim();
  const problems: string[] = [];
  if (!isHttpUrl(endpoint)) {
    problems.push(
      "The endpoint must be an http:// or https:// address, such as https://otlp.example.com.",
    );
  }
  const headers: TelemetryHeader[] = [];
  const names = new Set<string>();
  for (const header of sent.headers ?? savedHeaders) {
    const name = header.name.trim();
    if (!name) {
      problems.push("Every header needs a name.");
      continue;
    }
    if (!HEADER_NAME.test(name)) {
      problems.push(`“${name}” can't be a header's name: use letters, digits and - only.`);
      continue;
    }
    if (names.has(name.toLowerCase())) {
      problems.push(`The header ${name} is given twice.`);
      continue;
    }
    names.add(name.toLowerCase());
    const value =
      header.value === ""
        ? savedHeaders.find((each) => each.name.toLowerCase() === name.toLowerCase())?.value
        : header.value;
    if (value === undefined || value === "") {
      problems.push(`The header ${name} has no value.`);
    } else if (HEADER_VALUE_BREAK.test(value)) {
      problems.push(`The header ${name}'s value can't hold a line break.`);
    } else {
      headers.push({ name, value });
    }
  }
  const grafana =
    sent.grafana === undefined
      ? savedOwn?.grafana
      : sent.grafana === null
        ? undefined
        : grafanaToSave(sent.grafana, savedOwn?.grafana ?? undefined, problems);
  if (problems.length > 0) return { problems };
  return {
    choice: {
      kind: "own-endpoint",
      ...kept,
      endpoint,
      headers,
      ...(sent.timeoutMilliseconds !== undefined && {
        timeoutMilliseconds: sent.timeoutMilliseconds,
      }),
      ...(grafana && { grafana }),
    },
  };
}

/**
 * The own Grafana to save, adding why it can't be to `problems`: its read address an http or https
 * URL, kept without a trailing `/`; its read token, when sent empty, the saved one.
 */
function grafanaToSave(
  sent: OwnGrafana,
  saved: OwnGrafana | undefined,
  problems: string[],
): OwnGrafana | undefined {
  const readAddress = sent.readAddress.trim().replace(/\/+$/, "");
  const before = problems.length;
  if (!isHttpUrl(readAddress)) {
    problems.push(
      "The Grafana read address must be an http:// or https:// address, such as https://grafana.example.com.",
    );
  }
  const readToken = sent.readToken?.trim() || saved?.readToken;
  if (readToken !== undefined && HEADER_VALUE_BREAK.test(readToken)) {
    problems.push("The read token can't hold a line break.");
  }
  if (problems.length > before) return undefined;
  return { readAddress, ...(readToken !== undefined && { readToken }) };
}

/**
 * The saved choice as the browser may see it: its headers by name, never their values, and its
 * Grafana's read address with whether a read token is saved, never the token. A choice saved without
 * `requestTraces`, as every one before it existed, has the default.
 */
export function savedChoiceOf(saved: TelemetryChoice | undefined): SavedTelemetryChoice {
  if (saved === undefined || saved.kind === "off") return { kind: "off" };
  const requestTraces = saved.requestTraces ?? DEFAULT_REQUEST_TRACES;
  if (saved.kind === "bundled-grafana") return { kind: saved.kind, requestTraces };
  return {
    kind: "own-endpoint",
    requestTraces,
    endpoint: saved.endpoint,
    headerNames: (saved.headers ?? []).map((header) => header.name),
    ...(saved.timeoutMilliseconds !== undefined && {
      timeoutMilliseconds: saved.timeoutMilliseconds,
    }),
    ...(saved.grafana && { grafana: savedGrafanaOf(saved.grafana) }),
  };
}

function savedGrafanaOf(grafana: OwnGrafana): SavedOwnGrafana {
  return { readAddress: grafana.readAddress, hasReadToken: Boolean(grafana.readToken) };
}

function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}
