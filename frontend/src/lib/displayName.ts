/** Capitalize first letter for display (German locale). Does not mutate stored names. */
export function displayItemName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return name
  return trimmed.charAt(0).toLocaleUpperCase('de-DE') + trimmed.slice(1)
}
