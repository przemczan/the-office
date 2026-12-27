import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ShelfTool, ShelfToolTokensToday } from "@the-office/contracts";
import { Button, Icon, Input, ProgressBar } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { setShelfToolTokenLimit, shelfToolQueries } from "../../api/shelf-tools.ts";
import { ThreadLink } from "../../shell/conversation/thread-link.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { tokenCountWords } from "../../shell/shelf-tool-words.ts";
import { clockOf } from "../../shell/time.ts";
import { questionStart } from "./record-words.ts";
import {
  limitTyped,
  startedEarlierWords,
  startingLimit,
  tokenUsersWords,
} from "./token-limit-words.ts";
import { useToolChange } from "./use-tool-change.ts";

/** The field of the daily token limit, on the Access tab and in a review. */
export function TokenLimitField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (text: string) => void;
}): ReactNode {
  return (
    <Input
      label="Daily token limit"
      hint="For answering its questions and the Tasks started for it: input, output and cache writes."
      inputMode="numeric"
      suffix="tokens a day"
      value={value}
      error={limitTyped(value).problem}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/**
 * The limit on the Access tab with what the tool used of today's (spec screens/tool-shelf.md,
 * "Daily token limit"). A tool that never had one gets it as its first row that uses tokens is allowed.
 */
export function DailyTokenLimit({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const [draft, setDraft] = useState<string>();
  const saving = useToolChange(tool.id, (tokenLimit: number) =>
    setShelfToolTokenLimit(tool.id, { tokenLimit }),
  );
  if (tool.tokenLimit === null) {
    return (
      <p className="tool-hint">
        Allowing {tokenUsersWords(tool.access)}, or having it asked first, sets a daily token limit
        of {tokenCountWords(startingLimit(tool))} tokens, which you can change here.
      </p>
    );
  }
  const shown = draft ?? tokenCountWords(tool.tokenLimit);
  const { limit, problem } = { limit: undefined, ...limitTyped(shown) };
  const changed = limit !== tool.tokenLimit;
  return (
    <div className="tool-token-limit">
      {saving.error && <RefusalAlert title="Its limit wasn't changed" error={saving.error} />}
      <div className="tool-token-limit-field">
        <TokenLimitField
          value={shown}
          onChange={(text) => {
            if (!saving.isPending) setDraft(text);
          }}
        />
        {changed && (
          <Button
            variant="primary"
            loading={saving.isPending}
            disabled={problem !== undefined}
            title={problem}
            onClick={() => {
              if (limit !== undefined) {
                saving.mutate(limit, { onSuccess: () => setDraft(undefined) });
              }
            }}
          >
            Save
          </Button>
        )}
      </div>
      <TokensToday toolId={tool.id} tokenLimit={tool.tokenLimit} />
    </div>
  );
}

function TokensToday({
  toolId,
  tokenLimit,
}: {
  readonly toolId: string;
  readonly tokenLimit: number;
}): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.tokensToday(toolId));
  if (error && !data) {
    return <RefusalAlert title="What it used today can't be read" error={error} />;
  }
  if (!data) return null;
  const { used, resetsAt, usedBy } = data;
  const resets = clockOf(resetsAt);
  const usedUp = used >= tokenLimit;
  return (
    <>
      <ProgressBar
        value={Math.min(used, tokenLimit)}
        max={tokenLimit}
        tone={usedUp ? "danger" : "accent"}
        label={`${tokenCountWords(used)} of ${tokenCountWords(tokenLimit)} used today · resets ${resets}`}
        valueLabel=""
      />
      {usedUp && (
        <p className="tool-tokens-used-up">
          Used up. It asks and starts nothing more until {resets}. What runs goes on.
        </p>
      )}
      {usedBy.length > 0 && (
        <ul className="tool-rows" aria-label="What used it">
          {usedBy.map((user) => (
            <UsedByRow key={user.kind === "task" ? user.taskId : user.questionId} user={user} />
          ))}
        </ul>
      )}
    </>
  );
}

function UsedByRow({ user }: { readonly user: ShelfToolTokensToday["usedBy"][number] }): ReactNode {
  return (
    <li className="tool-row">
      <Icon name={user.kind === "task" ? "square-check-big" : "message-circle"} size={14} />
      <span className="tool-row-words">
        <bdi>
          <WhatUsedIt user={user} />
        </bdi>
        {user.startedEarlier && <small>{startedEarlierWords(user.startedAt)}</small>}
      </span>
      <span className="tool-tokens">{tokenCountWords(user.tokens)}</span>
    </li>
  );
}

/** A link to the Thread or the Task, or plain words once it is gone. */
function WhatUsedIt({
  user,
}: {
  readonly user: ShelfToolTokensToday["usedBy"][number];
}): ReactNode {
  if (user.kind === "task") {
    if (user.title === null) return "A Task that is gone";
    return (
      <Link to="/tasks/$taskId" params={{ taskId: user.taskId }}>
        {user.title}
      </Link>
    );
  }
  const words = questionStart(user.question);
  return user.threadId === null ? words : <ThreadLink threadId={user.threadId}>{words}</ThreadLink>;
}
