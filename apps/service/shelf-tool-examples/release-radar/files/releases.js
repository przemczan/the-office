const PAGE_OF_RELEASES = 30;
// How far back a release is looked for among pre-releases: GitHub answers 60 requests an hour.
const PAGES_READ = 4;

/** "owner/name" of what the user typed, an address on GitHub too; undefined when it names none. */
export function repositoryNamed(text) {
  const [owner = "", name = ""] = text
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
    .split(/[/?#]/);
  const repository = name.replace(/\.git$/, "");
  const isName = /^[a-z\d-]+$/i.test(owner) && /^[\w.-]+$/.test(repository);
  return isName && !/^\.+$/.test(repository) ? `${owner}/${repository}` : undefined;
}

/**
 * The repository's newest releases, the newest first, without drafts and pre-releases. A page that
 * holds nothing else has the next one read.
 */
export async function readReleases(repository) {
  for (let page = 1; page <= PAGES_READ; page += 1) {
    const listed = await readPage(repository, page);
    const releases = releasesOf(listed);
    if (releases.length > 0 || listed.length < PAGE_OF_RELEASES) return releases;
  }
  return [];
}

async function readPage(repository, page) {
  const address = `https://api.github.com/repos/${repository}/releases?per_page=${PAGE_OF_RELEASES}`;
  const response = await office.fetch(page === 1 ? address : `${address}&page=${page}`, {
    headers: { accept: "application/vnd.github+json" },
  });
  if (!response.ok) throw new Error(problemWith(repository, response));
  return response.json();
}

function releasesOf(listed) {
  return listed
    .filter(({ draft, prerelease }) => !draft && !prerelease)
    .map((release) => ({
      tag: release.tag_name,
      publishedAt: release.published_at,
      address: release.html_url,
    }))
    .toSorted((one, other) => other.publishedAt.localeCompare(one.publishedAt));
}

function problemWith(repository, { status, headers }) {
  if (status === 404) return `GitHub shows no public repository ${repository}.`;
  if (headers.get("x-ratelimit-remaining") === "0") {
    const opensAt = new Date(Number(headers.get("x-ratelimit-reset")) * 1000);
    return `GitHub answers only so many requests an hour. Try again after ${opensAt.toLocaleTimeString()}.`;
  }
  return `GitHub answered with an error (${status}) for ${repository}.`;
}

/** "1.2.3" for the tag "v1.2.3"; any other tag as it is. */
export const versionOf = (tag) => tag.replace(/^v(?=\d)/, "");

/** The update Task of a release, as office.create.task takes it. */
export function updateTask(repository, { tag, publishedAt, address }, project) {
  const [, name] = repository.split("/");
  return {
    title: `Update ${name} to ${versionOf(tag)}`,
    description: `${repository} released ${tag} on ${publishedAt.slice(0, 10)}.\n\nRelease notes: ${address}`,
    project,
    kind: "chore",
  };
}
