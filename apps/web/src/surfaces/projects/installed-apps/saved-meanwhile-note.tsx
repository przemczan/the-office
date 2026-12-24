import { Alert } from "@the-office/ui";
import type { ReactNode } from "react";

/** In an open editor, once what it saves over was saved by someone else. */
export function SavedMeanwhileNote({ what }: { readonly what: string }): ReactNode {
  return (
    <Alert tone="warning" title={`${what} changed while you were editing`}>
      Saving replaces what was saved meanwhile. Discard to keep it.
    </Alert>
  );
}
