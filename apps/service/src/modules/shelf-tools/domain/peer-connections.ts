/**
 * Takes the browser's peer connections away, which a page's policy can't refuse. It runs in a module
 * and a plain script alike, and again for each script of a page. A script's own functions exist
 * before its first line runs, so it uses no name one of them could take unseen: a `globalThis` that
 * isn't the page's own ends the script.
 */
const TAKE_AWAY =
  'if (globalThis.globalThis !== globalThis) throw "A script of a tool can\'t name anything globalThis."; ' +
  'for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"]) ' +
  "({}).constructor.defineProperty(globalThis, name, { value: void 0, writable: false, configurable: false });\n";

const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf];
const HASHBANG = [0x23, 0x21];
const COMMENT = new TextEncoder().encode("//");
/** How far into a script its directives are looked for, past the comments before them. */
const DIRECTIVES_WITHIN_BYTES = 64 * 1024;

/**
 * A script of a tool held to its named sites as it is served, with a first line that leaves the page
 * no peer connection (spec §2.19.1, "The ways round it").
 */
export function withoutPeerConnections(script: Uint8Array): Uint8Array {
  const text = startsWith(script, BYTE_ORDER_MARK) ? script.subarray(3) : script;
  // Allowed at a script's very start alone, where it is a comment.
  const code = startsWith(text, HASHBANG) ? Buffer.concat([COMMENT, text.subarray(2)]) : text;
  const start = new TextDecoder().decode(code.subarray(0, DIRECTIVES_WITHIN_BYTES));
  const firstLine = (isStrict(start) ? '"use strict"; ' : "") + TAKE_AWAY;
  return Buffer.concat([new TextEncoder().encode(firstLine), code]);
}

/** Whether a script says "use strict" of itself, which counts before its first statement alone. */
function isStrict(script: string): boolean {
  const part =
    /\s+|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|("[^"\\\n\r]*"|'[^'\\\n\r]*')[^\S\n\r]*(?:;|$|(?=[\n\r]|\/[/*]))/y;
  for (let found = part.exec(script); found !== null; found = part.exec(script)) {
    if (found[1]?.slice(1, -1) === "use strict") return true;
  }
  return false;
}

function startsWith(bytes: Uint8Array, start: readonly number[]): boolean {
  return start.every((byte, at) => bytes[at] === byte);
}
