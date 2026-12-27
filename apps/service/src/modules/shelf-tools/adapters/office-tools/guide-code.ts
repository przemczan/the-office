/** The guide's short examples, one for each power, as an Agent may copy them into a tool's file. */
export const GUIDE_CODE = {
  files: `async function saveReport(day, text) {
  const path = "reports/" + day + ".md";
  const there = await office.files.read(path);
  await office.files.write(path, text, there ? { changeTag: there.changeTag } : {});
  return path;
}`,
  secrets: `async function readPrices() {
  const response = await office.fetch("https://api.example.com/prices", { secret: "Prices key" });
  if (!response.ok) throw new Error("The prices answered " + response.status + ".");
  return response.json();
}`,
  repository: `async function newestRelease(project) {
  const { releases } = await office.repository.releases(project);
  return releases.find(({ isPreRelease }) => !isPreRelease) ?? null;
}`,
  threadsAndAttachments: `async function materialOf(taskId) {
  const of = { kind: "task", id: taskId };
  const parts = [];
  for (const { id } of (await office.threads.list(of)) ?? []) {
    const { messages } = await office.threads.messages(id);
    for (const { writtenBy, text } of messages ?? []) parts.push(writtenBy + ": " + text);
  }
  for (const { id, name, kind } of (await office.attachments.list(of)) ?? []) {
    if (kind !== "document") continue;
    const { text } = await office.attachments.text(id);
    if (text !== null) parts.push(name + ": " + text);
  }
  return parts.join("\\n\\n");
}`,
  installedApps: `async function unhealthyApps() {
  const unhealthy = [];
  for (const { id, name, status } of await office.installedApps.list()) {
    if (!status) continue;
    const { health, output, readAt } = await office.installedApps.status(id);
    if (health === "unhealthy") unhealthy.push({ name, output, readAt });
  }
  return unhealthy;
}`,
  asking: `async function askForSummary(day, material) {
  const [person] = await office.people.list();
  if (!person) throw new Error("Nobody you picked can be asked now.");
  const question = "Sum up these Tasks in five lines.";
  const asked = await office.ask({ person: person.id, question, material });
  await office.data.set("asked/" + (asked.waiting ?? asked), day);
}

office.on("question.answered", async ({ record, outcome, answer }) => {
  const day = await office.data.get("asked/" + record);
  if (day === undefined) return;
  if (outcome === "answered") await office.data.set("summary/" + day, answer);
  await office.data.delete("asked/" + record);
});`,
  schedule: `office.on("schedule.due", async ({ at }) => {
  const day = new Date(at).toLocaleDateString("sv");
  if ((await office.data.get("told/" + day)) !== undefined) return;
  const { tasks } = await office.read.tasks({ state: "ready" });
  if (tasks.length > 0) await office.notify("Tasks that are Ready: " + tasks.length);
  await office.data.set("told/" + day, tasks.length);
});`,
  telling: `// In the background part:
const tellOfTask = ({ id, title }) =>
  office.notify((title + " is Done").slice(0, 200), { kind: "task", id });

// In the page, for a button that opens the Task:
const openTask = (id) => office.openRecord({ kind: "task", id });`,
  changingAndStarting: `async function raiseAndStart(id) {
  const task = await office.read.task(id);
  if (task?.state !== "ready") return;
  const changed = await office.change.task(task, { priority: "high" });
  // In the background, a change the user is asked about first waits; so does the Start then.
  if (changed.waiting === undefined) await office.start(id);
}`,
} as const;

/** The code as the guide's Markdown shows it, indented. */
export function codeWords(name: keyof typeof GUIDE_CODE): string {
  const indented = GUIDE_CODE[name].replace(/^(?=.)/gm, "    ");
  return `Such as:\n\n${indented}`;
}
