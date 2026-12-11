/** Use the local calendar so both windows change artwork on December 1. */
export function isChristmasSeason(date = new Date()): boolean {
  return date.getMonth() === 11;
}
