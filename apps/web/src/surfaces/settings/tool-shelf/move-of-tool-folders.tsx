import type { ShelfToolsFolder } from "@the-office/contracts";
import { Alert, Button, Card, Icon, ProgressBar } from "@the-office/ui";
import type { ReactNode } from "react";
import {
  cancelShelfToolFoldersMove,
  moveTheRestOfShelfToolFolders,
  removeShelfToolLeftover,
} from "../../../api/shelf-tools-folder.ts";
import { CardTitle } from "../../../shell/card-parts.tsx";
import { pickerFolderPathWords } from "../../../shell/files-space-picker/files-space-picker-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import {
  CANCEL,
  CANCEL_NOTE,
  goneWords,
  leftoverTitle,
  LEFTOVERS,
  LEFTOVERS_NOTE,
  MOVE_PROGRESS,
  MOVE_THE_REST,
  movedTitle,
  movingNowWords,
  movingTitle,
  stayedWords,
  TRY_AGAIN,
  type ToolWithFolder,
} from "./tool-shelf-words.ts";
import { useToolsFolderChange } from "./use-tools-folder-change.ts";

type Move = NonNullable<ShelfToolsFolder["move"]>;

/** Over the other cards: the move of the tools' folders while it runs, or what it left behind. */
export function MoveOfToolFolders({
  shown: { move, tools },
}: {
  readonly shown: ShelfToolsFolder;
}): ReactNode {
  if (move === null) return null;
  return move.state === "moving" ? (
    <Moving move={move} now={tools.find((tool) => tool.move?.state === "moving")?.name} />
  ) : (
    <EndedWithSomeLeft move={move} left={tools.filter((tool) => tool.move?.state === "left")} />
  );
}

function Moving({
  move,
  now,
}: {
  readonly move: Move;
  readonly now: string | undefined;
}): ReactNode {
  const cancelling = useToolsFolderChange(cancelShelfToolFoldersMove);
  return (
    <Card>
      <section className="tools-folder" aria-label={movingTitle(move)} role="status">
        <strong className="tool-folders-moving">
          <Icon name="refresh-cw" size={16} />
          {movingTitle(move)}
        </strong>
        <ProgressBar
          value={move.moved}
          max={move.total}
          tone="info"
          size="sm"
          label={MOVE_PROGRESS}
        />
        <p className="card-note">{movingNowWords(now)}</p>
        <div className="tools-folder-place">
          <span className="tools-folder-state">{CANCEL_NOTE}</span>
          <Button
            variant="secondary"
            loading={cancelling.isPending}
            onClick={() => cancelling.mutate()}
          >
            {CANCEL}
          </Button>
        </div>
        {cancelling.error && (
          <RefusalAlert title="The move wasn't cancelled" error={cancelling.error} />
        )}
      </section>
    </Card>
  );
}

function EndedWithSomeLeft({
  move,
  left,
}: {
  readonly move: Move;
  readonly left: readonly ToolWithFolder[];
}): ReactNode {
  const moving = useToolsFolderChange(moveTheRestOfShelfToolFolders);
  const gone = left.filter(({ trouble }) => trouble?.kind === "gone");
  const stayed = left.filter(({ trouble }) => trouble?.kind !== "gone");
  return (
    <div className="tool-folders-left" role="alert">
      <Alert tone="warning" title={movedTitle(move)}>
        <div className="tools-folder">
          {stayed.length > 0 && <span>{stayedWords(stayed.length)}</span>}
          {stayed.length > 0 && (
            <ul className="refusal-reasons">
              {stayed.map(({ toolId, name, move: its }) => (
                <li key={toolId}>{its?.why ? `${name}: ${its.why}` : name}</li>
              ))}
            </ul>
          )}
          {gone.length > 0 && <span>{goneWords(gone.map(({ name }) => name))}</span>}
          <div className="tools-folder-place">
            <Button variant="secondary" loading={moving.isPending} onClick={() => moving.mutate()}>
              {MOVE_THE_REST}
            </Button>
          </div>
        </div>
      </Alert>
      {moving.error && <RefusalAlert title="Nothing was moved" error={moving.error} />}
    </div>
  );
}

/** What a failed copy left at the new place; nothing while there is none. */
export function LeftoversCard({
  leftovers,
}: {
  readonly leftovers: ShelfToolsFolder["leftovers"];
}): ReactNode {
  if (leftovers.length === 0) return null;
  return (
    <Card title={<CardTitle icon="trash-2">{LEFTOVERS}</CardTitle>} subtitle={LEFTOVERS_NOTE}>
      <ul className="tool-folder-leftovers" aria-label={LEFTOVERS}>
        {leftovers.map((leftover) => (
          <LeftoverRow key={leftover.id} leftover={leftover} />
        ))}
      </ul>
    </Card>
  );
}

function LeftoverRow({
  leftover,
}: {
  readonly leftover: ShelfToolsFolder["leftovers"][number];
}): ReactNode {
  const removing = useToolsFolderChange(() => removeShelfToolLeftover(leftover.id));
  return (
    <li>
      <div className="tools-folder-place">
        <span className="tool-folder-words">
          <b>{leftover.toolName}</b>
          <span className="tool-folder-facts">
            {pickerFolderPathWords(leftover.filesSpaceName, leftover.path)}
          </span>
          <span className="tool-folder-trouble">{leftover.error}</span>
        </span>
        <Button variant="secondary" loading={removing.isPending} onClick={() => removing.mutate()}>
          {TRY_AGAIN}
        </Button>
      </div>
      {removing.error && <RefusalAlert title={leftoverTitle(leftover)} error={removing.error} />}
    </li>
  );
}
