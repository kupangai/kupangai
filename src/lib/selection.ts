/** Case- and accent-insensitive: "resume" finds "Résumé". */
function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Whether every word of the query appears in at least one of the fields. */
export function matchesText(query: string, ...fields: (string | undefined)[]): boolean {
  const haystack = fold(fields.filter(Boolean).join("\n"));
  return fold(query).split(/\s+/).every((word) => haystack.includes(word));
}

export function toggleSelected(selected: Set<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

/**
 * The selected IDs that are part of the list as currently filtered. Bulk actions
 * only ever touch these, so nothing hidden by a filter is changed by surprise.
 */
export function selectedAmong(selected: Set<string>, ids: string[]): string[] {
  return [...new Set(ids)].filter((id) => selected.has(id));
}
