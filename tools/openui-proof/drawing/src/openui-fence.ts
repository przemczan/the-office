import { createParser, type ParseResult } from "@openuidev/react-lang";
import { library } from "./library.tsx";

/** The language OpenUI's instructions give its fence. */
export const OPENUI_FENCE = "openui-lang";

const parser = createParser(library.toJSONSchema(), library.root);

export function parseOpenUi(code: string): ParseResult {
  return parser.parse(code);
}
