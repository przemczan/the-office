import type { ShelfTool } from "@the-office/contracts";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { openInNewTab, ruleOfLink } from "../../shell/shelf-tools/tool-links.ts";

/** Opens the links pressed in an open tool, those to a site it didn't name once the user agreed. */
export function useToolLinks(sites: ShelfTool["sites"]): {
  /** The one the user is asked about now; others pressed meanwhile are dropped. */
  readonly asked: URL | undefined;
  readonly openLink: (address: URL) => void;
  readonly endAsk: () => void;
} {
  const [asked, setAsked] = useState<URL>();
  // The sites as they are at the press: they may have changed since the tool was opened.
  const allowed = useRef(sites);
  useLayoutEffect(() => {
    allowed.current = sites;
  }, [sites]);
  const openLink = useCallback((address: URL): void => {
    const rule = ruleOfLink(allowed.current, address);
    if (rule === "open") openInNewTab(address);
    if (rule === "ask") setAsked((before) => before ?? address);
  }, []);
  const endAsk = useCallback(() => setAsked(undefined), []);
  return { asked, openLink, endAsk };
}
