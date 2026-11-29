import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  addSavedDropReason,
  inOfferedOrder,
  renameSavedDropReason,
  type SavedDropReason,
} from "../domain/saved-drop-reason.js";
import { SavedDropReasonRemoved, SavedDropReasonUsed } from "../domain/saved-drop-reason-events.js";
import { SavedDropReasonNotFound } from "../domain/saved-drop-reason-not-found.js";
import { SavedDropReasonRefused } from "../domain/saved-drop-reason-refused.js";
import { SavedDropReasonRepository } from "../ports/saved-drop-reason-repository.js";

/** The Office-wide list of Saved Drop reasons, offered under Reason at every Drop. */
@Injectable()
export class SavedDropReasonService {
  constructor(
    private readonly repository: SavedDropReasonRepository,
    private readonly events: EventBus,
  ) {}

  /** The last used first, those not used yet after, by when added, newest first. */
  async list(): Promise<readonly SavedDropReason[]> {
    return inOfferedOrder(await this.repository.list());
  }

  /** Refuses with every reason, before adding, when the words break a rule. */
  async add(words: string): Promise<SavedDropReason> {
    const { savedDropReason, event } = addSavedDropReason(
      randomUUID(),
      words,
      await this.repository.list(),
      new Date(),
    );
    try {
      await this.repository.add(savedDropReason);
    } catch (error) {
      // Two adds of the same words at once: the database's unique index refuses the second.
      if (
        (await this.repository.list()).some(
          (each) => each.words.toLowerCase() === savedDropReason.words.toLowerCase(),
        )
      ) {
        throw new SavedDropReasonRefused([
          `Another saved reason already has those words: "${savedDropReason.words}".`,
        ]);
      }
      throw error;
    }
    await this.events.publish(event);
    return savedDropReason;
  }

  async rename(id: string, words: string): Promise<SavedDropReason> {
    const existing = await this.repository.list();
    const reason = existing.find((each) => each.id === id);
    if (!reason) throw new SavedDropReasonNotFound(id);
    const { savedDropReason, event } = renameSavedDropReason(reason, words, existing);
    if (!(await this.repository.rename(id, savedDropReason.words))) {
      throw new SavedDropReasonNotFound(id);
    }
    await this.events.publish(event);
    return savedDropReason;
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repository.remove(id))) throw new SavedDropReasonNotFound(id);
    await this.events.publish(new SavedDropReasonRemoved(id));
  }

  /** A Drop used these words: the saved reason with them, ignoring case, is the last used. */
  async markUsed(words: string): Promise<void> {
    const used = await this.repository.markUsed(words.trim(), new Date());
    if (used) await this.events.publish(new SavedDropReasonUsed(used));
  }
}
