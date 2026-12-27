// The saved data, for the page and the background part alike.
//
// project/<id>   { name, since, looked, told, preReleases }: followed since the release of `since`,
//                looked at on the page up to the one of `looked` and told of up to the one of
//                `told`; each a date, "" before the first release. `preReleases` are the tags that
//                were pre-releases then, as one made a full release is news whatever its date; data
//                of an earlier version has none.
// releases/<id>  { readAt, releases }: what its repository answered last.
// ticked/<id>    { <tag>: when }: kept as a Project is unfollowed, for when it is followed again.

const projectName = (id) => `project/${id}`;
const releasesName = (id) => `releases/${id}`;
const tickedName = (id) => `ticked/${id}`;

async function valuesBelow(folder) {
  const names = await office.data.list(folder);
  const values = await Promise.all(names.map((name) => office.data.get(name)));
  // A value may be deleted between the two reads.
  return names.flatMap((name, at) =>
    values[at] === undefined ? [] : [[name.slice(folder.length), values[at]]],
  );
}

/** Each Project followed, by name, with its releases and ticks. */
export async function readFollowed() {
  const [projects, releases, ticked] = await Promise.all(
    ["project/", "releases/", "ticked/"].map(valuesBelow),
  );
  const releasesOf = new Map(releases);
  const tickedOf = new Map(ticked);
  return projects
    .map(([id, project]) => ({
      id,
      ...project,
      ...(releasesOf.get(id) ?? { readAt: "", releases: [] }),
      ticked: tickedOf.get(id) ?? {},
    }))
    .toSorted((one, other) => one.name.localeCompare(other.name));
}

export const saveReleases = (id, releases) =>
  office.data.set(releasesName(id), { readAt: new Date().toISOString(), releases });

export async function follow({ id, name }, { releases, preReleases }) {
  const newest = releases[0]?.publishedAt ?? "";
  await saveReleases(id, releases);
  await office.data.change(
    projectName(id),
    (before) => before ?? { name, since: newest, looked: newest, told: newest, preReleases },
  );
}

export async function unfollow(id) {
  await office.data.delete(projectName(id));
  await office.data.delete(releasesName(id));
}

/** Changes a Project's own fields; one unfollowed meanwhile stays so. */
export const changeProject = (id, fields) =>
  office.data.change(projectName(id), (before) => before && { ...before, ...fields });

export const tickOff = (id, tag) =>
  office.data.change(tickedName(id), (ticked) => ({
    ...ticked,
    [tag]: ticked?.[tag] ?? new Date().toISOString(),
  }));

export const putBack = (id, tag) =>
  office.data.change(tickedName(id), ({ [tag]: _when, ...others } = {}) => others);
