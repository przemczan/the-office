import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type {
  ShelfTool,
  ShelfToolAccessKey,
  ShelfToolAccessSetting,
  ShelfToolVersion,
  ShelfToolWaitReason,
} from "@the-office/contracts";
import { Alert, Badge, Button, Dialog, Icon, TextButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { sharedTabQueries, stopSharingThisTab } from "../../api/page-bridge.ts";
import {
  keepShelfToolVersionUnused,
  SHELF_TOOLS,
  shelfToolQueries,
  startReviewedShelfToolVersion,
} from "../../api/shelf-tools.ts";
import { useThisTabsShare } from "../../shell/page-bridge/use-shared-tab.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import {
  filesChangedWords,
  shelfToolAccessWords,
  shelfToolLackWords,
} from "../../shell/shelf-tool-words.ts";
import { momentWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { ToolMark } from "../../shell/tool-mark.tsx";
import { AccessRow } from "./access-row.tsx";
import { DataToStartWith, useStartingData } from "./data-to-start-with.tsx";
import { filesTitle, VersionFiles } from "./files-dialog.tsx";
import { useOpenTool } from "./open-tool-context.ts";
import { ProjectsField, type PickedProjects } from "./projects-field.tsx";
import {
  allowedAlready,
  askedBeyond,
  isOfOffice,
  isReading,
  needsReview,
  startingSetting,
} from "./version-review.ts";

const STOP_SHARING = "Stop sharing this tab first";

/**
 * The review the address names (`?review=8`), over any tab of an open tool. A version that needs
 * none, as one in use since or no longer kept, opens nothing.
 */
export function ReviewInAddress(): ReactNode {
  const tool = useOpenTool();
  const { review } = useSearch({ strict: false });
  const navigate = useNavigate();
  const version = tool.versions.find(({ number }) => number === review);
  if (!version || !needsReview(tool, version)) return null;
  return (
    <ReviewDialog
      key={version.number}
      tool={tool}
      version={version}
      onClose={() =>
        void navigate({
          to: ".",
          search: (shown) => ({ ...shown, review: undefined }),
          replace: true,
          resetScroll: false,
        })
      }
    />
  );
}

type Choice = "as-set" | "without" | "keep";

/** Reviewing a version (spec screens/tool-shelf.md): what it asks for, and the user's choice of it. */
function ReviewDialog({
  tool,
  version,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [settings, setSettings] = useState<
    Partial<Record<ShelfToolAccessKey, ShelfToolAccessSetting>>
  >({});
  const [projects, setProjects] = useState<PickedProjects>(tool.projects);
  const [showsFiles, setShowsFiles] = useState(false);
  const starting = useStartingData(tool, version);
  const operated = useThisTabsShare()?.access === "read-and-write";

  const { number } = version;
  const first = tool.versionInUse === null;
  const asked = askedBeyond(tool, version).map((access) => ({
    ...access,
    setting: settings[access.key] ?? startingSetting(access.key),
  }));
  const already = allowedAlready(tool, version);
  const given = asked.filter(({ setting }) => setting !== "off");
  const giving = given.length;
  const asksProjects = first && version.asksFor.some(isOfOffice);
  const noProject = asksProjects && giving > 0 && projects?.length === 0;

  const choosing = useMutation({
    mutationFn: (choice: Choice) => {
      if (choice === "keep") return keepShelfToolVersionUnused(tool.id, number);
      return startReviewedShelfToolVersion(tool.id, number, {
        ...(choice === "as-set" && {
          access: Object.fromEntries(asked.map(({ key, setting }) => [key, setting])),
        }),
        ...(asksProjects && projects?.length !== 0 && { projects: projects && [...projects] }),
        ...(starting.chosen && { data: starting.chosen }),
      });
    },
    onSuccess: async (answered, choice) => {
      onClose();
      showToast(
        choice === "keep"
          ? `${tool.name} stays at version ${tool.versionInUse}.`
          : `${tool.name} opens as version ${number} now.`,
      );
      queryClient.setQueryData(shelfToolQueries.one(tool.id).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
    // The tool, its data or what is allowed may have changed since they were read.
    onError: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
  const chosen = choosing.isPending ? choosing.variables : undefined;
  const buttonToUse = (choice: Exclude<Choice, "keep">, words: string, why?: string): ReactNode => (
    <Button
      variant={choice === "as-set" ? "primary" : "secondary"}
      loading={chosen === choice || (choice === "as-set" && !starting.known)}
      disabled={operated || why !== undefined || choosing.isPending || !starting.known}
      title={operated ? `${STOP_SHARING}.` : why}
      onClick={() => choosing.mutate(choice)}
    >
      {words}
    </Button>
  );
  return (
    <Dialog
      size="medium"
      title={
        <span className="tool-review-title">
          <ToolMark tool={tool} size="head" />
          <span>
            {asked.length > 0 ? "Allow access" : `Review version ${number}`}{" "}
            <small>
              {tool.name}, version {number}
            </small>
          </span>
        </span>
      }
      unsavedChanges={false}
      stacksBarOnPhone
      step={
        showsFiles
          ? {
              content: <VersionFiles toolId={tool.id} version={number} />,
              actions: null,
              onCancel: () => setShowsFiles(false),
              takesWindow: { title: filesTitle(number), unsavedChanges: false },
            }
          : undefined
      }
      onClose={onClose}
      aboveBar={
        <>
          {choosing.error && (
            <div className="tool-review-refusal">
              <RefusalAlert title="Nothing was changed" error={choosing.error} />
            </div>
          )}
          {[...already, ...given].some(isReading) && <SendsAnywhere toolName={tool.name} />}
        </>
      }
      actions={
        <>
          {buttonToUse(
            "as-set",
            giving > 0 ? `Allow ${giving} and use version ${number}` : `Use version ${number}`,
            noProject ? "Pick at least one Project." : undefined,
          )}
          {giving > 0 && buttonToUse("without", "Use without it")}
          {tool.versionInUse !== null && (
            <Button
              variant="secondary"
              loading={chosen === "keep"}
              disabled={choosing.isPending}
              onClick={() => choosing.mutate("keep")}
            >
              Keep version {tool.versionInUse}
            </Button>
          )}
        </>
      }
    >
      <div className="dialog-stack">
        <OperatedTabAlert operated={operated} />
        <WhatChanged version={version} onShowFiles={() => setShowsFiles(true)} />
        {version.waitsFor.length > 0 && (
          <Alert title="Why it waits for you">
            {version.waitsFor.map((reason) => (
              <p key={reason.kind} className="tool-review-reason">
                {waitReasonWords(reason)}
              </p>
            ))}
          </Alert>
        )}
        <DataToStartWith version={number} starting={starting} disabled={choosing.isPending} />
        <section>
          <h3 className="tool-review-heading">{asksHeading(first, asked.length)}</h3>
          {asked.length > 0 && (
            <ul className="tool-access-rows">
              {asked.map((access) => (
                <AccessRow
                  key={access.key}
                  asked={access}
                  backgroundEvents={version.backgroundEvents}
                  setting={access.setting}
                  onChange={(setting) => {
                    if (!choosing.isPending) {
                      setSettings((now) => ({ ...now, [access.key]: setting }));
                    }
                  }}
                />
              ))}
            </ul>
          )}
        </section>
        {already.length > 0 && (
          <section>
            <h3 className="tool-review-heading">
              Allowed already <small>Change these on its Access tab</small>
            </h3>
            <div className="tool-review-badges">
              {already.map(({ key }) => (
                <Badge key={key}>{shelfToolAccessWords(key).title}</Badge>
              ))}
              {already.some(isOfOffice) && <Badge>{inProjectsWords(tool.projects)}</Badge>}
            </div>
          </section>
        )}
        {asksProjects && <ProjectsField value={projects} onChange={setProjects} />}
        <p className="tool-hint">
          Every tool may reach any address on the internet, but your home network only if you allow
          it, and The Office and its workstation never.
        </p>
      </div>
    </Dialog>
  );
}

function SendsAnywhere({ toolName }: { readonly toolName: string }): ReactNode {
  return (
    <div className="tool-review-warning" role="note">
      <Icon name="triangle-alert" size={16} />
      <span>
        <b>{toolName} can send anything it reads anywhere on the internet.</b> Allow it only if
        you'd be fine with that.
      </span>
    </div>
  );
}

/**
 * While an Agent may operate this tab, the service refuses to give access from this device. A share
 * of another tab of it isn't known here: the service's refusal says that one.
 */
function OperatedTabAlert({ operated }: { readonly operated: boolean }): ReactNode {
  const queryClient = useQueryClient();
  const stopping = useMutation({
    mutationFn: stopSharingThisTab,
    onSettled: () => queryClient.invalidateQueries({ queryKey: sharedTabQueries.list().queryKey }),
  });
  if (stopping.error) {
    return <RefusalAlert title="The share wasn't stopped" error={stopping.error} />;
  }
  if (!operated) return null;
  return (
    <Alert
      tone="danger"
      title={STOP_SHARING}
      action={
        <Button
          size="sm"
          variant="secondary"
          loading={stopping.isPending}
          onClick={() => stopping.mutate()}
        >
          Stop sharing
        </Button>
      }
    >
      An Agent may operate this tab, so access can't be given from it. Stopping reloads the tab
      once.
    </Alert>
  );
}

function WhatChanged({
  version: { changed, madeBy, madeAt, thread, filesChanged },
  onShowFiles,
}: {
  readonly version: ShelfToolVersion;
  readonly onShowFiles: () => void;
}): ReactNode {
  return (
    <div className="tool-review-changed">
      {changed}
      <small>
        By {madeBy}, {momentWords(madeAt)}
        {thread && (
          <>
            , in{" "}
            <Link to="." search={{ chat: thread.roleKey, thread: thread.threadId }}>
              its Thread
            </Link>
          </>
        )}{" "}
        · {filesChangedWords(filesChanged)} ·{" "}
        <TextButton onClick={onShowFiles}>Show its files</TextButton>
      </small>
    </div>
  );
}

function asksHeading(first: boolean, count: number): string {
  if (count > 0) return first ? "It asks for" : `It asks for ${count} more`;
  return first ? "It asks for nothing of The Office" : "It asks for nothing new";
}

function inProjectsWords(projects: ShelfTool["projects"]): string {
  if (projects === null) return "In every Project";
  return projects.length === 1 ? "In 1 Project" : `In ${projects.length} Projects`;
}

const EITHER = new Intl.ListFormat("en", { type: "disjunction" });

function waitReasonWords(reason: ShelfToolWaitReason): string {
  switch (reason.kind) {
    case "maker-lacks":
      return `The person who made it may not ${EITHER.format(reason.lacks.map(shelfToolLackWords))} themselves, and a tool they change could do it instead. So you look at it first.`;
    case "older-data":
      return `Using it was asked for by ${reason.by}. It reads an older shape of the saved data, and only you choose which data a version starts with.`;
    case "made-from-waiting":
      return `It was made from version ${reason.version}, which waited for you too.`;
  }
}
