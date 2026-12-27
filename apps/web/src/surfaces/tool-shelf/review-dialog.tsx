import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  shelfToolAccessEntry,
  type ShelfTool,
  type ShelfToolAccess,
  type ShelfToolAccessKey,
  type ShelfToolAccessSetting,
  type ShelfToolNamedSite,
  type ShelfToolRowProjects,
  type ShelfToolSchedule,
  type ShelfToolVersion,
  type ShelfToolWaitReason,
} from "@the-office/contracts";
import { Alert, Badge, Button, Dialog, Icon, TextButton, type DialogStep } from "@the-office/ui";
import { useRef, useState, type ReactNode } from "react";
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
  shelfToolLackWords,
  tokenCountWords,
} from "../../shell/shelf-tool-words.ts";
import { momentWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { ToolMark } from "../../shell/tool-mark.tsx";
import { accessGroupsOf } from "./access-groups.ts";
import { AccessRow } from "./access-row.tsx";
import { DataToStartWith, useStartingData } from "./data-to-start-with.tsx";
import { filesTitle, VersionFiles } from "./files-dialog.tsx";
import { focusFirstNothingPicked, NothingPicked } from "./nothing-picked.tsx";
import { InstalledAppsPicker } from "./installed-apps-picker.tsx";
import {
  isReading,
  openLimits,
  sentToWords,
  sitesWithVersion,
  waysOpenWords,
} from "./named-sites.ts";
import { useOpenTool } from "./open-tool-context.ts";
import { rowsWithNothingPicked } from "./own-choice.ts";
import { PeoplePicker } from "./people-picker.tsx";
import { ProjectsPicker } from "./projects-picker.tsx";
import { pickingAppsTitle, takesInstalledApps } from "./row-installed-apps.ts";
import { PICKING_PEOPLE_TITLE, takesPeople, withPeopleThere } from "./row-people.ts";
import {
  isNothing,
  NOTHING_PICKED,
  pickedNow,
  pickingTitle,
  rowsToPickFor,
  takesOfficeWide,
  takesProjects,
  type PickTarget,
} from "./row-projects.ts";
import { isSameSchedule, scheduleProblem, TIME_NOT_ADDED } from "./schedule-words.ts";
import { SecretsOfVersion } from "./secrets.tsx";
import { OpenLimitList, SiteList, SiteRow } from "./site-rows.tsx";
import { limitTyped, needTokenLimit, startingLimit } from "./token-limit-words.ts";
import { TokenLimitField } from "./token-limit.tsx";
import {
  allowedAlready,
  askedBeyond,
  needsReview,
  sitesBeyond,
  startingSetting,
  startingTimes,
} from "./version-review.ts";
import { ReviewedSchedule } from "./tool-schedule.tsx";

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

/** Picking open as a step of the review: for which rows, what they had and what is ticked now. */
interface PickingStep {
  readonly target: PickTarget;
  readonly before: ShelfToolRowProjects;
  readonly picked: ShelfToolRowProjects;
}

/** The same for the Installed apps of one row, by their ids, or its people, by their Roles' keys. */
interface PickingForRowStep {
  readonly row: ShelfToolAccessKey;
  readonly before: readonly string[];
  readonly picked: readonly string[];
}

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
  const [projects, setProjects] = useState<
    Partial<Record<ShelfToolAccessKey, ShelfToolRowProjects>>
  >({});
  const [installedApps, setInstalledApps] = useState<
    Partial<Record<ShelfToolAccessKey, readonly string[]>>
  >({});
  const [people, setPeople] = useState<Partial<Record<ShelfToolAccessKey, readonly string[]>>>({});
  // Undefined until the user changes it, so a newer limit is never written over by the one read here.
  const [changedLimit, setChangedLimit] = useState<string>();
  const [refusedSites, setRefusedSites] = useState<readonly string[]>([]);
  const [times, setTimes] = useState<ShelfToolSchedule>();
  const [timeTyped, setTimeTyped] = useState(false);
  const [picking, setPicking] = useState<PickingStep>();
  const [pickingApps, setPickingApps] = useState<PickingForRowStep>();
  const [pickingPeople, setPickingPeople] = useState<PickingForRowStep>();
  const shown = useRef<HTMLDivElement>(null);
  const whereItSends = useRef<HTMLElement>(null);
  const [showsFiles, setShowsFiles] = useState(false);
  const starting = useStartingData(tool, version);
  const operated = useThisTabsShare()?.access === "read-and-write";

  const { number } = version;
  const first = tool.versionInUse === null;
  const { data: askable } = useQuery({
    ...shelfToolQueries.people(),
    enabled: Object.values(people).some((picked) => picked.length > 0),
  });
  const chosenRows = askedBeyond(tool, version).map((access): ShelfToolAccess => ({
    ...access,
    setting: settings[access.key] ?? startingSetting(access),
    projects: takesProjects(access.key) ? (projects[access.key] ?? NOTHING_PICKED) : null,
    installedApps: takesInstalledApps(access.key) ? [...(installedApps[access.key] ?? [])] : null,
    people: takesPeople(access.key) ? [...(people[access.key] ?? [])] : null,
    givenBy: null,
  }));
  // Someone picked here may have stopped being askable since, which would refuse the whole review.
  const asked = askable ? withPeopleThere(chosenRows, askable.people) : chosenRows;
  const toPickFor = rowsToPickFor(asked);
  const already = allowedAlready(tool, version);
  const given = asked.filter(({ setting }) => setting !== "off");
  const pickedApps = given.flatMap(({ key, installedApps: picked }) =>
    picked === null ? [] : [[key, picked] as const],
  );
  const pickedPeople = given.flatMap(({ key, people: picked }) =>
    picked === null ? [] : [[key, picked] as const],
  );
  const needsLimit = needTokenLimit(given);
  const limitText = changedLimit ?? tokenCountWords(startingLimit(tool));
  const typedLimit = { limit: undefined, problem: undefined, ...limitTyped(limitText) };
  // Given as they show, so the tool runs at the times the user read.
  const timesToStart = startingTimes(tool, version);
  const schedule = given.some(({ key }) => key === "run-on-schedule")
    ? (times ?? timesToStart)
    : null;
  const limitProblem = needsLimit ? typedLimit.problem : undefined;
  const timesProblem =
    (schedule ? scheduleProblem(schedule) : undefined) ?? (timeTyped ? TIME_NOT_ADDED : undefined);
  const beyond = sitesBeyond(tool, version);
  const wholeInternet = beyond === "whole-internet";
  const newSites = wholeInternet ? [] : beyond;
  const added = newSites.map(({ site }) => site).filter((site) => !refusedSites.includes(site));
  const sites = sitesWithVersion(tool, version, added);
  const asking = asked.length + newSites.length + (wholeInternet ? 1 : 0);
  const giving = given.length + added.length + (wholeInternet ? 1 : 0);
  const readable = [...already, ...given];
  const limits = sites === null ? [] : openLimits(readable, namesOf(sites));
  const unsavedChanges =
    chosenRows.some((row) => row.setting !== startingSetting(row)) ||
    Object.values(projects).some((picked) => !isNothing(picked)) ||
    [...Object.values(installedApps), ...Object.values(people)].some(({ length }) => length > 0) ||
    refusedSites.length > 0 ||
    (changedLimit !== undefined && changedLimit !== tokenCountWords(startingLimit(tool))) ||
    (times !== undefined && timesToStart !== null && !isSameSchedule(times, timesToStart)) ||
    timeTyped ||
    starting.changed;

  const pickFor = (target: PickTarget): void => {
    if (choosing.isPending) return;
    const before = pickedNow(target);
    setPicking({ target, before, picked: before });
  };
  const pickAppsFor = (row: ShelfToolAccess): void => {
    if (choosing.isPending) return;
    const before = row.installedApps ?? [];
    setPickingApps({ row: row.key, before, picked: before });
  };
  const pickPeopleFor = (row: ShelfToolAccess): void => {
    if (choosing.isPending) return;
    const before = row.people ?? [];
    setPickingPeople({ row: row.key, before, picked: before });
  };
  const savePickedPeople = ({ row, picked }: PickingForRowStep): void => {
    setPeople((now) => ({ ...now, [row]: picked }));
    setPickingPeople(undefined);
  };
  const savePickedApps = ({ row, picked }: PickingForRowStep): void => {
    setInstalledApps((now) => ({ ...now, [row]: picked }));
    setPickingApps(undefined);
  };
  const savePicked = ({ target, picked }: PickingStep): void => {
    setProjects((now) => ({
      ...now,
      ...Object.fromEntries(
        target.rows.map((row) => [
          row.key,
          { ...picked, officeWide: picked.officeWide && takesOfficeWide(row) },
        ]),
      ),
    }));
    setPicking(undefined);
  };

  const choosing = useMutation({
    mutationFn: (choice: Choice) => {
      if (choice === "keep") return keepShelfToolVersionUnused(tool.id, number);
      return startReviewedShelfToolVersion(tool.id, number, {
        ...(choice === "as-set" && {
          access: Object.fromEntries(asked.map(({ key, setting }) => [key, setting])),
          projects: Object.fromEntries(toPickFor.map(({ key, projects: picked }) => [key, picked])),
          ...(pickedApps.length > 0 && { installedApps: Object.fromEntries(pickedApps) }),
          ...(pickedPeople.length > 0 && { people: Object.fromEntries(pickedPeople) }),
          ...(needsLimit &&
            (changedLimit !== undefined || tool.tokenLimit === null) && {
              tokenLimit: typedLimit.limit,
            }),
          ...(beyond.length > 0 && { sites: sites && namesOf(sites) }),
          ...(schedule && { schedule }),
        }),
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
  const buttonToUse = (
    choice: Exclude<Choice, "keep">,
    words: string,
    problem?: string,
  ): ReactNode => (
    <Button
      variant={choice === "without" ? "secondary" : wholeInternet ? "danger" : "primary"}
      loading={chosen === choice || (choice === "as-set" && !starting.known)}
      disabled={operated || choosing.isPending || !starting.known || problem !== undefined}
      title={operated ? `${STOP_SHARING}.` : problem}
      onClick={() => choosing.mutate(choice)}
    >
      {words}
    </Button>
  );
  const step = showsFiles
    ? {
        content: <VersionFiles toolId={tool.id} version={number} />,
        actions: null,
        onCancel: () => setShowsFiles(false),
        takesWindow: { title: filesTitle(number), unsavedChanges: false },
      }
    : pickingApps
      ? pickingStep({
          title: pickingAppsTitle(pickingApps.row),
          changed: pickingApps.picked !== pickingApps.before,
          picker: (
            <InstalledAppsPicker
              row={pickingApps.row}
              value={pickingApps.picked}
              onChange={(picked) => setPickingApps({ ...pickingApps, picked })}
            />
          ),
          onSave: () => savePickedApps(pickingApps),
          onCancel: () => setPickingApps(undefined),
        })
      : pickingPeople
        ? pickingStep({
            title: PICKING_PEOPLE_TITLE,
            changed: pickingPeople.picked !== pickingPeople.before,
            picker: (
              <PeoplePicker
                value={pickingPeople.picked}
                onChange={(picked) => setPickingPeople({ ...pickingPeople, picked })}
              />
            ),
            onSave: () => savePickedPeople(pickingPeople),
            onCancel: () => setPickingPeople(undefined),
          })
        : picking &&
          pickingStep({
            title: pickingTitle(picking.target),
            changed: picking.picked !== picking.before,
            picker: (
              <ProjectsPicker
                target={picking.target}
                value={picking.picked}
                onChange={(picked) => setPicking({ ...picking, picked })}
              />
            ),
            onSave: () => savePicked(picking),
            onCancel: () => setPicking(undefined),
          });
  return (
    <Dialog
      size="medium"
      title={
        <span className="tool-review-title">
          <ToolMark tool={tool} size="head" />
          <span>
            {asking > 0 ? "Allow access" : `Review version ${number}`}{" "}
            <small>
              {tool.name}, version {number}
            </small>
          </span>
        </span>
      }
      unsavedChanges={unsavedChanges}
      stacksBarOnPhone
      step={step}
      onClose={onClose}
      aboveBar={
        <>
          {choosing.error && (
            <div className="tool-review-refusal">
              <RefusalAlert title="Nothing was changed" error={choosing.error} />
            </div>
          )}
          <WhatCanLeave
            toolName={tool.name}
            reads={readable.some(isReading)}
            wholeInternet={wholeInternet}
            sites={sites && namesOf(sites)}
            waysOpen={limits.length}
            onShowWaysOpen={() => whereItSends.current?.focus()}
          />
          {rowsWithNothingPicked(asked).length > 0 && (
            <p className="tool-review-note">
              <NothingPicked rows={asked} onLead={() => focusFirstNothingPicked(shown.current)} />.
              You can use the version all the same.
            </p>
          )}
        </>
      }
      actions={
        <>
          {buttonToUse(
            "as-set",
            wordsToUse(number, giving, wholeInternet),
            timesProblem ?? limitProblem,
          )}
          {giving > 0 && buttonToUse("without", "Use without it")}
          {tool.versionInUse !== null && (
            <Button
              variant={wholeInternet ? "primary" : "secondary"}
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
      <div className="dialog-stack" ref={shown}>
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
        {wholeInternet && (
          <Alert tone="danger" title="It names no sites any more">
            {tool.versionInUse !== null && `Version ${tool.versionInUse} is held to its sites. `}
            Version {number} could reach any address on the internet. It could send what earlier
            versions read and saved anywhere on the internet.
          </Alert>
        )}
        <section>
          <div className="tool-review-asks">
            <h3 className="tool-review-heading">{asksHeading(first, asking)}</h3>
            {toPickFor.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                iconLeft={<Icon name="folder-git-2" size={14} />}
                onClick={() => pickFor({ rows: toPickFor, allRows: true })}
              >
                Pick Projects for all rows
              </Button>
            )}
          </div>
          {accessGroupsOf(asked)
            .filter(
              ({ key, rows }) =>
                rows.length > 0 ||
                (key === "sends" && newSites.length > 0) ||
                (key === "asks" && needsLimit),
            )
            .map((group) => (
              <div key={group.key} className="tool-review-group">
                <h4>{group.title}</h4>
                <ul className="tool-access-rows">
                  {group.rows.map((row) => (
                    <AccessRow
                      key={row.key}
                      row={row}
                      backgroundEvents={version.backgroundEvents}
                      onChange={(setting) => {
                        if (!choosing.isPending) {
                          setSettings((now) => ({ ...now, [row.key]: setting }));
                        }
                      }}
                      onPick={() =>
                        takesInstalledApps(row.key)
                          ? pickAppsFor(row)
                          : takesPeople(row.key)
                            ? pickPeopleFor(row)
                            : pickFor({ rows: [row], allRows: false })
                      }
                    >
                      {row.key === "run-on-schedule" && schedule && (
                        <ReviewedSchedule
                          tool={tool}
                          version={version}
                          value={schedule}
                          onChange={(changed) => {
                            if (!choosing.isPending) setTimes(changed);
                          }}
                          onTimeTyped={setTimeTyped}
                        />
                      )}
                    </AccessRow>
                  ))}
                  {group.key === "sends" &&
                    newSites.map(({ site, reason }) => (
                      <SiteRow
                        key={site}
                        site={site}
                        reason={reason}
                        allowed={added.includes(site)}
                        onChange={(allowed) => {
                          if (choosing.isPending) return;
                          setRefusedSites((now) =>
                            allowed ? now.filter((each) => each !== site) : [...now, site],
                          );
                        }}
                      />
                    ))}
                </ul>
                {group.key === "asks" && needsLimit && (
                  <TokenLimitField
                    value={limitText}
                    onChange={(text) => {
                      if (!choosing.isPending) setChangedLimit(text);
                    }}
                  />
                )}
              </div>
            ))}
        </section>
        {already.length > 0 && (
          <section>
            <h3 className="tool-review-heading">
              Allowed already <small>Change these on its Access tab</small>
            </h3>
            <div className="tool-review-badges">
              {already.map(({ key }) => (
                <Badge key={key}>{shelfToolAccessEntry(key).title}</Badge>
              ))}
            </div>
          </section>
        )}
        {sites !== null && (
          <section ref={whereItSends} tabIndex={-1} className="tool-review-sends">
            <h3 className="tool-review-heading">Where it can send things</h3>
            <p>
              From version {number} on, {tool.name} can send things to{" "}
              {sentToWords(namesOf(sites)).where}.
            </p>
            {sites.length > 0 && <SiteList sites={sites} added={added} />}
            {limits.length > 0 && (
              <>
                <h4>What stays open</h4>
                <OpenLimitList limits={limits} />
              </>
            )}
          </section>
        )}
        <SecretsOfVersion secrets={version.secrets} />
        <p className="tool-hint">
          {sites === null && !wholeInternet && "It may reach any address on the internet. "}
          It reaches your home network only if you allow it, and The Office and its workstation
          never.
        </p>
      </div>
    </Dialog>
  );
}

/** A step of the review that picks a row's own choice, saved there and given with the rest. */
function pickingStep({
  title,
  changed,
  picker,
  onSave,
  onCancel,
}: {
  readonly title: string;
  readonly changed: boolean;
  readonly picker: ReactNode;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}): DialogStep {
  return {
    content: picker,
    actions: (
      <Button variant="primary" onClick={onSave}>
        Save
      </Button>
    ),
    onCancel,
    takesWindow: { title, unsavedChanges: changed },
  };
}

/** What the tool could send away and where, over the buttons so it never scrolls out of view. */
function WhatCanLeave({
  toolName,
  reads,
  wholeInternet,
  sites,
  waysOpen,
  onShowWaysOpen,
}: {
  readonly toolName: string;
  /** Whether it may read anything, with what the user has set. */
  readonly reads: boolean;
  /** Whether it was held to its sites and asks for any address now. */
  readonly wholeInternet: boolean;
  readonly sites: readonly string[] | null;
  readonly waysOpen: number;
  readonly onShowWaysOpen: () => void;
}): ReactNode {
  if (wholeInternet) {
    return (
      <LeavesNote danger>
        <b>{toolName} could send anything it holds anywhere on the internet.</b> Allow it only if
        you'd be fine with that.
      </LeavesNote>
    );
  }
  if (!reads) return null;
  if (sites === null) {
    return (
      <LeavesNote>
        <b>{toolName} can send anything it reads anywhere on the internet.</b> Allow it only if
        you'd be fine with that.
      </LeavesNote>
    );
  }
  const { where, names } = sentToWords(sites);
  return (
    <LeavesNote>
      <b>
        {toolName} can send what it reads to {where}
        {names ? ":" : "."}
      </b>{" "}
      {names && `${names}. `}
      <TextButton onClick={onShowWaysOpen}>{waysOpenWords(waysOpen)}</TextButton>
    </LeavesNote>
  );
}

function LeavesNote({
  danger,
  children,
}: {
  readonly danger?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="tool-review-warning" data-danger={danger || undefined} role="note">
      <Icon name="triangle-alert" size={16} />
      <span>{children}</span>
    </div>
  );
}

function wordsToUse(version: number, giving: number, wholeInternet: boolean): string {
  if (wholeInternet) {
    const more = giving > 1 ? ` and ${giving - 1} more` : "";
    return `Allow the whole internet${more} and use version ${version}`;
  }
  return giving > 0 ? `Allow ${giving} and use version ${version}` : `Use version ${version}`;
}

function namesOf(sites: readonly ShelfToolNamedSite[]): string[] {
  return sites.map(({ site }) => site);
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
