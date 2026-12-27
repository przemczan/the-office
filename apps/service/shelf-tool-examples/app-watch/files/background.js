import { readProblems, settleProblem } from "./store.js";
import { checkApps } from "./watch.js";

office.on("schedule.due", async () => {
  try {
    await checkApps();
  } catch (error) {
    // The next check tries again; a failed run would only be given again sooner.
    office.log(error.message);
  }
});

/** The user answered whether a problem gets its Task. */
office.on("request.answered", async ({ record, created }) => {
  const problem = (await readProblems()).find(({ waiting }) => waiting?.id === record);
  if (problem) await settleProblem(problem.name, created ? { task: created } : { declined: true });
});
