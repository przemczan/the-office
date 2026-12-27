// Reads a Project's releases, for the page and the background part alike.

const PAGES = 4;
const KEPT = 30;

/** "1.2.3" for the tag "v1.2.3". */
export const versionOf = (tag) => tag.replace(/^v(?=\d)/i, "");

/** The Project's releases, the newest first, without pre-releases. */
export async function readReleases(project) {
  const found = [];
  let after = null;
  // A Project may put out many pre-releases between two releases, so a page may hold none.
  for (let page = 0; page < PAGES && found.length === 0; page += 1) {
    const { releases, next } = await office.repository.releases(project, { after });
    found.push(...releases.filter(({ isPreRelease }) => !isPreRelease));
    if (next === null) break;
    after = next;
  }
  return found
    .map(({ tag, publishedAt, address }) => ({ tag, publishedAt, address }))
    .toSorted((one, other) => Date.parse(other.publishedAt) - Date.parse(one.publishedAt))
    .slice(0, KEPT);
}

export const isLater = (one, other) =>
  one !== "" && (other === "" || Date.parse(one) > Date.parse(other));
