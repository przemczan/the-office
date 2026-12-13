import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import type { Project, Roadmap, RoadmapItem, RoadmapItemWait } from "@the-office/contracts";
import {
  Alert,
  Badge,
  Button,
  CheckboxList,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  Input,
  Menu,
  Tabs,
  usePhone,
  type MenuItem,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ApiError } from "../../api/api-client.ts";
import { projectQueries } from "../../api/projects.ts";
import {
  addToRoadmap,
  archiveRoadmap,
  changeRoadmap,
  restoreRoadmap,
  roadmapQueries,
  takeOutOfRoadmap,
} from "../../api/roadmaps.ts";
import { ideaQueries, initiativeQueries } from "../../api/work.ts";
import { useCopyText } from "../../shell/copy-text.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { refusalReasons } from "../../shell/refusal-alert.tsx";
import { dayOf } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { IdeaShapingActions } from "./idea-actions.tsx";
import { RoadmapDiagram } from "./roadmap-diagram.tsx";
import {
  RecordLink,
  RoadmapProgressLine,
  RoadmapWindow,
  useRoadmapAnswer,
} from "./roadmap-parts.tsx";
import {
  addButtonWords,
  addedAllToast,
  archivedToast,
  ITEM_STATE_MARKS,
  itemStateWords,
  itemTasksWords,
  ITEMS_LIST_LINE,
  ITEMS_LIST_NAME,
  madeByWords,
  NO_ITEM_IN_ROADMAP,
  notAddedTitle,
  nothingToAddWords,
  restoredToast,
  roadmapCandidates,
  savedToast,
  takenOutToast,
  takeOutLabel,
  waitMarkWords,
  type RoadmapDraft,
} from "./roadmap-words.ts";
import { candidatesMatching, type WaitCandidate } from "./waits-words.ts";
import "./work.css";

/**
 * A Roadmap's page (spec screens/roadmaps.md, "A Roadmap's page"): its head, progress and items in
 * the order they can be done, whatever the Project filter; read-only while archived, with Restore.
 */
export function RoadmapPage(): ReactNode {
  const { roadmapId } = useParams({ from: "/work/roadmaps/$roadmapId" });
  const roadmap = useQuery(roadmapQueries.one(roadmapId));
  const projects = useQuery(projectQueries.list()).data;
  usePageHeading({
    title: roadmap.data?.name ?? "Work",
    parent: { label: "Roadmaps", to: "/work/roadmaps" },
    crumb: roadmap.data?.name,
  });
  if (roadmap.error) return <MissingRoadmap error={roadmap.error} />;
  if (!roadmap.data) return <div className="roadmap-page" />;
  return <RoadmapShown roadmap={roadmap.data} projects={projects} />;
}

/** The items section's tab, above a phone (spec screens/roadmaps.md, "List and Diagram"). */
type ItemsView = "list" | "diagram";

function RoadmapShown({
  roadmap,
  projects,
}: {
  readonly roadmap: Roadmap;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const [adding, setAdding] = useState(false);
  // Neither in the address nor in the browser: the page always opens on List.
  const [view, setView] = useState<ItemsView>("list");
  const phone = usePhone();
  const archived = roadmap.archivedAt !== null;
  return (
    <div className="roadmap-page">
      <RoadmapHead roadmap={roadmap} projects={projects} onAdd={() => setAdding(true)} />
      <section className="roadmap-items" aria-labelledby="roadmap-items-line">
        {!phone && (
          <Tabs
            tabs={[
              { value: "list", label: "List" },
              { value: "diagram", label: "Diagram" },
            ]}
            value={view}
            onChange={(value) => setView(value === "diagram" ? "diagram" : "list")}
          />
        )}
        <p className="roadmap-items-line" id="roadmap-items-line">
          {ITEMS_LIST_LINE}
        </p>
        {roadmap.items.length === 0 ? (
          <EmptyState
            compact
            icon="route"
            title={NO_ITEM_IN_ROADMAP}
            {...(!archived && {
              action: (
                <Button
                  size="sm"
                  iconLeft={<Icon name="plus" size={14} />}
                  onClick={() => setAdding(true)}
                >
                  Add an item
                </Button>
              ),
            })}
          />
        ) : !phone && view === "diagram" ? (
          <RoadmapDiagram roadmap={roadmap} projects={projects} />
        ) : (
          <ol className="roadmap-item-list" aria-label={ITEMS_LIST_NAME}>
            {roadmap.items.map((item) => (
              <li key={item.id}>
                <ItemRow item={item} roadmap={roadmap} projects={projects} />
              </li>
            ))}
          </ol>
        )}
      </section>
      {adding && !archived && (
        <AddAnItemDialog roadmap={roadmap} onClose={() => setAdding(false)} />
      )}
    </div>
  );
}

/**
 * The head: name, Archived badge, goal, Project chips with who made it and when, progress, and
 * Edit, Add an item and More (Copy link, Archive); while archived, Restore and More (Copy link).
 */
function RoadmapHead({
  roadmap,
  projects,
  onAdd,
}: {
  readonly roadmap: Roadmap;
  readonly projects: readonly Project[] | undefined;
  readonly onAdd: () => void;
}): ReactNode {
  const archived = roadmap.archivedAt !== null;
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const showToast = useToast();
  const copyText = useCopyText();
  const answered = useRoadmapAnswer();
  const archiving = useMutation({
    mutationFn: () => archiveRoadmap(roadmap.id),
    onSuccess: async (changed) => {
      showToast(archivedToast(changed.name));
      await answered(changed);
    },
    onError: (error) => showToast(error.message),
  });
  const restoring = useMutation({
    mutationFn: () => restoreRoadmap(roadmap.id),
    onSuccess: async (changed) => {
      showToast(restoredToast(changed.name));
      await answered(changed);
    },
    onError: (error) => showToast(error.message),
  });
  const menu: MenuItem[] = [
    {
      icon: <Icon name="link" size={14} />,
      label: "Copy link",
      onSelect: () => {
        const url = new URL(`/work/roadmaps/${roadmap.id}`, window.location.origin).href;
        copyText(url, {
          copied: "Link to the Roadmap copied.",
          notCopied: `The link couldn't be copied: ${url}`,
        });
      },
    },
    ...(archived
      ? []
      : [
          {
            icon: <Icon name="archive" size={14} />,
            label: "Archive",
            disabled: archiving.isPending,
            onSelect: () => archiving.mutate(),
          },
        ]),
  ];
  return (
    <header className="roadmap-head">
      <div className="roadmap-head-grow">
        <div className="roadmap-head-title">
          <h2>{roadmap.name}</h2>
          {roadmap.archivedAt !== null && (
            <Badge tone="neutral">
              <Icon name="archive" size={12} />
              Archived {dayOf(roadmap.archivedAt)}
            </Badge>
          )}
        </div>
        <p className="roadmap-head-goal">{roadmap.goal}</p>
        <div className="roadmap-head-meta">
          {roadmap.projectIds.map((projectId) => (
            <ProjectChip key={projectId} projectId={projectId} projects={projects} />
          ))}
          <span>{madeByWords(roadmap.createdBy, dayOf(roadmap.createdAt))}</span>
        </div>
        <RoadmapProgressLine progress={roadmap.progress} itemCount={roadmap.items.length} />
      </div>
      <div className="roadmap-head-actions">
        {archived ? (
          <Button
            size="sm"
            iconLeft={<Icon name="archive-restore" size={14} />}
            loading={restoring.isPending}
            onClick={() => restoring.mutate()}
          >
            Restore
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              variant="secondary"
              iconLeft={<Icon name="pencil" size={14} />}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
            <Button size="sm" iconLeft={<Icon name="plus" size={14} />} onClick={onAdd}>
              Add an item
            </Button>
          </>
        )}
        <Menu
          open={menuOpen}
          onOpenChange={setMenuOpen}
          align="end"
          width={200}
          trigger={
            <IconButton
              size="sm"
              variant="secondary"
              icon={<Icon name="ellipsis" size={14} />}
              label={`More for ${roadmap.name}`}
            />
          }
          items={menu}
        />
      </div>
      {editing && !archived && (
        <EditRoadmapWindow roadmap={roadmap} onClose={() => setEditing(false)} />
      )}
    </header>
  );
}

/** One item in its place: its kind, its link, its Projects, its state, its Tasks and its waits. */
function ItemRow({
  item,
  roadmap,
  projects,
}: {
  readonly item: RoadmapItem;
  readonly roadmap: Roadmap;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const showToast = useToast();
  const answered = useRoadmapAnswer();
  const takingOut = useMutation({
    mutationFn: () => takeOutOfRoadmap(item.id),
    onSuccess: async (changed) => {
      showToast(takenOutToast(item.name, changed.name));
      await answered(changed);
    },
    onError: (error) => showToast(error.message),
  });
  const dropped = item.state === "dropped";
  const mark = ITEM_STATE_MARKS[item.state];
  const tasks = itemTasksWords(item);
  return (
    <article className={dropped ? "roadmap-item dropped" : "roadmap-item"} aria-label={item.name}>
      <div className="roadmap-item-main">
        <span className="roadmap-item-title">
          <Icon name={item.kind === "idea" ? "lightbulb" : "flag"} size={14} />
          <RecordLink kind={item.kind} id={item.id} className="roadmap-item-link">
            {dropped ? <s>{item.name}</s> : item.name}
          </RecordLink>
        </span>
        <span className="roadmap-item-marks">
          {item.projectIds.length === 0 ? (
            <ProjectChip projectId={null} projects={projects} />
          ) : (
            item.projectIds.map((projectId) => (
              <ProjectChip key={projectId} projectId={projectId} projects={projects} />
            ))
          )}
          <Badge tone={mark.tone} size="sm">
            {mark.icon && <Icon name={mark.icon} size={11} />}
            {itemStateWords(item)}
          </Badge>
          {tasks && <span className="roadmap-item-tasks">{tasks}</span>}
        </span>
        {item.waitsFor.length > 0 && <WaitsLine waits={item.waitsFor} />}
        {item.kind === "idea" && roadmap.archivedAt === null && isNewItem(item) && (
          <NewIdeaActions ideaId={item.id} />
        )}
      </div>
      {roadmap.archivedAt === null && (
        <IconButton
          size="sm"
          icon={<Icon name="x" size={14} />}
          label={takeOutLabel(item.name)}
          disabled={takingOut.isPending}
          onClick={() => takingOut.mutate()}
        />
      )}
    </article>
  );
}

/** An item not yet shaped: Ready to shape, or Waiting for what it waits for. */
function isNewItem({ state }: RoadmapItem): boolean {
  return state === "ready-to-shape" || state === "waiting";
}

/** A new Idea item's shaping actions, as on its card on Ideas, once the Idea is read. */
function NewIdeaActions({ ideaId }: { readonly ideaId: string }): ReactNode {
  const idea = useQuery(ideaQueries.list()).data?.find(({ id }) => id === ideaId);
  if (idea?.state !== "new") return null;
  return <IdeaShapingActions idea={idea} size="sm" className="roadmap-item-actions" />;
}

/** "Waits for “A”, “B”", each a link with its mark: (done), (dropped) struck, (outside this Roadmap). */
function WaitsLine({ waits }: { readonly waits: readonly RoadmapItemWait[] }): ReactNode {
  return (
    <span className="roadmap-item-waits">
      Waits for{" "}
      {waits.map((wait, index) => {
        const marks = waitMarkWords(wait);
        return (
          <span key={wait.id} className="roadmap-item-wait">
            <RecordLink kind={wait.kind} id={wait.id} className="roadmap-item-wait-link">
              {wait.standing === "dropped" ? <s>“{wait.name}”</s> : `“${wait.name}”`}
            </RecordLink>
            {marks !== "" && ` ${marks}`}
            {index < waits.length - 1 && ", "}
          </span>
        );
      })}
    </span>
  );
}

/** Edit the Roadmap: its name, goal and Projects; closing with changes asks first. */
function EditRoadmapWindow({
  roadmap,
  onClose,
}: {
  readonly roadmap: Roadmap;
  readonly onClose: () => void;
}): ReactNode {
  const showToast = useToast();
  const answered = useRoadmapAnswer();
  const saving = useMutation({
    mutationFn: ({ name, goal, projectIds }: RoadmapDraft) =>
      changeRoadmap(roadmap.id, { name, goal, projectIds: [...projectIds] }),
    onSuccess: async (changed) => {
      showToast(savedToast(changed.name));
      onClose();
      await answered(changed);
    },
  });
  return (
    <RoadmapWindow
      title="Edit the Roadmap"
      button="Save"
      refusedTitle="The Roadmap can't be saved"
      start={{ name: roadmap.name, goal: roadmap.goal, projectIds: roadmap.projectIds }}
      saving={saving}
      onSave={(draft) => saving.mutate(draft)}
      onClose={onClose}
    />
  );
}

/** An item Add an item couldn't add, with why. */
interface RefusedItem {
  readonly candidate: WaitCandidate;
  readonly error: Error;
}

/**
 * Add an item: one search over the new Ideas and the Initiatives not Dropped, in no Roadmap, that
 * are Office-wide or in the Roadmap's Projects; several can be chosen and are added one after
 * another, and any refused stay listed in the window with the service's words.
 */
function AddAnItemDialog({
  roadmap,
  onClose,
}: {
  readonly roadmap: Roadmap;
  readonly onClose: () => void;
}): ReactNode {
  const ideas = useQuery(ideaQueries.list()).data;
  const initiatives = useQuery(initiativeQueries.list()).data;
  const roadmaps = useQuery(roadmapQueries.list()).data?.roadmaps;
  const projects = useQuery(projectQueries.list()).data;
  const showToast = useToast();
  const answered = useRoadmapAnswer();
  const [search, setSearch] = useState("");
  const [chosenIds, setChosenIds] = useState<readonly string[]>([]);
  const read = ideas !== undefined && initiatives !== undefined && roadmaps !== undefined;
  const candidates = read
    ? roadmapCandidates(ideas, initiatives, roadmaps, roadmap.projectIds)
    : [];
  const found = candidatesMatching(candidates, search);
  // The search narrows what is shown, not what is chosen; chosen items are added in the list's order.
  const chosen = candidates.filter(({ id }) => chosenIds.includes(id));
  const adding = useMutation({
    mutationFn: async (items: readonly WaitCandidate[]) => {
      const refused: RefusedItem[] = [];
      let changed: Roadmap | undefined;
      for (const candidate of items) {
        try {
          changed = await addToRoadmap(roadmap.id, candidate.id);
        } catch (error) {
          refused.push({
            candidate,
            error: error instanceof Error ? error : new Error(String(error)),
          });
          continue;
        }
        await answered(changed);
      }
      return { refused, changed };
    },
    onSuccess: ({ refused, changed }, items) => {
      const refusedIds = refused.map(({ candidate }) => candidate.id);
      setChosenIds(refusedIds);
      if (refused.length > 0) return;
      showToast(
        addedAllToast(
          items.map(({ name }) => name),
          changed?.name ?? roadmap.name,
        ),
      );
      onClose();
    },
  });
  const refused = adding.data?.refused ?? [];
  const chooseShown = (shownIds: readonly string[]): void => {
    const shown = new Set(found.map(({ id }) => id));
    setChosenIds([...chosenIds.filter((id) => !shown.has(id)), ...shownIds]);
  };
  return (
    <Dialog
      size="medium"
      title={`Add to ${roadmap.name}`}
      unsavedChanges={chosen.length > 0}
      onClose={onClose}
      actions={
        <Button
          loading={adding.isPending}
          disabled={chosen.length === 0}
          {...(chosen.length === 0 && { title: "Choose an Idea or an Initiative." })}
          onClick={() => {
            if (chosen.length > 0) adding.mutate(chosen);
          }}
        >
          {addButtonWords(chosen.length)}
        </Button>
      }
    >
      <div className="dialog-stack">
        {refused.length > 0 && (
          <Alert tone="danger" title={notAddedTitle(refused.length)}>
            <ul className="refusal-reasons">
              {refused.map(({ candidate, error }) => (
                <li key={candidate.id}>
                  {candidate.name}: {refusalReasons(error).join(" ")}
                </li>
              ))}
            </ul>
          </Alert>
        )}
        <Input
          aria-label="Idea or Initiative"
          placeholder="Find an Idea or an Initiative by its name"
          iconLeft={<Icon name="search" size={14} />}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {!read ? (
          <p className="task-quiet">Reading the Ideas and Initiatives…</p>
        ) : candidates.length === 0 ? (
          <p className="task-quiet">{nothingToAddWords(roadmap.name)}</p>
        ) : found.length === 0 ? (
          <p className="task-quiet">No Idea or Initiative is named “{search.trim()}”.</p>
        ) : (
          <CheckboxList
            label="Ideas and Initiatives"
            options={found.map((candidate) => ({
              value: candidate.id,
              label: (
                <span className="task-dependencies-option">
                  <Icon name={candidate.kind === "idea" ? "lightbulb" : "flag"} size={13} />
                  <span>{candidate.name}</span>
                  {candidate.projectIds.length === 0 ? (
                    <ProjectChip projectId={null} projects={projects} />
                  ) : (
                    candidate.projectIds.map((projectId) => (
                      <ProjectChip key={projectId} projectId={projectId} projects={projects} />
                    ))
                  )}
                </span>
              ),
            }))}
            values={chosenIds}
            onChange={chooseShown}
          />
        )}
      </div>
    </Dialog>
  );
}

/** The page when the Roadmap can't be read: no Roadmap has that id (404), or the service refused. */
function MissingRoadmap({ error }: { readonly error: Error }): ReactNode {
  const gone = error instanceof ApiError && error.status === 404;
  if (!gone) {
    return (
      <div className="roadmap-page">
        <Alert tone="danger" title={error.message} />
      </div>
    );
  }
  return (
    <div className="roadmap-page">
      <EmptyState
        icon="file-x"
        title={error.message}
        action={<Link to="/work/roadmaps">Back to Roadmaps</Link>}
      />
    </div>
  );
}
