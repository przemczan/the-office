import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { SetShelfToolSites, ShelfTool, ShelfToolSite } from "@the-office/contracts";
import { Alert, Button, FoldButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { setShelfToolSites, shelfToolQueries } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { allowedSites, openLimits, sentToWords, waysOpenWords } from "./named-sites.ts";
import { OpenLimitList, SiteRow } from "./site-rows.tsx";
import { useToolChange } from "./use-tool-change.ts";

/** The most refused sites the tab names; the record has the rest. */
const REFUSED_SITES_SHOWN = 5;

/** The Access tab's Where it can send things, over the home network's own row. */
export function WhereItCanSend({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const { versionInUse, waitingVersion, access, sites } = tool;
  if (versionInUse === null) {
    return (
      <p>
        No version is in use yet, so it can't send anything anywhere.
        {waitingVersion !== null &&
          ` The review of version ${waitingVersion} shows where it could.`}
      </p>
    );
  }
  const asksForHome = access.some(({ key }) => key === "reach-home-network");
  return (
    <>
      {sites === null ? (
        <p>
          Any address on the internet, through The Office's server, as it names no sites. So there
          is nothing to allow for it. The Office itself and its workstation are never reachable.
        </p>
      ) : (
        <NamedSites tool={tool} version={versionInUse} sites={sites} />
      )}
      {!asksForHome && (
        <p>Version {versionInUse} doesn't ask for your home network, so it can't reach it.</p>
      )}
    </>
  );
}

/** The sites a held tool names, each allowed or not from its next request on. */
function NamedSites({
  tool,
  version,
  sites,
}: {
  readonly tool: ShelfTool;
  /** The version in use. */
  readonly version: number;
  readonly sites: readonly ShelfToolSite[];
}): ReactNode {
  const setting = useToolChange(tool.id, (change: SetShelfToolSites) =>
    setShelfToolSites(tool.id, change),
  );
  const changing = setting.isPending ? setting.variables : undefined;
  const allowed = allowedSites(tool) ?? [];
  const namesNone = tool.versions.find(({ number }) => number === version)?.sites === null;
  const limits = openLimits(
    tool.access.filter((row) => row.setting !== "off"),
    allowed,
  );
  return (
    <>
      <p>It can send things to {sentToWords(allowed).where}.</p>
      {setting.error && <RefusalAlert title="Its sites weren't changed" error={setting.error} />}
      {sites.length > 0 && (
        <ul className="tool-access-rows">
          {sites.map(({ site, reason, allowed: isAllowed }) => (
            <SiteRow
              key={site}
              site={site}
              reason={reason}
              allowed={
                changing && "site" in changing && changing.site === site
                  ? changing.allowed
                  : isAllowed
              }
              onChange={(allow) => {
                // This site alone: another user may have set the others since they were read.
                if (!setting.isPending) setting.mutate({ version, site, allowed: allow });
              }}
            />
          ))}
        </ul>
      )}
      {namesNone && (
        <Alert
          tone="warning"
          title={`Version ${version} names no sites`}
          action={
            <Button
              size="sm"
              variant="secondary"
              loading={changing !== undefined && "sites" in changing}
              disabled={setting.isPending}
              onClick={() => setting.mutate({ version, sites: null })}
            >
              Allow the whole internet
            </Button>
          }
        >
          It is held to the sites of before. With the whole internet allowed, it could send what
          earlier versions read and saved anywhere.
        </Alert>
      )}
      <RefusedSites toolId={tool.id} />
      {limits.length > 0 && <WhatStaysOpen limits={limits} />}
    </>
  );
}

function RefusedSites({ toolId }: { readonly toolId: string }): ReactNode {
  const { data } = useQuery(shelfToolQueries.refusedSites(toolId));
  if (!data || data.sites.length === 0) return null;
  const more = data.sites.length - REFUSED_SITES_SHOWN;
  return (
    <p>
      Refused in the last 7 days:{" "}
      {data.sites
        .slice(0, REFUSED_SITES_SHOWN)
        .map(({ site, times }) => `${site}, ${times === 1 ? "once" : `${times} times`}`)
        .join("; ")}
      {more > 0 && `; and ${more} more`}.{" "}
      <Link to="/tools/$toolId/record" params={{ toolId }}>
        Open the record
      </Link>
    </p>
  );
}

function WhatStaysOpen({ limits }: { readonly limits: readonly string[] }): ReactNode {
  const [unfolded, setUnfolded] = useState(false);
  return (
    <div className="tool-stays-open">
      <FoldButton unfolded={unfolded} onClick={() => setUnfolded(!unfolded)}>
        {waysOpenWords(limits.length)}
      </FoldButton>
      {unfolded && <OpenLimitList limits={limits} />}
    </div>
  );
}
