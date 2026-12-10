import type { LinkProps } from "@tanstack/react-router";
import { SectionBackContext } from "./section-layout.tsx";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

/** What the top bar names the open page by, when its route's title isn't enough. */
export interface PageHeading {
  readonly title: string;
  /** Beside the title, such as "3 Projects", or the page's own name under its parent. */
  readonly crumb?: string;
  /** The page this one is in, linked before the crumb: "Projects › Admin panel". */
  readonly parent?: { readonly label: string; readonly to: NonNullable<LinkProps["to"]> };
  /**
   * On a phone only, where Back goes when the page has no `parent`: a section's way back to its
   * menu, or the page's own, such as a folder's to its parent folder. It leaves the desktop crumb
   * alone.
   */
  readonly back?: PageBack;
}

/** Where a phone's Back goes, with the route's params when its path has any. */
export interface PageBack {
  readonly label: string;
  readonly to: NonNullable<LinkProps["to"]>;
  readonly params?: LinkProps["params"];
}

type SetPageHeading = Dispatch<SetStateAction<PageHeading | undefined>>;

const PageHeadingContext = createContext<SetPageHeading | undefined>(undefined);

/** Holds the heading the open page gives, for the shell's top bar. */
export function usePageHeadingState(): readonly [PageHeading | undefined, SetPageHeading] {
  return useState<PageHeading>();
}

export function PageHeadingProvider({
  setPageHeading,
  children,
}: {
  readonly setPageHeading: SetPageHeading;
  readonly children: ReactNode;
}): ReactNode {
  return <PageHeadingContext value={setPageHeading}>{children}</PageHeadingContext>;
}

/**
 * Names the open page in the top bar while it is shown; its route's title comes back after. A
 * `back` of its own wins over its section's.
 */
export function usePageHeading({ title, crumb, parent, back: ownBack }: PageHeading): void {
  const setPageHeading = useContext(PageHeadingContext);
  if (setPageHeading === undefined) {
    throw new Error("usePageHeading needs the shell's PageHeadingProvider.");
  }
  const sectionBack = useContext(SectionBackContext);
  const back: PageBack | undefined = parent === undefined ? (ownBack ?? sectionBack) : undefined;
  const backLabel = back?.label;
  const backTo = back?.to;
  // As words, so a caller's new params object each render doesn't set the heading again.
  const backParams = back?.params === undefined ? undefined : JSON.stringify(back.params);
  const parentLabel = parent?.label;
  const parentTo = parent?.to;
  // Before paint, so the top bar never shows the route's title first. Primitives only, so the
  // shell's re-render this causes doesn't set it again.
  useLayoutEffect(() => {
    setPageHeading({
      title,
      crumb,
      parent:
        parentLabel === undefined || parentTo === undefined
          ? undefined
          : { label: parentLabel, to: parentTo },
      back:
        backLabel === undefined || backTo === undefined
          ? undefined
          : {
              label: backLabel,
              to: backTo,
              ...(backParams !== undefined && {
                params: JSON.parse(backParams) as PageBack["params"],
              }),
            },
    });
    return () => setPageHeading(undefined);
  }, [setPageHeading, title, crumb, parentLabel, parentTo, backLabel, backTo, backParams]);
}
