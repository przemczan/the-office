import { dayBefore } from "./days.js";
import { askForReport, chosenPerson, choosePerson, readReports, saveDocument } from "./reports.js";
import { showPeople, showReports } from "./view.js";

const person = document.querySelector("#person");
const make = document.querySelector("#make");
const say = (words) => {
  document.querySelector("#status").textContent = words;
};

async function show() {
  const reports = await readReports();
  document.querySelector("#empty").hidden = reports.length > 0;
  showReports(document.querySelector("#reports"), reports, actions);
}

async function readPeople() {
  let people = [];
  try {
    people = await office.people.list();
  } finally {
    showPeople(person, people, await chosenPerson());
  }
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

/** Does what the user pressed, with its button off meanwhile, so nobody is asked twice. */
async function carryOut(button, action) {
  say("");
  button.disabled = true;
  await attempt(action);
  button.disabled = false;
}

const actions = {
  askAgain: (day, button) => carryOut(button, () => askForReport(day)),
  save: (day, button) => carryOut(button, () => saveDocument(day)),
  open: (path) => attempt(() => office.openFile(path)),
};

make.addEventListener("click", () => {
  void carryOut(make, () => askForReport(dayBefore(new Date())));
});
person.addEventListener("change", () => {
  void attempt(() => choosePerson(person.value));
});
office.data.onChange(() => attempt(async () => {}));

await attempt(async () => {});
await attempt(readPeople);
