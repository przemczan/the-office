import type { ChangedFile } from "@the-office/contracts";
import { Button, FoldButton, Icon } from "@the-office/ui";
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import { UnifiedDiffView } from "../../shell/unified-diff-view.tsx";
import { diffsOfFiles, editorLink, fileLineWords } from "./changes-words.ts";

/** Which files of the changes show their diff; none at first. */
interface UnfoldedFiles {
  readonly unfolded: ReadonlySet<string>;
  readonly toggle: (path: string) => void;
  readonly unfoldAll: () => void;
  readonly foldAll: () => void;
}

export function useUnfoldedFiles(files: readonly ChangedFile[]): UnfoldedFiles {
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback(
    (path: string) => setUnfolded((previous) => toggled(previous, path)),
    [],
  );
  return {
    unfolded,
    toggle,
    unfoldAll: () => setUnfolded(new Set(files.map(({ path }) => path))),
    foldAll: () => setUnfolded(new Set()),
  };
}

export function UnfoldAll({
  unfolding: { unfoldAll, foldAll },
}: {
  readonly unfolding: UnfoldedFiles;
}): ReactNode {
  return (
    <>
      <Button variant="ghost" size="sm" onClick={unfoldAll}>
        Unfold all
      </Button>
      <Button variant="ghost" size="sm" onClick={foldAll}>
        Fold all
      </Button>
    </>
  );
}

/** The files changed with their lines, each folded to its header until a click shows its diff. */
export function ChangedFiles({
  changes,
  against,
  worktreePath = null,
  unfolding,
}: {
  readonly changes: {
    readonly files: readonly ChangedFile[];
    readonly diff: string;
    readonly diffCut: boolean;
  };
  /** What the changes are held against, such as "the base branch". */
  readonly against: string;
  /** Where the files are to open in the editor; null for nowhere. */
  readonly worktreePath?: string | null;
  readonly unfolding: UnfoldedFiles;
}): ReactNode {
  const diffs = useMemo(() => diffsOfFiles(changes.diff, changes.files), [changes]);
  return (
    <>
      <ul className="changes-files">
        {changes.files.map((file) => (
          <FileRow
            key={file.path}
            file={file}
            diff={diffs.get(file.path)}
            against={against}
            worktreePath={worktreePath}
            unfolded={unfolding.unfolded.has(file.path)}
            onToggle={unfolding.toggle}
          />
        ))}
      </ul>
      {changes.diffCut && (
        <p className="task-quiet changes-cut">The diff stops here: the rest is too long to show.</p>
      )}
    </>
  );
}

/**
 * A file of the list: its header unfolds its diff, and it opens in the editor while there is a
 * worktree with the file. Memoised, so folding one file re-renders only its row.
 */
const FileRow = memo(function FileRow({
  file,
  diff,
  against,
  worktreePath,
  unfolded,
  onToggle,
}: {
  readonly file: ChangedFile;
  /** Its part of the diff; undefined when the diff stops before it. */
  readonly diff: string | undefined;
  readonly against: string;
  readonly worktreePath: string | null;
  readonly unfolded: boolean;
  readonly onToggle: (path: string) => void;
}): ReactNode {
  const lines = fileLineWords(file);
  return (
    <li>
      <div className="changes-file-head">
        <FoldButton
          className="changes-fold"
          unfolded={unfolded}
          onClick={() => onToggle(file.path)}
        >
          <span className="changes-path">
            {file.previousPath !== null && `${file.previousPath} → `}
            {file.path}
            {file.deleted && <span className="task-quiet"> · deleted</span>}
          </span>
          {lines === "binary" ? (
            <span className="task-quiet">binary</span>
          ) : (
            <>
              <span className="changes-added">{lines.added}</span>
              <span className="changes-removed">{lines.removed}</span>
            </>
          )}
        </FoldButton>
        {worktreePath !== null && !file.deleted && (
          <a
            className="changes-open-file"
            href={editorLink(worktreePath, file.path)}
            aria-label={`Open ${file.path} in the editor`}
            title="Open in the editor"
          >
            <Icon name="external-link" size={13} />
          </a>
        )}
      </div>
      {unfolded && (
        <div className="changes-diff">
          {diff === undefined ? (
            <p className="task-quiet">
              The diff stops before this file: the rest is too long to show.
            </p>
          ) : (
            <UnifiedDiffView diff={diff} label={`Diff of ${file.path} against ${against}`} />
          )}
        </div>
      )}
    </li>
  );
});

function toggled(paths: ReadonlySet<string>, path: string): ReadonlySet<string> {
  const next = new Set(paths);
  if (!next.delete(path)) next.add(path);
  return next;
}
