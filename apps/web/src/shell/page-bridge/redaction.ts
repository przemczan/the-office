/** What the page bridge never sends, or sends cut short (spec 2.16, "What the Agent sees"). */

/** The longest a query string's value shows in a URL. */
export const QUERY_VALUE_CHARACTERS = 12;
/** The longest a URL shows. */
export const URL_CHARACTERS = 300;

/** `text` cut to `limit` characters, with an ellipsis where it was cut. */
export function capped(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - 1))}…`;
}

/**
 * A URL as an Agent reads it: no credentials, no fragment, each query value cut short, so a token
 * in an address never leaves the page.
 */
export function redactedUrl(raw: string, base: string = currentHref()): string {
  try {
    const url = new URL(raw, base);
    url.username = "";
    url.password = "";
    url.hash = "";
    const search = [...url.searchParams].map(
      ([name, value]) =>
        `${encodeURIComponent(name)}=${encodeURIComponent(capped(value, QUERY_VALUE_CHARACTERS))}`,
    );
    return capped(
      `${url.origin}${url.pathname}${search.length > 0 ? `?${search.join("&")}` : ""}`,
      URL_CHARACTERS,
    );
  } catch {
    return capped(raw.split(/[?#]/)[0] ?? "", URL_CHARACTERS);
  }
}

/** The page's route: its path and its query string with values cut short. */
export function redactedRoute(location: Pick<Location, "pathname" | "search">): string {
  const search = [...new URLSearchParams(location.search)].map(
    ([name, value]) =>
      `${encodeURIComponent(name)}=${encodeURIComponent(capped(value, QUERY_VALUE_CHARACTERS))}`,
  );
  return capped(`${location.pathname}${search.length > 0 ? `?${search.join("&")}` : ""}`, 500);
}

/** Whether `element` is, or lies under, something the user marked `data-private`. */
export function isPrivate(element: Element): boolean {
  return element.closest("[data-private]") !== null;
}

/** Whether the element holds a value the bridge never reads: a password, or anything private. */
export function isSecretField(element: Element): boolean {
  return (element instanceof HTMLInputElement && element.type === "password") || isPrivate(element);
}

export const PRIVATE_MARK = "[private]";

/** JSON for app state data, with the values of secret-looking keys left out, cut to `limit`. */
export function safeJson(value: unknown, limit: number): string {
  const seen = new WeakSet<object>();
  try {
    const text = JSON.stringify(value, (key, each: unknown) => {
      if (/password|secret|token|api.?key|credential/i.test(key)) return "[redacted]";
      if (typeof each === "object" && each !== null) {
        if (seen.has(each)) return "[circular]";
        seen.add(each);
      }
      return each;
    });
    return capped(text ?? "undefined", limit);
  } catch {
    return "[not readable as JSON]";
  }
}

function currentHref(): string {
  return typeof location === "undefined" ? "http://localhost/" : location.href;
}
