/** Minutes since midnight for "HH:MM[:SS]". */
export function toMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  if (h == null || m == null || isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

/** Interval in minutes from the start of the work date; an end earlier than the start runs past midnight. */
export function interval(start: string | null | undefined, end: string | null | undefined): [number, number] | null {
  const s = toMinutes(start), e = toMinutes(end);
  if (s == null || e == null || s === e) return null;
  return [s, e > s ? e : e + 24 * 60];
}

export function entryMinutes(start: string | null | undefined, end: string | null | undefined): number {
  const i = interval(start, end);
  return i ? i[1] - i[0] : 0;
}

/** Total minutes covered by the entries, counting overlapping time once. */
export function unionMinutes(entries: { start_time: string | null; end_time: string | null }[]): number {
  const list = entries.map((e) => interval(e.start_time, e.end_time)).filter((x): x is [number, number] => !!x).sort((a, b) => a[0] - b[0]);
  let total = 0, curS = -1, curE = -1;
  for (const [s, e] of list) {
    if (s > curE) { if (curE > curS) total += curE - curS; curS = s; curE = e; }
    else curE = Math.max(curE, e);
  }
  if (curE > curS) total += curE - curS;
  return total;
}

export const fmtMinutes = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`;

export function fmtClock(t: string | null | undefined) {
  const m = toMinutes(t);
  if (m == null) return "—";
  const h = Math.floor(m / 60), mm = m % 60;
  return `${String(((h + 11) % 12) + 1).padStart(2, "0")}:${String(mm).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
