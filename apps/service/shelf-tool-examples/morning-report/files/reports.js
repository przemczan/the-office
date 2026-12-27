// The saved data, for the page and the background part alike.
//
// person        the id of the person chosen on the page; none for the first who can be asked.
// report/<day>  { state, … }, one of:
//   nothing     no Task was created, Done or Dropped that day
//   asked       { question, personName, askedAt }
//   not-asked   { problem }: why nobody could be asked, or gave no answer
//   answered    { text, problem }: the report, not saved as a document yet, with why
//   ready       { path }: the document in the tool's folder
//   A day asked about again has its answered or ready report as `kept` too, for when no answer comes.
import { projectNames, tasksOf } from "./tasks.js";
import { materialOf, questionOf } from "./question.js";

const PERSON = "person";
const FOLDER = "report/";
const nameOf = (day) => `${FOLDER}${day}`;

export const chosenPerson = () => office.data.get(PERSON);
export const choosePerson = (id) => office.data.set(PERSON, id);

/** Every report, the newest day first. */
export async function readReports() {
  const names = await office.data.list(FOLDER);
  const reports = await Promise.all(names.map((name) => office.data.get(name)));
  return names
    .map((name, at) => ({ day: name.slice(FOLDER.length), ...reports[at] }))
    .toSorted((one, other) => other.day.localeCompare(one.day));
}

const NO_ANSWER = {
  declined: "It was declined before the person was asked.",
  stopped: "The person was stopped before they answered.",
  failed: "The person couldn't answer.",
};

async function personToAsk() {
  const [people, chosen] = await Promise.all([office.people.list(), chosenPerson()]);
  const person = people.find(({ id }) => id === chosen) ?? people[0];
  if (!person) throw new Error("Nobody you picked can be asked now.");
  return person;
}

async function ask(day) {
  const tasks = await tasksOf(day);
  if (tasks.length === 0) return { state: "nothing" };
  const person = await personToAsk();
  const asked = await office.ask({
    person: person.id,
    question: questionOf(day),
    material: materialOf(day, tasks, await projectNames()),
  });
  return {
    state: "asked",
    // While the user is asked first, the question waits under the id its answer will name.
    question: asked.waiting ?? asked,
    personName: person.name,
    askedAt: new Date().toISOString(),
  };
}

/** Has the day's report made; a refusal is kept for the page to show, but never over a report. */
export async function askForReport(day) {
  const before = await office.data.get(nameOf(day));
  const kept = before?.state === "ready" || before?.state === "answered" ? before : before?.kept;
  let report;
  try {
    report = await ask(day);
  } catch (error) {
    if (kept) throw error;
    report = { state: "not-asked", problem: error.message };
  }
  await office.data.set(nameOf(day), { ...report, kept });
}

/** As the schedule asks: a day that has its report, or its question, is left alone. */
export async function askOnce(day) {
  if ((await office.data.get(nameOf(day))) === undefined) await askForReport(day);
}

/** Keeps what the person answered; the day, or undefined for a question this tool waits for no longer. */
export async function takeAnswer({ record, outcome, answer }) {
  const report = (await readReports()).find(({ question }) => question === record);
  if (!report) return undefined;
  const { day } = report;
  await office.data.set(
    nameOf(day),
    outcome === "answered"
      ? { state: "answered", text: answer }
      : (report.kept ?? { state: "not-asked", problem: NO_ANSWER[outcome] }),
  );
  return day;
}

async function writeDocument(path, text) {
  const there = await office.files.read(path);
  if (there && new TextDecoder().decode(there.bytes) === text) return;
  await office.files.write(path, text, there ? { changeTag: there.changeTag } : {});
}

/**
 * Saves an answered report as a document, then does `tell` and calls it ready, so a run cut between
 * tells once more rather than never. When the folder refuses, the text stays with the reason.
 */
export async function saveDocument(day, tell = async () => {}) {
  const report = await office.data.get(nameOf(day));
  if (report?.state !== "answered") return;
  const path = `${day}.md`;
  try {
    await writeDocument(path, report.text);
  } catch (error) {
    await office.data.set(nameOf(day), { ...report, problem: error.message });
    return;
  }
  await tell(path);
  await office.data.set(nameOf(day), { state: "ready", path });
}
