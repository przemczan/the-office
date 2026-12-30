import { CopilotClient, RuntimeConnection, type SessionEvent } from "@microsoft/copilot-sdk";
import {
  sessionEnvironment,
  Streamed,
  tokenFrom,
  type Asked,
  type SessionAnswer,
} from "./session.ts";

const ANSWER_TIMEOUT_MS = 180_000;

/** On Auto: this account's runtime refuses any model named (docs/engine-check.md, Runs). */
export async function askCopilotCli(
  { message, instructions }: Asked,
  folder: string,
): Promise<SessionAnswer> {
  const client = new CopilotClient({
    mode: "empty",
    runtime: RuntimeConnection.forSpawnedStdio({
      env: { ...sessionEnvironment(), COPILOT_TELEMETRY_DISABLED: "true" },
      baseDirectory: folder,
    }),
    github: { token: tokenFrom("COPILOT_GITHUB_TOKEN"), useLoggedInUser: false },
  });
  const streamed = new Streamed();
  const models = new Set<string>();
  let inputTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  const onEvent = (event: SessionEvent): void => {
    if (event.type === "assistant.message_delta") streamed.add(event.data.deltaContent);
    if (event.type === "assistant.usage") {
      models.add(event.data.model);
      inputTokens += event.data.inputTokens ?? 0;
      outputTokens += event.data.outputTokens ?? 0;
      thinkingTokens += event.data.reasoningTokens ?? 0;
    }
  };
  try {
    await client.start();
    const session = await client.createSession({
      workingDirectory: folder,
      enableConfigDiscovery: false,
      instructions: { skipCustomInstructions: true },
      skills: { enabled: false },
      tools: { definitions: [], availableTools: [] },
      systemMessage: { mode: "append", content: instructions },
      events: { streaming: true, onEvent },
      state: { enableCrossSessionStore: false },
      github: { telemetryEnabled: false },
      permissions: { onRequest: () => ({ kind: "reject" }) },
    });
    await session.sendAndWait({ prompt: message }, ANSWER_TIMEOUT_MS);
    await session.disconnect();
  } finally {
    await client.stop();
  }
  if (streamed.text === "") throw new Error("Copilot CLI ended without an answer");
  const { text, pieces } = streamed;
  return { model: [...models].join("+"), text, pieces, inputTokens, outputTokens, thinkingTokens };
}
