import { isOn } from "./days.js";

const MATERIAL_LENGTH = 100_000;
// Room for the line that says how many Tasks are left out.
const LIST_LENGTH = MATERIAL_LENGTH - 200;

/** The tool's own words alone: what people wrote, as a title, goes in the material. */
export const questionOf = (day) => `Write the morning report of ${day} for the users of The Office.

The material lists the Tasks created, Done or Dropped that day, each on a line as JSON. Sum up what was finished, what was dropped and what is new, by Project, with what matters most first. Read a Task with your tools when its title doesn't say enough.

Answer with the report alone, in Markdown, in at most 300 words, under the heading "Morning report of ${day}".`;

/** The Tasks, a line each, as many as a question's material holds. */
export function materialOf(day, tasks, names) {
  const lines = tasks.map(({ id, title, projectId, state, createdAt, endedAt }) =>
    JSON.stringify({
      id,
      title,
      project: names.get(projectId) ?? projectId,
      state,
      createdThatDay: isOn(day, createdAt),
      endedThatDay: isOn(day, endedAt),
    }),
  );
  let length = 0;
  const fitting = lines.findIndex((line) => (length += line.length + 1) > LIST_LENGTH);
  if (fitting === -1) return lines.join("\n");
  const leftOut = lines.length - fitting;
  return [...lines.slice(0, fitting), `${leftOut} more Tasks don't fit here.`].join("\n");
}
