import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useMatchRoute, useNavigate, useParams } from "@tanstack/react-router";
import { SWITCH_OFF_SHELF_TOOL_ACTION, type ShelfTool } from "@the-office/contracts";
import { Button, EmptyState, Icon, IconButton, Tabs, usePhone } from "@the-office/ui";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { ApiError, callOfficeAction } from "../../api/api-client.ts";
import { SHELF_TOOLS, shelfToolQueries } from "../../api/shelf-tools.ts";
import { FloatingMenu } from "../../shell/floating-menu.tsx";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { ToolMark } from "../../shell/tool-mark.tsx";
import { draftAbout, useAskForATool } from "./ask-for-a-tool.ts";
import { NameAndIconDialog } from "./name-and-icon-dialog.tsx";
import { OpenToolContext } from "./open-tool-context.ts";
import { RemoveToolDialog } from "./remove-tool-dialog.tsx";
import { ReviewInAddress } from "./review-dialog.tsx";
import { ToolBadge } from "./tool-badge.tsx";
import "./tool-shelf.css";

const TOOL_TAB = "/tools/$toolId";
const VERSIONS_TAB = "/tools/$toolId/versions";
const RECORD_TAB = "/tools/$toolId/record";
const TABS = [
  { value: TOOL_TAB, label: "Tool" },
  { value: VERSIONS_TAB, label: "Versions" },
  { value: RECORD_TAB, label: "Record" },
  { value: "/tools/$toolId/access", label: "Access" },
  { value: "/tools/$toolId/data", label: "Data" },
] as const;
type TabAddress = (typeof TABS)[number]["value"];

/** An open tool (spec screens/tool-shelf.md): its head and tabs, or in full screen its bar alone. */
export function OpenToolPage(): ReactNode {
  const { toolId } = useParams({ from: "/tools/$toolId" });
  const { data: tool, error } = useQuery(shelfToolQueries.one(toolId));
  const gone = error instanceof ApiError && error.status === 404;
  usePageHeading({
    title: "Tool shelf",
    crumb: gone ? undefined : tool?.name,
    back: { label: "Tool shelf", to: "/tools" },
  });
  if (gone) return <NotOnTheShelf toolId={toolId} />;
  if (tool) return <OpenTool key={tool.id} tool={tool} />;
  if (error) {
    return (
      <div className="tool-shelf">
        <RefusalAlert title="The tool can't be read" error={error} />
      </div>
    );
  }
  return null;
}

function NotOnTheShelf({ toolId }: { readonly toolId: string }): ReactNode {
  const removed = useQuery(shelfToolQueries.removed()).data?.tools;
  const isRemoved = removed?.some(({ id }) => id === toolId) ?? false;
  return (
    <div className="tool-shelf">
      <EmptyState
        icon="wrench"
        title="This tool isn't on the shelf any more."
        action={isRemoved && <Link to="/tools/removed">Removed tools</Link>}
      />
    </div>
  );
}

function OpenTool({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const matchRoute = useMatchRoute();
  const tab =
    TABS.find(({ value }) => matchRoute({ to: value, fuzzy: value !== TOOL_TAB }) !== false)
      ?.value ?? TOOL_TAB;
  const [askedFullScreen, setFullScreen] = useState(false);
  const [leftFullScreen, setLeftFullScreen] = useState(false);
  const fullScreen = askedFullScreen && tab === TOOL_TAB;
  // Going back to another tab leaves it for good, as only the tool's page has it.
  if (askedFullScreen && !fullScreen) setFullScreen(false);
  useWholeWindow(fullScreen);
  return (
    <OpenToolContext value={tool}>
      <div className="open-tool">
        {fullScreen ? (
          <FullScreenBar
            tool={tool}
            onLeave={() => {
              setFullScreen(false);
              setLeftFullScreen(true);
            }}
          />
        ) : (
          <div className="open-tool-top">
            <ToolHead
              tool={tool}
              fullScreen={
                tab === TOOL_TAB
                  ? {
                      onEnter: () => setFullScreen(true),
                      focused: leftFullScreen,
                      onBlur: () => setLeftFullScreen(false),
                    }
                  : undefined
              }
            />
            <ToolTabs tool={tool} open={tab} />
          </div>
        )}
        {/* Always this child, so the tool's frame never loads again as full screen comes and goes. */}
        <Outlet />
        <ReviewInAddress />
      </div>
    </OpenToolContext>
  );
}

/**
 * Gives the page the whole window while `on`, the shell around it hidden (tool-shelf.css). The page
 * stays where it is in the document, as moving a frame loads it again.
 */
function useWholeWindow(on: boolean): void {
  useLayoutEffect(() => {
    if (!on) return;
    const { dataset } = document.documentElement;
    dataset["pageFillsWindow"] = "";
    return () => {
      delete dataset["pageFillsWindow"];
    };
  }, [on]);
}

function FullScreenBar({
  tool,
  onLeave,
}: {
  readonly tool: ShelfTool;
  readonly onLeave: () => void;
}): ReactNode {
  return (
    <div
      className="tool-full-bar"
      role="group"
      aria-label="Full screen"
      onKeyDown={(event) => {
        if (event.key === "Escape") onLeave();
      }}
    >
      <b>{tool.name}</b>
      <span>a tool on your Tool shelf</span>
      <button type="button" autoFocus onClick={onLeave}>
        <Icon name="minimize-2" size={14} />
        Leave full screen
      </button>
    </div>
  );
}

function ToolTabs({
  tool,
  open,
}: {
  readonly tool: ShelfTool;
  readonly open: TabAddress;
}): ReactNode {
  const navigate = useNavigate();
  const requests = useQuery(shelfToolQueries.requests(tool.id)).data?.requests.length ?? 0;
  const counts: Partial<Record<TabAddress, number>> = {
    [VERSIONS_TAB]: tool.waitingVersion === null ? 0 : 1,
    [RECORD_TAB]: requests,
  };
  return (
    <div className="tool-tabs" role="group" aria-label={tool.name}>
      <Tabs
        tabs={TABS.map((tab) => {
          const count = counts[tab.value] ?? 0;
          return count > 0 ? { ...tab, count } : tab;
        })}
        value={open}
        onChange={(value) => {
          const chosen = TABS.find((tab) => tab.value === value);
          if (chosen) void navigate({ to: chosen.value, params: { toolId: tool.id } });
        }}
      />
    </div>
  );
}

interface FullScreenButton {
  readonly onEnter: () => void;
  /** Takes the focus as it shows, as the bar that had it is gone once full screen is left. */
  readonly focused: boolean;
  readonly onBlur: () => void;
}

function ToolHead({
  tool,
  fullScreen,
}: {
  readonly tool: ShelfTool;
  /** Left out where the tool's page isn't shown. */
  readonly fullScreen: FullScreenButton | undefined;
}): ReactNode {
  const phone = usePhone();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<"name-and-icon" | "remove">();
  const { person, ask, asking, error: askingError } = useAskForATool();
  const askForAChange = (): void => ask(draftAbout(tool));
  const switchingOff = useMutation({
    mutationFn: () => callOfficeAction(SWITCH_OFF_SHELF_TOOL_ACTION, { toolId: tool.id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
  const on = tool.state === "on";
  return (
    <>
      <header className="tool-head">
        <ToolMark tool={tool} size="head" />
        <div className="tool-head-title">
          <h2>{tool.name}</h2>
          <ToolBadge tool={tool} />
        </div>
        {!phone && person && (
          <Button
            variant="secondary"
            iconLeft={<Icon name="message-circle" size={15} />}
            loading={asking}
            onClick={askForAChange}
          >
            Ask for a change
          </Button>
        )}
        {!phone && on && (
          <Button
            variant="secondary"
            loading={switchingOff.isPending}
            onClick={() => switchingOff.mutate()}
          >
            Switch off
          </Button>
        )}
        {on && fullScreen && (
          <IconButton
            icon={<Icon name="maximize-2" size={15} />}
            label="Full screen"
            autoFocus={fullScreen.focused}
            onBlur={fullScreen.onBlur}
            onClick={fullScreen.onEnter}
          />
        )}
        <FloatingMenu
          trigger={
            <IconButton icon={<Icon name="more-horizontal" size={16} />} label="More actions" />
          }
          items={[
            ...(phone && person ? [{ label: "Ask for a change", onSelect: askForAChange }] : []),
            ...(phone && on
              ? [{ label: "Switch off", onSelect: () => switchingOff.mutate() }]
              : []),
            { label: "Name and icon", onSelect: () => setOpen("name-and-icon") },
            {
              label: "Remove from the shelf",
              danger: true,
              onSelect: () => setOpen("remove"),
            },
          ]}
        />
      </header>
      {askingError && <RefusalAlert title="No new Thread" error={askingError} />}
      {switchingOff.error && (
        <RefusalAlert title={`${tool.name} wasn't switched off`} error={switchingOff.error} />
      )}
      {open === "name-and-icon" && (
        <NameAndIconDialog tool={tool} onClose={() => setOpen(undefined)} />
      )}
      {open === "remove" && <RemoveToolDialog tool={tool} onClose={() => setOpen(undefined)} />}
    </>
  );
}
