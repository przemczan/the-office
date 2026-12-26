import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Idea, Initiative, Project, Role, TaskSummary } from "@the-office/contracts";
import { Alert, Button, Icon, IconButton, Menu } from "@the-office/ui";
import { Link, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { roleQueries } from "../../api/people.ts";
import { projectQueries } from "../../api/projects.ts";
import {
  attachmentQueries,
  dropIdea,
  ideaQueries,
  initiativeQueries,
  restoreIdea,
  useEveryTask,
} from "../../api/work.ts";
import { AddAttachmentDialog } from "./add-attachment-dialog.tsx";
import { AttachFromFilesSpace } from "./attach-from-files-space.tsx";
import { oneRound } from "../../shell/attachments/attachment-rounds.ts";
import {
  NOTHING_PICKED,
  type AttachmentSelection,
} from "../../shell/attachments/attachment-selection.ts";
import { useAttachmentAuthors } from "../../shell/attachments/use-attachment-authors.ts";
import { useCopyRecordLink } from "../../shell/copy-record-link.ts";
import { EmptyCard } from "../../shell/item-card.tsx";
import { MarkdownText } from "../../shell/markdown-text.tsx";
import { InOtherProjectsNote } from "../../shell/project-filter/in-other-projects-note.tsx";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { dayAndClockOf, dayOf } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { useSignedInUserId } from "../../shell/use-user-name.ts";
import { EditIdeaDialog } from "./edit-idea-dialog.tsx";
import { creatorName, projectIdsOfIdea } from "../../shell/work/work-words.ts";
import { IdeaHistory } from "./history-block.tsx";
import { useIdeaShapingActions } from "./idea-actions.tsx";
import { RecordActions, withActionItems } from "./record-actions.tsx";
import { SelectableAttachments } from "./select-attachments.tsx";
import { RecordRoadmapChip, useRoadmapMenuItem } from "./roadmap-parts.tsx";
import { AddWaitDialog, IdeaWaits, WaitingBadge } from "./waits-section.tsx";
import { ideaTakesWaits } from "./waits-words.ts";

/**
 * Ideas (prototypes/app/work.js): the new ones to shape or drop, and those shaped or dropped. An
 * Idea's link, as one mentioned in a chat, opens the page at it, marked.
 */
export function IdeasPage(): ReactNode {
  const ideas = useQuery(ideaQueries.list());
  const projects = useQuery(projectQueries.list());
  const roles = useQuery(roleQueries.list());
  const tasks = useEveryTask();
  const initiatives = useQuery(initiativeQueries.list());
  const linkedTo = useSearch({ from: "/work/ideas" }).idea;
  const page = useScrolledToLinked(linkedTo, ideas.data !== undefined);
  const projectFilter = useProjectFilter();
  // The Idea a link opened at shows whatever the Project filter is.
  const shown = (idea: Idea): boolean =>
    projectFilter.shows(projectIdsOfIdea(idea)) || idea.id === linkedTo;
  const inState = (state: Idea["state"]): Idea[] =>
    ideas.data?.filter((idea) => idea.state === state && shown(idea)) ?? [];
  const fresh = inState("new");
  const shaped = inState("shaped");
  const dropped = inState("dropped");
  return (
    <>
      <InOtherProjectsNote
        count={ideas.data?.filter((idea) => !shown(idea)).length ?? 0}
        one="Idea"
        many="Ideas"
      />
      <div className="ideas-page" ref={page}>
        <section className="panel">
          <h2>
            <Icon name="lightbulb" size={15} strokeWidth={1.6} />
            New <span className="panel-count">{fresh.length}</span>
          </h2>
          {ideas.error && <Alert tone="danger" title={ideas.error.message} />}
          <div className="feed">
            {fresh.map((idea) => (
              <IdeaCard
                key={idea.id}
                idea={idea}
                projects={projects.data}
                roles={roles.data}
                tasks={tasks.data}
                linkedTo={idea.id === linkedTo}
              />
            ))}
            {ideas.data && fresh.length === 0 && (
              <EmptyCard>No new Ideas. Capture one with "Idea" in the top bar.</EmptyCard>
            )}
          </div>
        </section>
        <section className="panel">
          <h2>
            <Icon name="check" size={15} strokeWidth={1.6} />
            Shaped <span className="panel-count">{shaped.length}</span>
          </h2>
          <div className="ideas-shaped">
            {shaped.map((idea) => (
              <ShapedIdea
                key={idea.id}
                idea={idea}
                projects={projects.data}
                tasks={tasks.data}
                initiatives={initiatives.data}
                linkedTo={idea.id === linkedTo}
              />
            ))}
            {shaped.length === 0 && <p className="ideas-none">None yet</p>}
          </div>
          <DroppedIdeas ideas={dropped} linkedTo={linkedTo} />
        </section>
      </div>
    </>
  );
}

/** Scrolls the page to the Idea its link points to, once the Ideas are read. */
function useScrolledToLinked(
  linkedTo: string | undefined,
  read: boolean,
): RefObject<HTMLDivElement | null> {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (linkedTo === undefined || !read) return;
    page.current?.querySelector(".linked-to")?.scrollIntoView({ block: "center" });
  }, [linkedTo, read]);
  return page;
}

/** The Idea card's More item that opens the Files space picker (spec screens/ideas.md, "More menu"). */
const ATTACH_FROM_A_FILES_SPACE = "Attach from a Files space…";

function IdeaCard({
  idea,
  projects,
  roles,
  tasks,
  linkedTo,
}: {
  readonly idea: Idea;
  readonly projects: readonly Project[] | undefined;
  readonly roles: readonly Role[] | undefined;
  /** Every Task, archived ones too, for the one it was found while working on. */
  readonly tasks: readonly TaskSummary[] | undefined;
  /** The page was opened at this Idea, by its link. */
  readonly linkedTo: boolean;
}): ReactNode {
  const owner = { kind: "idea", ideaId: idea.id } as const;
  const attachments = useQuery(attachmentQueries.of(owner));
  const [menuOpen, setMenuOpen] = useState(false);
  /** What Attach… opens: the Attach window to upload, or the Files space picker. */
  const [attaching, setAttaching] = useState<"upload" | "files-space">();
  /** What is picked to remove, once More › Remove Attachments… starts it. */
  const [selection, setSelection] = useState<AttachmentSelection>();
  const [editing, setEditing] = useState(false);
  const [addingWait, setAddingWait] = useState(false);
  const queryClient = useQueryClient();
  const showToast = useToast();
  const copyLink = useCopyRecordLink();
  const signedInUserId = useSignedInUserId();
  const authors = useAttachmentAuthors();
  const roadmapItem = useRoadmapMenuItem({ id: idea.id, name: idea.title, kind: "idea" });
  const { options, dialog: shapingDialog } = useIdeaShapingActions(idea);
  const dropping = useMutation({
    mutationFn: () => dropIdea(idea.id),
    onSuccess: () => showToast(`Idea dropped: ${idea.title}.`),
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(ideaQueries.list()),
  });
  return (
    <article
      className={`idea-card${linkedTo ? " linked-to" : ""}`}
      aria-label={idea.title}
      aria-current={linkedTo || undefined}
    >
      <div className="idea-card-head">
        <Icon name="lightbulb" size={15} />
        <span className="idea-card-title">{idea.title}</span>
        <WaitingBadge recordId={idea.id} size="sm" />
        <Menu
          open={menuOpen}
          onOpenChange={setMenuOpen}
          align="end"
          width={260}
          trigger={
            <IconButton
              size="xs"
              icon={<Icon name="ellipsis" size={14} />}
              label={`More for ${idea.title}`}
            />
          }
          items={withActionItems(options, [
            {
              icon: <Icon name="pencil" size={14} />,
              label: "Edit…",
              onSelect: () => setEditing(true),
            },
            {
              icon: <Icon name="paperclip" size={14} />,
              label: "Attach…",
              onSelect: () => setAttaching("upload"),
            },
            {
              icon: <Icon name="folder" size={14} />,
              label: ATTACH_FROM_A_FILES_SPACE,
              onSelect: () => setAttaching("files-space"),
            },
            {
              icon: <Icon name="list-checks" size={14} />,
              label: "Remove Attachments…",
              // Only the user who added an Attachment can remove it.
              disabled: !attachments.data?.some(authors.isYours),
              onSelect: () => setSelection(NOTHING_PICKED),
            },
            ...(ideaTakesWaits(idea)
              ? [
                  {
                    icon: <Icon name="hourglass" size={14} />,
                    label: "Add a wait…",
                    onSelect: () => setAddingWait(true),
                  },
                ]
              : []),
            roadmapItem.item,
            {
              icon: <Icon name="link" size={14} />,
              label: "Copy link",
              onSelect: () => copyLink({ kind: "idea", ideaId: idea.id }),
            },
            { divider: true },
            {
              icon: <Icon name="x" size={14} />,
              label: "Drop",
              danger: true,
              onSelect: () => dropping.mutate(),
            },
          ])}
        />
      </div>
      <div className="idea-card-sub">
        <ProjectChip projectId={idea.projectId} projects={projects} />
        <span>
          · {capturedBy(idea, roles, signedInUserId)} · {dayAndClockOf(idea.capturedAt)}
        </span>
        <RecordRoadmapChip recordId={idea.id} />
      </div>
      <FoundWhileWorkingOn idea={idea} tasks={tasks} />
      {idea.notes !== "" && (
        <div className="idea-card-notes">
          <MarkdownText text={idea.notes} />
        </div>
      )}
      <IdeaWaits idea={idea} />
      <SelectableAttachments
        owner={owner}
        rounds={oneRound(attachments.data ?? [])}
        selection={selection}
        onSelection={setSelection}
      />
      <RecordActions actions={options} size="sm" align="start" className="idea-card-options" />
      <IdeaHistory ideaId={idea.id} />
      {editing && <EditIdeaDialog idea={idea} onClose={() => setEditing(false)} />}
      {roadmapItem.dialog}
      {addingWait && (
        <AddWaitDialog
          waiting={{ id: idea.id, name: idea.title }}
          onClose={() => setAddingWait(false)}
        />
      )}
      {attaching === "upload" && (
        <AddAttachmentDialog
          owner={owner}
          ownerTitle={idea.title}
          onClose={() => setAttaching(undefined)}
        />
      )}
      {attaching === "files-space" && (
        <AttachFromFilesSpace
          owner={owner}
          projectIds={projectIdsOfIdea(idea)}
          onClose={() => setAttaching(undefined)}
        />
      )}
      {shapingDialog}
    </article>
  );
}

/**
 * The Task the Idea was found while working on, linked to its page, while it has one; "a Task no
 * longer readable" once the Tasks are read without it.
 */
function FoundWhileWorkingOn({
  idea,
  tasks,
}: {
  readonly idea: Idea;
  readonly tasks: readonly TaskSummary[] | undefined;
}): ReactNode {
  if (idea.foundWhileWorkingOn === null || tasks === undefined) return null;
  const task = tasks.find(({ id }) => id === idea.foundWhileWorkingOn);
  return (
    <div className="idea-card-sub">
      <span>
        Found while working on{" "}
        {task ? (
          <Link to="/tasks/$taskId" params={{ taskId: task.id }} className="ideas-task-link">
            <Icon name="list-checks" size={12} />
            {task.title}
          </Link>
        ) : (
          "a Task no longer readable"
        )}
      </span>
    </div>
  );
}

function ShapedIdea({
  idea,
  projects,
  tasks,
  initiatives,
  linkedTo,
}: {
  readonly idea: Idea;
  readonly projects: readonly Project[] | undefined;
  readonly tasks: readonly TaskSummary[] | undefined;
  readonly initiatives: readonly Initiative[] | undefined;
  readonly linkedTo: boolean;
}): ReactNode {
  const task = tasks?.find(({ id }) => id === idea.taskId);
  const initiative = initiatives?.find(({ id }) => id === idea.initiativeId);
  return (
    <div
      className={`ideas-row${linkedTo ? " linked-to" : ""}`}
      aria-current={linkedTo || undefined}
    >
      <div className="ideas-row-grow">
        <div className="ideas-row-title">{idea.title}</div>
        <div className="ideas-row-sub">
          <ProjectChip projectId={idea.projectId} projects={projects} />
          {task && (
            <span>
              · became{" "}
              <Link to="/tasks/$taskId" params={{ taskId: task.id }} className="ideas-task-link">
                <Icon name="list-checks" size={12} />
                {task.title}
              </Link>
            </span>
          )}
          {initiative && (
            <span>
              · became{" "}
              <Link
                to="/work/initiatives/$initiativeId"
                params={{ initiativeId: initiative.id }}
                className="ideas-task-link"
              >
                <Icon name="flag" size={12} />
                {initiative.name}
              </Link>
            </span>
          )}
        </div>
      </div>
      <span className="ideas-row-time">{dayOf(idea.capturedAt)}</span>
    </div>
  );
}

function DroppedIdeas({
  ideas,
  linkedTo,
}: {
  readonly ideas: readonly Idea[];
  readonly linkedTo: string | undefined;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const restoring = useMutation({
    mutationFn: (idea: Idea) => restoreIdea(idea.id),
    onSuccess: (idea) => showToast(`${idea.title} is back among the new Ideas.`),
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(ideaQueries.list()),
  });
  return (
    <details className="ideas-dropped" open={ideas.some(({ id }) => id === linkedTo) || undefined}>
      <summary>
        <Icon name="archive" size={14} />
        Dropped · {ideas.length}
      </summary>
      {ideas.map((idea) => (
        <div
          key={idea.id}
          className={`ideas-dropped-row${idea.id === linkedTo ? " linked-to" : ""}`}
          aria-current={idea.id === linkedTo || undefined}
        >
          <span className="ideas-row-grow">{idea.title}</span>
          {idea.droppedAt !== null && (
            <span className="ideas-row-time">dropped {dayOf(idea.droppedAt)}</span>
          )}
          <Button size="sm" variant="secondary" onClick={() => restoring.mutate(idea)}>
            Restore
          </Button>
        </div>
      ))}
    </details>
  );
}

function capturedBy(
  idea: Idea,
  roles: readonly Role[] | undefined,
  signedInUserId: string | undefined,
): string {
  return `${creatorName(idea.capturedBy, roles, signedInUserId)} captured it`;
}
