import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  type HeadObjectCommandOutput,
  ListObjectsV2Command,
  ListPartsCommand,
  type Part,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
  type S3ClientResolvedConfig,
  type ServiceInputTypes,
  type ServiceOutputTypes,
  UploadPartCommand,
  UploadPartCopyCommand,
} from "@aws-sdk/client-s3";
import type { Command } from "@smithy/types";
import type { ExternalOperation } from "../../../../platform/external-calls/external-call-names.js";
import { ExternalCalls } from "../../../../platform/external-calls/external-calls.js";
import { OFFICE_FOLDER, OFFICE_UPLOADS_FOLDER } from "../../domain/office-folder.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import {
  FilesSpaceStorage,
  type ByteRange,
  type OnTransferProgress,
  type SpaceLeft,
  type StorageListing,
  type StorageListPage,
  type StorageStat,
  type WriteMode,
  type WriteStart,
  type WriteToken,
} from "../../ports/files-space-storage.js";
import { asBuffer, partBytes } from "../part-bytes.js";
import { S3BackOff, type BackOff } from "./s3-back-off.js";
import { outcomeOfS3Error, storageFailureOf, type S3Bucket } from "./s3-failures.js";
import { S3Keys } from "./s3-keys.js";
import {
  expectedPartBytes,
  isCount,
  partCountOf,
  tokenOf,
  writeOf,
  type S3Write,
} from "./s3-write-token.js";

/** An S3-compatible Files space's storage settings and credentials, as plain values. */
export interface S3StorageOptions {
  /** The provider's endpoint; left out for AWS S3. */
  readonly endpoint?: string;
  readonly region: string;
  readonly bucket: string;
  /** Path-style requests, for MinIO and others that need them. */
  readonly forcePathStyle: boolean;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** The root folder: a key prefix in the bucket, empty for the whole bucket. */
  readonly rootPrefix: string;
  /** The most keys one page of a listing holds; 1,000 by default, S3's most. */
  readonly pageSize?: number;
}

/** How the client reaches the provider: The Office keeps the defaults, tests change them. */
export interface S3Transport {
  readonly requestHandler?: S3ClientConfig["requestHandler"];
  readonly backOff?: BackOff;
}

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;
/** S3's part limits (spec §2.17, "S3-compatible providers"), the last part having no minimum. */
const SMALLEST_PART_BYTES = 5 * MIB;
const LARGEST_PART_BYTES = 5 * GIB;
const MOST_PARTS = 10_000;
/** The largest object one `CopyObject` copies; a larger one is copied in parts. */
const LARGEST_COPY_OBJECT_BYTES = 5 * GIB;
/** The size of each `UploadPartCopy` part, equal but the last, as R2 requires. */
const COPY_PART_BYTES = 512 * MIB;
const MOST_KEYS = 1000;
const CONNECTION_TIMEOUT_MS = 10_000;

const FOLDER: StorageStat = { kind: "folder", size: 0, modifiedAt: null, changeTag: null };

/** One key below a folder, as a whole-prefix listing finds it. */
interface KeyBelow {
  readonly key: string;
  readonly size: number;
}

/**
 * An S3-compatible Files space's storage (spec §2.17, "S3-compatible providers"), on the AWS SDK
 * for JavaScript v3, opened on a key prefix of one bucket.
 *
 * - **Keys** are the root prefix plus the path (`S3Keys`); a path that could reach outside it is
 *   refused by the storage.
 * - **Folders** are 0-byte marker objects whose key ends in `/`, made for every folder The Office
 *   makes; a folder written outside The Office with no marker still shows from its keys.
 * - **List** is one `ListObjectsV2` page with the delimiter `/`; the cursor is its continuation
 *   token. The folder's own marker, and `.office` at the root, are left out.
 * - **Writes in parts:** a write of one part sends it to a staging object in `.office/uploads/`,
 *   which completing reads back and sends with one `PutObject`. More parts make a multipart upload,
 *   each part one `UploadPart` of exactly its size, every part but the last of the same size, which
 *   R2 requires. The upload is made at the write's own key when that is free as the write begins,
 *   so completing is one `CompleteMultipartUpload`; else at a staging key, completed there, then
 *   copied into place in parts, since the key a write completes at may change only then (an
 *   upload's Keep both). An if-free write sends `If-None-Match: *` on the `PutObject` or
 *   `CompleteMultipartUpload` that puts it in place, so a writer losing a race fails as already
 *   there rather than replacing the winner's file.
 * - **Move and copy** go key by key: `CopyObject` (`UploadPartCopy` above 5 GiB), a check of a
 *   file's size, then a move's delete of the source. A folder that fails halfway deletes the keys
 *   it copied.
 * - **Checksums** are sent and checked only where an operation requires them, as providers other
 *   than AWS may lack the SDK's newer defaults; a 429 is sent again with a back-off (`S3BackOff`).
 */
export class S3Storage extends FilesSpaceStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly keys: S3Keys;
  private readonly secretAccessKey: string;
  private readonly where: S3Bucket;
  private readonly pageSize: number;

  constructor(
    options: S3StorageOptions,
    private readonly externalCalls: ExternalCalls,
    transport: S3Transport = {},
  ) {
    super();
    this.bucket = options.bucket;
    this.keys = new S3Keys(options.rootPrefix);
    this.secretAccessKey = options.secretAccessKey;
    this.where = {
      bucket: options.bucket,
      ...(options.endpoint !== undefined && { endpoint: options.endpoint }),
      region: options.region,
    };
    this.pageSize = Math.min(options.pageSize ?? MOST_KEYS, MOST_KEYS);
    this.client = new S3Client({
      ...(options.endpoint !== undefined && { endpoint: options.endpoint }),
      region: options.region,
      forcePathStyle: options.forcePathStyle,
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      retryStrategy: new S3BackOff(transport.backOff),
      requestHandler: transport.requestHandler ?? { connectionTimeout: CONNECTION_TIMEOUT_MS },
    });
  }

  /** Closes the client's connections; the storage isn't used after. */
  destroy(): void {
    this.client.destroy();
  }

  async list(path: string, cursor?: string): Promise<StorageListPage> {
    return this.failing(async () => {
      const prefix = this.keys.folderPrefixOf(path);
      const page = await this.send(
        "list folder",
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          Delimiter: "/",
          MaxKeys: this.pageSize,
          ContinuationToken: cursor,
        }),
      );
      const entries: StorageListing[] = [];
      for (const { Prefix: folderPrefix } of page.CommonPrefixes ?? []) {
        if (folderPrefix === undefined) continue;
        const name = folderPrefix.slice(prefix.length, -1);
        if (path === "" && name === OFFICE_FOLDER) continue;
        entries.push({ name, kind: "folder", size: 0, modifiedAt: null, notUtf8: false });
      }
      let ownMarker = false;
      for (const { Key: key, Size: size, LastModified: modifiedAt } of page.Contents ?? []) {
        if (key === undefined) continue;
        if (key === prefix) {
          ownMarker = true;
          continue;
        }
        entries.push({
          name: key.slice(prefix.length),
          kind: "file",
          size: size ?? 0,
          modifiedAt: modifiedAt ?? null,
          notUtf8: false,
        });
      }
      const next = page.IsTruncated === true ? (page.NextContinuationToken ?? null) : null;
      // A folder is there by its marker or by keys below it; the root always is.
      if (
        path !== "" &&
        cursor === undefined &&
        next === null &&
        !ownMarker &&
        entries.length === 0
      ) {
        throw new StorageFailure("not-found", `There is no folder ${path}.`);
      }
      return { entries, cursor: next };
    });
  }

  async stat(path: string): Promise<StorageStat | undefined> {
    return this.failing(async () => {
      if (path === "") return FOLDER;
      const file = await this.headIfThere(this.keys.keyOf(path));
      if (file !== undefined) {
        return {
          kind: "file",
          size: file.ContentLength ?? 0,
          modifiedAt: file.LastModified ?? null,
          changeTag: file.ETag ?? "",
        };
      }
      return (await this.folderIsThere(path)) ? FOLDER : undefined;
    });
  }

  async read(path: string, range?: ByteRange): Promise<Readable> {
    return this.failing(async () => {
      const answer = await this.send(
        "read file",
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: this.keys.keyOf(path),
          Range: range && `bytes=${range.start}-${range.end}`,
        }),
      );
      return readableBody(answer.Body);
    });
  }

  async beginWrite(path: string, start: WriteStart): Promise<WriteToken> {
    return this.failing(async () => {
      const key = this.keys.keyOf(path);
      checkedStart(start);
      if (path === "") throw new StorageFailure("already-there", "The root folder is there.");
      await this.mustBeAFolder(parentOf(path));
      const write = { path, mode: start.mode, size: start.size, partSize: start.partSize };
      const parts = partCountOf(start.size, start.partSize);
      if (parts === 1) {
        return tokenOf({ ...write, kind: "single", uploadPath: stagingPath(), uploadId: "" });
      }
      checkedMultipart(start, parts);
      const uploadPath = (await this.headIfThere(key)) === undefined ? path : stagingPath();
      const created = await this.send(
        "write file",
        new CreateMultipartUploadCommand({ Bucket: this.bucket, Key: this.keys.keyOf(uploadPath) }),
      );
      if (created.UploadId === undefined) {
        throw new StorageFailure("refused-by-the-storage", "The storage gave no upload id.");
      }
      return tokenOf({ ...write, kind: "multipart", uploadPath, uploadId: created.UploadId });
    });
  }

  async writePart(token: WriteToken, partNumber: number, part: Readable): Promise<WriteToken> {
    return this.failing(async () => {
      const write = writeOf(token);
      const count = partCountOf(write.size, write.partSize);
      if (!Number.isSafeInteger(partNumber) || partNumber < 1 || partNumber > count) {
        part.destroy();
        throw new StorageFailure(
          "refused-by-the-storage",
          `The write has ${count} ${count === 1 ? "part" : "parts"}; there is no part ${partNumber}.`,
        );
      }
      const bytes = await partBytes(part, partNumber, expectedPartBytes(write, partNumber));
      const key = this.keys.keyOf(write.uploadPath);
      if (write.kind === "single") {
        await this.send(
          "write file",
          new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: bytes }),
        );
      } else {
        await this.send(
          "write file",
          new UploadPartCommand({
            Bucket: this.bucket,
            Key: key,
            UploadId: write.uploadId,
            PartNumber: partNumber,
            Body: bytes,
          }),
        );
      }
      return token;
    });
  }

  async completeWrite(token: WriteToken, path?: string): Promise<void> {
    return this.failing(async () => {
      const write = writeOf(token);
      const target = path ?? write.path;
      const targetKey = this.keys.keyOf(target);
      if (write.kind === "single") {
        await this.completeSingle(write, targetKey);
      } else if (write.uploadPath === write.path) {
        await this.completeInPlace(write, target);
      } else {
        await this.completeStaged(write, targetKey);
      }
    });
  }

  async abortWrite(token: WriteToken): Promise<void> {
    return this.failing(async () => {
      const write = writeOf(token);
      const key = this.keys.keyOf(write.uploadPath);
      if (write.kind === "multipart") {
        await this.ignoringNotFound(() =>
          this.send(
            "write file",
            new AbortMultipartUploadCommand({
              Bucket: this.bucket,
              Key: key,
              UploadId: write.uploadId,
            }),
          ),
        );
      }
      // A staged write may have been put together there already; a write in place never has.
      if (write.uploadPath !== write.path) {
        await this.send("delete", new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      }
    });
  }

  async makeFolder(path: string): Promise<void> {
    return this.failing(async () => {
      const prefix = this.keys.folderPrefixOf(path);
      if (path === "" || (await this.stat(path)) !== undefined) {
        throw new StorageFailure("already-there", `${path || "The root folder"} is there already.`);
      }
      await this.mustBeAFolder(parentOf(path));
      await this.send(
        "make folder",
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: prefix,
          Body: new Uint8Array(),
          IfNoneMatch: "*",
        }),
      );
    });
  }

  async move(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return this.failing(() => this.transfer(from, to, onProgress, "move"));
  }

  async copy(from: string, to: string, onProgress?: OnTransferProgress): Promise<void> {
    return this.failing(() => this.transfer(from, to, onProgress, "copy"));
  }

  async delete(path: string): Promise<void> {
    return this.failing(async () => {
      const key = this.keys.keyOf(path);
      if (path === "") {
        throw new StorageFailure("refused-by-the-storage", "The root folder isn't deleted.");
      }
      if ((await this.headIfThere(key)) !== undefined) {
        await this.deleteKeys([key]);
        return;
      }
      const below = await this.keysBelow(this.keys.folderPrefixOf(path));
      if (below.length === 0) throw new StorageFailure("not-found", `There is nothing at ${path}.`);
      await this.deleteKeys(below.map(({ key: keyBelow }) => keyBelow));
    });
  }

  spaceLeft(): Promise<SpaceLeft> {
    return Promise.resolve("not-reported");
  }

  /** Sends the staging object's bytes to their key with one `PutObject`. */
  private async completeSingle(write: S3Write, targetKey: string): Promise<void> {
    const stagingKey = this.keys.keyOf(write.uploadPath);
    // An empty file's part may never have been sent, so its staging object may not be there.
    const bytes = write.size === 0 ? new Uint8Array() : await this.stagedBytes(stagingKey);
    if (bytes.length !== write.size) {
      throw new StorageFailure(
        "refused-by-the-storage",
        `The write holds ${bytes.length} bytes, not its ${write.size}.`,
      );
    }
    await this.send(
      "write file",
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: targetKey,
        Body: bytes,
        IfNoneMatch: ifFree(write.mode),
      }),
    );
    // Deleting a key that isn't there succeeds.
    await this.send("delete", new DeleteObjectCommand({ Bucket: this.bucket, Key: stagingKey }));
  }

  /** Completes a multipart upload made at the write's own key, which is where it lands. */
  private async completeInPlace(write: S3Write, target: string): Promise<void> {
    if (target !== write.path) {
      throw new StorageFailure(
        "already-there",
        `${write.path} was taken while the write was sent, so it can't land at ${target}; send it again.`,
      );
    }
    await this.completeUpload(write, ifFree(write.mode));
  }

  /** Completes a multipart upload made at a staging key, then copies it into place. */
  private async completeStaged(write: S3Write, targetKey: string): Promise<void> {
    const stagingKey = this.keys.keyOf(write.uploadPath);
    // A completion tried before may have put the parts together already.
    const staged = await this.headIfThere(stagingKey);
    if (staged?.ContentLength !== write.size) await this.completeUpload(write, undefined);
    await this.copyInParts(stagingKey, targetKey, write.size, ifFree(write.mode));
    await this.send("delete", new DeleteObjectCommand({ Bucket: this.bucket, Key: stagingKey }));
  }

  /** Puts a multipart upload's parts together, once they make the write's size. */
  private async completeUpload(write: S3Write, ifNoneMatch: string | undefined): Promise<void> {
    const key = this.keys.keyOf(write.uploadPath);
    const parts = await this.partsOf(write);
    checkedParts(write, parts);
    await this.send(
      "write file",
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: write.uploadId,
        MultipartUpload: {
          Parts: parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })),
        },
        IfNoneMatch: ifNoneMatch,
      }),
    );
  }

  /**
   * The parts the storage holds, read from it rather than from the token, as a caller may complete
   * with a token older than the last part's.
   */
  private async partsOf(write: S3Write): Promise<Part[]> {
    const parts: Part[] = [];
    let marker: string | undefined;
    do {
      const page = await this.send(
        "write file",
        new ListPartsCommand({
          Bucket: this.bucket,
          Key: this.keys.keyOf(write.uploadPath),
          UploadId: write.uploadId,
          PartNumberMarker: marker,
        }),
      );
      parts.push(...(page.Parts ?? []));
      marker = page.IsTruncated === true ? page.NextPartNumberMarker : undefined;
    } while (marker !== undefined);
    return parts.toSorted((one, other) => (one.PartNumber ?? 0) - (other.PartNumber ?? 0));
  }

  private async transfer(
    from: string,
    to: string,
    onProgress: OnTransferProgress | undefined,
    kind: "move" | "copy",
  ): Promise<void> {
    const fromKey = this.keys.keyOf(from);
    const toKey = this.keys.keyOf(to);
    if (from === "" || to === "") {
      throw new StorageFailure("refused-by-the-storage", `The root folder can't be ${kind}d.`);
    }
    const source = await this.stat(from);
    if (source === undefined) throw new StorageFailure("not-found", `There is nothing at ${from}.`);
    if ((await this.stat(to)) !== undefined) {
      throw new StorageFailure("already-there", `${to} is there already.`);
    }
    await this.mustBeAFolder(parentOf(to));
    if (source.kind === "file") {
      await this.transferFile(fromKey, toKey, source.size, onProgress, kind);
    } else {
      await this.transferFolder(from, to, onProgress, kind);
    }
  }

  private async transferFile(
    fromKey: string,
    toKey: string,
    size: number,
    onProgress: OnTransferProgress | undefined,
    kind: "move" | "copy",
  ): Promise<void> {
    onProgress?.({ files: { done: 0, total: 1 }, bytes: { done: 0, total: size } });
    await this.copyKey(fromKey, toKey, size);
    const copied = await this.headIfThere(toKey);
    if (copied?.ContentLength !== size) {
      await this.deleteKeys([toKey]);
      throw new StorageFailure(
        "refused-by-the-storage",
        `The copy holds ${copied?.ContentLength ?? 0} bytes, not its ${size}; nothing was ${kind}d.`,
      );
    }
    if (kind === "move") await this.deleteKeys([fromKey]);
    onProgress?.({ files: { done: 1, total: 1 }, bytes: { done: size, total: size } });
  }

  /**
   * Copies a folder key by key, its markers too, reporting each file; one failing halfway deletes
   * the keys it copied. A move deletes the source's keys once all are copied.
   */
  private async transferFolder(
    from: string,
    to: string,
    onProgress: OnTransferProgress | undefined,
    kind: "move" | "copy",
  ): Promise<void> {
    const fromPrefix = this.keys.folderPrefixOf(from);
    const toPrefix = this.keys.folderPrefixOf(to);
    if (toPrefix.startsWith(fromPrefix)) {
      throw new StorageFailure("refused-by-the-storage", `${from} can't be ${kind}d into itself.`);
    }
    const below = await this.keysBelow(fromPrefix);
    const files = below.filter(({ key }) => !key.endsWith("/"));
    const total = {
      files: files.length,
      bytes: files.reduce((sum, { size }) => sum + size, 0),
    };
    const done = { files: 0, bytes: 0 };
    const report = () =>
      onProgress?.({
        files: { done: done.files, total: total.files },
        bytes: { done: done.bytes, total: total.bytes },
      });
    report();
    const copied: string[] = [];
    try {
      for (const { key, size } of below) {
        const target = `${toPrefix}${key.slice(fromPrefix.length)}`;
        await this.copyKey(key, target, size);
        copied.push(target);
        if (key.endsWith("/")) continue;
        done.files += 1;
        done.bytes += size;
        report();
      }
    } catch (error) {
      await this.deleteKeys(copied).catch(() => undefined);
      throw error;
    }
    if (kind === "move") await this.deleteKeys(below.map(({ key }) => key));
  }

  /** Copies one object within the bucket: in one `CopyObject`, or in parts above 5 GiB. */
  private async copyKey(fromKey: string, toKey: string, size: number): Promise<void> {
    if (size > LARGEST_COPY_OBJECT_BYTES) {
      await this.copyInParts(fromKey, toKey, size, undefined);
      return;
    }
    await this.send(
      "copy",
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: toKey,
        CopySource: this.copySourceOf(fromKey),
      }),
    );
  }

  /**
   * Copies one object within the bucket by `UploadPartCopy`, in equal parts but the last, so the
   * `CompleteMultipartUpload` that puts it in place can carry `If-None-Match`.
   */
  private async copyInParts(
    fromKey: string,
    toKey: string,
    size: number,
    ifNoneMatch: string | undefined,
  ): Promise<void> {
    if (size === 0) {
      await this.send(
        "copy",
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: toKey,
          Body: new Uint8Array(),
          IfNoneMatch: ifNoneMatch,
        }),
      );
      return;
    }
    const created = await this.send(
      "copy",
      new CreateMultipartUploadCommand({ Bucket: this.bucket, Key: toKey }),
    );
    const uploadId = created.UploadId;
    try {
      const parts: Part[] = [];
      for (let start = 0, partNumber = 1; start < size; start += COPY_PART_BYTES, partNumber += 1) {
        const end = Math.min(size, start + COPY_PART_BYTES) - 1;
        const answer = await this.send(
          "copy",
          new UploadPartCopyCommand({
            Bucket: this.bucket,
            Key: toKey,
            UploadId: uploadId,
            PartNumber: partNumber,
            CopySource: this.copySourceOf(fromKey),
            CopySourceRange: `bytes=${start}-${end}`,
          }),
        );
        parts.push({ PartNumber: partNumber, ETag: answer.CopyPartResult?.ETag });
      }
      await this.send(
        "copy",
        new CompleteMultipartUploadCommand({
          Bucket: this.bucket,
          Key: toKey,
          UploadId: uploadId,
          MultipartUpload: { Parts: parts },
          IfNoneMatch: ifNoneMatch,
        }),
      );
    } catch (error) {
      await this.send(
        "copy",
        new AbortMultipartUploadCommand({ Bucket: this.bucket, Key: toKey, UploadId: uploadId }),
      ).catch(() => undefined);
      throw error;
    }
  }

  /** Every key below a folder's prefix, its own marker and the markers below it included. */
  private async keysBelow(prefix: string): Promise<KeyBelow[]> {
    const below: KeyBelow[] = [];
    let token: string | undefined;
    do {
      const page = await this.send(
        "list folder",
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          MaxKeys: MOST_KEYS,
          ContinuationToken: token,
        }),
      );
      for (const { Key: key, Size: size } of page.Contents ?? []) {
        if (key !== undefined) below.push({ key, size: size ?? 0 });
      }
      token = page.IsTruncated === true ? page.NextContinuationToken : undefined;
    } while (token !== undefined);
    return below;
  }

  /** Deletes keys with `DeleteObjects`, 1,000 a call, failing on the first key it couldn't. */
  private async deleteKeys(keys: readonly string[]): Promise<void> {
    for (let start = 0; start < keys.length; start += MOST_KEYS) {
      const answer = await this.send(
        "delete",
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: {
            Objects: keys.slice(start, start + MOST_KEYS).map((key) => ({ Key: key })),
            Quiet: true,
          },
        }),
      );
      const [failed] = answer.Errors ?? [];
      if (failed !== undefined) {
        throw Object.assign(new Error(`${failed.Key ?? "A key"}: ${failed.Message ?? ""}`), {
          name: failed.Code ?? "DeleteFailed",
        });
      }
    }
  }

  /** Whether a folder is there: the root, a folder by its marker, or by a key below it. */
  private async folderIsThere(path: string): Promise<boolean> {
    if (path === "") return true;
    const prefix = this.keys.folderPrefixOf(path);
    if ((await this.headIfThere(prefix)) !== undefined) return true;
    const page = await this.send(
      "read details",
      new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, MaxKeys: 1 }),
    );
    return (page.KeyCount ?? page.Contents?.length ?? 0) > 0;
  }

  private async mustBeAFolder(path: string): Promise<void> {
    if (!(await this.folderIsThere(path))) {
      throw new StorageFailure("not-found", `There is no folder ${path}.`);
    }
  }

  private async headIfThere(key: string): Promise<HeadObjectCommandOutput | undefined> {
    return this.ignoringNotFound(() =>
      this.send("read details", new HeadObjectCommand({ Bucket: this.bucket, Key: key })),
    );
  }

  /** A staging object's bytes, read to its end. */
  private async stagedBytes(key: string): Promise<Buffer> {
    const answer = await this.send(
      "read file",
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    const chunks: Buffer[] = [];
    // Leaving the loop by an error destroys the body, so its socket is let go.
    for await (const chunk of readableBody(answer.Body)) chunks.push(asBuffer(chunk));
    return Buffer.concat(chunks);
  }

  private copySourceOf(key: string): string {
    return `${this.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  private async ignoringNotFound<T>(call: () => Promise<T>): Promise<T | undefined> {
    try {
      return await call();
    } catch (error) {
      const failure = storageFailureOf(error, this.secretAccessKey, this.where);
      if (failure.kind === "not-found") return undefined;
      throw failure;
    }
  }

  /** Sends one command, a call of its own; a `GetObject` ends as its body begins to come. */
  private send<Input extends ServiceInputTypes, Output extends ServiceOutputTypes>(
    operation: ExternalOperation<"Files space storage">,
    command: Command<ServiceInputTypes, Input, ServiceOutputTypes, Output, S3ClientResolvedConfig>,
  ): Promise<Output> {
    return this.externalCalls.run(
      { service: "Files space storage", operation },
      async (sayOutcome) => {
        try {
          return await this.client.send(command);
        } catch (error) {
          sayOutcome(outcomeOfS3Error(error));
          throw error;
        }
      },
    );
  }

  private async failing<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw storageFailureOf(error, this.secretAccessKey, this.where);
    }
  }
}

function checkedStart(start: WriteStart): void {
  if (!(["if-free", "replace"] as const).includes(start.mode)) {
    throw new StorageFailure("refused-by-the-storage", `${start.mode} isn't a write mode.`);
  }
  if (!isCount(start.size) || !isCount(start.partSize) || start.partSize === 0) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `A write of ${start.size} bytes in parts of ${start.partSize} can't be written.`,
    );
  }
}

/** S3's multipart limits: every part but the last of 5 MiB to 5 GiB, and 10,000 parts at most. */
function checkedMultipart(start: WriteStart, parts: number): void {
  if (start.partSize < SMALLEST_PART_BYTES || start.partSize > LARGEST_PART_BYTES) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `S3 takes a write in parts of 5 MiB to 5 GiB, not of ${start.partSize} bytes.`,
    );
  }
  if (parts > MOST_PARTS) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `S3 takes a write in at most ${MOST_PARTS} parts, not ${parts}.`,
    );
  }
}

/** Every part there, each holding its size: `partSize`, the last one the rest. */
function checkedParts(write: S3Write, parts: readonly Part[]): void {
  const count = partCountOf(write.size, write.partSize);
  if (parts.length !== count) {
    throw new StorageFailure(
      "refused-by-the-storage",
      `The write has ${parts.length} of its ${count} parts; send the rest first.`,
    );
  }
  parts.forEach(({ PartNumber: partNumber, Size: size }, index) => {
    const expected = expectedPartBytes(write, index + 1);
    if (partNumber !== index + 1 || size !== expected) {
      throw new StorageFailure(
        "refused-by-the-storage",
        `Part ${index + 1} of the write holds ${size ?? 0} bytes, not its ${expected}.`,
      );
    }
  });
}

/** A `GetObject` body, which the SDK gives on Node as a `Readable`. */
function readableBody(body: unknown): Readable {
  if (body instanceof Readable) return body;
  throw new StorageFailure("refused-by-the-storage", "The storage answered with no body.");
}

function ifFree(mode: WriteMode): string | undefined {
  return mode === "if-free" ? "*" : undefined;
}

function parentOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

function stagingPath(): string {
  return `${OFFICE_UPLOADS_FOLDER}/${randomUUID()}`;
}
