import { Injectable } from "@nestjs/common";
import { creatorWords, type Creator } from "../domain/author.js";
import type { MentioningRecordKind } from "../domain/files-space-links.js";
import {
  FilesSpaceLinkRepository,
  type FilesSpaceLinkOwner,
} from "../ports/files-space-link-repository.js";
import { IdeaRepository } from "../ports/idea-repository.js";
import { InitiativeRepository } from "../ports/initiative-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { WorkFilesSpaceMentions } from "../ports/work-files-space-mentions.js";

/** A Task, an Initiative or an Idea that links a file or folder. */
export interface WorkPlaceRef {
  readonly kind: "task" | "initiative" | "idea";
  readonly id: string;
}

/**
 * A record of Work's that links a file or folder (spec §2.17, "Where files and folders are
 * linked"): as an Attachment, or as a Mention in its text, a Handover note's on its Task. `by` is
 * worded as a History words an Author.
 */
export interface WorkLinkPlace extends WorkPlaceRef {
  readonly title: string;
  readonly as: "attachment" | "mention";
  readonly by: string;
  readonly at: Date;
}

/**
 * Work's places linking Files space entries, for Files' Linked from: the shape of Files'
 * `LinkedFromFiller`, which the composition root adds under `work`, as neither module imports the
 * other.
 */
@Injectable()
export class WorkLinkedFrom {
  constructor(
    private readonly links: FilesSpaceLinkRepository,
    private readonly mentions: WorkFilesSpaceMentions,
    private readonly tasks: TaskRepository,
    private readonly initiatives: InitiativeRepository,
    private readonly ideas: IdeaRepository,
  ) {}

  /**
   * The places that link the entry, each once, the newest first: a place that both attaches and
   * mentions it is one place, shown by its first link or Mention. A record no longer there is left
   * out.
   */
  async linkedFrom(
    entryId: string,
  ): Promise<{ readonly places: readonly WorkLinkPlace[]; readonly total: number }> {
    const linking = await this.linking([entryId]);
    const firsts = new Map<string, Linking>();
    for (const each of linking.toSorted((one, other) => one.at.getTime() - other.at.getTime())) {
      const key = placeKey(each.place);
      if (!firsts.has(key)) firsts.set(key, each);
    }
    const places = (
      await Promise.all(
        [...firsts.values()].map(async ({ place, as, by, at }) => {
          const title = await this.titleOf(place);
          return title === undefined
            ? []
            : [{ ...place, title, as, by: creatorWords(by), at } satisfies WorkLinkPlace];
        }),
      )
    )
      .flat()
      .toSorted(
        (one, other) =>
          other.at.getTime() - one.at.getTime() || placeKey(one).localeCompare(placeKey(other)),
      );
    return { places, total: places.length };
  }

  /** Each place that links any of the entries, once per entry it links. */
  async placesLinking(
    entryIds: readonly string[],
  ): Promise<readonly { readonly entryId: string; readonly place: WorkPlaceRef }[]> {
    if (entryIds.length === 0) return [];
    const seen = new Set<string>();
    const answers: { entryId: string; place: WorkPlaceRef }[] = [];
    for (const { entryId, place } of await this.linking(entryIds)) {
      const key = `${entryId}\u0000${placeKey(place)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      answers.push({ entryId, place });
    }
    return answers;
  }

  private async linking(entryIds: readonly string[]): Promise<Linking[]> {
    const [links, mentions] = await Promise.all([
      this.links.linking(entryIds),
      this.mentions.mentioning(entryIds),
    ]);
    return [
      ...links.map(({ entryId, owner, addedBy, addedAt }) => ({
        entryId,
        place: placeOfOwner(owner),
        as: "attachment" as const,
        by: addedBy,
        at: addedAt,
      })),
      ...mentions.map(({ entryId, text, mentionedBy, mentionedAt }) => ({
        entryId,
        place: { kind: PLACE_OF_TEXT[text.kind], id: text.recordId },
        as: "mention" as const,
        by: mentionedBy,
        at: mentionedAt,
      })),
    ];
  }

  private async titleOf({ kind, id }: WorkPlaceRef): Promise<string | undefined> {
    switch (kind) {
      case "task":
        return (await this.tasks.find(id))?.title;
      case "initiative":
        return (await this.initiatives.find(id))?.name;
      case "idea":
        return (await this.ideas.find(id))?.title;
    }
  }
}

interface Linking {
  readonly entryId: string;
  readonly place: WorkPlaceRef;
  readonly as: "attachment" | "mention";
  readonly by: Creator;
  readonly at: Date;
}

/** The record whose text it is: a Handover note's is its Task's. */
const PLACE_OF_TEXT: Readonly<Record<MentioningRecordKind, WorkPlaceRef["kind"]>> = {
  description: "task",
  plan: "task",
  "handover-note": "task",
  "idea-notes": "idea",
  "initiative-outcome": "initiative",
};

function placeOfOwner(owner: FilesSpaceLinkOwner): WorkPlaceRef {
  switch (owner.kind) {
    case "task":
      return { kind: "task", id: owner.taskId };
    case "initiative":
      return { kind: "initiative", id: owner.initiativeId };
    case "idea":
      return { kind: "idea", id: owner.ideaId };
  }
}

function placeKey({ kind, id }: WorkPlaceRef): string {
  return `${kind}\u0000${id}`;
}
