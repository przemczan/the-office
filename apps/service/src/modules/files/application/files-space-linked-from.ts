import { Injectable } from "@nestjs/common";

/**
 * A place that links a file or folder: as an Attachment, or as a Mention in its text or a message.
 * `by` is who linked it, worded as a record's History words it, and `at` when.
 */
export interface LinkPlace {
  readonly kind: "task" | "initiative" | "idea" | "thread";
  readonly id: string;
  readonly title: string;
  readonly as: "attachment" | "mention";
  readonly by: string;
  readonly at: Date;
}

/** The places one module finds that link an entry, and how many there are in all. */
export interface LinkedFrom {
  readonly places: readonly LinkPlace[];
  readonly total: number;
}

/** One place, by its kind and id, that links one of the entries asked about. */
export interface PlaceLinking {
  readonly entryId: string;
  readonly place: { readonly kind: LinkPlace["kind"]; readonly id: string };
}

/**
 * Answers, for one module, which of its places link Files space entries. An entry is asked by its
 * id alone, as a move to another Files space keeps it and its links follow it.
 */
export interface LinkedFromFiller {
  /** The places that link one entry, each once, as its page lists them. */
  linkedFrom(entryId: string): Promise<LinkedFrom>;
  /** Each place that links any of these entries, once per entry it links. */
  placesLinking(entryIds: readonly string[]): Promise<readonly PlaceLinking[]>;
}

/** An entry whose links are counted, with the ids of what is below it, which count in the total. */
export interface EntryToCount {
  readonly entryId: string;
  readonly below: readonly string[];
}

/**
 * Each entry's own places, in the order asked, and the places that link any of them or anything
 * below them, each counted once.
 */
export interface LinkedCounts {
  readonly entries: readonly { readonly entryId: string; readonly places: number }[];
  readonly total: number;
}

/**
 * The registry of the modules that link Files space entries (spec §2.17): Files never imports them,
 * so each `add`s a filler when it starts, and Files merges what they answer.
 */
@Injectable()
export class FilesSpaceLinkedFrom {
  private readonly fillers = new Map<string, LinkedFromFiller>();

  /** Adds a module's filler under a name of its own, such as `work`. */
  add(name: string, filler: LinkedFromFiller): void {
    if (this.fillers.has(name)) throw new Error(`The links from ${name} are filled twice.`);
    this.fillers.set(name, filler);
  }

  /**
   * Every filler's places together and the sum of their totals. The screen leaves the order open:
   * the newest first, as each filler gives its own.
   */
  async linkedFrom(entryId: string): Promise<LinkedFrom> {
    const answers = await Promise.all(
      [...this.fillers.values()].map((filler) => filler.linkedFrom(entryId)),
    );
    return {
      places: answers
        .flatMap(({ places }) => places)
        .toSorted(
          (one, other) =>
            other.at.getTime() - one.at.getTime() || placeKey(one).localeCompare(placeKey(other)),
        ),
      total: answers.reduce((sum, { total }) => sum + total, 0),
    };
  }

  /**
   * How many distinct places link each entry, and how many link any entry or anything below one,
   * each place counted once however many of them it links.
   */
  async linkedCounts(entries: readonly EntryToCount[]): Promise<LinkedCounts> {
    const asked = [...new Set(entries.flatMap(({ entryId, below }) => [entryId, ...below]))];
    const linking =
      asked.length === 0
        ? []
        : (
            await Promise.all(
              [...this.fillers.values()].map((filler) => filler.placesLinking(asked)),
            )
          ).flat();
    const placesOf = new Map<string, Set<string>>();
    for (const { entryId, place } of linking) {
      const places = placesOf.get(entryId) ?? new Set<string>();
      places.add(placeKey(place));
      placesOf.set(entryId, places);
    }
    const all = new Set<string>();
    for (const { entryId, below } of entries) {
      for (const id of [entryId, ...below]) {
        for (const place of placesOf.get(id) ?? []) all.add(place);
      }
    }
    return {
      entries: entries.map(({ entryId }) => ({
        entryId,
        places: placesOf.get(entryId)?.size ?? 0,
      })),
      total: all.size,
    };
  }
}

function placeKey({ kind, id }: PlaceLinking["place"]): string {
  return `${kind}\u0000${id}`;
}
