import { TextButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import "./tool-material.css";

/** How many lines show before the rest folds, which tool-material.css clamps to. */
const LINES_SHOWN = 12;
/** About what a line of its frame holds; one guessed too short only gives a fold with little in it. */
const LINE_LENGTH = 80;

/**
 * What a tool's question is about, in a frame of its own, folded when long: plain text, as it may
 * come from the internet.
 */
export function ToolMaterial({ material }: { readonly material: string }): ReactNode {
  const [whole, setWhole] = useState(false);
  const long = isLong(material);
  return (
    <div className="tool-material">
      <div className="tool-material-head">
        <span>Material</span>
        {long && (
          <TextButton aria-expanded={whole} onClick={() => setWhole(!whole)}>
            {whole ? "Show less" : "Show it whole"}
          </TextButton>
        )}
      </div>
      <p dir="auto" data-folded={(long && !whole) || undefined}>
        {material}
      </p>
    </div>
  );
}

function isLong(material: string): boolean {
  let lines = 0;
  for (const line of material.split("\n")) {
    lines += Math.max(1, Math.ceil(line.length / LINE_LENGTH));
    if (lines > LINES_SHOWN) return true;
  }
  return false;
}
