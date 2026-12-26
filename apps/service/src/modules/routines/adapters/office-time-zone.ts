/** The time zone of the office's clock, the service's own, such as "Europe/Warsaw". */
export function officeTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
