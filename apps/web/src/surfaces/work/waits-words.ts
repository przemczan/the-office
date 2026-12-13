import type {
  Idea,
  IdeaState,
  Initiative,
  InitiativeState,
  Wait,
  WaitRecord,
  WaitRecordKind,
} from "@the-office/contracts";

/** An Idea or an Initiative as a wait names it, enough to pick it in Add a wait. */
export interface WaitCandidate {
  readonly kind: WaitRecordKind;
  readonly id: string;
  readonly name: string;
  readonly projectIds: readonly string[];
}

/** What one record waits for and what waits for it, each in the order the waits were added. */
export interface RecordWaits {
  readonly waitsFor: readonly Wait[];
  readonly waitedForBy: readonly Wait[];
}

/** The waits of the record with `id`, from every wait (GET /waits). */
export function waitsOf(id: string, waits: readonly Wait[]): RecordWaits {
  return {
    waitsFor: waits.filter(({ waiting }) => waiting.id === id),
    waitedForBy: waits.filter(({ waitsFor }) => waitsFor.id === id),
  };
}

/** What still holds the record back: each record it waits for not yet Done nor Dropped. */
export function holdingOf({ waitsFor }: RecordWaits): readonly WaitRecord[] {
  return waitsFor.filter(({ holds }) => holds).map(({ waitsFor: record }) => record);
}

/** The Waiting badge's words: "Waits for <name>", the first not Done, "and N more" after it. */
export function waitingWords(holding: readonly WaitRecord[]): string | undefined {
  const [first, ...more] = holding;
  if (first === undefined) return undefined;
  return more.length === 0
    ? `Waits for ${first.name}`
    : `Waits for ${first.name} and ${more.length} more`;
}

/** The Waits for fold's summary (spec screens/initiative-page.md, "Waits for"). */
export function waitsSummary(waits: RecordWaits): string {
  if (waits.waitsFor.length > 0) {
    return `Waits for ${waits.waitsFor.length}, ${holdingOf(waits).length} not done`;
  }
  if (waits.waitedForBy.length > 0) {
    return `Waits for nothing · waited for by ${waits.waitedForBy.length}`;
  }
  return "Nothing";
}

/** Whether the Idea takes waits added and removed: only a new one (spec 2.1.4, "Waits for"). */
export function ideaTakesWaits(idea: Pick<Idea, "state">): boolean {
  return idea.state === "new";
}

/** Whether the Initiative takes waits added and removed: shaping or active, never archived. */
export function initiativeTakesWaits(
  initiative: Pick<Initiative, "state" | "archivedAt">,
): boolean {
  return (
    (initiative.state === "shaping" || initiative.state === "active") &&
    initiative.archivedAt === null
  );
}

/** The state a record of a wait shows, as its badge says it. */
export function waitRecordStateName({ kind, state }: Pick<WaitRecord, "kind" | "state">): string {
  if (kind === "idea") return IDEA_STATE_NAMES[state as IdeaState];
  return INITIATIVE_STATE_NAMES[state as InitiativeState];
}

const IDEA_STATE_NAMES: Readonly<Record<IdeaState, string>> = {
  new: "New",
  shaped: "Shaped",
  dropped: "Dropped",
};

const INITIATIVE_STATE_NAMES: Readonly<Record<InitiativeState, string>> = {
  shaping: "Shaping",
  active: "Active",
  done: "Done",
  dropped: "Dropped",
};

/**
 * What Add a wait offers the record with `waitingId`: new Ideas and Initiatives Shaping, Active or
 * Done, in every Project, but for the record itself and what it already waits for; the service
 * refuses a cycle in its own words. Initiatives first, then Ideas, each by name.
 */
export function waitCandidates(
  waitingId: string,
  ideas: readonly Idea[],
  initiatives: readonly Initiative[],
  waits: readonly Wait[],
): WaitCandidate[] {
  const waitedFor = new Set(
    waits.filter(({ waiting }) => waiting.id === waitingId).map(({ waitsFor }) => waitsFor.id),
  );
  const offered = (id: string): boolean => id !== waitingId && !waitedFor.has(id);
  const byName = (a: WaitCandidate, b: WaitCandidate): number => a.name.localeCompare(b.name);
  return [
    ...initiatives
      .filter(({ id, state }) => state !== "dropped" && offered(id))
      .map(({ id, name, projectIds }): WaitCandidate => ({
        kind: "initiative",
        id,
        name,
        projectIds,
      }))
      .toSorted(byName),
    ...ideas
      .filter(({ id, state }) => state === "new" && offered(id))
      .map(({ id, title, projectId }): WaitCandidate => ({
        kind: "idea",
        id,
        name: title,
        projectIds: projectId === null ? [] : [projectId],
      }))
      .toSorted(byName),
  ];
}

/** The candidates whose name holds the words, whatever the case. */
export function candidatesMatching(
  candidates: readonly WaitCandidate[],
  search: string,
): WaitCandidate[] {
  const words = search.trim().toLowerCase();
  return candidates.filter(({ name }) => name.toLowerCase().includes(words));
}
