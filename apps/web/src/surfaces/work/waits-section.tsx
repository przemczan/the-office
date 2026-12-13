import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Idea, Initiative, Project, Wait, WaitRecord } from "@the-office/contracts";
import {
  Badge,
  Button,
  Dialog,
  Icon,
  IconButton,
  Input,
  PlainMark,
  RadioGroup,
  type BadgeProps,
} from "@the-office/ui";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import {
  addWait,
  ideaQueries,
  initiativeQueries,
  removeWait,
  waitQueries,
} from "../../api/work.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { INITIATIVE_STATE_TONES } from "./initiative-words.ts";
import { RecordFold } from "./record-fold.tsx";
import { useFold } from "./record-folds.ts";
import {
  candidatesMatching,
  holdingOf,
  ideaTakesWaits,
  initiativeTakesWaits,
  waitCandidates,
  waitingWords,
  waitRecordStateName,
  waitsOf,
  waitsSummary,
  type RecordWaits,
  type WaitCandidate,
} from "./waits-words.ts";

const NO_WAITS: readonly Wait[] = [];

/** What the record waits for and what waits for it, from every wait the work events keep current. */
export function useRecordWaits(id: string): RecordWaits {
  const waits = useQuery(waitQueries.all()).data?.waits ?? NO_WAITS;
  return waitsOf(id, waits);
}

/**
 * **Waiting** (hourglass icon) while the record waits for anything not yet Done, its words naming
 * the first, "and N more" after it (spec 2.1.4, "What counts as Done for a wait").
 */
export function WaitingBadge({
  recordId,
  size,
}: {
  readonly recordId: string;
  readonly size?: BadgeProps["size"];
}): ReactNode {
  const words = waitingWords(holdingOf(useRecordWaits(recordId)));
  if (words === undefined) return null;
  return (
    <PlainMark words={words} className="waiting-mark">
      <Badge tone="warning" size={size}>
        <Icon name="hourglass" size={size === "sm" ? 11 : 12} />
        Waiting
      </Badge>
    </PlainMark>
  );
}

/**
 * An Idea card's waits (spec screens/ideas.md, "Waits"): a line "Waits for" and a line "Waited for
 * by", each while it has an entry; a new Idea's own waits can be removed.
 */
export function IdeaWaits({ idea }: { readonly idea: Idea }): ReactNode {
  const waits = useRecordWaits(idea.id);
  const projects = useQuery(projectQueries.list()).data;
  const removing = useRemovingWait(idea.title);
  const editable = ideaTakesWaits(idea);
  if (waits.waitsFor.length === 0 && waits.waitedForBy.length === 0) return null;
  return (
    <div className="record-waits" role="group" aria-label="Waits">
      {waits.waitsFor.length > 0 && (
        <WaitsLine label="Waits for">
          {waits.waitsFor.map(({ waitsFor: record }) => (
            <span key={record.id} className="wait-chip">
              <WaitRecordParts record={record} projects={projects} />
              {editable && (
                <RemoveWaitButton
                  record={record}
                  pending={removing.isPending}
                  onRemove={() => removing.mutate({ waitingId: idea.id, record })}
                />
              )}
            </span>
          ))}
        </WaitsLine>
      )}
      {waits.waitedForBy.length > 0 && (
        <WaitsLine label="Waited for by">
          {waits.waitedForBy.map(({ waiting: record }) => (
            <span key={record.id} className="wait-chip">
              <WaitRecordParts record={record} projects={projects} />
            </span>
          ))}
        </WaitsLine>
      )}
    </div>
  );
}

function WaitsLine({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="record-waits-line" role="group" aria-label={label}>
      <span className="record-waits-label">{label}</span>
      {children}
    </div>
  );
}

/**
 * The Initiative's fold "Waits for" (spec screens/initiative-page.md, "Waits for"): shown while it
 * waits for something, something waits for it, or it takes waits; open at first while anything it
 * waits for isn't Done yet. Shaping or active, it adds and removes its waits.
 */
export function InitiativeWaitsFold({
  initiative,
}: {
  readonly initiative: Initiative;
}): ReactNode {
  const waits = useRecordWaits(initiative.id);
  const projects = useQuery(projectQueries.list()).data;
  const fold = useFold(
    { kind: "initiative", id: initiative.id },
    "waits-for",
    holdingOf(waits).length > 0,
  );
  const [adding, setAdding] = useState(false);
  const removing = useRemovingWait(initiative.name);
  const editable = initiativeTakesWaits(initiative);
  if (!editable && waits.waitsFor.length === 0 && waits.waitedForBy.length === 0) return null;
  return (
    <RecordFold
      fold={fold}
      icon="hourglass"
      title="Waits for"
      summary={waitsSummary(waits)}
      {...(editable && {
        side: (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              fold.open();
              setAdding(true);
            }}
          >
            Add a wait
          </Button>
        ),
      })}
    >
      {waits.waitsFor.length === 0 && waits.waitedForBy.length === 0 && (
        <p className="task-quiet">
          It waits for nothing, and nothing waits for it. Add a wait to hold its Tasks until an Idea
          or an Initiative is Done.
        </p>
      )}
      {waits.waitsFor.length > 0 && (
        <WaitList
          label="Waits for"
          records={waits.waitsFor.map(({ waitsFor }) => waitsFor)}
          projects={projects}
        >
          {(record) =>
            editable && (
              <RemoveWaitButton
                record={record}
                pending={removing.isPending}
                onRemove={() => removing.mutate({ waitingId: initiative.id, record })}
              />
            )
          }
        </WaitList>
      )}
      {waits.waitedForBy.length > 0 && (
        <WaitList
          label="Waited for by"
          records={waits.waitedForBy.map(({ waiting }) => waiting)}
          projects={projects}
        />
      )}
      {adding && (
        <AddWaitDialog
          waiting={{ id: initiative.id, name: initiative.name }}
          onClose={() => setAdding(false)}
        />
      )}
    </RecordFold>
  );
}

/** What the record waits for, or what waits for it, a row each. */
function WaitList({
  label,
  records,
  projects,
  children,
}: {
  readonly label: string;
  readonly records: readonly WaitRecord[];
  readonly projects: readonly Project[] | undefined;
  /** What a row can do, at its end. */
  readonly children?: (record: WaitRecord) => ReactNode;
}): ReactNode {
  return (
    <section className="task-dependencies" aria-label={label}>
      <div className="task-dependencies-label">{label}</div>
      <ul className="task-dependencies-list">
        {records.map((record) => (
          <li key={record.id}>
            <WaitRecordParts record={record} projects={projects} />
            {children?.(record)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A record of a wait: its icon, its name linking to it, its Projects and its state. */
function WaitRecordParts({
  record,
  projects,
}: {
  readonly record: WaitRecord;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  const dropped = record.state === "dropped";
  const name = (
    <span className={dropped ? "wait-record-name wait-record-dropped" : "wait-record-name"}>
      {record.name}
    </span>
  );
  return (
    <>
      <Icon name={record.kind === "idea" ? "lightbulb" : "flag"} size={13} />
      {record.kind === "idea" ? (
        <Link to="/work/ideas" search={{ idea: record.id }} className="wait-record-link">
          {name}
        </Link>
      ) : (
        <Link
          to="/work/initiatives/$initiativeId"
          params={{ initiativeId: record.id }}
          className="wait-record-link"
        >
          {name}
        </Link>
      )}
      {record.projectIds.length === 0
        ? record.kind === "idea" && <ProjectChip projectId={null} projects={projects} />
        : record.projectIds.map((projectId) => (
            <ProjectChip key={projectId} projectId={projectId} projects={projects} />
          ))}
      <Badge tone={stateTone(record)} size="sm">
        {waitRecordStateName(record)}
      </Badge>
    </>
  );
}

function stateTone(record: WaitRecord): NonNullable<BadgeProps["tone"]> {
  if (record.kind === "initiative") {
    return INITIATIVE_STATE_TONES[record.state as Initiative["state"]];
  }
  return record.state === "new" ? "accent" : "neutral";
}

function RemoveWaitButton({
  record,
  pending,
  onRemove,
}: {
  readonly record: WaitRecord;
  readonly pending: boolean;
  readonly onRemove: () => void;
}): ReactNode {
  return (
    <IconButton
      icon={<Icon name="x" size={14} />}
      label={`Stop waiting for ${record.name}`}
      size="xs"
      disabled={pending}
      onClick={onRemove}
    />
  );
}

/** Remove a wait, toasting "<waiting> no longer waits for <name>." or the refusal. */
function useRemovingWait(waitingName: string) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  return useMutation({
    mutationFn: ({ waitingId, record }: { waitingId: string; record: WaitRecord }) =>
      removeWait(waitingId, record.id),
    onSuccess: (_wait, { record }) =>
      showToast(`${waitingName} no longer waits for ${record.name}.`),
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(waitQueries.all()),
  });
}

/**
 * Add a wait (spec screens/ideas.md, "Waits"; screens/initiative-page.md, "Waits for"): one search
 * over the Ideas and Initiatives of every Project, and Add; a refusal, such as a cycle, shows in
 * the window in the service's words.
 */
export function AddWaitDialog({
  waiting,
  onClose,
}: {
  /** The Idea or Initiative that is to wait: its id and its name (an Idea's title). */
  readonly waiting: { readonly id: string; readonly name: string };
  readonly onClose: () => void;
}): ReactNode {
  const ideas = useQuery(ideaQueries.list()).data;
  const initiatives = useQuery(initiativeQueries.list()).data;
  const waits = useQuery(waitQueries.all()).data?.waits;
  const projects = useQuery(projectQueries.list()).data;
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string>();
  const read = ideas !== undefined && initiatives !== undefined && waits !== undefined;
  const candidates = read ? waitCandidates(waiting.id, ideas, initiatives, waits) : [];
  const found = candidatesMatching(candidates, search);
  // A choice the search hides is no longer what the user sees chosen.
  const chosenOne = found.find(({ id }) => id === chosen);
  const adding = useMutation({
    mutationFn: (candidate: WaitCandidate) => addWait(waiting.id, candidate.id),
    onSuccess: (_wait, candidate) => {
      showToast(`${waiting.name} now waits for ${candidate.name}.`);
      onClose();
    },
    onSettled: () => queryClient.invalidateQueries(waitQueries.all()),
  });
  return (
    <Dialog
      size="medium"
      title={`What does ${waiting.name} wait for?`}
      unsavedChanges={chosenOne !== undefined}
      onClose={onClose}
      actions={
        <Button
          loading={adding.isPending}
          disabled={chosenOne === undefined}
          onClick={() => {
            if (chosenOne !== undefined) adding.mutate(chosenOne);
          }}
        >
          Add
        </Button>
      }
    >
      <div className="dialog-stack">
        <p className="dialog-text">
          While {waiting.name} waits for an Idea or an Initiative not yet Done, none of its Tasks
          starts; shaping and planning go on. It can be in any Project.
        </p>
        {adding.error && <RefusalAlert title="The wait can't be added" error={adding.error} />}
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
          <p className="task-quiet">
            Nothing else to wait for: capture an Idea or shape an Initiative first.
          </p>
        ) : found.length === 0 ? (
          <p className="task-quiet">No Idea or Initiative is named “{search.trim()}”.</p>
        ) : (
          <RadioGroup
            options={found.map((candidate) => ({
              value: candidate.id,
              label: (
                <span className="task-dependencies-option">
                  <Icon name={candidate.kind === "idea" ? "lightbulb" : "flag"} size={13} />
                  {candidate.name}
                  {candidate.projectIds.map((projectId) => (
                    <ProjectChip key={projectId} projectId={projectId} projects={projects} />
                  ))}
                </span>
              ),
            }))}
            value={chosenOne?.id}
            onChange={setChosen}
          />
        )}
      </div>
    </Dialog>
  );
}
