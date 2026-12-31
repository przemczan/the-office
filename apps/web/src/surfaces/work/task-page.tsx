import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import type { Pipeline, Project, Task, Thread } from "@the-office/contracts";
import { Badge, Skeleton, Tabs, Tooltip, usePhone } from "@the-office/ui";
import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { threadQueries } from "../../api/conversations.ts";
import { pipelineQueries } from "../../api/pipelines.ts";
import { BlockLoader, type BlockRead } from "../../shell/block-loader.tsx";
import { useEveryPipelineRead } from "../../shell/pipelines/use-pipelines.ts";
import { deviceQueries } from "../../api/devices.ts";
import { projectQueries } from "../../api/projects.ts";
import { attachmentQueries, taskQueries, useEveryTask } from "../../api/work.ts";
import { stoppedAtCurrentStage } from "./stage-rail-words.ts";
import {
  engineStandInsReasons,
  engineStandInsShown,
  engineStandInsWords,
  PIPELINE_NOT_CHOSEN,
  pipelineLabel,
  REMOVED_PIPELINE,
  taskTokens,
} from "./stage-words.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { usageReasonsOf } from "../../shell/work/queue-reasons.ts";
import { KindGlyph, PriorityGlyph, TaskStateBadge } from "../../shell/work/task-state-badge.tsx";
import { DropNote } from "./drop-note.tsx";
import { OffBoardTaskBadge } from "../../shell/work/off-board-task-badge.tsx";
import { OffBoardTaskNote } from "./off-board-task-note.tsx";
import { useWaitingOnYouInItsState } from "../../shell/work/waiting-on-you.ts";
import { KIND_NAMES, PRIORITY_NAMES } from "../../shell/work/work-words.ts";
import { ArchivedBadge } from "./archive-parts.tsx";
import { AttachmentsBlock } from "./attachments-block.tsx";
import { openDevicesOf } from "./device-words.ts";
import { DevicesBlock, offersDevices } from "./devices-block.tsx";
import { TaskHistory } from "./history-block.tsx";
import { ConversationDrawerProvider } from "./conversation-drawer.tsx";
import { MissingRecord } from "./missing-record.tsx";
import { ExperimentFact } from "./experiment-mark.tsx";
import { PipelineDiagramWindow } from "./pipeline-diagram-window.tsx";
import { OPEN_DIAGRAM_BUTTON_ID, PipelineRail, RailLoader } from "./pipeline-rail.tsx";
import { NeedsYouCard } from "./needs-you-card.tsx";
import { actionsInZone, ControlBar, RecordActions } from "./record-actions.tsx";
import { taskBarWords } from "./control-bar-words.ts";
import { useQueued } from "./queue-parts.tsx";
import { usePlanner } from "../../shell/work/use-planner.ts";
import { TaskEngineBlock } from "./work-engine-block.tsx";
import { RECORD_ELEMENT_ID, recordTabOf, type RecordTab } from "../../shell/work/record-tab.ts";
import { useStageHistory } from "./use-stage-history.ts";
import { usePlannersThreadOpen } from "./use-planning.ts";
import { RoutineFact } from "./routine-mark.tsx";
import { StartNotes } from "./start-action.tsx";
import { useTaskActions } from "./task-actions.ts";
import { ChangesTab } from "./task-changes.tsx";
import { TaskConversation } from "./task-conversation.tsx";
import { parkedWaits } from "./park-words.ts";
import { TaskMenu } from "./task-menu.tsx";
import { TaskRecord } from "./task-record.tsx";
import { TaskTitle } from "./task-title.tsx";
import { TaskTags } from "./task-tags.tsx";
import { OPEN_TIMELINE_BUTTON_ID } from "./timeline-strip.tsx";
import { TimelineWindow } from "./timeline-window.tsx";
import { TokenCount, TokenMeter } from "../../shell/token-count.tsx";
import { WatchedEmulatorProvider } from "./watched-emulator.tsx";

/**
 * The Task page (prototypes/app/task.js): its head, Pipeline rail and Needs you card across the
 * page, then its record on the left, one of its tabs at a time, and its conversation on the right.
 */
export function TaskPage(): ReactNode {
  const { taskId } = useParams({ from: "/tasks/$taskId" });
  const { taskThread, decision, recordTab } = useSearch({ from: "/tasks/$taskId" });
  const task = useQuery(taskQueries.one(taskId));
  const projects = useQuery(projectQueries.list());
  const { pipelines, reads: pipelineReads } = useEveryPipelineRead();
  const threads = useQuery(threadQueries.onTask(taskId));
  usePageHeading({
    title: task.data?.title ?? "Work",
    parent: { label: "Work", to: "/work" },
    crumb: task.data?.title,
  });
  if (task.error) return <MissingRecord error={task.error} kind="Task" />;
  const record = task.data;
  // Without the Pipelines a Pipeline they don't have would read as removed.
  if (!record || !pipelines) {
    return (
      <div className="task-page">
        <TaskPageLoader pipelineReads={pipelineReads} />
      </div>
    );
  }
  const pipeline = pipelines.find(({ id }) => id === record.pipelineId);
  return (
    <div className="task-page">
      <TaskHead task={record} projects={projects.data} pipeline={pipeline} threads={threads.data} />
      <TaskBody
        key={record.id}
        task={record}
        pipeline={pipeline}
        taskThread={taskThread}
        decisionId={decision}
        recordTab={recordTab}
      />
    </div>
  );
}

/**
 * All under the head, keyed by Task: what it holds, such as the rail's selection, means nothing on
 * the next one, where the same Pipeline's Stages have the same keys.
 */
function TaskBody({
  task,
  pipeline,
  taskThread,
  decisionId,
  recordTab,
}: {
  readonly task: Task;
  readonly pipeline: Pipeline | undefined;
  readonly taskThread: string | undefined;
  readonly decisionId: string | undefined;
  readonly recordTab: RecordTab | undefined;
}): ReactNode {
  const project = useQuery(projectQueries.one(task.projectId)).data;
  // An address can still name Devices once the Project stopped offering them: Overview then.
  const shownTab =
    recordTab === "devices" && project && !offersDevices(project) ? undefined : recordTab;
  const stageHistory = useStageHistory(task.id, taskThread, decisionId);
  const [diagramOpen, setDiagramOpen] = useState(false);
  const closeDiagram = (): void => {
    setDiagramOpen(false);
    document.getElementById(OPEN_DIAGRAM_BUTTON_ID)?.focus();
  };
  const [timelineOpen, setTimelineOpen] = useState(false);
  const closeTimeline = (): void => {
    setTimelineOpen(false);
    document.getElementById(OPEN_TIMELINE_BUTTON_ID)?.focus();
  };
  return (
    <ConversationDrawerProvider onLinkToDecisionCard={stageHistory.hide}>
      <PipelineRail
        task={task}
        pipeline={pipeline}
        shown={stageHistory.shown}
        onSelect={stageHistory.show}
        onCloseHistory={stageHistory.close}
        onOpenDiagram={() => setDiagramOpen(true)}
        onOpenTimeline={() => setTimelineOpen(true)}
      />
      {diagramOpen && (
        <PipelineDiagramWindow
          task={task}
          pipeline={pipeline}
          onOpenStageHistory={(stageKey) => {
            setDiagramOpen(false);
            stageHistory.show(stageKey);
          }}
          onClose={closeDiagram}
        />
      )}
      {timelineOpen && (
        <TimelineWindow
          task={task}
          onOpenRun={(stageKey, runId) => {
            setTimelineOpen(false);
            stageHistory.show(stageKey, runId);
          }}
          onLeave={() => setTimelineOpen(false)}
          onClose={closeTimeline}
        />
      )}
      <div className="task-columns">
        <div className="task-record-column">
          <NeedsYouCard task={task} />
          <div id={RECORD_ELEMENT_ID} className="task-record-tabs">
            <RecordTabs
              task={task}
              shown={shownTab}
              devicesOffered={project !== undefined && offersDevices(project)}
            />
          </div>
          <WatchedEmulatorProvider>
            <RecordTabContent task={task} shown={shownTab} />
          </WatchedEmulatorProvider>
        </div>
        <TaskConversation
          task={task}
          onShowStage={stageHistory.show}
          asked={stageHistory.askedThread}
        />
      </div>
    </ConversationDrawerProvider>
  );
}

/**
 * The page's frame until the Task and the Pipelines are read, shaped as the page: the head, the
 * rail, the record beside the conversation. The Task's own failure shows as MissingRecord instead.
 */
function TaskPageLoader({
  pipelineReads,
}: {
  readonly pipelineReads: readonly BlockRead[];
}): ReactNode {
  return (
    <>
      {/* Part of the record's loader for screen readers, which says the Task loads. */}
      <div className="block-loader task-head-loader">
        <Skeleton width={120} height={10} />
        <Skeleton width="46%" height={22} />
        <Skeleton width="34%" height={12} />
      </div>
      <RailLoader reads={pipelineReads} />
      <div className="task-columns">
        <div className="task-record-column">
          <BlockLoader shape="text" label="Loading the Task…" />
        </div>
        <div className="task-conversation task-conversation-loading">
          <BlockLoader shape="turns" label="Loading the conversation…" />
        </div>
      </div>
    </>
  );
}

/** The head's Pipeline: its name, or a muted placeholder while none is chosen, never "removed". */
export function HeadPipeline({
  task,
  pipeline,
  editedForTask,
}: {
  readonly task: Task;
  readonly pipeline: Pipeline | undefined;
  readonly editedForTask: boolean;
}): ReactNode {
  if (task.pipelineId === null) {
    return (
      <span className="task-head-pipeline-not-chosen">
        Pipeline <b>{PIPELINE_NOT_CHOSEN}</b>
      </span>
    );
  }
  return (
    <span>
      Pipeline <b>{pipelineLabel(pipeline?.name ?? REMOVED_PIPELINE, editedForTask)}</b>
    </span>
  );
}

function TaskHead({
  task,
  projects,
  pipeline,
  threads,
}: {
  readonly task: Task;
  readonly projects: readonly Project[] | undefined;
  readonly pipeline: Pipeline | undefined;
  readonly threads: readonly Thread[] | undefined;
}): ReactNode {
  const tokens = taskTokens(threads);
  const taskStages = useQuery(pipelineQueries.taskStages(task.id)).data;
  const editedForTask = taskStages?.editedForTask ?? false;
  const waitingOnYou = useWaitingOnYouInItsState();
  const actions = useTaskActions(task, taskStages?.stages);
  const planner = usePlanner()?.card.name;
  // Only in Backlog does the sentence depend on it: Plan with… opens it there.
  const plannersThreadOpen = usePlannersThreadOpen(task.id, task.state === "backlog");
  const queued = useQueued(task.id);
  const everyTask = useEveryTask().data;
  // On a phone the places to go to are in More, as one row of icons would crowd the head.
  const phone = usePhone();
  const goTo = actionsInZone(actions, "go-to");
  return (
    <header className="task-head">
      <div className="task-head-grow">
        <div className="task-head-crumb">
          <ProjectChip projectId={task.projectId} projects={projects} />
        </div>
        <div className="task-head-title">
          <TaskTitle task={task} />
          <TaskStateBadge
            state={task.state}
            pausedBy={task.pausedBy}
            resumesAt={task.resumesAt}
            stopped={stoppedAtCurrentStage(taskStages?.stages ?? [])}
            {...((task.state === "in-progress" || task.state === "planning") && { tone: "info" })}
          />
          {waitingOnYou(task) && <TaskStateBadge state="waiting-on-you" />}
          <ArchivedBadge record={task} />
          <EngineStandInsMark task={task} />
        </div>
        <div className="task-head-meta">
          <OffBoardTaskBadge madeFor={task.madeFor} />
          <span className="task-head-priority task-head-kind">
            <KindGlyph kind={task.kind} size={12} />
            {KIND_NAMES[task.kind]}
          </span>
          <span className="task-head-priority">
            <PriorityGlyph priority={task.priority} size={12} />
            {PRIORITY_NAMES[task.priority]} priority
          </span>
          {task.routineRun && <RoutineFact projectId={task.projectId} run={task.routineRun} />}
          {task.fromTry && <ExperimentFact fromTry={task.fromTry} />}
          <HeadPipeline task={task} pipeline={pipeline} editedForTask={editedForTask} />
          {task.estimatedTokens === null ? (
            <TokenCount tokens={tokens} label="tokens" />
          ) : (
            <TokenMeter tokens={tokens} estimatedTokens={task.estimatedTokens} />
          )}
          <TaskTags task={task} />
          {phone &&
            goTo.map(
              ({ key, mark }) => mark !== undefined && <Fragment key={key}>{mark}</Fragment>,
            )}
        </div>
        {phone && <EngineStandInsCaption task={task} />}
      </div>
      <RecordActions
        actions={phone ? [] : goTo}
        menu={
          <TaskMenu
            task={task}
            actions={actions}
            listed={actionsInZone(actions, "more")}
            offersBranchDeletion
            {...(phone && { goTo })}
          />
        }
        className="task-head-actions"
      />
      <OffBoardTaskNote task={task} projects={projects} />
      <DropNote task={task} />
      <ControlBar
        words={taskBarWords(task, {
          ...(planner && { planner }),
          ...(plannersThreadOpen && { plannersThreadOpen }),
          ...(queued && {
            queuedPlace: queued.place,
            usageReasons: usageReasonsOf(queued),
          }),
          ...(task.state === "parked" && { waits: parkedWaits(task, everyTask ?? []) }),
        })}
        actions={actions}
      >
        <StartNotes task={task} />
      </ControlBar>
    </header>
  );
}

/** While a started Task's run works on Stand-in Engines, which and for what, with why on hover. */
export function EngineStandInsMark({ task }: { readonly task: Task }): ReactNode {
  const phone = usePhone();
  const standIns = engineStandInsShown(task);
  if (standIns.length === 0) return null;
  const badge = <Badge tone="info">{engineStandInsWords(standIns)}</Badge>;
  // Without hover the reasons are a caption under the facts line (EngineStandInsCaption).
  if (phone) return badge;
  return (
    <Tooltip content={engineStandInsReasons(standIns)} focusable>
      {badge}
    </Tooltip>
  );
}

/** On a phone, which has no hover, why the run is on Stand-in Engines, under the head's facts. */
export function EngineStandInsCaption({ task }: { readonly task: Task }): ReactNode {
  const standIns = engineStandInsShown(task);
  if (standIns.length === 0) return null;
  return <p className="task-head-caption">{engineStandInsReasons(standIns)}</p>;
}

/**
 * The record's tabs, with how many files the Task changed, Attachments it holds and devices it has;
 * Devices only while its Project offers them.
 */
function RecordTabs({
  task,
  shown,
  devicesOffered,
}: {
  readonly task: Task;
  readonly shown: RecordTab | undefined;
  readonly devicesOffered: boolean;
}): ReactNode {
  const navigate = useNavigate({ from: "/tasks/$taskId" });
  const changedFiles = useQuery(projectQueries.taskChanges(task.projectId, task.id)).data?.files;
  const attachments = useQuery(attachmentQueries.of({ kind: "task", taskId: task.id })).data;
  const devices = useQuery({ ...deviceQueries.ofTask(task.id), enabled: devicesOffered }).data
    ?.devices;
  const recordTabs = [
    { value: "overview", label: "Overview" },
    { value: "changes", label: "Changes", ...countOf(changedFiles) },
    { value: "attachments", label: "Attachments", ...countOf(attachments) },
    { value: "engine", label: "Engine" },
    // Opened by its address, it has its tab before the Project is read.
    ...(devicesOffered || shown === "devices"
      ? [{ value: "devices", label: "Devices", ...countOf(devices && openDevicesOf(devices)) }]
      : []),
    { value: "history", label: "History" },
  ];
  const selectedTab = shown ?? "overview";
  const selectedIndex = recordTabs.findIndex((tab) => tab.value === selectedTab);
  const tabs = useSelectedTabInView(selectedIndex);
  return (
    <div ref={tabs}>
      <Tabs
        tabs={recordTabs}
        value={selectedTab}
        onChange={(value) =>
          void navigate({ search: (search) => ({ ...search, recordTab: recordTabOf(value) }) })
        }
      />
    </div>
  );
}

/**
 * Keeps the selected tab in the row's view where the tabs don't fit: as it is chosen, and as the row
 * or a tab changes width, such as when a count arrives. Only the row moves: scrollIntoView would
 * scroll the page too.
 */
function useSelectedTabInView(selectedIndex: number): RefObject<HTMLDivElement | null> {
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = tabs.current?.querySelector<HTMLElement>('[role="tablist"]');
    const everyTab = list?.querySelectorAll<HTMLElement>('[role="tab"]');
    const selected = everyTab?.[selectedIndex];
    if (!list || !everyTab || !selected) return;
    // It reports once on being observed, which is the tab being chosen.
    const resizing = new ResizeObserver(() => {
      const before = selected.getBoundingClientRect().left - list.getBoundingClientRect().left;
      list.scrollLeft += before - (list.clientWidth - selected.offsetWidth) / 2;
    });
    for (const element of [list, ...everyTab]) resizing.observe(element);
    return () => resizing.disconnect();
  }, [selectedIndex]);
  return tabs;
}

/** A tab's count, left out until there is something to count. */
function countOf(items: readonly unknown[] | undefined): { readonly count?: number } {
  return items && items.length > 0 ? { count: items.length } : {};
}

function RecordTabContent({
  task,
  shown,
}: {
  readonly task: Task;
  readonly shown: RecordTab | undefined;
}): ReactNode {
  switch (shown) {
    case "changes":
      return (
        <section className="task-record" aria-label="Changes">
          <ChangesTab task={task} />
        </section>
      );
    case "attachments":
      return (
        <div className="task-record">
          <AttachmentsBlock
            owner={{ kind: "task", taskId: task.id }}
            ownerTitle={task.title}
            projectIds={[task.projectId]}
          />
        </div>
      );
    case "engine":
      return (
        <div className="task-record">
          <TaskEngineBlock task={task} />
        </div>
      );
    case "devices":
      return (
        <div className="task-record">
          <DevicesBlock task={task} />
        </div>
      );
    case "history":
      return (
        <div className="task-record">
          <TaskHistory taskId={task.id} />
        </div>
      );
    case undefined:
      return <TaskRecord task={task} />;
  }
}
