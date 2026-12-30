import { Renderer } from "@openuidev/react-lang";
import type { ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { fencesOf, type Fence } from "../../src/fences.ts";
import { OWN_BLOCK, readOwnBlock } from "../../src/own-block.ts";
import { library } from "./library.tsx";
import { OPENUI_FENCE } from "./openui-fence.ts";
import { PartView } from "./views.tsx";

interface AnswerViewProps {
  readonly text: string;
  readonly streaming?: boolean;
}

/** An answer in either format: Markdown, with its drawn parts where their fences stand. */
export function AnswerView({ text, streaming = false }: AnswerViewProps): ReactNode {
  const pieces: ReactNode[] = [];
  let from = 0;
  for (const fence of fencesOf(text)) {
    const drawn = drawnFence(fence, streaming && !fence.closed);
    if (drawn === undefined) continue;
    pieces.push(<Words key={`words-${from}`} text={text.slice(from, fence.start)} />);
    pieces.push(<div key={`fence-${fence.start}`}>{drawn}</div>);
    from = fence.end;
  }
  pieces.push(<Words key={`words-${from}`} text={text.slice(from)} />);
  return <div className="answer">{pieces}</div>;
}

function Words({ text }: { readonly text: string }): ReactNode {
  return <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>;
}

/** Undefined for a fence in any other language, which stays Markdown's. */
function drawnFence({ language, code }: Fence, streaming: boolean): ReactNode {
  if (language === OPENUI_FENCE) {
    return <Renderer response={code} library={library} isStreaming={streaming} />;
  }
  if (language !== OWN_BLOCK) return undefined;
  if (streaming) return <p className="drawing">Drawing…</p>;
  const block = readOwnBlock(code);
  return block.state === "drawn" ? (
    <PartView part={block.part} />
  ) : (
    <p className="wrong">Can't be drawn</p>
  );
}
