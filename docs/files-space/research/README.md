# Files space: research notes

The facts behind the Files space decisions: one note per Research Task, which the decision it serves cites. The decisions themselves go into the [spec](../../spec/2.17-files-space.md); the questions still open are in [open-questions.md](../open-questions.md).

Each note gets one line here: its link, the question it answers, and the Task that wrote it.

## Notes

- [local-disk.md](local-disk.md): how do list, stat, stream, move and rename, delete, large writes, locks and name rules work on the local disk from Node on Linux? From [Research: storage providers from Node on Linux](/tasks/599f82f8-a2c2-4d2a-9100-d62350392945).
- [s3-compatible.md](s3-compatible.md): how do AWS S3, Cloudflare R2 and MinIO support the same operations through the AWS SDK for JavaScript v3, and where do R2 and MinIO differ from AWS? From [Research: storage providers from Node on Linux](/tasks/599f82f8-a2c2-4d2a-9100-d62350392945).
- [smb.md](smb.md): how does the service reach an SMB share from Node on Linux, through a library inside the service or a system mount, and what does each need? From [Research: storage providers from Node on Linux](/tasks/599f82f8-a2c2-4d2a-9100-d62350392945).
- [installs.md](installs.md): what does each storage provider need on the direct and the Compose installs as they stand today? From [Research: storage providers from Node on Linux](/tasks/599f82f8-a2c2-4d2a-9100-d62350392945).
