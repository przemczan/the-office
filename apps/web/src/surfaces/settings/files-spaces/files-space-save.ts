import type {
  FilesSpace,
  FilesSpaceStorageChange,
  FilesSpaceStorageChangeFiles,
} from "@the-office/contracts";
import {
  draftProblems,
  nameChanged,
  storageChangeKindOf,
  storageChangeOf,
  type FilesSpaceDraft,
} from "./files-space-storage-draft.ts";

// A Save of an open Files space (spec screens/settings.md, "Files spaces"): its name by the rename
// Office action, its storage by the users' own route, each sent only when it changed.

export type FilesSpaceSaveStep =
  | { readonly kind: "rename"; readonly name: string }
  | { readonly kind: "storage"; readonly change: FilesSpaceStorageChange };

/**
 * What a Save sends, in order: the rename first, so a refused name stops before the storage's
 * slower check. Undefined while the draft has problems, or when a changed place or root folder has
 * no `files` yet: the window "Change <Files space>'s storage" asks for it first, as the service
 * refuses such a change without it.
 */
export function saveStepsOf(
  draft: FilesSpaceDraft,
  saved: FilesSpace,
  files?: FilesSpaceStorageChangeFiles,
): readonly FilesSpaceSaveStep[] | undefined {
  if (draftProblems(draft, saved).length > 0) return undefined;
  const change = storageChangeKindOf(draft, saved);
  if (change === "place" && files === undefined) return undefined;
  return [
    ...(nameChanged(draft, saved) ? [{ kind: "rename" as const, name: draft.name.trim() }] : []),
    ...(change === "none"
      ? []
      : [
          {
            kind: "storage" as const,
            change:
              change === "place" ? { ...storageChangeOf(draft), files } : storageChangeOf(draft),
          },
        ]),
  ];
}

/** Whether Save first asks what happens to the files: the place or root folder changes. */
export function asksWhatHappensToTheFiles(draft: FilesSpaceDraft, saved: FilesSpace): boolean {
  return draftProblems(draft, saved).length === 0 && storageChangeKindOf(draft, saved) === "place";
}

export interface FilesSpaceSaveOutcome {
  /** The Files space as the last step sent answered it; undefined when none was. */
  readonly saved: FilesSpace | undefined;
  /** The step refused, with why; undefined when every step was sent. */
  readonly refused?: { readonly step: FilesSpaceSaveStep["kind"]; readonly error: Error };
}

/** Sends the steps in order, stopping at the first refusal, whose step it names. */
export async function savedSteps(
  steps: readonly FilesSpaceSaveStep[],
  send: (step: FilesSpaceSaveStep) => Promise<FilesSpace>,
): Promise<FilesSpaceSaveOutcome> {
  let saved: FilesSpace | undefined;
  for (const step of steps) {
    try {
      saved = await send(step);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      return { saved, refused: { step: step.kind, error } };
    }
  }
  return { saved };
}

/** The toast once a Save is through. */
export function savedWords(steps: readonly FilesSpaceSaveStep[], filesSpace: FilesSpace): string {
  const storage = steps.find((step) => step.kind === "storage");
  if (storage?.change.files === "copy") {
    return `${filesSpace.name} is being copied to its new storage.`;
  }
  if (storage?.change.files === "use-what-is-there") {
    return `${filesSpace.name} uses its new storage and was rescanned.`;
  }
  if (storage !== undefined) return `${filesSpace.name}'s storage was saved.`;
  return `${filesSpace.name} was renamed.`;
}

/** The alert's title over a refused step's reasons. */
export const STORAGE_CHECK_FAILED = "The storage didn't pass the check";
export const NAME_NOT_SAVED = "The name wasn't saved";

export function refusalTitleOf(step: FilesSpaceSaveStep["kind"]): string {
  return step === "rename" ? NAME_NOT_SAVED : STORAGE_CHECK_FAILED;
}
