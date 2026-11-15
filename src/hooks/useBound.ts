import { useMemo } from "react";

/**
 * A row's tap, bound to its item once: `useBound(item, openCompany)` is the
 * same function on every render while the item and the handler are the
 * same, so a memoised row is not redrawn because its list was. Undefined
 * when there is no handler (the row is then not tappable).
 */
export function useBound<T>(item: T, handler: ((item: T) => void) | null | undefined): (() => void) | undefined {
  return useMemo(() => (handler ? () => handler(item) : undefined), [item, handler]);
}
