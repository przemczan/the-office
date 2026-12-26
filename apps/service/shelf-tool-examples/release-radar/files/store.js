// The saved data, for the page and the background part alike. A repository's key is its name in
// lower case, as GitHub takes both for the same.
//
// repository/<key>  { name, project, since, looked }: followed since the release of `since`, its
//                   releases looked at up to the one of `looked`; each a date, "" before the first.
// releases/<key>    { readAt, releases }: what GitHub answered last.
// ticked/<key>      { <tag>: when }: kept as a repository is unfollowed, for when it is followed again.
// task/<id>         { key, tag, title }: an update Task that hasn't ended.

export const keyOf = (repository) => repository.toLowerCase();

const repositoryName = (key) => `repository/${key}`;
const releasesName = (key) => `releases/${key}`;
const tickedName = (key) => `ticked/${key}`;
const taskName = (id) => `task/${id}`;

async function valuesBelow(folder) {
  const names = await office.data.list(folder);
  const values = await Promise.all(names.map((name) => office.data.get(name)));
  // A value may be deleted between the two reads.
  return names.flatMap((name, at) =>
    values[at] === undefined ? [] : [[name.slice(folder.length), values[at]]],
  );
}

/** Everything saved: each repository with its releases and ticks, by name, and the open Tasks. */
export async function readAll() {
  const [repositories, releases, ticked, tasks] = await Promise.all(
    ["repository/", "releases/", "ticked/", "task/"].map(valuesBelow),
  );
  const releasesOf = new Map(releases);
  const tickedOf = new Map(ticked);
  return {
    repositories: repositories
      .map(([key, repository]) => ({
        key,
        ...repository,
        ...(releasesOf.get(key) ?? { readAt: "", releases: [] }),
        ticked: tickedOf.get(key) ?? {},
      }))
      .toSorted((one, other) => one.key.localeCompare(other.key)),
    tasks: tasks.map(([id, task]) => ({ id, ...task })),
  };
}

export const saveReleases = (key, releases) =>
  office.data.set(releasesName(key), { readAt: new Date().toISOString(), releases });

export async function follow(name, releases) {
  const key = keyOf(name);
  const newest = releases[0]?.publishedAt ?? "";
  await saveReleases(key, releases);
  await office.data.change(
    repositoryName(key),
    (before) => before ?? { name, project: null, since: newest, looked: newest },
  );
}

export async function unfollow(key) {
  await office.data.delete(repositoryName(key));
  await office.data.delete(releasesName(key));
}

/** Changes a repository's own fields; one unfollowed meanwhile stays so. */
export const changeRepository = (key, fields) =>
  office.data.change(repositoryName(key), (before) => before && { ...before, ...fields });

export const tickOff = (key, tag) =>
  office.data.change(tickedName(key), (ticked) => ({
    ...ticked,
    [tag]: ticked?.[tag] ?? new Date().toISOString(),
  }));

export const putBack = (key, tag) =>
  office.data.change(tickedName(key), ({ [tag]: _when, ...others } = {}) => others);

export const saveTask = (id, task) => office.data.set(taskName(id), task);

/**
 * An update Task ended: Done ticks its release off, Dropped leaves the release open for another.
 * Any other Task is none of this tool's. Harmless twice, as an event may be given again.
 */
export async function taskEnded(id, isDone) {
  const task = await office.data.get(taskName(id));
  if (!task) return;
  if (isDone) await tickOff(task.key, task.tag);
  await office.data.delete(taskName(id));
}
