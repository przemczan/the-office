import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { FILES_SPACE_EDITABLE_TEXT_BYTES, type FilesSpaceEntry } from "@the-office/contracts";
import { Button, Icon, Textarea, type DialogStep } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { filesSpaceQueries, writeFile } from "../../../api/files.ts";
import { DocumentWindow, shownAsOf } from "../../../shell/attachments/document-window.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { writeRefusalOf } from "../bin/restore-from-bin.ts";
import { DOWNLOAD, restInDownloadWords, writesDisabledWords } from "../files-spaces-words.ts";
import { useOpenFilesSpace } from "../open-files-space.tsx";
import {
  DISCARD,
  EDIT,
  editorLabel,
  notSavedTitle,
  READ_IT_AGAIN,
  READ_IT_AGAIN_STEP_TITLE,
  READ_IT_AGAIN_STEP_WORDS,
  SAVE,
  savedToast,
} from "./file-editing-words.ts";
import { fileTextQuery, type ReadFile } from "./file-text.ts";
import "./file-page.css";

/** A file the document window shows: the file itself, or one of its versions (`read.binItemId`). */
export interface DocumentFile {
  readonly read: ReadFile;
  readonly entry: Pick<FilesSpaceEntry, "filesSpaceId" | "id" | "name" | "mediaType" | "text">;
  readonly title: string;
  readonly download: string;
}

/**
 * Whether the window offers Edit (spec §2.17, "Editing a text file"): the file itself, not a
 * version, judged a text file by the index, at most the editable text size as a whole, and read
 * with a change tag, as a save is always guarded by one.
 */
export function isEditable(file: DocumentFile): boolean {
  return (
    file.read.binItemId === undefined &&
    file.read.changeTag !== null &&
    file.entry.text === true &&
    file.read.size <= FILES_SPACE_EDITABLE_TEXT_BYTES
  );
}

/** An edit under way: the text read, the text edited, and the change tag it was read with. */
interface Edit {
  readonly read: string;
  readonly draft: string;
  readonly changeTag: string;
}

/** What the window reads now: the file's change tag and size, which a save moves on. */
interface Held {
  readonly changeTag: string | null;
  readonly size: number;
}

/**
 * A Files space's text file in the document window, its first MB at most. An editable one has
 * Edit, which turns the body into a plain monospace editor and the bar into Save, Discard and
 * Close (spec screens/files-spaces.md, "Editing in the document window"). Save writes the file
 * whole with the change tag its text was read with; a file changed meanwhile is refused with the
 * two writers' words, the edit kept, and Read it again replaces the text after asking. Closing
 * with an unsaved edit asks first, as a window holding unsaved input does.
 */
export function FileDocumentWindow({
  file,
  onClose,
}: {
  readonly file: DocumentFile;
  readonly onClose: () => void;
}): ReactNode {
  const filesSpace = useOpenFilesSpace();
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { entry } = file;
  const editable = isEditable(file);
  const [held, setHeld] = useState<Held>({
    changeTag: file.read.changeTag,
    size: file.read.size,
  });
  const [seenTag, setSeenTag] = useState(file.read.changeTag);
  const [edit, setEdit] = useState<Edit>();
  const [askingReadAgain, setAskingReadAgain] = useState(false);
  // While reading, the window follows the file as its page reads it again; an edit keeps what it read.
  if (file.read.changeTag !== seenTag) {
    setSeenTag(file.read.changeTag);
    if (edit === undefined) setHeld({ changeTag: file.read.changeTag, size: file.read.size });
  }
  const readNow = (shown: Held): ReadFile => ({ ...file.read, ...shown });
  const text = useQuery(fileTextQuery(readNow(held), FILES_SPACE_EDITABLE_TEXT_BYTES));

  const saving = useMutation({
    mutationFn: async (given: Edit) => {
      const { folderId, name } = await whereItIs(queryClient, entry);
      const written = await writeFile(filesSpace.id, {
        folderId,
        name,
        content: given.draft,
        changeTag: given.changeTag,
      });
      return { written: written.entry, content: given.draft };
    },
    onSuccess: async ({ written, content }) => {
      if (written !== null) {
        const now = { changeTag: written.changeTag, size: written.size };
        // The window reads what it wrote, so the text shows at once without a read.
        queryClient.setQueryData(
          fileTextQuery(readNow(now), FILES_SPACE_EDITABLE_TEXT_BYTES).queryKey,
          content,
        );
        setHeld(now);
      }
      setEdit(undefined);
      showToast(savedToast(written?.name ?? entry.name));
      await refreshVersionsAndHistory(queryClient, entry);
    },
  });

  const readingAgain = useMutation({
    mutationFn: async () => {
      const { entry: now } = await queryClient.fetchQuery({
        ...filesSpaceQueries.entry(entry.filesSpaceId, entry.id),
        staleTime: 0,
      });
      const shown = { changeTag: now.changeTag, size: now.size };
      const read = await queryClient.fetchQuery(
        fileTextQuery(readNow(shown), FILES_SPACE_EDITABLE_TEXT_BYTES),
      );
      return { shown, read };
    },
    onSuccess: ({ shown, read }) => {
      setHeld(shown);
      setAskingReadAgain(false);
      saving.reset();
      // Grown past the editable size meanwhile, it opens read-only.
      setEdit(
        shown.changeTag !== null && shown.size <= FILES_SPACE_EDITABLE_TEXT_BYTES
          ? { read, draft: read, changeTag: shown.changeTag }
          : undefined,
      );
    },
  });

  const changedSinceRead = writeRefusalOf(saving.error)?.kind === "changed-since-read";
  const startEditing = (): void => {
    if (text.data === undefined || held.changeTag === null) return;
    setEdit({ read: text.data, draft: text.data, changeTag: held.changeTag });
  };
  const discard = (): void => {
    setEdit(undefined);
    saving.reset();
    readingAgain.reset();
    setHeld({ changeTag: file.read.changeTag, size: file.read.size });
  };
  const disabledWhy = writesDisabledWords(filesSpace);

  const readAgainStep: DialogStep | undefined = askingReadAgain
    ? {
        content: (
          <>
            <strong>{READ_IT_AGAIN_STEP_TITLE}</strong> {READ_IT_AGAIN_STEP_WORDS}
          </>
        ),
        actions: (
          <Button
            variant="primary"
            loading={readingAgain.isPending}
            onClick={() => readingAgain.mutate()}
          >
            {READ_IT_AGAIN}
          </Button>
        ),
        onCancel: () => setAskingReadAgain(false),
      }
    : undefined;

  const actions =
    edit === undefined ? (
      <>
        {editable && (
          <Button
            variant="primary"
            iconLeft={<Icon name="pencil" size={14} />}
            disabled={text.data === undefined || disabledWhy !== undefined}
            title={disabledWhy}
            onClick={startEditing}
          >
            {EDIT}
          </Button>
        )}
        <a className="link-button" href={file.download} download={entry.name}>
          <Icon name="download" size={14} />
          {DOWNLOAD}
        </a>
      </>
    ) : (
      <>
        <Button
          variant="primary"
          loading={saving.isPending}
          disabled={disabledWhy !== undefined}
          title={disabledWhy}
          onClick={() => saving.mutate(edit)}
        >
          {SAVE}
        </Button>
        {changedSinceRead && (
          <Button
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            onClick={() => setAskingReadAgain(true)}
          >
            {READ_IT_AGAIN}
          </Button>
        )}
        <Button variant="secondary" onClick={discard}>
          {DISCARD}
        </Button>
      </>
    );

  const failure = saving.error ?? readingAgain.error;
  const editor = edit && (
    <div className="files-document-editor">
      {failure && <RefusalAlert title={notSavedTitle(entry.name)} error={failure} />}
      <Textarea
        className="files-document-editor-text"
        aria-label={editorLabel(entry.name)}
        value={edit.draft}
        rows={24}
        spellCheck={false}
        wrap="off"
        readOnly={saving.isPending}
        style={EDITOR_STYLE}
        onChange={(event) => setEdit({ ...edit, draft: event.target.value })}
      />
    </div>
  );

  return (
    <DocumentWindow
      title={file.title}
      shown={{
        text: text.data,
        cut: held.size > FILES_SPACE_EDITABLE_TEXT_BYTES,
        error: text.error,
      }}
      shownAs={shownAsOf(entry)}
      cutWords={restInDownloadWords(FILES_SPACE_EDITABLE_TEXT_BYTES)}
      actions={actions}
      {...(readAgainStep && { step: readAgainStep })}
      {...(editor && { editor })}
      unsavedChanges={edit !== undefined && edit.draft !== edit.read}
      onClose={onClose}
    />
  );
}

/** Plain monospace text: the design system's field draws its own font inline, so this says it inline too. */
const EDITOR_STYLE = {
  font: "var(--type-mono)",
  lineHeight: 1.6,
  whiteSpace: "pre",
  overflowWrap: "normal",
  tabSize: 4,
} as const;

/**
 * The folder the file is in now and its name, read again as the save goes: an entry carries no
 * parent id, and the file may have moved or been renamed since the window opened.
 */
async function whereItIs(
  queryClient: QueryClient,
  entry: Pick<FilesSpaceEntry, "filesSpaceId" | "id">,
): Promise<{ readonly folderId: string | null; readonly name: string }> {
  const page = await queryClient.fetchQuery({
    ...filesSpaceQueries.entry(entry.filesSpaceId, entry.id),
    staleTime: 0,
  });
  const parent = page.ancestors.at(-1);
  // Writes name the root folder with null.
  return {
    folderId: parent === undefined || parent.path === "" ? null : parent.id,
    name: page.entry.name,
  };
}

/** The file's page reads its Versions and History again: the save sent the earlier copy to the bin. */
async function refreshVersionsAndHistory(
  queryClient: QueryClient,
  entry: Pick<FilesSpaceEntry, "filesSpaceId" | "id">,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: filesSpaceQueries.entry(entry.filesSpaceId, entry.id).queryKey,
      exact: true,
    }),
    queryClient.invalidateQueries({
      queryKey: filesSpaceQueries.history(entry.filesSpaceId, { entryId: entry.id }).queryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: filesSpaceQueries.history(entry.filesSpaceId).queryKey,
    }),
  ]);
}
