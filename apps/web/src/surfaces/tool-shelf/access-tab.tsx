import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  shelfToolAccessSettingSchema,
  type ShelfTool,
  type ShelfToolAccess,
  type ShelfToolAccessSetting,
} from "@the-office/contracts";
import { Alert, Card, SegmentedControl } from "@the-office/ui";
import type { ReactNode } from "react";
import { setShelfToolAccess, SHELF_TOOLS, shelfToolQueries } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useOpenTool } from "./open-tool-context.ts";

const SETTINGS = [
  { value: "off", label: "Off" },
  { value: "allowed", label: "Allowed" },
] as const;

/** The Access tab: what the version in use asks for, each change counting at once. */
export function AccessTab(): ReactNode {
  const tool = useOpenTool();
  const homeNetwork = tool.access.find(({ key }) => key === "reach-home-network");
  return (
    <div className="tool-tab-body">
      <Card title="Internet and home network">
        <div className="tool-card-parts">
          <p>
            Any address on the internet, through The Office's server. Every tool may, so there is
            nothing to allow for it. The Office itself and its workstation are never reachable.
          </p>
          {homeNetwork ? (
            <HomeNetworkAccess tool={tool} access={homeNetwork} />
          ) : (
            <p>
              Version {tool.versionInUse} doesn't ask for your home network, so it can't reach it.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}

function HomeNetworkAccess({
  tool,
  access,
}: {
  readonly tool: ShelfTool;
  readonly access: ShelfToolAccess;
}): ReactNode {
  const queryClient = useQueryClient();
  const setting = useMutation({
    mutationFn: (chosen: ShelfToolAccessSetting) =>
      setShelfToolAccess(tool.id, {
        version: tool.versionInUse,
        key: access.key,
        setting: chosen,
      }),
    onSuccess: async (answered) => {
      queryClient.setQueryData(shelfToolQueries.one(tool.id).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
    // Another version may be in use since, which asks for something else.
    onError: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
  return (
    <>
      {access.setting === "allowed" && (
        <Alert tone="warning" title="It can send anything it reads anywhere on the internet">
          Set your home network to Off if you wouldn't be fine with that.
        </Alert>
      )}
      {setting.error && <RefusalAlert title="Its access wasn't changed" error={setting.error} />}
      <div className="tool-access">
        <div className="tool-access-words">
          <b>Reach your home network</b>
          <p>
            Read from and send commands to any device there, such as a router, a meter or a server.
          </p>
          <p>
            <i>The tool says:</i> {access.reason}
          </p>
        </div>
        <div className="tool-access-setting" role="group" aria-label="Reach your home network">
          <SegmentedControl
            options={[...SETTINGS]}
            value={setting.isPending ? setting.variables : access.setting}
            onChange={(value) => {
              const chosen = shelfToolAccessSettingSchema.parse(value);
              if (!setting.isPending && chosen !== access.setting) setting.mutate(chosen);
            }}
          />
        </div>
      </div>
    </>
  );
}
