/**
 * A stand-in language server, run as `node stand-in-server.fixtures.ts <behaviour> <pid file>`. It
 * starts a helper process, as a launcher starts its Java, and writes both process ids to the file.
 */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { frame } from "./lsp-connection.ts";

export const EXPIRY_MESSAGE = "This build of kotlin-server has expired.";

const [behaviour, pidFile] = process.argv.slice(2);

function reply(message: object): void {
  process.stdout.write(frame(message));
}

const answers: Record<string, (request: string) => void> = {
  answers: (request) => {
    if (request.includes('"initialize"')) {
      reply({ id: 1, method: "client/registerCapability", params: {} });
      reply({ id: 1, result: { capabilities: {} } });
    }
    if (request.includes('"shutdown"')) reply({ id: 2, result: null });
  },
  "answers-with-an-error": (request) => {
    if (request.includes('"initialize"')) {
      reply({ id: 1, error: { code: -31000, message: "no index" } });
    }
  },
  "never-answers": () => {},
};

if (pidFile !== undefined) {
  const helper = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "inherit",
  });
  writeFileSync(pidFile, JSON.stringify([process.pid, helper.pid]));
  if (behaviour === "expired") {
    console.error(EXPIRY_MESSAGE);
    process.exit(7);
  }
  process.stdin.on("data", (chunk) => answers[behaviour ?? ""]?.(chunk.toString()));
  process.stdin.on("end", () => process.exit(0));
}
