import { randomBytes, randomUUID } from "node:crypto";
import {
  AbortMultipartUploadCommand,
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectsCommand,
  ListMultipartUploadsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import { externalCallsForTests } from "../../../../platform/external-calls/external-calls.fixtures.js";
import type {
  StorageTestOptions,
  StorageUnderTest,
} from "../../ports/files-space-storage.contract.js";
import { S3Storage, type S3StorageOptions, type S3Transport } from "./s3-storage.js";

/** How the tests reach the test provider, all but the bucket and the prefix. */
export type S3Connection = Omit<S3StorageOptions, "bucket" | "rootPrefix" | "pageSize">;

const VARIABLES = [
  "OFFICE_TEST_S3_ENDPOINT",
  "OFFICE_TEST_S3_REGION",
  "OFFICE_TEST_S3_ACCESS_KEY_ID",
  "OFFICE_TEST_S3_SECRET_ACCESS_KEY",
] as const;

/** Why the tests against a provider don't run, as their skipped test's name says. */
export const S3_TESTS_SKIPPED = `skipped: ${VARIABLES.join(", ")} aren't set; the run environment's s3 service sets them (apps/service/docs/testing.md)`;

/**
 * The test provider, from `OFFICE_TEST_S3_*` (the run environment's `s3` service); undefined
 * when any is unset, so the tests skip. Set, a provider that can't be reached fails them.
 */
export function testS3Connection(): S3Connection | undefined {
  const [endpoint, region, accessKeyId, secretAccessKey] = VARIABLES.map(
    (name) => process.env[name] ?? "",
  );
  if (!endpoint || !region || !accessKeyId || !secretAccessKey) return undefined;
  return {
    endpoint,
    region,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: process.env["OFFICE_TEST_S3_FORCE_PATH_STYLE"] === "true",
  };
}

/** The test provider, for tests that skip without it (`describe.skipIf`). */
export function requiredS3Connection(): S3Connection {
  const connection = testS3Connection();
  if (connection === undefined) throw new Error(S3_TESTS_SKIPPED);
  return connection;
}

/**
 * A bucket of its own on the test provider for one test file, each storage opened on a fresh prefix
 * in it, so tests running at once never meet; removed whole, open uploads included, at the end.
 */
export class TestBucket {
  private constructor(
    readonly connection: S3Connection,
    readonly bucket: string,
    private readonly client: S3Client,
  ) {}

  static async make(connection: S3Connection): Promise<TestBucket> {
    const client = new S3Client({
      endpoint: connection.endpoint,
      region: connection.region,
      forcePathStyle: connection.forcePathStyle,
      credentials: {
        accessKeyId: connection.accessKeyId,
        secretAccessKey: connection.secretAccessKey,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    const bucket = `office-test-${randomBytes(6).toString("hex")}`;
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    return new TestBucket(connection, bucket, client);
  }

  /** The storage's settings on a fresh prefix of the bucket. */
  options(pageSize?: number): S3StorageOptions {
    return {
      ...this.connection,
      bucket: this.bucket,
      rootPrefix: `test-${randomUUID()}`,
      ...(pageSize !== undefined && { pageSize }),
    };
  }

  /** A storage on a fresh prefix, for the port's contract suite. */
  storage(options: StorageTestOptions = {}, transport?: S3Transport): Promise<StorageUnderTest> {
    const storage = new S3Storage(
      this.options(options.pageSize),
      externalCallsForTests(),
      transport,
    );
    return Promise.resolve({ storage, cleanup: () => Promise.resolve(storage.destroy()) });
  }

  /** Writes one key as another program would, with no folder marker made for it. */
  async put(key: string, body: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body }));
  }

  /** Every key and open upload in the bucket, for a test to see what a call left behind. */
  async keys(prefix = ""): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      keys.push(...(page.Contents ?? []).flatMap(({ Key: key }) => (key ? [key] : [])));
      token = page.IsTruncated === true ? page.NextContinuationToken : undefined;
    } while (token !== undefined);
    return keys;
  }

  async openUploads(prefix = ""): Promise<{ key: string; uploadId: string }[]> {
    const page = await this.client.send(
      new ListMultipartUploadsCommand({ Bucket: this.bucket, Prefix: prefix }),
    );
    return (page.Uploads ?? []).flatMap(({ Key: key, UploadId: uploadId }) =>
      key && uploadId ? [{ key, uploadId }] : [],
    );
  }

  async remove(): Promise<void> {
    for (const { key, uploadId } of await this.openUploads()) {
      await this.client.send(
        new AbortMultipartUploadCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId }),
      );
    }
    const keys = await this.keys();
    for (let start = 0; start < keys.length; start += 1000) {
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: keys.slice(start, start + 1000).map((key) => ({ Key: key })) },
        }),
      );
    }
    await this.client.send(new DeleteBucketCommand({ Bucket: this.bucket }));
    this.client.destroy();
  }
}

/** One request a storage sent, as a test reads it. */
export interface SentRequest {
  readonly method: string;
  readonly path: string;
  readonly query: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;
}

/**
 * Node's HTTP handler, keeping every request it sends, and failing the ones a test picks before
 * they leave, as a connection lost on the way.
 */
export class RecordingHandler extends NodeHttpHandler {
  readonly sent: SentRequest[] = [];
  failWhen: ((request: SentRequest) => boolean) | undefined;

  override handle(
    ...[request, options]: Parameters<NodeHttpHandler["handle"]>
  ): ReturnType<NodeHttpHandler["handle"]> {
    const sent: SentRequest = {
      method: request.method,
      path: request.path,
      query: { ...request.query },
      headers: { ...request.headers },
    };
    this.sent.push(sent);
    if (this.failWhen?.(sent)) {
      const lost = Object.assign(new Error("The test cut the connection."), { code: "ECONNRESET" });
      return Promise.reject(lost);
    }
    return super.handle(request, options);
  }
}
