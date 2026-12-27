import { readAppsByProject } from "./apps.js";
import { isLater, readReleases } from "./releases.js";
import {
  changeProject,
  follow,
  putBack,
  readFollowed,
  saveReleases,
  tickOff,
  unfollow,
} from "./store.js";
import { showProjects, showProjectsToFollow } from "./view.js";

// The night's look keeps this fresh; what is older than this is read again as the page opens.
const READ_AGAIN_MS = 15 * 60 * 1000;

const form = document.querySelector("#follow");
const checkNow = document.querySelector("#check");
const appsProblem = document.querySelector("#apps-problem");
const say = (words) => {
  document.querySelector("#status").textContent = words;
};

let followed = [];
/** The Projects the user lets the tool read. */
let projects = [];
let appsByProject = new Map();
/** What was looked at before this opening, by Project, so what is new stays marked while open. */
const lookedBefore = new Map();
const problems = new Map();

function cardOf({ id, name, since, releases, ticked }) {
  const listed = releases
    .map((release) => ({
      ...release,
      isNew: isLater(release.publishedAt, lookedBefore.get(id)),
      tickedAt: ticked[release.tag],
    }))
    // The newest is shown from the start; the older ones only when they came since.
    .filter(({ publishedAt, tickedAt }, at) => at === 0 || isLater(publishedAt, since) || tickedAt);
  return {
    id,
    name,
    apps: appsByProject.get(id) ?? [],
    problem: problems.get(id),
    hasReleases: releases.length > 0,
    open: listed.filter(({ tickedAt }) => !tickedAt),
    tickedOff: listed.filter(({ tickedAt }) => tickedAt),
  };
}

function show() {
  document.querySelector("#empty").hidden = followed.length > 0;
  showProjectsToFollow(
    form,
    projects.filter(({ id }) => followed.every((each) => each.id !== id)),
  );
  showProjects(document.querySelector("#projects"), followed.map(cardOf), actions);
}

async function readAgain() {
  followed = await readFollowed();
  for (const { id, looked } of followed) {
    if (!lookedBefore.has(id)) lookedBefore.set(id, looked);
  }
  show();
}

/** Does it, then shows how things stand, with the words of a refusal. */
async function attempt(action) {
  try {
    await action();
  } catch (error) {
    say(error.message);
  }
  await readAgain().catch((error) => say(error.message));
}

/** Does what the user pressed, whose own refusal takes the place of an earlier one. */
function carryOut(action) {
  say("");
  return attempt(action);
}

async function lookAt({ id }) {
  try {
    const { releases } = await readReleases(id);
    await saveReleases(id, releases);
    problems.delete(id);
  } catch (error) {
    problems.set(id, error.message);
  }
}

/** Reads the releases, those read a short while ago only when `all`, and keeps what was shown as looked at. */
async function lookForReleases(all) {
  const oldest = Date.now() - READ_AGAIN_MS;
  await Promise.all(
    followed.filter(({ readAt }) => all || !(Date.parse(readAt) > oldest)).map(lookAt),
  );
  await readAgain();
  for (const { id, looked, releases } of followed) {
    const newest = releases[0]?.publishedAt ?? "";
    if (isLater(newest, looked)) await changeProject(id, { looked: newest });
  }
}

async function readProjects() {
  projects = await office.read.projects();
  await readAgain();
  for (const { id, name } of followed) {
    const now = projects.find((project) => project.id === id);
    if (now && now.name !== name) await changeProject(id, { name: now.name });
  }
}

/** The radar works without the Installed apps, so their refusal is a note of its own. */
async function readApps() {
  try {
    appsByProject = await readAppsByProject();
    appsProblem.hidden = true;
  } catch (error) {
    appsByProject = new Map();
    appsProblem.textContent = `No version of an Installed app is shown: ${error.message}`;
    appsProblem.hidden = false;
  }
}

const actions = {
  unfollow: (id) =>
    carryOut(async () => {
      await unfollow(id);
      lookedBefore.delete(id);
      problems.delete(id);
    }),
  tickOff: (id, tag) => carryOut(() => tickOff(id, tag)),
  putBack: (id, tag) => carryOut(() => putBack(id, tag)),
};

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void carryOut(async () => {
    const project = projects.find(({ id }) => id === form.project.value);
    // Read first, so a Project whose releases can't be read isn't followed.
    if (project) await follow(project, await readReleases(project.id));
  });
});

checkNow.addEventListener("click", async () => {
  checkNow.disabled = true;
  await carryOut(() => Promise.all([lookForReleases(true), readApps()]));
  checkNow.disabled = false;
});

office.data.onChange(() => readAgain().catch((error) => say(error.message)));

await attempt(readAgain);
await attempt(readProjects);
await Promise.all([attempt(() => lookForReleases(false)), attempt(readApps)]);
