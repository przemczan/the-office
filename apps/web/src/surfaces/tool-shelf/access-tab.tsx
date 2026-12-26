import type { ShelfToolAccess } from "@the-office/contracts";
import { Alert, Button, Card, Icon } from "@the-office/ui";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { AccessGroup } from "./access-group.tsx";
import { accessGroupsOf, settingCountWords, type AccessGroupRows } from "./access-groups.ts";
import { AccessRows } from "./access-rows.tsx";
import { WhyItDoesntRun } from "./background-access.tsx";
import { siteCountWords } from "./named-sites.ts";
import { focusFirstNothingPicked, NothingPicked } from "./nothing-picked.tsx";
import { useOpenTool } from "./open-tool-context.ts";
import { PickProjectsDialog } from "./pick-projects-dialog.tsx";
import { rowsToPickFor, rowsWithNothingPicked, type PickTarget } from "./row-projects.ts";
import { isReading, stopOf, useOpenReview } from "./version-review.ts";
import { WhereItsFilesAre } from "./where-its-files-are.tsx";
import { WhereItCanSend } from "./where-it-can-send.tsx";

type GroupKey = AccessGroupRows["key"];

/** The Access tab: what the version in use asks for, in groups, each change counting at once. */
export function AccessTab(): ReactNode {
  const tool = useOpenTool();
  const { access, versionInUse } = tool;
  // Where it can send things always shows, as every tool may reach the internet.
  const groups = accessGroupsOf(access).filter(
    ({ key, rows }) => rows.length > 0 || key === "sends",
  );
  const [unfolded, setUnfolded] = useState<readonly GroupKey[]>(() => {
    const toFix = groups.find(
      (group) => hasNothingPicked(group) || (group.key === "runs" && stopOf(tool) !== undefined),
    );
    return toFix ? [toFix.key] : [];
  });
  const [picking, setPicking] = useState<PickTarget>();
  const shown = useRef<HTMLDivElement>(null);

  const leadToFirstNothingPicked = (): void => {
    const first = groups.find(hasNothingPicked);
    // A folded group can't take the focus, so it unfolds first.
    if (first) flushSync(() => setUnfolded((now) => [...now, first.key]));
    focusFirstNothingPicked(shown.current);
  };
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
        <AccessGroup
          key={group.key}
          group={group}
          also={group.key === "sends" ? siteCountWords(tool) : undefined}
          unfolded={unfolded.includes(group.key)}
          onFold={() =>
            setUnfolded((now) =>
              now.includes(group.key)
                ? now.filter((key) => key !== group.key)
                : [...now, group.key],
            )
          }
        >
          {group.key === "runs" && <WhyItDoesntRun tool={tool} />}
          {group.key === "sends" && <WhereItCanSend tool={tool} />}
          {versionInUse !== null && group.rows.length > 0 && (
            <AccessRows
              tool={tool}
              version={versionInUse}
              rows={group.rows}
              onPick={(row) => setPicking({ rows: [row], allRows: false })}
            />
          )}
          {group.key === "files" && <WhereItsFilesAre toolId={tool.id} />}
        </AccessGroup>
      ))}
      {picking && (
        <PickProjectsDialog
          toolId={tool.id}
          target={picking}
          onClose={() => setPicking(undefined)}
        />
      )}
    </div>
  );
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
