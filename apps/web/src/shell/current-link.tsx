import { useLinkProps, type LinkProps } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";

/**
 * A link that is current only as its owner says: the router lights a link on every page under its
 * path (Tasks on Ideas), but exactly one item of a list of sections carries `aria-current`.
 */
export function CurrentLink({
  to,
  current,
  className,
  label,
  onNavigate,
  children,
}: {
  readonly to: NonNullable<LinkProps["to"]>;
  readonly current: boolean;
  readonly className: string;
  /** The link's accessible name. */
  readonly label: string;
  /** Runs before the router's own navigation, as a click on the link starts it. */
  readonly onNavigate?: (event: MouseEvent) => void;
  readonly children: ReactNode;
}): ReactNode {
  const link = useLinkProps({ to });
  return (
    <a
      {...link}
      className={current ? `${className} active` : className}
      aria-current={current ? "page" : undefined}
      aria-label={label}
      onClick={(event) => {
        onNavigate?.(event);
        if (!event.defaultPrevented) link.onClick?.(event);
      }}
    >
      {children}
    </a>
  );
}
