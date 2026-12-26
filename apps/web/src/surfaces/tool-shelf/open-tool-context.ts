import type { ShelfTool } from "@the-office/contracts";
import { createContext, useContext } from "react";

/** The open tool, given to its tabs by the page they are in. */
export const OpenToolContext = createContext<ShelfTool | undefined>(undefined);

export function useOpenTool(): ShelfTool {
  const tool = useContext(OpenToolContext);
  if (tool === undefined) throw new Error("A tool's tab needs its page around it.");
  return tool;
}
