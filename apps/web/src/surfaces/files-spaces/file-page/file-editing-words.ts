// The words of Edit in the document window (spec screens/files-spaces.md, "Editing in the document
// window"). The refusal of a file changed meanwhile is the service's own (spec §2.17, "Two writers
// on one file").

export const EDIT = "Edit";
export const SAVE = "Save";
export const DISCARD = "Discard";
export const READ_IT_AGAIN = "Read it again";

/** The editor's name, for a screen reader. */
export function editorLabel(name: string): string {
  return `The text of ${name}`;
}

export function savedToast(name: string): string {
  return `${name} saved. The earlier copy is one of its versions.`;
}

/** Over the refusal of a save, the two writers' words below it. */
export function notSavedTitle(name: string): string {
  return `${name} wasn't saved`;
}

/** The step Read it again asks in, over the bar. */
export const READ_IT_AGAIN_STEP_TITLE = "Read it again?";
export const READ_IT_AGAIN_STEP_WORDS =
  "The file as it is now replaces the text here, and your edit is lost.";
