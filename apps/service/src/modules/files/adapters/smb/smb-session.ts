import { Client } from "@clinth/smb3-client";
import type { ExternalOperation } from "../../../../platform/external-calls/external-call-names.js";
import { ExternalCalls } from "../../../../platform/external-calls/external-calls.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { outcomeOfSmbError, storageFailureOf } from "./smb-failures.js";

/** Where an SMB share is and who signs in to it, as plain values. */
export interface SmbAddress {
  /** The server: a host, with `:port` when not 445; an IPv6 address in brackets. */
  readonly server: string;
  readonly domain: string;
  readonly userName: string;
  readonly password: string;
}

const SMB_PORT = 445;
const CONNECT_TIMEOUT_MS = 10_000;
/** How long a call waits with nothing received from the server before its connection is dropped. */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * One signed-in SMB session, opened at the first call and kept open (spec §2.17, "SMB"). It
 * negotiates SMB 2.1 to 3.1.1 and signs or encrypts as the server and share require. The library
 * keeps no lease or durable handle, so a dropped connection fails the call under way as
 * unreachable; its client is then dropped, as it can't be connected again, and the next call
 * signs in on a new one.
 */
export class SmbSession {
  private client: Promise<Client> | undefined;
  /** The client `client` resolved to, once it signed in. */
  private opened: Client | undefined;
  /** How many times `close` was called, so a client signed in across a close is let go. */
  private closings = 0;
  private readonly host: string;
  private readonly port: number;

  constructor(
    private readonly address: SmbAddress,
    private readonly externalCalls: ExternalCalls,
  ) {
    const { host, port } = hostAndPort(address.server);
    this.host = host;
    this.port = port;
  }

  /**
   * Runs `work` on the session as one call to the server, connecting first where none is open,
   * which is a call of its own; failures as the port's.
   */
  async run<T>(
    operation: ExternalOperation<"Files space storage">,
    work: (client: Client) => Promise<T>,
  ): Promise<T> {
    const client = await this.connected();
    return this.externalCalls.run(
      { service: "Files space storage", operation },
      async (sayOutcome) => {
        try {
          return await work(client);
        } catch (error) {
          sayOutcome(outcomeOfSmbError(error));
          throw this.failed(error, client);
        }
      },
    );
  }

  /**
   * An error of a call made on `client` as the port's failure; the client is dropped when the
   * failure leaves the server unreached, so the next call connects again.
   */
  failed(error: unknown, client: Client): StorageFailure {
    const failure = this.failureOf(error);
    if (failure.kind === "unreachable") this.drop(client);
    return failure;
  }

  /** An error met outside any call to the server as the port's failure; the client is kept. */
  failureOf(error: unknown): StorageFailure {
    return storageFailureOf(error, this.address.password);
  }

  /** Closes the connection; a later call opens a new one. */
  close(): void {
    const opened = this.opened;
    this.closings += 1;
    this.client = undefined;
    this.opened = undefined;
    opened?.abort();
  }

  private connected(): Promise<Client> {
    this.client ??= this.connect();
    return this.client;
  }

  private async connect(): Promise<Client> {
    const closings = this.closings;
    const client = new Client({
      host: this.host,
      port: this.port,
      domain: this.address.domain,
      username: this.address.userName,
      password: this.address.password,
      connectTimeout: CONNECT_TIMEOUT_MS,
      requestTimeout: REQUEST_TIMEOUT_MS,
      // Signed and encrypted when the server or the share requires it (spec §2.17, "SMB").
      signing: "if-offered",
      encryption: "if-offered",
    });
    try {
      await this.externalCalls.run(
        { service: "Files space storage", operation: "connect" },
        async (sayOutcome) => {
          try {
            await client.connect();
          } catch (error) {
            sayOutcome(outcomeOfSmbError(error, true));
            throw error;
          }
        },
      );
      // Closed meanwhile: a client kept now would never be closed.
      if (this.closings !== closings) {
        throw new StorageFailure("unreachable", "The connection was closed as it was made.");
      }
      this.opened = client;
      return client;
    } catch (error) {
      // Another call may have begun connecting again since a close.
      if (this.closings === closings) this.client = undefined;
      client.abort();
      throw storageFailureOf(error, this.address.password, true);
    }
  }

  private drop(client: Client): void {
    // Only the client in use: another call may have connected a new one already.
    if (this.opened === client) {
      this.client = undefined;
      this.opened = undefined;
    }
    client.abort();
  }
}

/** A server's host and port: `host`, `host:port`, `[v6]` or `[v6]:port`. */
export function hostAndPort(server: string): { host: string; port: number } {
  const trimmed = server.trim();
  const match = /^\[(?<v6>[^\]]+)\](?::(?<v6Port>\d+))?$|^(?<host>[^:]+)(?::(?<port>\d+))?$/u.exec(
    trimmed,
  );
  const host = match?.groups?.["v6"] ?? match?.groups?.["host"];
  const port = Number(match?.groups?.["v6Port"] ?? match?.groups?.["port"] ?? SMB_PORT);
  if (host === undefined || host === "" || !Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `"${server}" isn't an SMB server: a host, with ":port" when not ${SMB_PORT}.`,
    );
  }
  return { host, port };
}
