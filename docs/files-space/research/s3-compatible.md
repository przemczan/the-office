# S3-compatible storage from Node: AWS S3, Cloudflare R2, MinIO

Question: what do AWS S3, Cloudflare R2 and MinIO give a Node service on Linux that reads and writes files through the AWS SDK for JavaScript v3, and where do they differ?

Facts only, checked 2026-12-09: `@aws-sdk/client-s3`, `@aws-sdk/lib-storage` and `@aws-sdk/s3-request-presigner` 3.1187.0 (published 2026-12-08), the R2 S3 API compatibility page as modified 2026-11-10, the R2 limits page as modified 2026-12-08, and the `minio/minio` repository at its last commit (2026-04-24). "AWS" means S3 general purpose buckets unless it says otherwise.

## Client setup

- The current SDK is v3; `@aws-sdk/client-s3`, `@aws-sdk/lib-storage` and `@aws-sdk/s3-request-presigner` are all at 3.1187.0 and need Node 20 or later. ([source](https://registry.npmjs.org/@aws-sdk/client-s3/latest), [lib-storage](https://registry.npmjs.org/@aws-sdk/lib-storage/latest))
- `S3Client` takes `endpoint`, `region` and `forcePathStyle`; `forcePathStyle` defaults to `false`. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/clients/client-s3/src/endpoint/EndpointParameters.ts))
- R2's endpoint is `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, with `region: "auto"`. ([source](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/))
- R2 treats an empty region and `us-east-1` as aliases of `auto`. ([source](https://developers.cloudflare.com/r2/api/s3/api/#bucket-region))
- AWS supports virtual-hosted-style and path-style URLs in all Regions, and says path-style "will be discontinued in the future", with no date. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/VirtualHosting.html))
- AWS's 2019 plan to end path-style for new buckets after 2020-09-30 was postponed, with a promise of at least a year's notice. ([plan](https://aws.amazon.com/blogs/aws/amazon-s3-path-deprecation-plan-the-rest-of-the-story/), [update](https://aws.amazon.com/blogs/storage/update-to-amazon-s3-path-deprecation-plan/))
- Virtual-hosted requests over HTTPS fail the wildcard certificate for bucket names with dots. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/VirtualHosting.html))
- R2 accepts both forms: `my-bucket.<ACCOUNT_ID>.r2.cloudflarestorage.com/key` and `<ACCOUNT_ID>.r2.cloudflarestorage.com/my-bucket/key`. ([source](https://developers.cloudflare.com/r2/api/s3/presigned-urls/))
- MinIO serves path-style by default; virtual-host-style needs the `MINIO_DOMAIN` setting. ([source](https://github.com/minio/minio/blob/master/docs/config/README.md))

## Checksums (the January 2025 default change)

- SDK v3.729.0 (2025-01-15) made the S3 client calculate a CRC32 checksum on uploads and validate checksums on downloads by default. ([release](https://github.com/aws/aws-sdk-js-v3/releases/tag/v3.729.0), [announcement](https://github.com/aws/aws-sdk-js-v3/issues/6810))
- The client options `requestChecksumCalculation` and `responseChecksumValidation` take `WHEN_SUPPORTED` (default) or `WHEN_REQUIRED`; the env vars are `AWS_REQUEST_CHECKSUM_CALCULATION` and `AWS_RESPONSE_CHECKSUM_VALIDATION`. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/supplemental-docs/CLIENTS.md), [AWS](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html))
- AWS states the SDKs may enable new defaults before third-party S3-compatible services support them. ([source](https://github.com/aws/aws-sdk-js-v3/issues/6810))
- The SDK team names `DeleteObjects` as the only operation they know to be affected, because it used to send `Content-MD5`; they document an MD5 fallback middleware. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/supplemental-docs/MD5_FALLBACK.md))
- R2 supports CRC64NVME as a full-object checksum and CRC32, CRC32C, SHA-1, SHA-256 as composite checksums only. ([source](https://developers.cloudflare.com/r2/api/s3/api/#checksum-types))
- MinIO added full-object checksums and CRC64NVME on 2025-01-20; it handles CRC32, CRC32C, SHA-1, SHA-256 and CRC64NVME. ([commit](https://github.com/minio/minio/pull/20855), [source](https://github.com/minio/minio/blob/master/internal/hash/checksum.go))

## List

- `ListObjectsV2` returns up to 1,000 keys per call; `MaxKeys` can lower it, never raise it. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html))
- A truncated page returns `NextContinuationToken`, sent back as `ContinuationToken`; `StartAfter` starts after a given key. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html))
- With `Prefix` and `Delimiter: "/"`, keys below the next `/` are rolled up into `CommonPrefixes` (the "folders"); each common prefix counts as one key toward the 1,000. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html))
- AWS general purpose buckets list in lexicographic key order; directory buckets don't. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html))
- The SDK ships `paginateListObjectsV2`, an async iterator over pages. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/clients/client-s3/src/pagination/ListObjectsV2Paginator.ts))
- AWS bills LIST at the rate of S3 Standard PUT, COPY and POST requests. ([source](https://aws.amazon.com/s3/pricing/))
- R2 counts `ListObjects` as a Class A operation ($4.50 per million, Standard storage; 1 million free per month). ([source](https://developers.cloudflare.com/r2/pricing/))
- R2 implements `ListObjectsV2` with `continuation-token`, `delimiter`, `max-keys`, `prefix` and `start-after`. ([source](https://developers.cloudflare.com/r2/api/s3/api/))
- MinIO returns at most 1,000 objects per list call. ([source](https://github.com/minio/minio/blob/master/docs/minio-limits.md))

## Stat

- `HeadObject` returns the object's headers with no body: `ContentLength`, `LastModified`, `ETag`, `ContentType`, user `Metadata`. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html))
- A missing key gives `404 Not Found` with `s3:ListBucket` permission and `403 Forbidden` without it; the HEAD error has no body, so only a generic code. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html))
- A "folder" has no object to stat unless a marker object exists (see Folders). ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-folders.html))
- R2 counts `HeadObject` and `GetObject` as Class B operations ($0.36 per million, Standard storage). ([source](https://developers.cloudflare.com/r2/pricing/))

## Stream and read

- In Node, `GetObject`'s `Body` is an `SdkStream<IncomingMessage | Readable>`: a Node `Readable` with `transformToByteArray`, `transformToString` and `transformToWebStream` mixed in. ([source](https://github.com/smithy-lang/smithy-typescript/blob/main/packages/types/src/streaming-payload/streaming-blob-payload-output-types.ts), [mixin](https://github.com/smithy-lang/smithy-typescript/blob/main/packages/types/src/serde.ts))
- Each stream can be transformed only once. ([source](https://github.com/smithy-lang/smithy-typescript/blob/main/packages/types/src/streaming-payload/streaming-blob-payload-output-types.ts))
- A body not read to the end or destroyed keeps its socket in use, which leads to socket exhaustion in Node. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/supplemental-docs/EFFECTIVE_PRACTICES.md#3-always-read-streaming-responses-to-completion-or-discard-them))
- `GetObject` takes one HTTP `Range`; AWS doesn't support several ranges per request. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html))
- R2 and its `GetObject` support `Range`, `PartNumber` and the four conditional headers. ([source](https://developers.cloudflare.com/r2/api/s3/api/))

## Write

- One `PutObject` uploads up to 5 GB on AWS. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html))
- Multipart is `CreateMultipartUpload`, `UploadPart`, `CompleteMultipartUpload`, `AbortMultipartUpload`. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html))
- AWS multipart limits: parts 5 MiB to 5 GiB, last part with no minimum, part numbers 1 to 10,000. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html))
- AWS raised the maximum object size from 5 TB to 50 TB on 2025-12-02, in all Regions except GovCloud (US). ([source](https://aws.amazon.com/about-aws/whats-new/2025/12/amazon-s3-maximum-object-size-50-tb))
- The multipart limits page gives the maximum as 48.8 TiB (10,000 × 5 GiB). ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html))
- Unfinished multipart uploads keep their parts (and costs) until aborted; the lifecycle action `AbortIncompleteMultipartUpload` removes them after N days. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html))
- `@aws-sdk/lib-storage`'s `Upload` takes buffers, blobs or streams, including streams of unknown size, and uploads them with multipart. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/lib/lib-storage/README.md))
- `Upload` defaults: `queueSize` 4 parts in parallel, `partSize` 5 MiB (or size/10,000 when the size is known), and an error past 10,000 parts. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/lib/lib-storage/src/Upload.ts))
- So a stream of unknown size with the default 5 MiB parts can't exceed about 48.8 GiB. ([source](https://github.com/aws/aws-sdk-js-v3/blob/main/lib/lib-storage/src/Upload.ts))
- R2: single upload up to 4.995 GiB; object up to 4.995 TiB; up to 10,000 parts. ([source](https://developers.cloudflare.com/r2/platform/limits/))
- R2 parts: 5 MiB to 5 GiB, last part smaller, and all parts except the last must be the same size. ([source](https://developers.cloudflare.com/r2/objects/upload-objects/#multipart-upload-details))
- R2 aborts incomplete multipart uploads after 7 days by default; a lifecycle rule changes that. ([source](https://developers.cloudflare.com/r2/objects/upload-objects/#incomplete-upload-lifecycles))
- R2 allows one concurrent write per second to the same key; faster writes get 429. ([source](https://developers.cloudflare.com/r2/platform/limits/))
- MinIO (repository docs): object up to 50 TiB, one PUT up to 5 TiB, 10,000 parts, parts 5 MiB to 5 TiB. ([source](https://github.com/minio/minio/blob/master/docs/minio-limits.md))
- MinIO's separate docs repository gives the part range as 5 MiB to 5 GiB instead. ([source](https://github.com/minio/docs/blob/main/source/operations/concepts/thresholds.rst))
- MinIO rejects a key that conflicts with an existing parent: `a/b` and `a/b/1.txt` can't both exist. ([source](https://github.com/minio/minio/blob/master/docs/minio-limits.md))

## Move and rename

- S3 has no rename or move operation; the console says folders "can't be renamed". ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-folders.html))
- `CopyObject` copies up to 5 GB in one atomic action; bigger objects need multipart `UploadPartCopy`. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_CopyObject.html))
- A move is a copy then a `DeleteObject`, two requests with no transaction around them. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_CopyObject.html), [delete](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObject.html))
- A folder rename is a copy and delete of every key under the prefix. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-folders.html))
- R2 implements `CopyObject` (with `x-amz-copy-source-if-*`) and `UploadPartCopy` (without them). ([source](https://developers.cloudflare.com/r2/api/s3/api/))
- R2 counts `CopyObject` and `UploadPartCopy` as Class A. ([source](https://developers.cloudflare.com/r2/pricing/))
- MinIO routes `UploadPartCopy` (`CopyObjectPartHandler`). ([source](https://github.com/minio/minio/blob/master/cmd/api-router.go))

## Delete

- `DeleteObject` answers `204` whether or not the key existed. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObject.html))
- `DeleteObjects` takes up to 1,000 keys and reports each key's result (verbose) or only the failures (quiet). ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObjects.html))
- AWS supports conditional deletes (`If-Match` with an ETag) on `DeleteObject` and `DeleteObjects`. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-deletes.html))
- AWS doesn't charge for DELETE requests. ([source](https://aws.amazon.com/s3/pricing/))
- R2 implements `DeleteObject` and `DeleteObjects`; `DeleteObject` is a free operation. ([source](https://developers.cloudflare.com/r2/api/s3/api/), [pricing](https://developers.cloudflare.com/r2/pricing/))
- MinIO rejects a `DeleteObjects` call with more than 1,000 keys. ([source](https://github.com/minio/minio/blob/master/cmd/api-response.go))

## Folders

- Buckets are flat; the console shows prefixes as folders. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-folders.html))
- A folder made in the console is a 0-byte object whose key ends in `/`. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-folders.html))
- Any object whose key ends in `/` shows as a folder in the console. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-folders.html))
- Without a marker object, a folder exists only while some key has its prefix, so it vanishes with its last object. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-folders.html))

## Presigned URLs

- `getSignedUrl` from `@aws-sdk/s3-request-presigner` signs a command (such as `GetObjectCommand`, `PutObjectCommand`) with `expiresIn` in seconds. ([source](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [package](https://github.com/aws/aws-sdk-js-v3/tree/main/packages/s3-request-presigner))
- With SigV4 and IAM user credentials a URL lasts up to 7 days; temporary credentials end it sooner. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html))
- AWS supports browser POST uploads with a signed POST policy. ([source](https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-HTTPPOSTForms.html))
- R2: expiry 1 second to 7 days; URLs work only on the S3 API domain, not on custom domains. ([source](https://developers.cloudflare.com/r2/api/s3/presigned-urls/))
- R2 doesn't support POST (HTML form) uploads. ([source](https://developers.cloudflare.com/r2/api/s3/presigned-urls/))
- MinIO refuses a presigned SigV4 expiry over 604,800 s (7 days) and serves POST policy uploads. ([source](https://github.com/minio/minio/blob/master/cmd/signature-v4-parser.go), [router](https://github.com/minio/minio/blob/master/cmd/api-router.go))

## Conditional writes and reads

- AWS: `If-None-Match: *` on `PutObject` and `CompleteMultipartUpload` since 2024-08-20. ([source](https://aws.amazon.com/about-aws/whats-new/2024/08/amazon-s3-conditional-writes))
- AWS: `If-Match` (ETag) on writes since 2024-11-25, with bucket policies able to require both headers. ([source](https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-s3-functionality-conditional-writes), [enforcement](https://aws.amazon.com/about-aws/whats-new/2024/11/amazon-s3-enforcement-conditional-write-operations-general-purpose-buckets))
- AWS: conditional writes on `CopyObject` since October 2025. ([source](https://aws.amazon.com/about-aws/whats-new/2025/10/amazon-s3-conditional-write-functionality-copy-operations))
- When conditional writes race, the first to finish wins and the others get `412 Precondition Failed`. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html))
- AWS conditional reads: `If-Match`, `If-None-Match`, `If-Modified-Since`, `If-Unmodified-Since` on GET, HEAD and COPY. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-requests.html))
- R2: `If-Match`, `If-None-Match`, `If-Modified-Since`, `If-Unmodified-Since` on `PutObject` and `CompleteMultipartUpload`, evaluated atomically against the committed state. ([source](https://developers.cloudflare.com/r2/reference/consistency/#conditional-writes))
- R2: headers on `CreateMultipartUpload` are not re-checked at completion; a failed condition on completion aborts the upload. ([source](https://developers.cloudflare.com/r2/reference/consistency/#conditional-writes))
- MinIO evaluates `If-Match` and `If-None-Match` (`*` matches any ETag) on `PutObject`, `CreateMultipartUpload` and `CompleteMultipartUpload`. ([source](https://github.com/minio/minio/blob/master/cmd/object-handlers.go), [multipart](https://github.com/minio/minio/blob/master/cmd/object-multipart-handlers.go), [ETag match](https://github.com/minio/minio/blob/master/cmd/object-handlers-common.go))

## Locks

- S3 has no file locks or leases; conditional writes are the only compare-and-set. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-requests.html))
- S3 Object Lock is WORM retention and legal hold on object versions, needs versioning, and is not a lock between writers. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html))
- R2 doesn't implement the S3 Object Lock API; it has bucket lock rules (prefix plus retention period) set through the dashboard, CLI or Cloudflare API. ([source](https://developers.cloudflare.com/r2/api/s3/api/), [bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/))
- MinIO implements Object Lock (governance and compliance modes) through the S3 API. ([source](https://github.com/minio/minio/blob/master/docs/bucket/retention/README.md))

## Versioning

- AWS supports bucket versioning. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html))
- R2 lists `GetBucketVersioning` and `PutBucketVersioning` as not implemented. ([source](https://developers.cloudflare.com/r2/api/s3/api/))
- MinIO supports versioning, up to 10,000 versions per object by default. ([source](https://github.com/minio/minio/blob/master/docs/bucket/versioning/README.md), [limits](https://github.com/minio/minio/blob/master/docs/minio-limits.md))

## Consistency

- AWS has strong read-after-write consistency for PUT, DELETE and LIST in all Regions, since December 2020. ([source](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#ConsistencyModel), [announcement](https://aws.amazon.com/blogs/aws/amazon-s3-update-strong-read-after-write-consistency/))
- R2 is strongly consistent for read-after-write, metadata, delete and list; the last writer to the same key wins. ([source](https://developers.cloudflare.com/r2/reference/consistency/))
- R2 through a cached custom domain is not strongly consistent; the S3 API is not cached. ([source](https://developers.cloudflare.com/r2/reference/consistency/#caching))
- MinIO claims strict consistency in a blog post; its docs repository has no consistency page. ([source](https://blog.min.io/strict-consistency-hard-requirement-for-primary-storage/))

## MinIO's status

- RELEASE.2025-05-24T17-08-30Z removed the admin console from the community server (only the object browser left) and LDAP/OIDC logins. ([source](https://github.com/minio/minio/releases/tag/RELEASE.2025-05-24T17-08-30Z))
- On 2025-10-15 the community edition became source-only: no more binaries or images from MinIO. ([commit](https://github.com/minio/minio/commit/9e49d5e7a6), [README](https://github.com/minio/minio/blob/master/README.md))
- The last community release is RELEASE.2025-10-15T17-29-55Z. ([source](https://github.com/minio/minio/releases))
- On 2025-12-03 the README said the project is in maintenance mode; on 2026-02-12 it said "THIS REPOSITORY IS NO LONGER MAINTAINED", pointing to AIStor Free and AIStor Enterprise. ([commit](https://github.com/minio/minio/commit/27742d4694), [commit](https://github.com/minio/minio/commit/7aac2a2c5b))
- As of 2026-12-09 the repository is archived (read-only); the last push was 2026-04-24. ([source](https://github.com/minio/minio))
- The community docs URLs now redirect to the AIStor docs. ([source](https://docs.min.io/community/minio-object-store/operations/concepts.html))

## Comparison

| Feature | AWS S3 | Cloudflare R2 | MinIO (community, archived) |
| --- | --- | --- | --- |
| ListObjectsV2, 1,000 per page | Yes [1] | Yes [2] | Yes [3] |
| Delimiter, CommonPrefixes | Yes [1] | Yes [2] | Yes [3] |
| HeadObject | Yes [4] | Yes [2] | Yes [3] |
| Range GET | One range [5] | Yes [2] | Yes [3] |
| Single PUT max | 5 GB [6] | 4.995 GiB [7] | 5 TiB [3] |
| Part size | 5 MiB–5 GiB [8] | 5 MiB–5 GiB, equal sizes [9] | 5 MiB–5 TiB or 5 GiB, docs differ [3] |
| Parts / max object | 10,000 / 50 TB (48.8 TiB) [8] | 10,000 / 4.995 TiB [7] | 10,000 / 50 TiB [3] |
| CopyObject / UploadPartCopy | 5 GB / yes [10] | Yes / yes [2] | Yes / yes [3] |
| DeleteObjects | 1,000 keys [11] | Yes, max not stated [2] | 1,000 keys [12] |
| Presigned URLs | 7 days, POST policy [13] | 7 days, S3 domain only, no POST [14] | 7 days, POST policy [15] |
| If-None-Match: * on write | Put, Complete, Copy [16] | Put, Complete [17] | Put, Create, Complete [18] |
| If-Match on write | Yes [16] | Yes [17] | Yes [18] |
| Object Lock | Yes [19] | No; bucket lock rules [20] | Yes [21] |
| Versioning | Yes [22] | No [2] | Yes [22] |
| Path-style | Yes, "discontinued in the future" [23] | Yes [14] | Default [24] |
| Checksums (SDK default since 2025-01) | Yes [26] | CRC64NVME full-object; CRC32, CRC32C, SHA-1, SHA-256 composite only [2] | All five, full-object since 2025-01 [25] |

[1] [ListObjectsV2](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html) [2] [R2 S3 API](https://developers.cloudflare.com/r2/api/s3/api/) [3] [MinIO limits](https://github.com/minio/minio/blob/master/docs/minio-limits.md), [MinIO docs thresholds](https://github.com/minio/docs/blob/main/source/operations/concepts/thresholds.rst) [4] [HeadObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html) [5] [GetObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html) [6] [Uploading](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html) [7] [R2 limits](https://developers.cloudflare.com/r2/platform/limits/) [8] [Multipart limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html) [9] [R2 multipart](https://developers.cloudflare.com/r2/objects/upload-objects/#multipart-upload-details) [10] [CopyObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_CopyObject.html) [11] [DeleteObjects](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObjects.html) [12] [api-response.go](https://github.com/minio/minio/blob/master/cmd/api-response.go) [13] [Presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) [14] [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) [15] [signature-v4-parser.go](https://github.com/minio/minio/blob/master/cmd/signature-v4-parser.go) [16] [Conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html) [17] [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/#conditional-writes) [18] [object-handlers.go](https://github.com/minio/minio/blob/master/cmd/object-handlers.go) [19] [Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html) [20] [R2 bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) [21] [MinIO retention](https://github.com/minio/minio/blob/master/docs/bucket/retention/README.md) [22] [AWS versioning](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html), [MinIO versioning](https://github.com/minio/minio/blob/master/docs/bucket/versioning/README.md) [23] [Virtual hosting](https://docs.aws.amazon.com/AmazonS3/latest/userguide/VirtualHosting.html) [24] [MinIO config](https://github.com/minio/minio/blob/master/docs/config/README.md) [25] [MinIO #20855](https://github.com/minio/minio/pull/20855) [26] [Data integrity](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html)

## Open facts

These need a test against the real provider:

- Whether R2 and MinIO list keys in lexicographic (UTF-8 binary) order, as AWS documents.
- R2's maximum number of keys per `DeleteObjects` call, and its maximum `CopyObject` source size.
- Whether SDK 3.1187.0's default checksums work against R2 and MinIO for every call used, `DeleteObjects` included, without `WHEN_REQUIRED`.
- Whether `lib-storage`'s `Upload` meets R2's equal-part-size rule when the stream's chunks vary.
- How R2's one-write-per-second-per-key limit shows up through the SDK (429 and its retries).
- MinIO's real part-size maximum (5 GiB or 5 TiB) and its consistency under concurrent writes and listing.
- Whether R2 accepts `If-Match` on `CopyObject`'s destination, and whether AWS evaluates `If-Match` on `CompleteMultipartUpload`.
- The `HeadObject` error the SDK raises for a missing key on R2 and MinIO (`NotFound` name, `$metadata.httpStatusCode`).
