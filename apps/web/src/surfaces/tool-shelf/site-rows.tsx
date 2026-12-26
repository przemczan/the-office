import type { ShelfToolNamedSite } from "@the-office/contracts";
import { Badge } from "@the-office/ui";
import type { ReactNode } from "react";
import { SettingRow, ToolSays } from "./setting-row.tsx";

/** A named site the user allows or not. */
export function SiteRow({
  site,
  reason,
  allowed,
  onChange,
}: {
  readonly site: string;
  /** Null for one the version in use doesn't name any more. */
  readonly reason: string | null;
  readonly allowed: boolean;
  readonly onChange: (allowed: boolean) => void;
}): ReactNode {
  return (
    <SettingRow
      title={`Send things to ${site}`}
      words={
        reason === null ? (
          <p>The version in use doesn't name it. An earlier one did.</p>
        ) : (
          <ToolSays reason={reason} />
        )
      }
      settings={["off", "allowed"]}
      value={allowed ? "allowed" : "off"}
      onChange={(setting) => onChange(setting === "allowed")}
    />
  );
}

/** The sites a tool reaches, each with its reason, and which of them are new. */
export function SiteList({
  sites,
  added,
}: {
  readonly sites: readonly ShelfToolNamedSite[];
  readonly added: readonly string[];
}): ReactNode {
  return (
    <ul className="tool-sites">
      {sites.map(({ site, reason }) => (
        <li key={site}>
          <code>{site}</code> {added.includes(site) && <Badge tone="info">New</Badge>}
          <small>{reason}</small>
        </li>
      ))}
    </ul>
  );
}

export function OpenLimitList({ limits }: { readonly limits: readonly string[] }): ReactNode {
  return (
    <ul className="tool-open-limits">
      {limits.map((limit) => (
        <li key={limit}>{limit}</li>
      ))}
    </ul>
  );
}
