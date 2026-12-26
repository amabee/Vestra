/** Says how long a download still needs, in plain words. */
export function timeLeft(seconds: number | null | undefined) {
  if (!seconds) return null;
  if (seconds < 60) return "less than a minute left";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  return hours < 48
    ? `${hours} hr ${minutes % 60} min left`
    : `${Math.round(hours / 24)} days left`;
}
