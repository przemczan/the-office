import { readApp, readProblems } from "./store.js";
import { showApps } from "./view.js";
import { checkApps } from "./watch.js";

const checkNow = document.querySelector("#check");
const say = (words) => {
  document.querySelector("#status").textContent = words;
};

async function show() {
  const apps = await office.installedApps.list();
  const cards = await Promise.all(
    apps.map(async (app) => ({
      ...app,
      last: await readApp(app.id),
      problems: await readProblems(app.id),
    })),
  );
  showApps(document.querySelector("#apps"), cards, openTask);
}

/** Does it, then shows how things stand, with the words of a refusal. */
async function attempt(action) {
  try {
    await action();
  } catch (error) {
    say(error.message);
  }
  await show().catch((error) => say(error.message));
}

const openTask = (id) => {
  office.openRecord({ kind: "task", id }).catch((error) => say(error.message));
};

checkNow.addEventListener("click", async () => {
  say("Checking…");
  checkNow.disabled = true;
  await attempt(async () => {
    await checkApps();
    say("");
  });
  checkNow.disabled = false;
});

office.data.onChange(() => show().catch((error) => say(error.message)));

await show().catch((error) => say(error.message));
