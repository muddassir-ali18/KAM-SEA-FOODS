const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export function compareByName(a, b, nameKey = 'name') {
  const aName = (a?.[nameKey] ?? '').trim();
  const bName = (b?.[nameKey] ?? '').trim();
  return collator.compare(aName, bName);
}

export function sortByName(items, nameKey = 'name') {
  if (!Array.isArray(items)) return [];
  return [...items].sort((a, b) => compareByName(a, b, nameKey));
}
