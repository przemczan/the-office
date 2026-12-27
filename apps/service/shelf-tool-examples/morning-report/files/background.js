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

const save = (day) => saveDocument(day, (path) => tellOf(day, path));

office.on("schedule.due", async ({ at }) => {
  for (const { day, state } of await readReports()) {
    if (state === "answered") await save(day);
  }
  await askOnce(dayBefore(at));
});

// The background part alone takes the answer: two of them would write the document twice.
office.on("question.answered", async (event) => {
  const day = await takeAnswer(event);
  if (day) await save(day);
});
