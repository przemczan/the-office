import { execFile } from "node:child_process";
import { readFile, rename, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { Injectable } from "@nestjs/common";
import { ownerOnlyFolder } from "../../../../platform/files/owner-only-files.js";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { currentOperatingSystem } from "../../../../platform/os/current-operating-system.js";
import { hostKeyOf, type HostKey } from "../../../office-identity/index.domain.js";
import { ServerKeys, type KeyOf } from "../../ports/server-keys.js";
import { serverKeyFiles } from "./server-key-files.js";

const KEYGEN_TIMEOUT_MS = 30_000;
const run = promisify(execFile);

/** The Installed apps' ed25519 keys, made by OpenSSH's `ssh-keygen`, in an owner-only folder each. */
@Injectable()
export class SshKeygenServerKeys extends ServerKeys {
  private readonly keygen = currentOperatingSystem().sshPrograms.keygen;

  constructor(private readonly officeData: OfficeDataDirectory) {
    super();
  }

  /** Made beside the key it replaces and moved over it, so a failure keeps the one there. */
  async make(installedAppId: string, keyOf: KeyOf = "operations"): Promise<HostKey> {
    const { folder, privateKey } = serverKeyFiles(this.officeData, installedAppId, keyOf);
    await ownerOnlyFolder(this.officeData.folder("server-keys"));
    await ownerOnlyFolder(folder);
    const made = `${privateKey}.new`;
    await Promise.all([rm(made, { force: true }), rm(`${made}.pub`, { force: true })]);
    await run(this.keygen, ["-q", "-t", "ed25519", "-N", "", "-C", "the-office", "-f", made], {
      timeout: KEYGEN_TIMEOUT_MS,
    });
    const publicKey = hostKeyOf(await readFile(`${made}.pub`, "utf8"));
    if (publicKey === undefined) throw new Error("ssh-keygen made no readable public key.");
    await currentOperatingSystem().restrictToOwner(made, "file");
    await rm(`${made}.pub`);
    await rename(made, privateKey);
    return publicKey;
  }

  async removeFullAccess(installedAppId: string): Promise<void> {
    const { privateKey } = serverKeyFiles(this.officeData, installedAppId, "full-access");
    await rm(privateKey, { force: true });
  }

  async remove(installedAppId: string): Promise<void> {
    const { folder } = serverKeyFiles(this.officeData, installedAppId);
    await rm(folder, { recursive: true, force: true });
  }
}
