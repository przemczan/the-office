import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { outcomeOfHttp } from "../../../platform/external-calls/call-outcome.js";
import { ExternalCalls } from "../../../platform/external-calls/external-calls.js";
import { fetchFailure } from "../../../platform/http/fetch-failure.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { SSH_PORT } from "../domain/git-remote.js";
import {
  GitHubSite,
  gitHubMetaUrlOf,
  gitHubSshHostOf,
} from "../../../platform/config/github-site.js";
import { HostKeyScanner } from "../ports/host-key-scanner.js";
import {
  hostKeyOf,
  knownHostName,
  knownHostsLine,
  trustedHostKeys,
  trustedHostNames,
  type HostKey,
  type SshHost,
  type TrustedHost,
} from "../domain/host-keys.js";
import { IdentityFolder } from "./identity-folder.js";

const META_TIMEOUT_MS = 30_000;
const metaSchema = z.object({ ssh_keys: z.array(z.string()).min(1) });

/** A host key the user's confirmation doesn't hold for: the host shows no key with that fingerprint. */
export class HostKeyRefused extends Error {
  constructor(
    readonly host: string,
    readonly fingerprint: string,
  ) {
    super(`${host} shows no key with the fingerprint ${fingerprint}, so it is not trusted.`);
    this.name = "HostKeyRefused";
  }
}

/**
 * The hosts The Office's ssh trusts, in a known hosts file of its own (spec §5.5 Defaults, the
 * Office identity): GitHub's keys from GitHub's published list, any other host's only once the
 * user confirms its fingerprint. The user's own known hosts are never read.
 */
@Injectable()
export class OfficeKnownHosts {
  readonly path: string;
  /** The host GitHub's ssh remotes name, whose keys come from GitHub's published list. */
  readonly gitHubHost: string;
  private readonly gitHubMetaUrl: string;
  private readonly writes = new KeyedLocks();
  /**
   * The Unconfirmed hosts, by their known hosts name, until the user confirms one. Kept in memory:
   * the next command refused after a restart lists its host again.
   */
  private readonly unconfirmedHosts = new Map<string, SshHost>();

  constructor(
    private readonly folder: IdentityFolder,
    private readonly scanner: HostKeyScanner,
    gitHub: GitHubSite,
    private readonly externalCalls: ExternalCalls,
  ) {
    this.path = folder.file("known_hosts");
    this.gitHubHost = gitHubSshHostOf(gitHub);
    this.gitHubMetaUrl = gitHubMetaUrlOf(gitHub);
  }

  /** Whether `host` is GitHub's, trusted from GitHub's published list when first needed. */
  isGitHub(host: string, port: number): boolean {
    return host === this.gitHubHost && port === SSH_PORT;
  }

  async isTrusted(host: string, port: number): Promise<boolean> {
    return trustedHostNames(await this.read()).has(knownHostName(host, port));
  }

  /** The Trusted hosts, each with its keys, GitHub's among them once it was first reached. */
  async trusted(): Promise<readonly TrustedHost[]> {
    return trustedHostKeys(await this.read());
  }

  /** The Unconfirmed hosts: refused until the user confirms a key's fingerprint, oldest first. */
  async unconfirmed(): Promise<readonly SshHost[]> {
    const trusted = trustedHostNames(await this.read());
    return [...this.unconfirmedHosts]
      .filter(([name]) => !trusted.has(name))
      .map(([, host]) => host);
  }

  /** Lists `host` as an Unconfirmed host, unless it is a Trusted host or GitHub's. */
  async addUnconfirmed(host: string, port: number): Promise<void> {
    if (this.isGitHub(host, port) || (await this.isTrusted(host, port))) return;
    this.unconfirmedHosts.set(knownHostName(host, port), { host, port });
  }

  /** Trusts GitHub's published keys, read from GitHub the first time only. */
  async trustGitHub(): Promise<void> {
    if (await this.isTrusted(this.gitHubHost, SSH_PORT)) return;
    const keys = await this.gitHubKeys();
    await this.add(this.gitHubHost, SSH_PORT, keys);
  }

  /** The keys the host presents now, for the user to compare their fingerprints with the host's. */
  scan(host: string, port: number): Promise<readonly HostKey[]> {
    return this.scanner.scan(host, port);
  }

  /**
   * Trusts the host's key with the fingerprint the user confirmed, read again from the host so
   * that only the key the user saw is kept; refused when the host no longer shows it.
   */
  async confirm(host: string, port: number, fingerprint: string): Promise<void> {
    const confirmed = (await this.scanner.scan(host, port)).filter(
      (key) => key.fingerprint === fingerprint,
    );
    if (confirmed.length === 0) throw new HostKeyRefused(knownHostName(host, port), fingerprint);
    await this.add(host, port, confirmed);
    this.unconfirmedHosts.delete(knownHostName(host, port));
  }

  private async gitHubKeys(): Promise<HostKey[]> {
    const failed = (reason: string): Error =>
      new Error(`GitHub's ssh host keys could not be read from ${this.gitHubMetaUrl}: ${reason}.`);
    let response: Response;
    let body: unknown;
    try {
      ({ response, body } = await this.externalCalls.run(
        { service: "GitHub", operation: "read host keys" },
        async (sayOutcome) => {
          const answer = await fetch(this.gitHubMetaUrl, {
            headers: { accept: "application/vnd.github+json" },
            signal: AbortSignal.timeout(META_TIMEOUT_MS),
          });
          const read: unknown = answer.ok ? await answer.json() : undefined;
          sayOutcome(outcomeOfHttp(answer));
          return { response: answer, body: read };
        },
      ));
    } catch (error) {
      throw failed(fetchFailure(error, META_TIMEOUT_MS));
    }
    if (!response.ok) throw failed(`it answered ${response.status}`);
    const meta = metaSchema.safeParse(body);
    const keys = meta.success ? meta.data.ssh_keys.map(hostKeyOf) : [];
    if (keys.length === 0 || keys.some((key) => key === undefined)) {
      throw failed("its answer holds no list of ssh keys");
    }
    return keys.filter((key): key is HostKey => key !== undefined);
  }

  private add(host: string, port: number, keys: readonly HostKey[]): Promise<void> {
    return this.writes.run(this.path, async () => {
      await this.folder.prepare();
      const name = knownHostName(host, port);
      const current = await this.read();
      const lines = keys.map((key) => knownHostsLine(name, key));
      const kept = current.split(/\r?\n/).filter((line) => line.trim() !== "");
      const added = lines.filter((line) => !kept.includes(line));
      if (added.length === 0) return;
      // Written beside it and renamed over it, so ssh never reads half a file.
      const written = `${this.path}.${randomUUID()}`;
      await writeFile(written, [...kept, ...added, ""].join("\n"), { mode: 0o600 });
      await rename(written, this.path);
    });
  }

  private async read(): Promise<string> {
    try {
      return await readFile(this.path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    }
  }
}
