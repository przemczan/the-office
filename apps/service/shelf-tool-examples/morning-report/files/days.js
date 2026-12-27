// A day is "2026-01-31", on the clock of where the code runs: the office's in the background.

const two = (number) => String(number).padStart(2, "0");

const dayOf = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export const isOn = (day, at) => at !== null && dayOf(new Date(at)) === day;

export function dayBefore(at) {
  const date = new Date(at);
  return dayOf(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1));
}

export function dayWords(day) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
