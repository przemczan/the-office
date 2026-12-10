import type { FilesSpace } from "@the-office/contracts";

/** A local-disk Files space on its default folder, reachable, with no copy. */
export const LOCAL_FILES_SPACE: FilesSpace = {
  id: "7c1e2a00-0000-4000-8000-000000000001",
  name: "Design docs",
  storage: { kind: "local-disk", folder: null },
  credentials: {},
  unreachable: null,
  lastAnsweredAt: "2026-12-10T14:02:00.000Z",
  copy: null,
  lastCopy: null,
  projectSpaces: [],
  addedAt: "2026-12-01T09:00:00.000Z",
};

/** An S3-compatible Files space whose secret access key is set. */
export const S3_FILES_SPACE: FilesSpace = {
  ...LOCAL_FILES_SPACE,
  id: "7c1e2a00-0000-4000-8000-000000000002",
  name: "Assets",
  storage: {
    kind: "s3-compatible",
    endpoint: "https://s3.example.com",
    region: "eu-central-003",
    bucket: "office-assets",
    pathStyle: false,
    accessKeyId: "003a8f",
    rootFolder: "",
  },
  credentials: { secretAccessKey: { set: true } },
};

/** An SMB Files space whose password is set. */
export const SMB_FILES_SPACE: FilesSpace = {
  ...LOCAL_FILES_SPACE,
  id: "7c1e2a00-0000-4000-8000-000000000003",
  name: "Shared",
  storage: {
    kind: "smb",
    server: "nas.local",
    share: "office",
    domain: "",
    userName: "office",
    rootFolder: "projects",
  },
  credentials: { password: { set: true } },
};
