import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceBinItem, FilesSpaceWritten } from "@the-office/contracts";
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  Icon,
  IconButton,
  Input,
  TextButton,
  type DataTableColumn,
} from "@the-office/ui";
import { useEffect, useState, type ReactNode } from "react";
import { deleteForGood, emptyBin, filesSpaceQueries } from "../../../api/files.ts";
import { rowsOf, totalOf } from "../../../api/pages.ts";
import { useFilesSpaceProgress } from "../../../shell/files-spaces/files-space-progress-context.ts";
import { FloatingMenu } from "../../../shell/floating-menu.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { dayAndClockOf, dayOf } from "../../../shell/time.ts";
import { useNotices, useToast } from "../../../shell/toasts.tsx";
import { FilesSpaceLoading, Unreadable } from "../files-space-states.tsx";
import {
  BIN_ACTIONS,
  BIN_REASON_WORDS,
  BIN_TABLE,
  binEmptiedToast,
  binEmptyWords,
  binFindEmptyWords,
  binHeadWords,
  binRowMoreLabel,
  BY_COLUMN,
  CLEAR,
  DELETE_FOR_GOOD,
  DELETED_FOR_GOOD_COLUMN,
  DELETE_FOR_GOOD_WORDS,
  deletedForGoodLinkedWords,
  deletedForGoodToast,
  deleteForGoodTitle,
  EMPTY_THE_BIN,
  emptyBinTitle,
  emptyBinWords,
  ENTRY_KIND_ICONS,
  FIND_IN_BIN,
  folderPathWords,
  FOR_RECORD_WORD,
  NAME_IN_BIN_COLUMN,
  NOT_ALL_RESTORED,
  parentPathOf,
  RESTORE,
  restoredToast,
  restoreLabel,
  selectedWords,
  SHOW_MORE,
  SHOW_THEM,
  WHEN_COLUMN,
  WHERE_IT_WAS_COLUMN,
  WHY_COLUMN,
  writesDisabledWords,
} from "../files-spaces-words.ts";
import { useFilesSpaceSettings, useOpenFilesSpace } from "../open-files-space.tsx";
import { RecordLink } from "../record-link.tsx";
import { restoreEach } from "./restore-from-bin.ts";
import "./bin-tab.css";

/** How long typing in Find in the bin rests before the bin is asked again. */
export const FIND_IN_BIN_PAUSE_MS = 250;

/**
 * The Bin tab (spec screens/files-spaces.md, "Bin tab"): what is in the bin, newest deleted first,
 * to restore where it was or delete for good; picking rows shows the selection bar. Find in the bin
 * asks the service for the names that hold what is typed, once typing rests. Deleting for good and
 * emptying the bin are the users' alone, each asked once in a small window.
 */
export function BinTab(): ReactNode {
  const filesSpace = useOpenFilesSpace();
  const { binPeriodDays } = useFilesSpaceSettings();
  const [query, setQuery] = useState("");
  const name = useRested(query.trim(), FIND_IN_BIN_PAUSE_MS);
  // The whole bin, for Empty the bin's count and the empty state, and what Find finds, the same
  // read while Find is empty; the found rows stay while the next name is read.
  const whole = useInfiniteQuery(filesSpaceQueries.bin(filesSpace.id));
  const bin = useInfiniteQuery({
    ...filesSpaceQueries.bin(filesSpace.id, {}, name),
    placeholderData: keepPreviousData,
  });
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [asking, setAsking] = useState<"delete-for-good" | "empty">();
  const [forGood, setForGood] = useState<readonly string[]>([]);
  const restore = useRestore(filesSpace, () => setPicked([]));
  const items = rowsOf(whole.data);
  const total = totalOf(whole.data);
  const found = rowsOf(bin.data);
  const known = [...found, ...items.filter((item) => !found.some(({ id }) => id === item.id))];
  const pickedNow = picked.filter((id) => known.some((item) => item.id === id));
  const disabledWhy = writesDisabledWords(filesSpace);
  const askDeleteForGood = (ids: readonly string[]): void => {
    setForGood(ids);
    setAsking("delete-for-good");
  };
  if (whole.isPending || bin.isPending) return <FilesSpaceLoading />;
  const failed = whole.error ?? bin.error;
  if (failed) {
    return (
      <Unreadable
        error={failed}
        onTryAgain={() => {
          if (whole.error) void whole.refetch();
          if (bin.error) void bin.refetch();
        }}
      />
    );
  }
  return (
    <div className="files-bin">
      {pickedNow.length > 0 ? (
        <div className="files-bin-bar" role="toolbar" aria-label={BIN_ACTIONS}>
          <strong>{selectedWords(pickedNow.length)}</strong>
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Icon name="rotate-ccw" size={14} />}
            disabled={disabledWhy !== undefined}
            title={disabledWhy}
            loading={restore.isPending}
            onClick={() => restore.mutate(itemsOf(known, pickedNow))}
          >
            {RESTORE}
          </Button>
          <Button
            size="sm"
            variant="danger-ghost"
            iconLeft={<Icon name="trash-2" size={14} />}
            disabled={disabledWhy !== undefined}
            title={disabledWhy}
            onClick={() => askDeleteForGood(pickedNow)}
          >
            {DELETE_FOR_GOOD}
          </Button>
          <span className="files-bin-bar-grow" />
          <Button size="sm" variant="ghost" onClick={() => setPicked([])}>
            {CLEAR}
          </Button>
        </div>
      ) : (
        <div className="files-bin-head">
          <p>{binHeadWords(binPeriodDays)}</p>
          {(items.length > 0 || query !== "") && (
            <Input
              aria-label={FIND_IN_BIN}
              placeholder={FIND_IN_BIN}
              type="search"
              size="sm"
              iconLeft={<Icon name="search" size={14} />}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          <Button
            variant="danger-ghost"
            iconLeft={<Icon name="trash-2" size={15} />}
            disabled={disabledWhy !== undefined || total === 0}
            title={disabledWhy}
            onClick={() => setAsking("empty")}
          >
            {EMPTY_THE_BIN}
          </Button>
        </div>
      )}
      {restore.error && <RefusalAlert title={NOT_ALL_RESTORED} error={restore.error} />}
      {items.length === 0 ? (
        <p className="files-bin-empty">{binEmptyWords(filesSpace.name, binPeriodDays)}</p>
      ) : (
        <section aria-label={BIN_TABLE} className="files-bin-table">
          <DataTable
            narrow="own-box"
            columns={binColumns(filesSpace, disabledWhy, {
              restore: (item) => restore.mutate([item]),
              deleteForGood: (item) => askDeleteForGood([item.id]),
            })}
            rows={[...found]}
            rowKey="id"
            selectable
            selected={[...pickedNow]}
            onSelectionChange={(keys) => setPicked(keys.map(String))}
            empty={<p className="files-bin-empty">{binFindEmptyWords(name)}</p>}
          />
        </section>
      )}
      {(name === "" ? whole : bin).hasNextPage && (
        <div className="files-bin-more">
          <Button
            variant="secondary"
            loading={(name === "" ? whole : bin).isFetchingNextPage}
            onClick={() => void (name === "" ? whole : bin).fetchNextPage()}
          >
            {SHOW_MORE}
          </Button>
        </div>
      )}
      {asking === "delete-for-good" && (
        <DeleteForGoodWindow
          filesSpace={filesSpace}
          binItemIds={forGood}
          onDone={() => setPicked(picked.filter((id) => !forGood.includes(id)))}
          onClose={() => setAsking(undefined)}
        />
      )}
      {asking === "empty" && (
        <EmptyBinWindow
          filesSpace={filesSpace}
          count={total}
          onDone={() => setPicked([])}
          onClose={() => setAsking(undefined)}
        />
      )}
    </div>
  );
}

/** The value once it has stayed the same for `pauseMs`. */
function useRested(value: string, pauseMs: number): string {
  const [rested, setRested] = useState(value);
  useEffect(() => {
    if (value === rested) return;
    const timer = setTimeout(() => setRested(value), pauseMs);
    return () => clearTimeout(timer);
  }, [value, rested, pauseMs]);
  return rested;
}

function itemsOf(
  items: readonly FilesSpaceBinItem[],
  ids: readonly string[],
): readonly FilesSpaceBinItem[] {
  return items.filter((item) => ids.includes(item.id));
}

function binColumns(
  filesSpace: FilesSpace,
  disabledWhy: string | undefined,
  on: {
    readonly restore: (item: FilesSpaceBinItem) => void;
    readonly deleteForGood: (item: FilesSpaceBinItem) => void;
  },
): DataTableColumn<FilesSpaceBinItem>[] {
  return [
    {
      key: "name",
      header: NAME_IN_BIN_COLUMN,
      render: (item) => (
        <span className="files-bin-name">
          <Icon name={ENTRY_KIND_ICONS[item.kind === "folder" ? "folder" : "file"]} size={16} />
          <span>{item.name}</span>
        </span>
      ),
    },
    {
      key: "wasAt",
      header: WHERE_IT_WAS_COLUMN,
      muted: true,
      render: (item) => folderPathWords(parentPathOf(item.wasAt), filesSpace.name),
    },
    {
      key: "reason",
      header: WHY_COLUMN,
      render: (item) => (
        <Badge size="sm" tone={item.reason === "replaced" ? "info" : "neutral"}>
          {BIN_REASON_WORDS[item.reason]}
        </Badge>
      ),
    },
    {
      key: "by",
      header: BY_COLUMN,
      render: (item) => (
        <span className="files-bin-by">
          <span>{item.by}</span>
          {item.askedBy !== null && (
            <span>
              {FOR_RECORD_WORD}{" "}
              <RecordLink kind={item.askedBy.kind} id={item.askedBy.id}>
                {item.askedBy.title}
              </RecordLink>
            </span>
          )}
        </span>
      ),
    },
    {
      key: "deletedAt",
      header: WHEN_COLUMN,
      render: (item) => dayAndClockOf(item.deletedAt),
    },
    {
      key: "deleteForGoodAt",
      header: DELETED_FOR_GOOD_COLUMN,
      render: (item) => dayOf(item.deleteForGoodAt),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (item) => (
        <span className="files-bin-row-actions">
          <Button
            size="sm"
            variant="secondary"
            aria-label={restoreLabel(item.name)}
            disabled={disabledWhy !== undefined}
            title={disabledWhy}
            onClick={() => on.restore(item)}
          >
            {RESTORE}
          </Button>
          <FloatingMenu
            title={item.name}
            trigger={
              <IconButton
                label={binRowMoreLabel(item.name)}
                icon={<Icon name="ellipsis" size={16} />}
                aria-haspopup="menu"
              />
            }
            items={[
              {
                label: DELETE_FOR_GOOD,
                icon: <Icon name="trash-2" size={14} />,
                danger: true,
                disabled: disabledWhy !== undefined,
                onSelect: () => on.deleteForGood(item),
              },
            ]}
          />
        </span>
      ),
    },
  ];
}

/**
 * Restores each where it was, asking on a name already there; the toast's Show them opens the
 * first one's folder. A failure partway still shows what was restored before it, then fails.
 */
function useRestore(filesSpace: FilesSpace, onRestored: () => void) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notices = useNotices();
  const { askClash } = useFilesSpaceProgress();
  const showThem = async (entryId: string): Promise<void> => {
    // The folder it is in, read from its page, as an entry has no parent.
    const parent = await queryClient
      .fetchQuery(filesSpaceQueries.entry(filesSpace.id, entryId))
      .then(({ ancestors }) => ancestors.at(-1))
      .catch(() => undefined);
    await (parent === undefined || parent.path === ""
      ? navigate({ to: "/files-spaces/$filesSpaceId", params: { filesSpaceId: filesSpace.id } })
      : navigate({
          to: "/files-spaces/$filesSpaceId/folders/$folderId",
          params: { filesSpaceId: filesSpace.id, folderId: parent.id },
        }));
  };
  return useMutation({
    mutationFn: async (items: readonly FilesSpaceBinItem[]) => {
      const { written, failed } = await restoreEach(
        filesSpace,
        items.map((item) => ({ binItemId: item.id, entryKind: item.kind })),
        askClash,
      );
      if (failed === undefined) onRestored();
      const restored = written.flatMap(({ entry }: FilesSpaceWritten) => (entry ? [entry] : []));
      const first = restored[0];
      if (first !== undefined) {
        const key = `files-space-restored-${first.id}`;
        notices.show({
          key,
          title: restoredToast(restored.length),
          description: (
            <TextButton
              onClick={() => {
                notices.dismiss(key);
                void showThem(first.id);
              }}
            >
              {SHOW_THEM}
            </TextButton>
          ),
        });
      }
      if (written.length > 0) {
        await queryClient.invalidateQueries({ queryKey: binKey(filesSpace.id) });
      }
      if (failed !== undefined) throw failed;
    },
  });
}

/** Every page of a Files space's bin, however narrowed. */
function binKey(filesSpaceId: string): readonly unknown[] {
  return filesSpaceQueries.bin(filesSpaceId).queryKey.slice(0, 2);
}

function DeleteForGoodWindow({
  filesSpace,
  binItemIds,
  onDone,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly binItemIds: readonly string[];
  readonly onDone: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const linked = useQuery(filesSpaceQueries.binLinkedCounts(filesSpace.id, binItemIds));
  const deleting = useMutation({
    mutationFn: () => deleteForGood(filesSpace.id, binItemIds),
    onSuccess: async () => {
      onDone();
      onClose();
      showToast(deletedForGoodToast(binItemIds.length));
      await queryClient.invalidateQueries({ queryKey: binKey(filesSpace.id) });
    },
  });
  return (
    <Dialog
      size="small"
      title={deleteForGoodTitle(binItemIds.length)}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={deleting.isPending} onClick={() => deleting.mutate()}>
          {DELETE_FOR_GOOD}
        </Button>
      }
    >
      <div className="dialog-stack">
        {deleting.error && <RefusalAlert title={DELETE_FOR_GOOD} error={deleting.error} />}
        <p className="dialog-text">{DELETE_FOR_GOOD_WORDS}</p>
        <LinkedLine total={linked.data?.total} />
      </div>
    </Dialog>
  );
}

function EmptyBinWindow({
  filesSpace,
  count,
  onDone,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly count: number;
  readonly onDone: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const linked = useQuery(filesSpaceQueries.binLinkedCounts(filesSpace.id));
  const emptying = useMutation({
    mutationFn: () => emptyBin(filesSpace.id),
    onSuccess: async () => {
      onDone();
      onClose();
      showToast(binEmptiedToast(filesSpace.name));
      await queryClient.invalidateQueries({ queryKey: binKey(filesSpace.id) });
    },
  });
  return (
    <Dialog
      size="small"
      title={emptyBinTitle(filesSpace.name)}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={emptying.isPending} onClick={() => emptying.mutate()}>
          {EMPTY_THE_BIN}
        </Button>
      }
    >
      <div className="dialog-stack">
        {emptying.error && <RefusalAlert title={EMPTY_THE_BIN} error={emptying.error} />}
        <p className="dialog-text">{emptyBinWords(count)}</p>
        <LinkedLine total={linked.data?.total} />
      </div>
    </Dialog>
  );
}

/** "<n> places link them. Their links show Deleted.", when any does. */
function LinkedLine({ total }: { readonly total: number | undefined }): ReactNode {
  if (total === undefined || total === 0) return null;
  return <p className="dialog-text">{deletedForGoodLinkedWords(total)}</p>;
}
