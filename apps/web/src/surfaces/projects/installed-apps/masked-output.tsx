import type { RunWithOutput } from "@the-office/contracts";
import { Fragment, type ReactNode } from "react";
import { sizeWords } from "../../../shell/files-spaces/files-space-words.ts";
import { useFollowedEnd, type LogFollowing } from "../../../shell/streamed-log-view.tsx";

/** What a text of the output was read as, marked where a line shows it. */
export interface OutputMark {
  /** Counted from 0; left out, the first line that shows the text. */
  readonly line?: number;
  readonly text: string;
  readonly tone: "read" | "good" | "bad";
}

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;
const MASKED = /(\[hidden\]|\[secret [^\]\n]+\])/;

/**
 * What a command printed, as the service masked it: what is hidden drawn as such, the texts version
 * and health were read from marked, and how much of its start was left out. `newestLast` keeps it at
 * its end, as a log is read; `following` does until its reader scrolls up.
 */
export function MaskedOutput({
  run,
  label,
  marks = [],
  newestLast = false,
  following,
}: {
  readonly run: Pick<RunWithOutput, "output" | "cutBytes" | "exitCode" | "ending">;
  readonly label: string;
  readonly marks?: readonly OutputMark[];
  readonly newestLast?: boolean;
  readonly following?: LogFollowing;
}): ReactNode {
  const { output, cutBytes, exitCode, ending } = run;
  const { ref, onScroll } = useFollowedEnd<HTMLPreElement>(
    following ?? { follow: newestLast, setFollow: () => undefined },
    output ?? "",
  );
  if (output === null) return <p className="installed-app-quiet">Its output isn&apos;t kept.</p>;
  return (
    <>
      {cutBytes > 0 && (
        <p className="installed-app-quiet">
          Its newest part: {sizeWords(cutBytes)} before it was left out.
        </p>
      )}
      <pre
        ref={ref}
        className="installed-app-output"
        tabIndex={0}
        role="group"
        aria-label={label}
        onScroll={onScroll}
      >
        {output === "" ? (
          <span className="installed-app-output-quiet">
            {ending === null ? "Nothing printed yet." : "It printed nothing."}
          </span>
        ) : marks.length === 0 ? (
          <Masked text={output} />
        ) : (
          <MarkedLines output={output} marks={marks} />
        )}
      </pre>
      {exitCode !== null && <p className="installed-app-quiet">Exit code {exitCode}</p>}
    </>
  );
}

function MarkedLines({
  output,
  marks,
}: {
  readonly output: string;
  readonly marks: readonly OutputMark[];
}): ReactNode {
  const lines = output.split("\n");
  const placed = marks.flatMap((mark) => {
    const line = mark.line ?? lines.findIndex((text) => placeIn(text, mark) !== undefined);
    const place = placeIn(lines[line] ?? "", mark);
    return place === undefined ? [] : [{ line, ...place }];
  });
  return lines.map((text, index) => (
    // An output kept never changes, so a line's place is its identity.
    <Fragment key={index}>
      {index > 0 && "\n"}
      <MarkedLine text={text} places={placed.filter(({ line }) => line === index)} />
    </Fragment>
  ));
}

interface MarkedPlace {
  readonly start: number;
  readonly end: number;
  readonly tone: OutputMark["tone"];
}

/** Where a line shows the mark's text, by the rule the service reads it by (`status-reading.ts`). */
function placeIn(line: string, { text, tone }: OutputMark): MarkedPlace | undefined {
  const [first = "", last = ""] = [[...text].at(0), [...text].at(-1)];
  const pattern = [
    WORD_CHARACTER.test(first) ? String.raw`(?<![\p{L}\p{N}_])` : "",
    text.replaceAll(/[$()*+./?[\\\]^{|}]/g, String.raw`\$&`),
    WORD_CHARACTER.test(last) ? String.raw`(?![\p{L}\p{N}_])` : "",
  ].join("");
  const found = new RegExp(pattern, "iu").exec(line);
  return found === null
    ? undefined
    : { start: found.index, end: found.index + found[0].length, tone };
}

function MarkedLine({
  text,
  places,
}: {
  readonly text: string;
  readonly places: readonly MarkedPlace[];
}): ReactNode {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const { start, end, tone } of places.toSorted((one, other) => one.start - other.start)) {
    // Two texts can share words, such as "ok" in "status: ok": the first of them is marked.
    if (start < from) continue;
    parts.push(
      <Masked key={`before ${start}`} text={text.slice(from, start)} />,
      <mark key={start} className={`is-${tone}`}>
        {text.slice(start, end)}
      </mark>,
    );
    from = end;
  }
  return (
    <>
      {parts}
      <Masked text={text.slice(from)} />
    </>
  );
}

function Masked({ text }: { readonly text: string }): ReactNode {
  return text.split(MASKED).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      <span key={index} className="installed-app-masked">
        {part}
      </span>
    ),
  );
}
