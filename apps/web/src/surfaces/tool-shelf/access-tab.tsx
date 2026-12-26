import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  TAKE_BACK_SHELF_TOOL_ACCESS_ACTION,
  type ShelfTool,
  type ShelfToolAccess,
  type ShelfToolAccessSetting,
  type ShelfToolProjects,
} from "@the-office/contracts";
import { Alert, Button, Card } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import {
  giveShelfToolAccess,
  setShelfToolProjects,
  SHELF_TOOLS,
  shelfToolQueries,
} from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { AccessRow } from "./access-row.tsx";
import { useOpenTool } from "./open-tool-context.ts";
import { ProjectsField } from "./projects-field.tsx";
import { isOfOffice, isReading, useOpenReview } from "./version-review.ts";

const SENDS_ANYWHERE = "It can send anything it reads anywhere on the internet";

/** The Access tab: what the version in use asks for, each change counting at once. */
export function AccessTab(): ReactNode {
  const tool = useOpenTool();
  const ofOffice = tool.access.filter(isOfOffice);
  const homeNetwork = tool.access.find((access) => !isOfOffice(access));
  const readsOffice = ofOffice.some((access) => isReading(access) && access.setting === "allowed");
  return (
    <div className="tool-tab-body">
      <Card title="What it may do in The Office">
        <div className="tool-card-parts">
          {tool.versionInUse === null ? (
            <NoVersionInUse waiting={tool.waitingVersion} />
          ) : ofOffice.length === 0 ? (
            <p>It asks for nothing of The Office.</p>
          ) : (
            <>
              {readsOffice && (
                <Alert tone="warning" title={SENDS_ANYWHERE}>
                  Set reading to Off if you wouldn't be fine with that.
                </Alert>
              )}
              <AccessRows tool={tool} version={tool.versionInUse} rows={ofOffice} />
              <ToolProjects tool={tool} />
            </>
          )}
        </div>
      </Card>
      <Card title="Internet and home network">
        <div className="tool-card-parts">
          <p>
            Any address on the internet, through The Office's server. Every tool may, so there is
            nothing to allow for it. The Office itself and its workstation are never reachable.
          </p>
          {homeNetwork && tool.versionInUse !== null ? (
            <>
              {homeNetwork.setting === "allowed" && !readsOffice && (
                <Alert tone="warning" title={SENDS_ANYWHERE}>
                  Set your home network to Off if you wouldn't be fine with that.
                </Alert>
              )}
              <AccessRows tool={tool} version={tool.versionInUse} rows={[homeNetwork]} />
            </>
          ) : (
            <p>
              {tool.versionInUse === null
                ? "No version is in use yet, so it can't reach your home network."
                : `Version ${tool.versionInUse} doesn't ask for your home network, so it can't reach it.`}
            </p>
          )}
        </div>
      </Card>
    </div>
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

function AccessRows({
  tool,
  version,
  rows,
}: {
  readonly tool: ShelfTool;
  /** The version in use, whose reasons show. */
  readonly version: number;
  readonly rows: readonly ShelfToolAccess[];
}): ReactNode {
  const setting = useChange(tool.id, ({ key, to }: AccessChange) =>
    to === "off"
      ? callOfficeAction(TAKE_BACK_SHELF_TOOL_ACCESS_ACTION, { toolId: tool.id, key })
      : giveShelfToolAccess(tool.id, { version, key, setting: to }),
  );
  return (
    <>
      {setting.error && <RefusalAlert title="Its access wasn't changed" error={setting.error} />}
      <ul className="tool-access-rows">
        {rows.map((access) => (
          <AccessRow
            key={access.key}
            asked={access}
            setting={
              setting.isPending && setting.variables.key === access.key
                ? setting.variables.to
                : access.setting
            }
            onChange={(to) => {
              if (!setting.isPending) setting.mutate({ key: access.key, to });
            }}
          />
        ))}
      </ul>
    </>
  );
}

interface AccessChange {
  readonly key: ShelfToolAccess["key"];
  readonly to: ShelfToolAccessSetting;
}

/** In which Projects it reads: a change counts at once, but for none picked, which can't be. */
function ToolProjects({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const [nonePicked, setNonePicked] = useState(false);
  const setting = useChange(tool.id, (projects: ShelfToolProjects) =>
    setShelfToolProjects(tool.id, projects),
  );
  const saved = setting.isPending ? setting.variables : tool.projects;
  return (
    <>
      {setting.error && <RefusalAlert title="Its Projects weren't changed" error={setting.error} />}
      <ProjectsField
        value={nonePicked ? [] : saved}
        noneWords={
          tool.projects === null
            ? "Until you do, it goes on with every Project."
            : "Until you do, it goes on with the ones it had."
        }
        onChange={(picked) => {
          if (setting.isPending) return;
          setNonePicked(picked?.length === 0);
          if (picked?.length !== 0) setting.mutate(picked && [...picked]);
        }}
      />
    </>
  );
}

/** A change of the tool's access, answered with the tool as it then is. */
function useChange<Change>(toolId: string, change: (to: Change) => Promise<ShelfTool>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async (answered) => {
      queryClient.setQueryData(shelfToolQueries.one(toolId).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
    // Another version may be in use since, which asks for something else.
    onError: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
}
