/** Bundled grocery motifs — only used when the product name clearly matches. */

import tomato from '../assets/themes/integrated/tomato.jpg'
import lemon from '../assets/themes/integrated/lemon.jpg'
import spinach from '../assets/themes/integrated/spinach.jpg'
import milk from '../assets/themes/integrated/milk.jpg'
import milkSq from '../assets/themes/integrated/milk-sq.jpg'
import salmon from '../assets/themes/integrated/salmon.jpg'
import cheese from '../assets/themes/integrated/cheese.jpg'
import eggs from '../assets/themes/integrated/eggs.jpg'
import pepper from '../assets/themes/integrated/pepper.jpg'
import pasta from '../assets/themes/integrated/pasta.jpg'
import placeholder from '../assets/themes/integrated/placeholder.svg'

const MOTIFS = {
  tomato,
  lemon,
  spinach,
  milk,
  milkSq,
  salmon,
  cheese,
  eggs,
  pepper,
  pasta,
  placeholder,
} as const

/** Strict keywords only — never map unrelated groceries to a random food photo. */
const KEYWORD_MAP: { re: RegExp; src: string }[] = [
  { re: /\b(vollmilch|milch|joghurt|quark|sahne|haferdrink|milchprodukt)/i, src: MOTIFS.milk },
  { re: /\b(eier|ei)\b/i, src: MOTIFS.eggs },
  { re: /\b(lachs|lachsfilet|forelle|fischfilet)\b/i, src: MOTIFS.salmon },
  { re: /\b(käse|kaese|gouda|emmentaler|butterkäse)\b/i, src: MOTIFS.cheese },
  { re: /\b(strauchtomaten|tomaten|tomate)\b/i, src: MOTIFS.tomato },
  { re: /\b(zitronen|zitrone|limetten|limette)\b/i, src: MOTIFS.lemon },
  { re: /\b(spinat)\b/i, src: MOTIFS.spinach },
  { re: /\b(paprika|peperoni)\b/i, src: MOTIFS.pepper },
  { re: /\b(spaghetti|nudeln|pasta|macaroni)\b/i, src: MOTIFS.pasta },
]

/**
 * Resolve card media.
 * 1) Prefer real product image_url when present
 * 2) Else strict keyword motif
 * 3) Else neutral placeholder (never a mismatched food photo)
 */
export function motifForItem(
  name: string,
  opts?: { square?: boolean; imageUrl?: string | null },
): string {
  const remote = opts?.imageUrl?.trim()
  if (remote) return remote

  for (const row of KEYWORD_MAP) {
    if (row.re.test(name)) {
      if (opts?.square && row.src === MOTIFS.milk) return MOTIFS.milkSq
      return row.src
    }
  }
  return MOTIFS.placeholder
}

export const THEME_MOTIF_URLS = MOTIFS
