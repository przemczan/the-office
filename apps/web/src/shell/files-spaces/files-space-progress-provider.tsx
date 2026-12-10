import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  DEFAULT_FILES_SPACE_SETTINGS,
  filesSpaceWebEventSchema,
  sameFilesSpaceName,
  type FilesSpaceEntry,
} from "@the-office/contracts";
import { Button, Checkbox, Dialog, RadioList } from "@the-office/ui";
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { readEvent, useOfficeEvent } from "../../api/event-stream-provider.tsx";
import {
  abortUpload,
  beginUpload,
  completeUpload,
  filesSpaceQueries,
  makeFolder,
  readUpload,
  ROOT_FOLDER,
  sendUploadPart,
} from "../../api/files.ts";
import {
  FilesSpaceProgressContext,
  type Clash,
  type ClashAnswer,
  type FilesSpaceProgress,
} from "./files-space-progress-context.ts";
import { FilesSpaceProgressPanel } from "./files-space-progress-panel.tsx";
import {
  CLASH_CHOICES,
  clashTitle,
  CONTINUE,
  forTheRestWords,
  KEEP_BOTH,
  keepBothName,
  keepBothWords,
  REPLACE,
  REPLACE_WORDS,
  SKIP,
  skipWords,
  type ClashChoice,
} from "./files-space-words.ts";
import { storedUnfinishedUploads, UploadQueue, type UploadApi } from "./upload-queue.ts";

// The shell's Files space progress (spec screens/files-spaces.md, "Uploading", "A name already
// there", "Progress panel"): the upload queue over the service's calls, the one "A name already
// there" window, and the progress panel over every page. The queue's rules are `upload-queue.ts`.

/** Where this browser keeps the unfinished uploads it began, to go on from their last part. */
const UNFINISHED_UPLOADS_KEY = "the-office.files-space.unfinished-uploads";

/** How long an upload whose connection was lost waits before it tries again, unless back sooner. */
const RETRY_AFTER_MS = 5000;

interface AskedClash {
  readonly key: number;
  readonly clash: Clash;
  readonly answer: (answer: ClashAnswer) => void;
}

export function FilesSpaceProgressProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const queryClient = useQueryClient();
  const [asked, setAsked] = useState<readonly AskedClash[]>([]);
  // Each clash still to answer, answered null as the provider goes so no write waits for ever.
  const [unanswered] = useState(() => new Set<(answer: ClashAnswer) => void>());
  useEffect(
    () => () => {
      // Each answer takes itself out of the set, which iteration allows.
      for (const answer of unanswered) answer(null);
    },
    [unanswered],
  );
  const askClash = useCallback(
    (clash: Clash, signal?: AbortSignal) =>
      new Promise<ClashAnswer>((resolve) => {
        if (signal?.aborted === true) {
          resolve(null);
          return;
        }
        const closeOnAbort = (): void => answer(null);
        const answer = (given: ClashAnswer): void => {
          if (!unanswered.delete(answer)) return;
          signal?.removeEventListener("abort", closeOnAbort);
          setAsked((left) => left.filter((one) => one.answer !== answer));
          resolve(given);
        };
        unanswered.add(answer);
        signal?.addEventListener("abort", closeOnAbort);
        setAsked((shown) => [...shown, { key: (shown.at(-1)?.key ?? 0) + 1, clash, answer }]);
      }),
    [unanswered],
  );
  const [queue] = useState(
    () =>
      new UploadQueue({
        api: uploadApi(queryClient),
        uploadSizeLimit: () =>
          queryClient.getQueryData(filesSpaceQueries.settings().queryKey)?.uploadSizeLimit ??
          DEFAULT_FILES_SPACE_SETTINGS.uploadSizeLimit,
        askClash,
        unfinishedUploads: storedUnfinishedUploads(
          {
            getItem: (key) => window.localStorage.getItem(key),
            setItem: (key, value) => window.localStorage.setItem(key, value),
          },
          UNFINISHED_UPLOADS_KEY,
        ),
        waitToRetry,
        newId: () => crypto.randomUUID(),
      }),
  );
  useOfficeEvent("files-space-transfer.progress", (event) => {
    const read = readEvent(filesSpaceWebEventSchema, event, queryClient, []);
    if (read?.type === "files-space-transfer.progress") {
      queue.transferProgress(read.transferId, read.files, read.bytes);
    }
  });
  const progress = useMemo<FilesSpaceProgress>(
    () => ({
      upload: (files, target) => {
        // The Upload size limit read first, so a file over it is refused before it is sent.
        void queryClient
          .fetchQuery(filesSpaceQueries.settings())
          .catch(() => undefined)
          .then(() => queue.upload(files, target));
      },
      trackTransfer: (transfer) => queue.trackTransfer(transfer),
      askClash,
    }),
    [askClash, queryClient, queue],
  );
  const first = asked[0];
  return (
    <FilesSpaceProgressContext value={progress}>
      {children}
      <FilesSpaceProgressPanel queue={queue} />
      {first !== undefined && (
        <ClashWindow key={first.key} clash={first.clash} onAnswer={first.answer} />
      )}
    </FilesSpaceProgressContext>
  );
}

function uploadApi(queryClient: QueryClient): UploadApi {
  return {
    beginUpload,
    sendUploadPart,
    readUpload,
    completeUpload,
    abortUpload,
    makeFolder,
    findFolder: async (filesSpaceId, parentId, name) =>
      (await findEntry(queryClient, filesSpaceId, parentId, name, "folder"))?.id ?? null,
    findFile: async (filesSpaceId, parentId, name) =>
      (await findEntry(queryClient, filesSpaceId, parentId, name, "file"))?.size ?? null,
  };
}

/** The entry named `name` in a folder, read a page at a time until found or the last page. */
async function findEntry(
  queryClient: QueryClient,
  filesSpaceId: string,
  parentId: string | null,
  name: string,
  kind: FilesSpaceEntry["kind"],
): Promise<FilesSpaceEntry | null> {
  const folder = filesSpaceQueries.folder(filesSpaceId, parentId ?? ROOT_FOLDER);
  for (let pages = 1; ; pages++) {
    // Read afresh: the folder was just found to hold the name, which a cached page may lack.
    const read = await queryClient.fetchInfiniteQuery({ ...folder, pages, staleTime: 0 });
    const found = read.pages
      .flatMap((page) => page.entries)
      .find((entry) => entry.kind === kind && sameFilesSpaceName(entry.name, name));
    if (found !== undefined) return found;
    if ((read.pages.at(-1)?.next ?? null) === null) return null;
  }
}

/** Once the browser is back online, or after a while, whichever comes first. */
function waitToRetry(): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      window.removeEventListener("online", done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, RETRY_AFTER_MS);
    window.addEventListener("online", done);
  });
}

/** "A name already there": Keep both, Replace or Skip, and for the rest while more wait. */
export function ClashWindow({
  clash,
  onAnswer,
}: {
  readonly clash: Clash;
  readonly onAnswer: (answer: ClashAnswer) => void;
}): ReactNode {
  const [choice, setChoice] = useState<ClashChoice>("keep-both");
  const [forTheRest, setForTheRest] = useState(false);
  return (
    <Dialog
      size="small"
      title={clashTitle(clash.name, clash.folderName)}
      unsavedChanges={false}
      onClose={() => onAnswer(null)}
      actions={
        <Button variant="primary" onClick={() => onAnswer({ choice, forTheRest })}>
          {CONTINUE}
        </Button>
      }
    >
      <ClashOptions
        clash={clash}
        choice={choice}
        onChoice={setChoice}
        forTheRest={forTheRest}
        onForTheRest={setForTheRest}
      />
    </Dialog>
  );
}

/**
 * The form of "A name already there", for its window or a step of another window (the Files space
 * picker's Save): Keep both, Replace or Skip, and the box for the rest while more wait.
 */
export function ClashOptions({
  clash,
  choice,
  onChoice,
  forTheRest = false,
  onForTheRest,
}: {
  readonly clash: Clash;
  readonly choice: ClashChoice;
  readonly onChoice: (choice: ClashChoice) => void;
  readonly forTheRest?: boolean;
  readonly onForTheRest?: (forTheRest: boolean) => void;
}): ReactNode {
  const name = useId();
  const options: { value: ClashChoice; title: string; words: string }[] = [
    {
      value: "keep-both",
      title: KEEP_BOTH,
      words: keepBothWords(keepBothName(clash.name, clash.entryKind)),
    },
    { value: "replace", title: REPLACE, words: REPLACE_WORDS },
    { value: "skip", title: SKIP, words: skipWords(clash.write) },
  ];
  return (
    <div className="dialog-stack">
      <RadioList
        label={CLASH_CHOICES}
        name={name}
        value={choice}
        onChange={(value) => onChoice(value as ClashChoice)}
        options={options.map((option) => ({
          value: option.value,
          label: (
            <span className="files-space-clash-option">
              <strong>{option.title}</strong>
              <span>{option.words}</span>
            </span>
          ),
        }))}
      />
      {clash.moreCount > 0 && onForTheRest !== undefined && (
        <Checkbox
          checked={forTheRest}
          onChange={onForTheRest}
          label={forTheRestWords(clash.moreCount)}
        />
      )}
    </div>
  );
}
