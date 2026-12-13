/** Client-side cap for unbounded list endpoints (render/memory bound). */
export const MAX_LIST_ITEMS = 200;

export function capList<T>(items: T[], max: number = MAX_LIST_ITEMS): T[] {
  return items.length > max ? items.slice(0, max) : items;
}
