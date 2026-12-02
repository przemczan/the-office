import { Switch } from "@the-office/ui";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { logLinesOf } from "./test-instances/test-instance-words.ts";
import "./test-instances/test-instances.css";

/** How near the bottom the log counts as scrolled to its newest line. */
const AT_THE_END_PX = 8;

/** Whether a log's reader follows its newest line. */
export interface LogFollowing {
  readonly follow: boolean;
  readonly setFollow: (follow: boolean) => void;
}

/** Follow for a streamed log, on until the user scrolls up (`StreamedLogBody`). */
export function useLogFollowing(): LogFollowing {
  const [follow, setFollow] = useState(true);
  return { follow, setFollow };
}

/** The live dot and the Follow switch of a log that is still being written. */
export function StreamingTools({ following }: { readonly following: LogFollowing }): ReactNode {
  return (
    <div className="test-instance-log-tools">
      <span className="test-instance-log-live">
        <span className="live-dot" aria-hidden="true" />
        Streaming
      </span>
      <Switch label="Follow" size="sm" checked={following.follow} onChange={following.setFollow} />
    </div>
  );
}

/** A streamed log's masked lines in a scrolling body, The Office's own lines marked. */
export function StreamedLogBody({
  text,
  following,
  label,
  read,
  children,
}: {
  readonly text: string;
  readonly following: LogFollowing;
  readonly label: string;
  /** Whether the log was read at least once, so an empty one says so instead of showing nothing. */
  readonly read: boolean;
  /** Lines of the window's own after the log's. */
  readonly children?: ReactNode;
}): ReactNode {
  const lines = logLinesOf(text);
  const body = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // Read on whenever the log grows; nothing to follow while it is empty.
    if (following.follow && body.current && text !== "")
      body.current.scrollTop = body.current.scrollHeight;
  }, [following.follow, text]);

  return (
    <div
      ref={body}
      className="test-instance-log-body"
      onScroll={({ currentTarget }) => {
        const fromTheEnd =
          currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight;
        if (following.follow && fromTheEnd > AT_THE_END_PX) following.setFollow(false);
      }}
    >
      <div className="test-instance-log-lines" role="log" aria-label={label}>
        {lines.length === 0 && read && <p className="task-quiet">Nothing written yet.</p>}
        {lines.map((line, index) => (
          // The log only grows, so a line's place is its identity.
          <div key={index} className={`test-instance-log-line is-${line.kind}`}>
            {line.text}
          </div>
        ))}
        {children}
      </div>
    </div>
  );
}
