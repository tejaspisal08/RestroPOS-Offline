// Devanagari (Hindi, Marathi) → plain Latin letters, for thermal printers driven with
// ESC/POS: they only print ASCII here, so "दाल तड़का" would come out as "???? ?????".
// Readable rather than scholarly: "दाल तड़का" → "Daal Tadkaa", "टेबल 1" → "Tebal 1".

const VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai',
  'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ॲ': 'a', 'ऍ': 'e',
}
const MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai',
  'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
}
const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
}
/** Consonant + nukta (़): the sounds borrowed from Persian/English, and ड़ ढ़ */
const NUKTA: Record<string, string> = { 'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'd', 'ढ': 'rh', 'फ': 'f', 'य': 'y' }
const SIGNS: Record<string, string> = { 'ं': 'n', 'ँ': 'n', 'ः': 'h', '।': '.', '॥': '.' }
const NUKTA_SIGN = '़'
const VIRAMA = '्'

/** text: Latin letters. vowel: ends in a vowel sound. schwa: a bare consonant whose own "a" is still to be decided */
type Syllable = { text: string; consonant: boolean; vowel: boolean; schwa: boolean }

/** One word of Devanagari → Latin, dropping the silent "a" the way Hindi/Marathi speakers do */
function word(w: string): string {
  const chars = [...w.normalize('NFD')]
  const out: Syllable[] = []
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!
    if (CONSONANTS[c]) {
      let text = CONSONANTS[c]!
      if (chars[i + 1] === NUKTA_SIGN) {
        text = NUKTA[c] ?? text
        i++
      }
      const next = chars[i + 1]
      if (next === VIRAMA) {
        out.push({ text, consonant: true, vowel: false, schwa: false })
        i++
      } else if (next && MATRAS[next]) {
        out.push({ text: text + MATRAS[next], consonant: true, vowel: true, schwa: false })
        i++
      } else {
        out.push({ text, consonant: true, vowel: false, schwa: true })
      }
    } else if (VOWELS[c]) out.push({ text: VOWELS[c]!, consonant: false, vowel: true, schwa: false })
    else if (SIGNS[c]) out.push({ text: SIGNS[c]!, consonant: false, vowel: false, schwa: false })
    else if (c >= '०' && c <= '९') out.push({ text: String(c.charCodeAt(0) - 0x966), consonant: false, vowel: false, schwa: false })
    else if (c !== NUKTA_SIGN && c !== VIRAMA) out.push({ text: c, consonant: false, vowel: false, schwa: false })
  }
  // A bare consonant's "a" is silent at the end of a word (टेबल → tebal), and between a
  // vowel sound and a consonant with its own vowel sign (तड़का → tadkaa, not tadakaa)
  const parts: string[] = []
  for (let k = 0; k < out.length; k++) {
    const s = out[k]!
    if (!s.schwa) {
      parts.push(s.text)
      continue
    }
    const last = k === out.length - 1
    const next = out[k + 1]
    const silent = (last && out.length > 1) || (k > 0 && out[k - 1]!.vowel && !!next?.consonant && next.vowel)
    parts.push(silent ? s.text : `${s.text}a`)
    s.vowel = !silent
  }
  return parts.join('')
}

const DEVANAGARI = /[ऀ-ॿ]+/g

/** Replaces every run of Devanagari with Latin letters, capitalised like a name */
export function transliterate(text: string): string {
  return text.replace(DEVANAGARI, (run) => {
    const latin = word(run)
    return latin.charAt(0).toUpperCase() + latin.slice(1)
  })
}
