import { dayBefore } from "./days.js";
import { askOnce, readReports, saveDocument, takeAnswer } from "./reports.js";

async function tellOf(day, path) {
  try {
    await office.notify(`The report of ${day} is ready`, { kind: "file", path });
  } catch (error) {
    // The report is there all the same, on the tool's page.
    office.log(`Nobody was told of ${path}: ${error.message}`);
  }
}

/** Those a run before was cut from saving too, or its folder refused. */
async function saveAnswered() {
  for (const { day, state } of await readReports()) {
    if (state === "answered") await saveDocument(day, (path) => tellOf(day, path));
  }
}

office.on("schedule.due", async ({ at }) => {
  await saveAnswered();
  await askOnce(dayBefore(at));
});

// The background part alone takes the answer: two of them would write the document twice.
office.on("question.answered", async (event) => {
  await takeAnswer(event);
  await saveAnswered();
});
