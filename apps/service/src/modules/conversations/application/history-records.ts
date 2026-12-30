import { readEach } from "../../../platform/database/fan-out.js";
import type { RoleCards } from "../../people/index.js";
import type { Decision } from "../domain/decision.js";
import type { Message } from "../domain/message.js";
import type { Proposal } from "../domain/proposal.js";
import type { HistoryRecords } from "../domain/thread-history-words.js";
import type { DrawnPartsText } from "../ports/drawn-parts-text.js";
import type { LoggedMessage, ThreadRepository } from "../ports/thread-repository.js";

/** What the messages' words name: each person, Decision and Proposal, read once. */
export async function historyRecordsOf(
  logged: readonly LoggedMessage[],
  threads: ThreadRepository,
  roleCards: RoleCards,
  drawnParts: DrawnPartsText,
): Promise<HistoryRecords> {
  const messages = logged.map(({ message }) => message);
  const decisions = new Map(
    (await threads.decisionsWithIds(idsOf(messages, "decision"))).map((decision) => [
      decision.id,
      decision,
    ]),
  );
  const proposals = await recordsByKey(idsOf(messages, "proposal"), (id) => threads.proposal(id));
  const roleKeys = new Set([
    ...logged.map(({ thread }) => thread.roleKey),
    ...messages.flatMap(roleKeysNamedBy),
    ...[...decisions.values()].flatMap(({ answer }) =>
      answer?.answeredBy === undefined ? [] : [answer.answeredBy],
    ),
  ]);
  const people = await recordsByKey([...roleKeys], (roleKey) => personWords(roleKey, roleCards));
  return {
    person: (roleKey) => people.get(roleKey) ?? roleKey,
    decision: (id): Decision | undefined => decisions.get(id),
    proposal: (id): Proposal | undefined => proposals.get(id),
    withoutDrawnParts: (markdown) => drawnParts.of(markdown),
  };
}

/** The person filling the Role, or who filled it, by name and Role; undefined for nobody ever. */
export async function personWords(
  roleKey: string,
  roleCards: RoleCards,
): Promise<string | undefined> {
  const hired = await roleCards.find(roleKey);
  if (hired) return `${hired.card.name}, the ${hired.card.title}`;
  const letGo = await roleCards.findLetGo(roleKey);
  return letGo && `${letGo.name}, once the ${roleCards.roleTitle(roleKey)}`;
}

/** The ids of the Decisions or Proposals the messages show, each once. */
function idsOf(messages: readonly Message[], kind: "decision" | "proposal"): string[] {
  const ids = messages.flatMap((message) => {
    if (kind === "decision") {
      return message.kind === "decision" || message.kind === "decision-answer"
        ? [message.decisionId]
        : [];
    }
    return message.kind === "proposal" ? [message.proposalId] : [];
  });
  return [...new Set(ids)];
}

/** The Roles a message names besides its Thread's person: who wrote it, and a Link card's person. */
function roleKeysNamedBy(message: Message): string[] {
  const writer = "roleKey" in message && message.roleKey !== undefined ? [message.roleKey] : [];
  return message.kind === "link-card" ? [...writer, message.to] : writer;
}

/** Each key's record, leaving out the keys with none. */
async function recordsByKey<Value>(
  keys: readonly string[],
  read: (key: string) => Promise<Value | undefined>,
): Promise<Map<string, Value>> {
  const entries = await readEach(keys, async (key) => [key, await read(key)] as const);
  return new Map(
    entries.flatMap(([key, value]) => (value === undefined ? [] : [[key, value] as const])),
  );
}
