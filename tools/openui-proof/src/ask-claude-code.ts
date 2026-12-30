import { query } from "@anthropic-ai/claude-agent-sdk";
import {
  sessionEnvironment,
  Streamed,
  tokenFrom,
  type Asked,
  type SessionAnswer,
} from "./session.ts";

export async function askClaudeCode(
  { message, instructions }: Asked,
  folder: string,
  model: string,
): Promise<SessionAnswer> {
  const streamed = new Streamed();
  const session = query({
    prompt: message,
    options: {
      cwd: folder,
      model,
      env: {
        ...sessionEnvironment(),
        CLAUDE_CONFIG_DIR: folder,
        CLAUDE_CODE_OAUTH_TOKEN: tokenFrom("ENGINE_CHECK_CLAUDE_CODE_OAUTH_TOKEN"),
      },
      systemPrompt: { type: "preset", preset: "claude_code", append: instructions },
      settingSources: [],
      tools: [],
      includePartialMessages: true,
      persistSession: false,
    },
  });
  let answeredBy = model;
  for await (const event of session) {
    if (event.type === "stream_event") {
      const { event: raw } = event;
      if (raw.type === "message_start") answeredBy = raw.message.model;
      if (raw.type === "content_block_delta" && raw.delta.type === "text_delta") {
        streamed.add(raw.delta.text);
      }
    }
    if (event.type === "result") {
      if (event.subtype !== "success" || event.is_error) {
        throw new Error(`Claude Code didn't answer: ${JSON.stringify(event)}`);
      }
      const { usage } = event;
      return {
        model: answeredBy,
        text: streamed.text,
        pieces: streamed.pieces,
        inputTokens:
          usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens,
        outputTokens: usage.output_tokens,
        // The engine also counts its own side calls, on a cheaper model, in modelUsage.
        thinkingTokens: event.modelUsage[answeredBy]?.thinkingTokens ?? 0,
      };
    }
  }
  throw new Error("Claude Code ended without a result");
}
