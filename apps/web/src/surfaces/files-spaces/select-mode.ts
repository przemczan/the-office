import { createContext, useContext } from "react";

// On a phone the rows' boxes show only in Select mode (spec screens/files-spaces.md, "Phone"): the
// head's Select turns it on and Done off; the listing shows the boxes and the selection bar.

export interface SelectMode {
  readonly on: boolean;
  readonly set: (on: boolean) => void;
}

export const SelectModeContext = createContext<SelectMode>({ on: false, set: () => undefined });

export function useSelectMode(): SelectMode {
  return useContext(SelectModeContext);
}
