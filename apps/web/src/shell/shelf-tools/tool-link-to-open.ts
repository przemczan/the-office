import { TOOL_PAGES_PATH } from "@the-office/contracts";

/** The address a tool's link opens, never The Office itself. */
export function linkToOpen(address: string): URL | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  return isOfTheOffice(url) ? undefined : url;
}

function isOfTheOffice(url: URL): boolean {
  const host = withoutLastDot(url.hostname);
  return (
    host === withoutLastDot(window.location.hostname) ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    // The URL parser writes each IPv4 address as four numbers, however it was given.
    /^(?:127\.\d+\.\d+\.\d+|0\.0\.0\.0)$/.test(host) ||
    /^\[::(?:1?|ffff:(?:7f[0-9a-f]{2}:[0-9a-f]{1,4}|0:0))\]$/.test(host) ||
    // The Office may answer at another name as well.
    url.pathname.startsWith(`${TOOL_PAGES_PATH}/`)
  );
}

function withoutLastDot(host: string): string {
  return host.replace(/\.$/, "");
}
