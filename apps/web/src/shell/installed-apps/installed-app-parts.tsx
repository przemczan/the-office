import type {
  InstalledAppHealth,
  InstalledAppMark,
  InstalledAppSummary,
} from "@the-office/contracts";
import { Badge, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { SERVER_STATE_BADGES } from "../server-words.ts";
import { appOfProjectWords, HEALTH_WORDS, MARK_WORDS } from "./installed-app-words.ts";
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

/** Full access, once it is on here and on the Server, or waiting for the Server's side. */
export function FullAccessBadge({
  app: { fullAccess },
}: {
  readonly app: Pick<InstalledAppSummary, "fullAccess">;
}): ReactNode {
  if (fullAccess === "off") return null;
  return (
    <Badge size="sm" tone={fullAccess === "on" ? "danger" : "warning"}>
      <span className="installed-app-full-access">
        <Icon name="lock-open" size={11} />
        {fullAccess === "on" ? "Full access" : "Full access waits for the Server"}
      </span>
    </Badge>
  );
}

/** The other apps whose Full access reaches this one too, a line each. */
export function ReachedWithFullAccess({
  app,
}: {
  readonly app: Pick<InstalledAppSummary, "reachedWithFullAccessBy">;
}): ReactNode {
  return app.reachedWithFullAccessBy.map((neighbour) => (
    <span key={neighbour.id} className="installed-app-reached">
      {appOfProjectWords(neighbour)} has Full access to this Server
    </span>
  ));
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
