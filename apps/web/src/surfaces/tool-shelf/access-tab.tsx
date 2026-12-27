import { useQuery } from "@tanstack/react-query";
import { shelfToolAccessEntry, type ShelfToolAccess } from "@the-office/contracts";
import { Alert, Button, Card, Icon } from "@the-office/ui";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { installedAppQueries } from "../../api/installed-apps.ts";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { AccessGroup } from "./access-group.tsx";
import { accessGroupsOf, settingCountWords, type AccessGroupRows } from "./access-groups.ts";
import { AccessRows } from "./access-rows.tsx";
import { WhyItDoesntRun } from "./background-access.tsx";
import { isReading, siteCountWords } from "./named-sites.ts";
import { focusFirstNothingPicked, NothingPicked } from "./nothing-picked.tsx";
import { useOpenTool } from "./open-tool-context.ts";
import { rowsWithNothingPicked } from "./own-choice.ts";
import { PickInstalledAppsDialog } from "./pick-installed-apps-dialog.tsx";
import { PickPeopleDialog } from "./pick-people-dialog.tsx";
import { PickProjectsDialog } from "./pick-projects-dialog.tsx";
import { takesInstalledApps, withAppsThere } from "./row-installed-apps.ts";
import { takesPeople, withPeopleThere } from "./row-people.ts";
import { rowsToPickFor, type PickTarget } from "./row-projects.ts";
import { secretCountWords, Secrets } from "./secrets.tsx";
import { DailyTokenLimit } from "./token-limit.tsx";
import { stopOf, useOpenReview } from "./version-review.ts";
import { WhereItsFilesAre } from "./where-its-files-are.tsx";
import { WhereItCanSend } from "./where-it-can-send.tsx";

type GroupKey = AccessGroupRows["key"] | "secrets";

/** The Access tab: what the version in use asks for, in groups, each change counting at once. */
export function AccessTab(): ReactNode {
  const tool = useOpenTool();
  const { versionInUse } = tool;
  const access = useRowsAsThere(tool.access);
  const usesTokens = access.some(({ key }) => shelfToolAccessEntry(key).needsTokenLimit);
  // Where it can send things always shows, as every tool may reach the internet, and the daily token
  // limit with any row that needs it.
  const groups = accessGroupsOf(access).filter(
    ({ key, rows }) => rows.length > 0 || key === "sends" || (key === "asks" && usesTokens),
  );
  const [unfolded, setUnfolded] = useState<readonly GroupKey[]>(() => {
    const toFix = groups.find(
      (group) => hasNothingPicked(group) || (group.key === "runs" && stopOf(tool) !== undefined),
    );
    if (toFix) return [toFix.key];
    return tool.secrets.some(({ set }) => set === null) ? ["secrets"] : [];
  });
  const [picking, setPicking] = useState<PickTarget>();
  const [pickingApps, setPickingApps] = useState<ShelfToolAccess>();
  const [pickingPeople, setPickingPeople] = useState<ShelfToolAccess>();
  const shown = useRef<HTMLDivElement>(null);

  const leadToFirstNothingPicked = (): void => {
    const first = groups.find(hasNothingPicked);
    // A folded group can't take the focus, so it unfolds first.
    if (first) flushSync(() => setUnfolded((now) => [...now, first.key]));
    focusFirstNothingPicked(shown.current);
  };
  const pickFor = (row: ShelfToolAccess): void => {
    if (takesInstalledApps(row.key)) setPickingApps(row);
    else if (takesPeople(row.key)) {
      // As saved: the row shown leaves out who can't be asked now, and they stay picked.
      setPickingPeople(tool.access.find(({ key }) => key === row.key));
    } else setPicking({ rows: [row], allRows: false });
  };
  const fold = (key: GroupKey): void =>
    setUnfolded((now) => (now.includes(key) ? now.filter((each) => each !== key) : [...now, key]));
  const toPickFor = rowsToPickFor(access);
  return (
    <div className="tool-tab-body" ref={shown}>
      {versionInUse === null ? (
        <Card title="What it may do in The Office">
          <div className="tool-card-parts">
            <NoVersionInUse waiting={tool.waitingVersion} />
          </div>
        </Card>
      ) : (
        <div className="tool-access-summary">
          {access.length === 0 ? (
            <span>It asks for nothing of The Office.</span>
          ) : (
            <span>
              <b>{settingCountWords(access)}.</b>{" "}
              {rowsWithNothingPicked(access).length > 0 && (
                <>
                  <NothingPicked rows={access} onLead={leadToFirstNothingPicked} />.
                </>
              )}
            </span>
          )}
          {toPickFor.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              iconLeft={<Icon name="folder-git-2" size={14} />}
              onClick={() => setPicking({ rows: toPickFor, allRows: true })}
            >
              Pick Projects for all rows
            </Button>
          )}
        </div>
      )}
      {tool.sites === null && <SendsAnywhere rows={access} />}
      {groups.map((group) => (
        <Fragment key={group.key}>
          {group.key === "sends" && versionInUse !== null && tool.secrets.length > 0 && (
            <AccessGroup
              title="Secrets"
              also={secretCountWords(tool.secrets)}
              unfolded={unfolded.includes("secrets")}
              onFold={() => fold("secrets")}
            >
              <Secrets tool={tool} version={versionInUse} />
            </AccessGroup>
          )}
          <AccessGroup
            title={group.title}
            rows={group.rows}
            also={group.key === "sends" ? siteCountWords(tool) : undefined}
            unfolded={unfolded.includes(group.key)}
            onFold={() => fold(group.key)}
          >
            {group.key === "runs" && <WhyItDoesntRun tool={tool} />}
            {group.key === "sends" && <WhereItCanSend tool={tool} />}
            {versionInUse !== null && group.rows.length > 0 && (
              <AccessRows tool={tool} version={versionInUse} rows={group.rows} onPick={pickFor} />
            )}
            {group.key === "asks" && <DailyTokenLimit tool={tool} />}
            {group.key === "files" && <WhereItsFilesAre toolId={tool.id} />}
          </AccessGroup>
        </Fragment>
      ))}
      {picking && (
        <PickProjectsDialog
          toolId={tool.id}
          target={picking}
          onClose={() => setPicking(undefined)}
        />
      )}
      {pickingApps && (
        <PickInstalledAppsDialog
          toolId={tool.id}
          row={pickingApps}
          onClose={() => setPickingApps(undefined)}
        />
      )}
      {pickingPeople && (
        <PickPeopleDialog
          toolId={tool.id}
          row={pickingPeople}
          onClose={() => setPickingPeople(undefined)}
        />
      )}
    </div>
  );
}

/**
 * The rows as they are once the Installed apps and the people are read: before that, all that was
 * picked counts.
 */
function useRowsAsThere(rows: readonly ShelfToolAccess[]): readonly ShelfToolAccess[] {
  const { data: apps } = useQuery({
    ...installedAppQueries.everywhere(),
    enabled: rows.some(({ installedApps }) => (installedApps?.length ?? 0) > 0),
  });
  const { data: known } = useQuery({
    ...shelfToolQueries.people(),
    enabled: rows.some(({ people }) => (people?.length ?? 0) > 0),
  });
  const withApps = apps ? withAppsThere(rows, apps) : rows;
  return known ? withPeopleThere(withApps, known.people) : withApps;
}

function hasNothingPicked({ rows }: AccessGroupRows): boolean {
  return rowsWithNothingPicked(rows).length > 0;
}

/** Over the groups, so a phone that folds them still shows it. */
function SendsAnywhere({ rows }: { readonly rows: readonly ShelfToolAccess[] }): ReactNode {
  const readings = rows.filter((row) => isReading(row) && row.setting !== "off");
  if (readings.length === 0) return null;
  const homeNetworkAlone = readings.every(({ key }) => key === "reach-home-network");
  return (
    <Alert tone="warning" title="It can send anything it reads anywhere on the internet">
      Set {homeNetworkAlone ? "your home network" : "reading"} to Off if you wouldn't be fine with
      that.
    </Alert>
  );
}

function NoVersionInUse({ waiting }: { readonly waiting: number | null }): ReactNode {
  const openReview = useOpenReview();
  if (waiting === null) return <p>No version is in use yet, so it may do nothing.</p>;
  return (
    <>
      <p>
        No version is in use yet, so it may do nothing. Version {waiting} waits for you, and its
        review shows what it asks for.
      </p>
      <div>
        <Button variant="secondary" onClick={() => openReview(waiting)}>
          Review
        </Button>
      </div>
    </>
  );
}
