import { isLater, readReleases, versionOf } from "./releases.js";
import { changeProject, readFollowed, saveReleases } from "./store.js";

const NOTIFICATION_LENGTH = 200;

function newsWords(name, [newest, ...others]) {
  const more = others.length === 0 ? "" : `, and ${others.length} more since you last looked`;
  const words = `${name} ${versionOf(newest.tag)} is out${more}`;
  return words.slice(0, NOTIFICATION_LENGTH).toWellFormed();
}

async function lookAt({ id, name, looked, told, preReleases: before = [] }) {
  const { releases, preReleases } = await readReleases(id);
  await saveReleases(id, releases);
  // A pre-release made a full release keeps the date it was published at first.
  const news = releases.filter(
    ({ tag, publishedAt }) =>
      before.includes(tag) || (isLater(publishedAt, told) && isLater(publishedAt, looked)),
  );
  if (news.length > 0) {
    await office.notify(newsWords(name, news), { kind: "address", address: news[0].address });
  }
  // Saved at once, so a run given again doesn't tell of it twice.
  const newest = news[0]?.publishedAt ?? "";
  await changeProject(id, { told: isLater(newest, told) ? newest : told, preReleases });
}

office.on("schedule.due", async () => {
  for (const project of await readFollowed()) {
    try {
      await lookAt(project);
    } catch (error) {
      // One Project's trouble keeps no other from being looked at; the next night tries again.
      office.log(`${project.name}: ${error.message}`);
    }
  }
});
