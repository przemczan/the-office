import type {
  FullAccessNeighbour,
  InstalledAppHealth,
  InstalledAppMark,
  InstalledAppSummary,
} from "@the-office/contracts";
import { momentWords } from "../time.ts";

// How an Installed app stands, wherever one is listed (spec §2.18).

export const MARK_WORDS: Readonly<Record<InstalledAppMark, string>> = {
  production: "Production",
  test: "Test",
};

export const HEALTH_WORDS: Readonly<
  Record<InstalledAppHealth, { readonly label: string; readonly icon: string }>
> = {
  healthy: { label: "Healthy", icon: "circle-check" },
  unhealthy: { label: "Unhealthy", icon: "circle-alert" },
  "not-known": { label: "Not known", icon: "circle-help" },
};

/** "NotHomeAlone, test-bench": an app named beside those of other Projects. */
export function appOfProjectWords({
  projectName,
  name,
}: Pick<FullAccessNeighbour, "projectName" | "name">): string {
  return `${projectName}, ${name}`;
}

/** "1.14.2 · read 14:31", from the last status that ran. */
export function readingWords({ status }: Pick<InstalledAppSummary, "status">): string {
  if (status === null) return "Not read yet";
  return `${status.version ?? "Version not known"} · read ${momentWords(status.readAt)}`;
}
