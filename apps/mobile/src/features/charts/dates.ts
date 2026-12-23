/** Chart readout date: "Dec 13" this year, "Dec 13, 2025" otherwise (a bare "26" read as a second day number). */
export const chartDate = (t: number, now = Date.now()) => {
  const d = new Date(t);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: "numeric" }),
  });
};
