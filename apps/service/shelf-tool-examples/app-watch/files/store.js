// The saved data, for the page and the background part alike.
//
// app/<id>                   { health, version, readAt, notes }: how the app was at the last check,
//                            with why something of it couldn't be read.
// problem/<app>/health       the app is unhealthy; forgotten once it is healthy again.
// problem/<app>/log <words>  an error in its log.
//   A problem is { words, seenAt } and what came of it, one of:
//     claim     { by, at }: a check is making its Task now
//     waiting   { id, at }: The Office asks the user first
//     task      its Task's id
//     declined  true: the user chose to have no Task
//     refusal   why it has no Task yet; the next check tries again

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** A check ends long before, so an older claim is of one that was cut. */
const CLAIM_MS = HOUR_MS;
/** The Office stops asking after 7 days, and doesn't tell the tool. */
const WAITING_MS = 8 * DAY_MS;
const FORGOTTEN_MS = 7 * DAY_MS;

const APPS = "app/";
const PROBLEMS = "problem/";
const problemsOf = (app) => `${PROBLEMS}${app}/`;
export const healthProblem = (app) => `${problemsOf(app)}health`;
export const logProblem = (app, signature) => `${problemsOf(app)}log ${signature}`;

const isWithin = (at, time) => Date.now() - Date.parse(at) < time;
const now = () => new Date().toISOString();

export const saveApp = (id, app) => office.data.set(`${APPS}${id}`, app);
export const readApp = (id) => office.data.get(`${APPS}${id}`);

/** The app's problems, or every app's, each with its name in the data, the last seen first. */
export async function readProblems(app) {
  const names = await office.data.list(app === undefined ? PROBLEMS : problemsOf(app));
  const problems = await Promise.all(names.map((name) => office.data.get(name)));
  return names
    .flatMap((name, at) => (problems[at] === undefined ? [] : [{ name, ...problems[at] }]))
    .toSorted((one, other) => other.seenAt.localeCompare(one.seenAt));
}

const isDealtWith = ({ task, declined, waiting, claim }) =>
  Boolean(
    task ||
    declined ||
    (waiting && isWithin(waiting.at, WAITING_MS)) ||
    (claim && isWithin(claim.at, CLAIM_MS)),
  );

/** Notes the problem as seen; true when this call alone is to make its Task. */
export async function claimProblem(name, words, { mayClaim }) {
  // A page opened by http has no crypto.randomUUID.
  const by = Math.random().toString(36).slice(2);
  const { claim } = await office.data.change(name, (before) => {
    if (before && isDealtWith(before)) return { ...before, seenAt: now() };
    const problem = { words, seenAt: now(), refusal: before?.refusal };
    return mayClaim ? { ...problem, claim: { by, at: now() } } : problem;
  });
  return claim?.by === by;
}

/** Puts what came of a claimed or waiting problem in its place; one forgotten meanwhile stays so. */
export const settleProblem = (name, outcome) =>
  office.data.change(
    name,
    (before) => before && { words: before.words, seenAt: before.seenAt, ...outcome },
  );

export const waitingNow = (id) => ({ waiting: { id, at: now() } });

export const forgetHealthProblem = (app) => office.data.delete(healthProblem(app));

/** Forgets the log's problems not seen for a while; only for an app whose log was just read. */
export async function forgetOldProblems(app) {
  for (const { name, seenAt } of await readProblems(app)) {
    if (name !== healthProblem(app) && !isWithin(seenAt, FORGOTTEN_MS))
      await office.data.delete(name);
  }
}
