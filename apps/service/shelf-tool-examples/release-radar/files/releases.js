const RELEASES_READ = 30;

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

/** The repository's newest releases, the newest first, without drafts and pre-releases. */
export async function readReleases(repository) {
  const response = await office.fetch(
    `https://api.github.com/repos/${repository}/releases?per_page=${RELEASES_READ}`,
    { headers: { accept: "application/vnd.github+json" } },
  );
  if (!response.ok) throw new Error(problemWith(repository, response));
  const releases = await response.json();
  return releases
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
