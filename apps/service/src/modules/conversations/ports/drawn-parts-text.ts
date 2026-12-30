import type { Message } from "../domain/message.js";

/**
 * An Agent's Markdown with its drawn parts written as plain text (spec §2.4.4, "Drawn parts"), for
 * every reader that doesn't draw: another session, a Shelf tool. The log keeps what the Agent wrote.
 */
export abstract class DrawnPartsText {
  abstract of(markdown: string): string;

  /** The messages with what each person wrote, Handover notes too, read so; every other as it is. */
  inMessages(messages: readonly Message[]): readonly Message[] {
    return messages.map((message) =>
      message.kind === "person" || message.kind === "handover-note"
        ? { ...message, text: this.of(message.text) }
        : message,
    );
  }
}
