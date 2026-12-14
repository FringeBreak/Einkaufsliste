import type { Unit } from '../types'

const WORD_NUMBERS: Record<string, string> = {
  ein: '1',
  eine: '1',
  einen: '1',
  eins: '1',
  zwei: '2',
  drei: '3',
  vier: '4',
  fünf: '5',
  funf: '5',
  sechs: '6',
  sieben: '7',
  acht: '8',
  neun: '9',
  zehn: '10',
  elf: '11',
  zwölf: '12',
  zwolf: '12',
  halb: '0.5',
}

const UNIT_ALIASES: { unit: Unit; patterns: RegExp[] }[] = [
  { unit: 'kg', patterns: [/\bkilogramm\b/i, /\bkilo\b/i, /\bkg\b/i] },
  { unit: 'g', patterns: [/\bgramm\b/i, /\bg\b/i] },
  { unit: 'l', patterns: [/\bliter\b/i, /\blitre\b/i, /\bl\b/i] },
  { unit: 'ml', patterns: [/\bmilliliter\b/i, /\bml\b/i] },
  { unit: 'packung', patterns: [/\bpackungen\b/i, /\bpackung\b/i, /\bpack\b/i] },
  { unit: 'flasche', patterns: [/\bflaschen\b/i, /\bflasche\b/i] },
  { unit: 'dose', patterns: [/\bdosen\b/i, /\bdose\b/i] },
  { unit: 'beutel', patterns: [/\bbeutel\b/i] },
  { unit: 'bund', patterns: [/\bbund\b/i] },
  { unit: 'rolle', patterns: [/\brollen\b/i, /\brolle\b/i] },
  { unit: 'paar', patterns: [/\bpaar\b/i] },
  { unit: 'stueck', patterns: [/\bstück\b/i, /\bstueck\b/i, /\bstk\b/i] },
]

export interface ParsedVoiceItem {
  raw: string
  name: string
  quantity: string
  unit: Unit
  ambiguous: boolean
  notes?: string
}

function stripUnit(text: string, unit: Unit): string {
  const entry = UNIT_ALIASES.find((u) => u.unit === unit)
  let out = text
  for (const re of entry?.patterns ?? []) {
    out = out.replace(re, ' ')
  }
  return out.replace(/\s+/g, ' ').trim()
}

/** Parse a German spoken shopping phrase into draft item fields. */
export function parseGermanVoice(transcript: string): ParsedVoiceItem {
  const raw = transcript.trim().replace(/\s+/g, ' ')
  if (!raw) {
    return { raw, name: '', quantity: '1', unit: 'stueck', ambiguous: true }
  }

  let working = raw
    .replace(/^(ich\s+)?(brauche|bräuchte|brauch|nehme|nimm|kauf|kaufe|füge|hinzufügen)\s+/i, '')
    .replace(/\bbitte\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  let unit: Unit = 'stueck'
  for (const entry of UNIT_ALIASES) {
    if (entry.patterns.some((re) => re.test(working))) {
      unit = entry.unit
      break
    }
  }

  let quantity = '1'
  const digitMatch = working.match(/^(\d+(?:[.,]\d+)?)\s+/)
  const wordMatch = working.match(/^([a-zäöüß]+)\s+/i)
  if (digitMatch) {
    quantity = digitMatch[1].replace(',', '.')
    working = working.slice(digitMatch[0].length).trim()
  } else if (wordMatch && WORD_NUMBERS[wordMatch[1].toLowerCase()]) {
    quantity = WORD_NUMBERS[wordMatch[1].toLowerCase()]
    working = working.slice(wordMatch[0].length).trim()
  }

  working = stripUnit(working, unit)
  // common "Milch bitte" leftovers
  working = working.replace(/^(an|von|für)\s+/i, '').trim()

  const name = working.replace(/^[\s,.-]+|[\s,.-]+$/g, '')
  const ambiguous = name.length < 2

  return {
    raw,
    name: name ? name.charAt(0).toUpperCase() + name.slice(1) : '',
    quantity,
    unit,
    ambiguous,
  }
}

export function speechRecognitionSupported(): boolean {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition)
}

export function createSpeechRecognition(): SpeechRecognition | null {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Ctor) return null
  const rec = new Ctor()
  rec.lang = 'de-DE'
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 3
  return rec
}
