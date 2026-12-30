import type { SDKMessage, SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { setTimeout as delay } from "node:timers/promises";
import type { Check, Observation } from "../../check.ts";
import type { SessionSpecBase } from "../../office-options.ts";
import type { RecordedSession } from "../../recorded-session.ts";
import { SESSION_PLUGIN_NAME, type SkillFixture } from "../../sandbox.ts";
import { consumedMessages } from "../engine/requests.ts";

const MARKER = "ECHOED";
const CODEWORD = "marigold-58";
const INPUT = 'kiwi-17 <b> "x"';
const BRIEF = `# Your Brief\n\nThe Brief's codeword is ${CODEWORD}.\n\nThe user's skill command follows.`;
const ECHO: SkillFixture = {
  name: "echo",
  description: "The echo skill.",
  body: `Reply with exactly the word ${MARKER}, then the Brief's codeword, then the text: $ARGUMENTS`,
};
/** How long a turn the engine would start by itself after the command's gets to show. */
const SETTLE_MS = 10_000;

type Start = (
  spec: Pick<SessionSpecBase<never>, "repository" | "skills" | "resume">,
) => Promise<RecordedSession>;

/**
 * A new session that starts on a skill command (spec §2.4.4): the Brief and the command sent as the
 * two text blocks of one message. Whether the command runs with its input and the Brief before it
 * in one turn and one reply, which names the message, and whether the Brief stays once resumed.
 */
async function briefBeforeCommand(repository: string, start: Start): Promise<Observation> {
  const session = await start({ repository, skills: [ECHO] });
  const message = session.send([
    { type: "text", text: BRIEF },
    { type: "text", text: `/${SESSION_PLUGIN_NAME}:${ECHO.name} ${INPUT}` },
  ]);
  const result = await session.nextResult();
  await delay(SETTLE_MS);
  const replies = repliesOf(session.messages);
  const turns = session.messages.filter(({ type }) => type === "result").length;
  await session.close();

  const resumed = await start({ repository, skills: [ECHO], resume: session.sessionId });
  resumed.send("Reply with only the Brief's codeword.");
  const recalled = replyOf(await resumed.nextResult());
  return {
    turns,
    replies: replies.length,
    turnNamesTheMessage: consumedMessages(result).includes(message),
    skillRan: replyOf(result).includes(MARKER),
    briefSeen: replyOf(result).includes(CODEWORD),
    inputAsWritten: replyOf(result).includes(INPUT),
    briefKeptOnResume: recalled.includes(CODEWORD),
  };
}

function replyOf(result: SDKResultMessage): string {
  return result.subtype === "success" ? result.result : "";
}

function repliesOf(messages: readonly SDKMessage[]): string[] {
  return messages.flatMap((message) =>
    message.type === "assistant"
      ? message.message.content.flatMap((block) => (block.type === "text" ? [block.text] : []))
      : [],
  );
}

const TITLE =
  "the Brief and /<skill> <input> as one message: one turn, the skill's, with the Brief before it";

export const briefBeforeCommandCheck: Check = {
  id: "skills.brief-before-command",
  title: TITLE,
  run: async ({ sandbox, startSession }) =>
    briefBeforeCommand(await sandbox.createRepository(), startSession),
};

export const fallbackBriefBeforeCommandCheck: Check = {
  id: "fallback.brief-before-command",
  title: `${TITLE}, in -p`,
  run: async ({ sandbox, startClaudeCodePSession }) =>
    briefBeforeCommand(await sandbox.createRepository(), startClaudeCodePSession),
};
