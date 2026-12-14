const NAME_TO_KEY: Record<string, string> = {
  'aldi süd': 'aldi-sued',
  aldi: 'aldi-sued',
  edeka: 'edeka',
  rossmann: 'rossmann',
  dm: 'dm',
  toom: 'toom',
  apotheke: 'apotheke',
  getränkemarkt: 'getraenkemarkt',
  getraenkemarkt: 'getraenkemarkt',
  penny: 'penny',
  bäcker: 'baecker',
  baecker: 'baecker',
}

export function resolveLogoKey(logoKey?: string | null, name?: string | null): string | null {
  if (logoKey) return logoKey
  if (!name) return null
  return NAME_TO_KEY[name.trim().toLowerCase()] ?? null
}

export function storeLogoUrl(
  logoKey?: string | null,
  name?: string | null,
  logoUrl?: string | null,
): string {
  if (logoUrl) return logoUrl
  const key = resolveLogoKey(logoKey, name) ?? 'generic'
  if (key === 'generic') {
    return `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="20" fill="#5a6b63"/><text x="48" y="54" text-anchor="middle" font-family="system-ui,sans-serif" font-size="28" font-weight="700" fill="#fff">${(name || '?').slice(0, 1).toUpperCase()}</text></svg>`,
    )}`
  }
  return `/stores/${key}.svg`
}
