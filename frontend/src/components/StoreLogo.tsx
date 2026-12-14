import { storeLogoUrl } from '../lib/storeLogos'

export function StoreLogo({
  name,
  logoKey,
  logoUrl,
  size = 40,
}: {
  name: string
  logoKey?: string | null
  logoUrl?: string | null
  size?: number
}) {
  const src = storeLogoUrl(logoKey, name, logoUrl)
  return (
    <img
      className="store-logo"
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      style={{ width: size, height: size }}
    />
  )
}
