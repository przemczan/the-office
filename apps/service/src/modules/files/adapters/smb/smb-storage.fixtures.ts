import { randomUUID } from "node:crypto";
import { Client, type ClientOptions } from "@clinth/smb3-client";
import { externalCallsForTests } from "../../../../platform/external-calls/external-calls.fixtures.js";
import type {
  StorageTestOptions,
  StorageUnderTest,
} from "../../ports/files-space-storage.contract.js";
import { hostAndPort } from "./smb-session.js";
import { SmbStorage, type SmbStorageOptions } from "./smb-storage.js";

/** How the tests reach the test server: its address, its user and its two shares. */
export interface SmbConnection {
  readonly server: string;
  readonly userName: string;
  readonly password: string;
  /** A share on a server that requires signing. */
  readonly signedShare: string;
  /** A share that requires encryption. */
  readonly encryptedShare: string;
}

const VARIABLES = [
  "OFFICE_TEST_SMB_SERVER",
  "OFFICE_TEST_SMB_USER_NAME",
  "OFFICE_TEST_SMB_PASSWORD",
  "OFFICE_TEST_SMB_SIGNED_SHARE",
  "OFFICE_TEST_SMB_ENCRYPTED_SHARE",
] as const;

/** Why the tests against a server don't run, as their skipped test's name says. */
export const SMB_TESTS_SKIPPED = `skipped: ${VARIABLES.join(", ")} aren't set; the run environment's smb service sets them (apps/service/docs/testing.md)`;

/**
 * The test server, from `OFFICE_TEST_SMB_*` (the run environment's `smb` service); undefined when
 * any is unset, so the tests skip. Set, a server that can't be reached fails them.
 */
export function testSmbConnection(): SmbConnection | undefined {
  const [server, userName, password, signedShare, encryptedShare] = VARIABLES.map(
    (name) => process.env[name] ?? "",
  );
  if (!server || !userName || !password || !signedShare || !encryptedShare) return undefined;
  return { server, userName, password, signedShare, encryptedShare };
}

/** The test server, for tests that skip without it (`describe.skipIf`). */
export function requiredSmbConnection(): SmbConnection {
  const connection = testSmbConnection();
  if (connection === undefined) throw new Error(SMB_TESTS_SKIPPED);
  return connection;
}

/**
 * One share of the test server for one test file: each storage opened on a fresh `test-<id>`
 * folder of it, so tests running at once never meet, each folder removed after its test.
 */
export class TestShare {
  private readonly opened: SmbStorage[] = [];
  private readonly roots: string[] = [];

  constructor(
    readonly connection: SmbConnection,
    readonly share: string,
  ) {}

  /** The storage's settings on a fresh root folder, made by the test as another program would. */
  async options(overrides: Partial<SmbStorageOptions> = {}): Promise<SmbStorageOptions> {
    const rootPath = `test-${randomUUID()}`;
    await this.withClient((client) => client.mkdir(`${this.share}/${rootPath}`));
    this.roots.push(rootPath);
    return {
      server: this.connection.server,
      domain: "",
      userName: this.connection.userName,
      password: this.connection.password,
      share: this.share,
      rootPath,
      ...overrides,
    };
  }

  /** A storage on a fresh root folder, for the port's contract suite. */
  async storage(options: StorageTestOptions = {}): Promise<StorageUnderTest> {
    const settings = await this.options(
      options.pageSize === undefined ? {} : { pageSize: options.pageSize },
    );
    const storage = new SmbStorage(settings, externalCallsForTests());
    return {
      storage,
      cleanup: async () => {
        storage.destroy();
        this.roots.splice(this.roots.indexOf(settings.rootPath), 1);
        await this.remove(settings.rootPath);
      },
    };
  }

  /** A storage that `cleanUp` closes. */
  open(settings: SmbStorageOptions): SmbStorage {
    const storage = new SmbStorage(settings, externalCallsForTests());
    this.opened.push(storage);
    return storage;
  }

  /** Closes every storage `open` opened and removes every root folder `options` made. */
  async cleanUp(): Promise<void> {
    for (const storage of this.opened.splice(0)) storage.destroy();
    for (const rootPath of this.roots.splice(0)) await this.remove(rootPath);
  }

  /**
   * Runs `work` on a client of its own, signed in as the test user, as another program reaching
   * the share; closed after.
   */
  async withClient<T>(
    work: (client: Client) => Promise<T>,
    options: Partial<ClientOptions> = {},
  ): Promise<T> {
    const client = this.client(options);
    try {
      await client.connect();
      return await work(client);
    } finally {
      client.abort();
    }
  }

  /** A client signed in as the test user, not connected yet. */
  client(options: Partial<ClientOptions> = {}): Client {
    const { host, port } = hostAndPort(this.connection.server);
    return new Client({
      host,
      port,
      username: this.connection.userName,
      password: this.connection.password,
      signing: "if-offered",
      encryption: "if-offered",
      ...options,
    });
  }

  /** A test's root folder, removed whole. */
  private async remove(rootPath: string): Promise<void> {
    await this.withClient(async (client) => {
      const removeTree = async (folder: string): Promise<void> => {
        for (const entry of await client.readdir(folder, { withFileTypes: true })) {
          const child = `${folder}/${entry.name}`;
          if (entry.isDirectory()) await removeTree(child);
          else await client.rm(child);
        }
        await client.rmdir(folder);
      };
      await removeTree(`${this.share}/${rootPath}`);
    });
  }
}
