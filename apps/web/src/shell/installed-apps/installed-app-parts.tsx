import type {
  InstalledAppHealth,
  InstalledAppMark,
  InstalledAppSummary,
} from "@the-office/contracts";
import { Badge, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { SERVER_STATE_BADGES } from "../server-words.ts";
import { HEALTH_WORDS, MARK_WORDS } from "./installed-app-words.ts";
import "./installed-app-parts.css";

/** Production, solid as people rely on it, or Test. */
export function InstalledAppMarkBadge({ mark }: { readonly mark: InstalledAppMark }): ReactNode {
  return (
    <span className={`installed-app-mark is-${mark}`}>
      <Badge size="sm" tone="neutral">
        {MARK_WORDS[mark]}
      </Badge>
    </span>
  );
}

/** Healthy, Unhealthy or Not known: its mark and its word. */
export function InstalledAppHealthMark({
  health,
}: {
  readonly health: InstalledAppHealth;
}): ReactNode {
  const { label, icon } = HEALTH_WORDS[health];
  return (
    <span className={`installed-app-health is-${health}`}>
      <Icon name={icon} size={14} />
      {label}
    </span>
  );
}

/**
 * The health as last read; while its Server can't be talked to, the Server's state instead, as that
 * health may have gone since (spec §2.18, "What an Installed app shows").
 */
export function InstalledAppHealthNow({ app }: { readonly app: InstalledAppSummary }): ReactNode {
  const { server, status } = app;
  if (server.state === "reachable") {
    return <InstalledAppHealthMark health={status?.health ?? "not-known"} />;
  }
  const { label, tone } = SERVER_STATE_BADGES[server.state];
  return (
    <Badge size="sm" tone={tone}>
      {label}
    </Badge>
  );
}
