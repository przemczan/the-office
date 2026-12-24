import { isIPv6 } from "node:net";
import type { InstalledApp } from "./installed-app.js";
import { hideTexts } from "./output-masking.js";
import type { Server } from "./server.js";
import { fullAccessAccountFor } from "./server-setup.js";

const HIDDEN = "[hidden]";
const IPV4_ADDRESS = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g;
/** What may be an IPv6 address; `isIPv6` tells. */
const COLON_GROUPS = /[\da-f]*:[\da-f:.]*[\da-f:]/gi;

/**
 * A text about an Installed app as Agents may read it: without its Server's address, its accounts
 * there and its Texts to hide, of which they learn nothing (spec §2.18, "Office tools").
 */
export function textForAgents(text: string, app: InstalledApp, server: Server): string {
  // An address that is also the Server's name tells no more than the name does.
  const isItsName = server.address.toLowerCase() === server.name.toLowerCase();
  const accounts = [fullAccessAccountFor(app.account), app.account];
  const hidden = isItsName ? accounts : [server.address, ...accounts];
  return hidden.reduce(
    (shown, word) => shown.replaceAll(asWholeWord(word), HIDDEN),
    hideTexts(text, app.textsToHide),
  );
}

/** Why a run or a connection failed, which The Office itself words with the port and addresses. */
export function reasonForAgents(reason: string, app: InstalledApp, server: Server): string {
  return textForAgents(reason, app, server)
    .replaceAll(/\bport \d+/g, "its port")
    .replaceAll(COLON_GROUPS, (groups) => (isIPv6(groups) ? HIDDEN : groups))
    .replaceAll(IPV4_ADDRESS, HIDDEN);
}

function asWholeWord(word: string): RegExp {
  const escaped = word.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  return new RegExp(String.raw`(?<![\w-]|\w\.)${escaped}(?![\w-]|\.\w)`, "gi");
}
