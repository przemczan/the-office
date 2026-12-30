import {
  DRAWN_BLOCK,
  drawnPartAsText,
  drawnPartWords,
  readDrawnBlock,
} from "@the-office/contracts";
import { useMemo, type ComponentType, type ReactNode } from "react";
import { codeOf, CopyBlockButton, type MarkdownNode } from "../markdown-copy-blocks.tsx";
import { DrawnPartView } from "./drawn-part-view.tsx";
import "./drawn-parts.css";

/** Whether a Markdown code block is in the drawn parts' language. */
export function isDrawnBlock(node: MarkdownNode): boolean {
  const [code] = node.children;
  if (code?.type !== "element") return false;
  const { className } = code.properties;
  return Array.isArray(className) && className.includes(`language-${DRAWN_BLOCK}`);
}

/**
 * One drawn block of an answer (spec §2.4.4): its part drawn; words in its place while it is still
 * arriving; and its text or its code when it can't be drawn, so nothing of the answer is lost.
 */
export function DrawnBlock({
  node,
  arriving,
  asCode,
  Text,
}: {
  readonly node: MarkdownNode;
  readonly arriving: boolean;
  readonly asCode: ReactNode;
  readonly Text: ComponentType<{ readonly text: string }>;
}): ReactNode {
  const code = codeOf(node);
  const block = useMemo(() => readDrawnBlock(code), [code]);
  if (block.state === "drawn") {
    return (
      <div className="drawn-part" data-drawn-part={JSON.stringify(drawnPartWords(block.part))}>
        <DrawnPartView
          part={block.part}
          copy={<CopyBlockButton text={drawnPartAsText(block.part)} label="Copy as text" />}
        />
      </div>
    );
  }
  if (arriving) return <p className="drawn-part-arriving">Drawing…</p>;
  return (
    <div className="drawn-part-undrawn">
      <p className="drawn-part-note">This part couldn’t be drawn. Here is what it holds:</p>
      {block.text === undefined ? asCode : <Text text={block.text} />}
    </div>
  );
}
