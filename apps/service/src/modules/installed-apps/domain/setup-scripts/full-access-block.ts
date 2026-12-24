import type { HostKey } from "../../../office-identity/index.domain.js";
import { fullAccessGuardScript, fullAccessRunScript } from "./guard-scripts.js";
import {
  accountFunctions,
  BANG_LINES,
  FILE_FUNCTIONS,
  setUpFunction,
  SSH_SERVER_FUNCTIONS,
  sudoersFunction,
  writeScript,
} from "./setup-parts.js";
import { nameInComment, openingLines, pasteableBlock, type ServerPlaces } from "./shell-text.js";

/** What the second setup command puts on a Server (spec §2.18, "Full access"). */
export interface FullAccessSetup {
  /** Its own account, never the operations' (`fullAccessAccountFor`). */
  readonly account: string;
  readonly appName: string;
  readonly serverName: string;
  /** Its own key's public half. */
  readonly publicKey: HostKey;
}

const PROGRAMS_NEEDED =
  "/bin/bash useradd usermod getent setsid logger env id grep stat mkdir chown chmod mv rm sudo visudo".split(
    " ",
  );
/** The one file the account may run as root; it runs any command. */
const RUN = "run";

export function fullAccessBlock(setup: FullAccessSetup, places: ServerPlaces): string {
  const { account, appName, serverName } = setup;
  return pasteableBlock("THE_OFFICE_FULL_ACCESS", [
    `# Full access: lets The Office's Agents run ANY command as root on "${nameInComment(serverName)}".`,
    `# It is turned on for "${nameInComment(appName)}", and reaches everything else on this Server too.`,
    `# It makes the account ${account}, which has no password and only The Office's key for`,
    "# this. It downloads nothing and holds no secret. Turning Full access off in The Office shows",
    "# the command that takes the account away.",
    ...BANG_LINES,
    ...openingLines(account, places),
    ...FILE_FUNCTIONS,
    "write_programs() {",
    `  mkdir -p "\${folder%/*}"`,
    `  make_folder "$folder.new"`,
    ...writeScript("guard", fullAccessGuardScript(account, places)),
    ...writeScript(RUN, fullAccessRunScript(account, places)),
    "}",
    "",
    ...sudoersFunction([RUN], account, places),
    ...accountFunctions(setup, places),
    ...SSH_SERVER_FUNCTIONS,
    ...setUpFunction({
      programs: PROGRAMS_NEEDED,
      writes: ["write_programs", "write_sudoers", "make_account", "write_home"],
      fileAsRoot: RUN,
      done: 'Full access is on here, with the account $account. Now press \\"Check it\\" in The Office.',
    }),
    "# Nothing above runs until this last line, so a block pasted in part does nothing.",
    "set_up",
  ]);
}
