import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ShelfTool,
  ShelfToolRequestContent,
  ShelfToolRequestList,
} from "@the-office/contracts";
import { Button, Card } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { answerShelfToolRequest, shelfToolQueries } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { momentWords } from "../../shell/time.ts";
import { AskToCreateDialog } from "./ask-to-create-dialog.tsx";
import { questionStart, RECORD_NAMES, WORK_CHANGE_VERBS } from "./record-words.ts";

type WaitingRequest = ShelfToolRequestList["requests"][number];

/**
 * What the tool asked first in the background, which waits for the user (spec §2.19, "Creating
 * Ideas and Tasks", and §2.19.1, "Asking a person", "Changing work" and "Starting work"). No call
 * waits for the answer, so closing the window leaves it waiting.
 */
export function WaitingRequests({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const queryClient = useQueryClient();
  const { data, error } = useQuery(shelfToolQueries.requests(tool.id));
  const [openId, setOpenId] = useState<string>();
  if (error && !data)
    return <RefusalAlert title="What waits for you can't be read" error={error} />;
  const requests = data?.requests ?? [];
  // Gone once another user has answered it.
  const open = requests.find(({ id }) => id === openId);
  if (requests.length === 0) return null;
  return (
    <Card title="Waits for you">
      <ul className="tool-rows" aria-label="Waits for you">
        {requests.map((request) => (
          <RequestRow key={request.id} request={request} onOpen={() => setOpenId(request.id)} />
        ))}
      </ul>
      {open && (
        <AskToCreateDialog
          key={open.id}
          tool={tool}
          content={open.content}
          onLeave={() => setOpenId(undefined)}
          answer={async (allow) => {
            const outcome = await answerShelfToolRequest(tool.id, open, allow);
            setOpenId(undefined);
            void queryClient.invalidateQueries({
              queryKey: shelfToolQueries.record(tool.id).queryKey,
            });
            return outcome;
          }}
        />
      )}
    </Card>
  );
}

function RequestRow({
  request: { content, askedAt, answerableUntil },
  onOpen,
}: {
  readonly request: WaitingRequest;
  readonly onOpen: () => void;
}): ReactNode {
  return (
    <li className="tool-row">
      <span className="tool-row-words">
        <b>
          <WhatItAsks content={content} />
        </b>
        <small>
          In the background, {momentWords(askedAt)}. You can answer it until{" "}
          {momentWords(answerableUntil)}.
        </small>
      </span>
      <Button size="sm" variant="secondary" onClick={onOpen}>
        Answer
      </Button>
    </li>
  );
}

function WhatItAsks({ content }: { readonly content: ShelfToolRequestContent }): ReactNode {
  switch (content.record) {
    case "question":
      return (
        <>
          Asks to put a question to {content.person.name}: “
          <bdi>{questionStart(content.question)}</bdi>”
        </>
      );
    case "task":
    case "idea":
      return (
        <>
          Asks to create the {RECORD_NAMES[content.record]} “<bdi>{content.title}</bdi>”
        </>
      );
    default:
      return (
        <>
          Asks to {WORK_CHANGE_VERBS[content.record].toDo} the {RECORD_NAMES[content.of]} “
          <bdi>{content.title}</bdi>”
        </>
      );
  }
}
