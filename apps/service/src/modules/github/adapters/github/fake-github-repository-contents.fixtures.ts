import type { ApiAnswer, FakeInstallations } from "./fake-github-installations.fixtures.js";
import { pageOf } from "./fake-github-workflows.fixtures.js";

export interface FakeRelease {
  readonly tag: string;
  readonly name?: string;
  readonly notes?: string;
  readonly isDraft?: boolean;
  readonly isPreRelease?: boolean;
}

export interface FakeCommit {
  readonly id: string;
  readonly message: string;
}

/** The token in the `download_url` the fake gives a file, as GitHub does a private one's. */
export const FAKE_DOWNLOAD_TOKEN = "FAKEDOWNLOADTOKEN";

const AT = "2026-01-05T09:00:00Z";

/**
 * The releases, commits and files of the fake GitHub's repositories (docs.github.com/rest/releases,
 * /commits and /repos/contents). Files are the same at every ref. A repository no installation
 * reaches is 404, and the commits of one with none 409.
 */
export class FakeRepositoryContents {
  private readonly releases = new Map<string, FakeRelease[]>();
  private readonly commits = new Map<string, FakeCommit[]>();
  private readonly files = new Map<string, Map<string, Buffer>>();

  constructor(
    private readonly web: string,
    private readonly installations: FakeInstallations,
  ) {}

  /** Adds a release, listed before those added earlier. */
  addRelease(repository: string, release: FakeRelease): void {
    this.releases.set(repository, [release, ...(this.releases.get(repository) ?? [])]);
  }

  addCommit(repository: string, commit: FakeCommit): void {
    this.commits.set(repository, [commit, ...(this.commits.get(repository) ?? [])]);
  }

  addFile(repository: string, path: string, content: string | Uint8Array): void {
    const files = this.files.get(repository) ?? new Map<string, Buffer>();
    this.files.set(repository, files.set(path, Buffer.from(content)));
  }

  listReleases(repository: string, request: URL): ApiAnswer {
    if (!this.installations.reaches(repository)) return notFound();
    return pageOf(request, this.releases.get(repository) ?? [], (releases) =>
      releases.map(({ tag, name, notes, isDraft = false, isPreRelease = false }) => ({
        tag_name: tag,
        name: name ?? null,
        body: notes ?? null,
        draft: isDraft,
        prerelease: isPreRelease,
        published_at: isDraft ? null : AT,
        author: { login: "octocat" },
        html_url: `${this.web}/${repository}/releases/tag/${tag}`,
      })),
    );
  }

  listCommits(repository: string, request: URL): ApiAnswer {
    if (!this.installations.reaches(repository)) return notFound();
    const commits = this.commits.get(repository);
    if (commits === undefined) {
      return { status: 409, body: { message: "Git Repository is empty." } };
    }
    return pageOf(request, commits, (listed) =>
      listed.map(({ id, message }) => ({
        sha: id,
        html_url: `${this.web}/${repository}/commit/${id}`,
        commit: { message, author: { name: "Ann Lee", email: "ann@example.com", date: AT } },
      })),
    );
  }

  /** The file or the folder at `path`; undefined when it is none added here. */
  at(repository: string, path: string): ApiAnswer | undefined {
    if (!this.installations.reaches(repository)) return undefined;
    const files = this.files.get(repository) ?? new Map<string, Buffer>();
    const file = files.get(path);
    if (file) {
      const isSmall = file.byteLength <= 1024 * 1024;
      return {
        status: 200,
        body: {
          ...this.entry(repository, path, "file", file.byteLength),
          encoding: isSmall ? "base64" : "none",
          content: isSmall ? file.toString("base64").replace(/.{60}/g, "$&\n") : "",
        },
      };
    }
    const prefix = path === "" ? "" : `${path}/`;
    const entries = new Map<string, unknown>();
    for (const [each, content] of files) {
      if (!each.startsWith(prefix)) continue;
      const [name = "", ...below] = each.slice(prefix.length).split("/");
      const isFile = below.length === 0;
      entries.set(
        name,
        this.entry(
          repository,
          `${prefix}${name}`,
          isFile ? "file" : "dir",
          isFile ? content.byteLength : 0,
        ),
      );
    }
    return entries.size === 0 ? undefined : { status: 200, body: [...entries.values()] };
  }

  private entry(repository: string, path: string, type: "file" | "dir", size: number) {
    return {
      type,
      name: path.slice(path.lastIndexOf("/") + 1),
      path,
      size,
      download_url:
        type === "dir"
          ? null
          : `${this.web}/raw/${repository}/${path}?token=${FAKE_DOWNLOAD_TOKEN}`,
    };
  }
}

function notFound(): ApiAnswer {
  return { status: 404, body: { message: "Not Found" } };
}
