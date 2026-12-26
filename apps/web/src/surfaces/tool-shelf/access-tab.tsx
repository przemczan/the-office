import type { ShelfTool, ShelfToolProjects } from "@the-office/contracts";
import { Alert, Button, Card } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { setShelfToolProjects } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { AccessRows } from "./access-rows.tsx";
import { BackgroundAccess } from "./background-access.tsx";
import { useOpenTool } from "./open-tool-context.ts";
import { ProjectsField } from "./projects-field.tsx";
import { useToolChange } from "./use-tool-change.ts";
import { isOfOffice, isReading, useOpenReview } from "./version-review.ts";

const SENDS_ANYWHERE = "It can send anything it reads anywhere on the internet";

/** The Access tab: what the version in use asks for, each change counting at once. */
export function AccessTab(): ReactNode {
  const tool = useOpenTool();
  const ofOffice = tool.access.filter(isOfOffice);
  const homeNetwork = tool.access.find(({ key }) => key === "reach-home-network");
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
      <BackgroundAccess tool={tool} />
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

/** In which Projects it reads: a change counts at once, but for none picked, which can't be. */
function ToolProjects({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const [nonePicked, setNonePicked] = useState(false);
  const setting = useToolChange(tool.id, (projects: ShelfToolProjects) =>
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
