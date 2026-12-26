import { readReleases, repositoryNamed, updateTask } from "./releases.js";
import {
  changeRepository,
  follow,
  keyOf,
  putBack,
  readAll,
  saveReleases,
  saveTask,
  taskEnded,
  tickOff,
  unfollow,
} from "./store.js";
import { showRepositories } from "./view.js";

// GitHub answers 60 requests an hour to one address, so an answer is good for a while.
const READ_AGAIN_MS = 15 * 60 * 1000;
const READS_AT_ONCE = 5;

const form = document.querySelector("#follow");
const checkNow = document.querySelector("#check");
const say = (words) => {
  document.querySelector("#status").textContent = words;
};

let saved = { repositories: [], tasks: [] };
let projects = [];
/** What was looked at before this opening, by repository, so what is new stays marked while open. */
const lookedBefore = new Map();
const problems = new Map();
/** The releases whose Task is being made, each as its key and tag. */
const busy = new Set();

function cardOf({ key, name, project, since, releases, ticked }) {
  const taskOf = (tag) => saved.tasks.find((task) => task.key === key && task.tag === tag);
  const listed = releases
    .map((release) => ({
      ...release,
      isNew: release.publishedAt > lookedBefore.get(key),
      taskTitle: taskOf(release.tag)?.title,
      tickedAt: ticked[release.tag],
      isBusy: busy.has(`${key} ${release.tag}`),
    }))
    // The newest is offered from the start; the older ones only when they came since.
    .filter(
      ({ publishedAt, taskTitle, tickedAt }, at) =>
        at === 0 || publishedAt > since || taskTitle || tickedAt,
    );
  return {
    key,
    name,
    projects,
    project: projects.some(({ id }) => id === project) ? project : null,
    problem: problems.get(key),
    hasReleases: releases.length > 0,
    open: listed.filter(({ tickedAt }) => !tickedAt),
    tickedOff: listed.filter(({ tickedAt }) => tickedAt),
  };
}

function show() {
  document.querySelector("#empty").hidden = saved.repositories.length > 0;
  showRepositories(
    document.querySelector("#repositories"),
    saved.repositories.map(cardOf),
    actions,
  );
}

async function readAgain() {
  saved = await readAll();
  for (const { key, looked } of saved.repositories) {
    if (!lookedBefore.has(key)) lookedBefore.set(key, looked);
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

async function readFromGitHub({ key, name }) {
  try {
    await saveReleases(key, await readReleases(name));
    problems.delete(key);
  } catch (error) {
    problems.set(key, error.message);
  }
}

/** Reads the releases, those read a short while ago only when `all`, and keeps what was shown as looked at. */
async function lookForReleases(all) {
  const oldest = new Date(Date.now() - READ_AGAIN_MS).toISOString();
  const waiting = saved.repositories.filter(({ readAt }) => all || readAt < oldest);
  const readNext = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) await readFromGitHub(next);
  };
  await Promise.all(Array.from({ length: READS_AT_ONCE }, readNext));
  await readAgain();
  for (const { key, looked, releases } of saved.repositories) {
    const newest = releases[0]?.publishedAt ?? "";
    if (newest > looked) await changeRepository(key, { looked: newest });
  }
}

/** Events aren't kept while the background part is off, so ended Tasks are looked for on opening. */
async function catchUpWithTasks() {
  for (const { id } of saved.tasks) {
    const task = await office.read.task(id);
    if (task?.state === "done" || task?.state === "dropped") {
      await taskEnded(id, task.state === "done");
    }
  }
}

async function makeTask(key, tag) {
  const making = `${key} ${tag}`;
  if (busy.has(making)) return;
  busy.add(making);
  try {
    // Another device may have made it since this page last read.
    await readAgain();
    const repository = saved.repositories.find((each) => each.key === key);
    const release = repository?.releases.find((each) => each.tag === tag);
    if (!release || saved.tasks.some((task) => task.key === key && task.tag === tag)) return;
    const task = updateTask(repository.name, release, repository.project);
    const id = await office.create.task(task);
    await saveTask(id, { key, tag, title: task.title });
  } finally {
    busy.delete(making);
  }
}

const actions = {
  unfollow: (key) =>
    carryOut(async () => {
      await unfollow(key);
      lookedBefore.delete(key);
      problems.delete(key);
    }),
  chooseProject: (key, project) => carryOut(() => changeRepository(key, { project })),
  makeTask: (key, tag) => carryOut(() => makeTask(key, tag)),
  tickOff: (key, tag) => carryOut(() => tickOff(key, tag)),
  putBack: (key, tag) => carryOut(() => putBack(key, tag)),
};

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void carryOut(async () => {
    const name = repositoryNamed(form.repository.value);
    if (!name) throw new Error("Name a repository as owner/name, such as nestjs/nest.");
    if (saved.repositories.some(({ key }) => key === keyOf(name))) {
      throw new Error(`You follow ${name} already.`);
    }
    await follow(name, await readReleases(name));
    form.reset();
  });
});

checkNow.addEventListener("click", async () => {
  checkNow.disabled = true;
  await carryOut(() => lookForReleases(true));
  checkNow.disabled = false;
});

office.data.onChange(() => readAgain().catch((error) => say(error.message)));
for (const kind of ["task.done", "task.dropped"]) {
  office.on(kind, ({ record }) => attempt(() => taskEnded(record, kind === "task.done")));
}

await attempt(readAgain);
await attempt(async () => {
  projects = await office.read.projects();
});
await attempt(catchUpWithTasks);
await attempt(() => lookForReleases(false));
