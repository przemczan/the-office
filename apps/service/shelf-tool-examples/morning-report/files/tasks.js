import { isOn } from "./days.js";

/** The Tasks created, Done or Dropped on the day, among those the user lets the tool read. */
export async function tasksOf(day) {
  const found = [];
  let after = null;
  // They come the newest created first, and an old one may have ended that day, so every page is read.
  do {
    const { tasks, next } = await office.read.tasks({ after });
    found.push(
      ...tasks.filter(({ createdAt, endedAt }) => isOn(day, createdAt) || isOn(day, endedAt)),
    );
    after = next;
  } while (after !== null);
  return found;
}

/** The Projects' names by id; the report does without them when they can't be read. */
export async function projectNames() {
  try {
    return new Map((await office.read.projects()).map(({ id, name }) => [id, name]));
  } catch (error) {
    office.log(`The Projects have no names: ${error.message}`);
    return new Map();
  }
}
