import { useQuery } from "@tanstack/react-query";
import {
  DEFAULT_FILES_SPACE_SETTINGS,
  type FilesSpace,
  type FilesSpaceSettings,
} from "@the-office/contracts";
import { createContext, useContext } from "react";
import { filesSpaceQueries } from "../../api/files.ts";

/** The Files space the page shows, read by `FilesSpaceLayout` and given to its head, tabs and tab. */
export const OpenFilesSpaceContext = createContext<FilesSpace | undefined>(undefined);

/** The open Files space; only inside `FilesSpaceLayout`, which renders its tabs once it is read. */
export function useOpenFilesSpace(): FilesSpace {
  const filesSpace = useContext(OpenFilesSpaceContext);
  if (filesSpace === undefined) throw new Error("useOpenFilesSpace needs a FilesSpaceLayout.");
  return filesSpace;
}

/** The Upload size limit and the Bin period, their defaults until read. */
export function useFilesSpaceSettings(): FilesSpaceSettings {
  return useQuery(filesSpaceQueries.settings()).data ?? DEFAULT_FILES_SPACE_SETTINGS;
}
