import type { DateRange } from "./types";

/**
 * Render a structured {@link DateRange} as its display label. A range with both
 * endpoints reads `start - end`; a single-point date (no `end`, e.g. a one-day
 * talk) is just its `start`. Endpoints are authored text, so an ongoing role
 * carries `end: "Present"` (or its localized form) and renders unchanged.
 */
export const formatDateRange = ({ start, end }: DateRange): string =>
  end ? `${start} - ${end}` : start;

/**
 * Compute the company-level tenure span for a multi-role resume entry. Roles
 * and their ranges are authored newest-first, so `dates[0]` is each role's most
 * recent range. Uses those listed endpoints directly (not a chronological
 * min/max across all ranges, so an earlier pre-gap range doesn't widen it).
 */
export const formatOverallSpan = (
  roles: readonly { dates: readonly DateRange[] }[],
): string => {
  const newest = roles[0]?.dates[0];
  const oldest = roles[roles.length - 1]?.dates[0];
  return oldest && newest
    ? `${oldest.start} – ${newest.end ?? newest.start}`
    : "";
};
