/** "1 file changed", "3 files changed", as a Tool version's row and its chat card say it. */
export function filesChangedWords(count: number): string {
  return `${count === 1 ? "1 file" : `${count} files`} changed`;
}
