/** One word for sh, which git runs its ssh command and `!` credential helpers in. */
export function shellQuoted(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}
