import { GENDERS, named, type Gender } from '../casting/gender'
import { literal } from '../text/pattern'

/** What is known about a voice, for people to read and for the program to find who it suits. */
export interface VoiceCard {
  name?: string
  gender?: Gender
  /** «جوان», «میان‌سال», «پیر» or anything else. */
  age?: string
  /** Characters that it suits. «زن» or «مرد» among them: anyone of that gender. */
  roles?: string[]
  about?: string
}

const GENDER_WORDS: Record<Gender, RegExp> = { woman: /^(?:زن|زنان|زنانه|خانم|خانم‌?ها|wom[ae]n|females?)$/iu, man: /^(?:مرد|مردان|مردانه|آقا|آقایان|m[ae]n|males?)$/iu }
/** The gender that a word means, as in a card or the name of a folder. */
export const genderNamed = (word: string) => (Object.keys(GENDER_WORDS) as Gender[]).find((gender) => GENDER_WORDS[gender].test(word.trim()))

const FILE = /^(?:[کك]ارت|card)\.txt$/iu
export const isCardFile = (path: string) => FILE.test(path.split('/').at(-1)!.normalize('NFC'))

const FIELDS: Record<string, keyof VoiceCard> = { نام: 'name', name: 'name', جنسیت: 'gender', gender: 'gender', سن: 'age', age: 'age', 'نقش‌ها': 'roles', نقشها: 'roles', نقش: 'roles', roles: 'roles', توضیح: 'about', about: 'about' }

/** Reads a card: a line for each thing, as «جنسیت: زن». Lines that it does not know are left alone. */
export function readCard(text: string): VoiceCard {
  const card: VoiceCard = {}
  for (const line of text.replace(/^\uFEFF/u, '').normalize('NFC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').split(/\r?\n/u)) {
    const said = /^(?<field>[^:：]+)[:：](?<value>.+)$/u.exec(line)?.groups
    const field = said && FIELDS[said.field!.trim().toLowerCase()]
    const value = said?.value!.trim()
    if (!field || !value) continue
    if (field === 'gender') card.gender = genderNamed(value)
    else if (field === 'roles') card.roles = value.split(/[،,]/u).map((role) => role.trim()).filter(Boolean)
    else card[field] = value
  }
  return card
}

/** A card as text, that `readCard` understands. */
export const writeCard = ({ name, gender, age, roles, about }: VoiceCard) =>
  Object.entries({ نام: name, جنسیت: gender && GENDERS[gender], سن: age, 'نقش‌ها': roles?.join('، '), توضیح: about })
    .flatMap(([field, value]) => (value ? [`${field}: ${value}`] : []))
    .join('\n')

/** The card in one line: «زن، میان‌سال». */
export const cardLine = ({ gender, age }: VoiceCard) => [gender && GENDERS[gender], age].filter(Boolean).join('، ')

/** How well a voice suits a character, by its card: 2 for its role, 1 for its gender, 0 for not known. */
export function suits({ gender: said, roles = [] }: VoiceCard, character: string, wanted?: Gender): number {
  const gender = said ?? roles.map(genderNamed).find(Boolean)
  if (gender && wanted && gender !== wanted) return 0
  if (roles.some((role) => !genderNamed(role) && named(literal(role)).test(character))) return 2
  return gender && gender === wanted && (!roles.length || roles.some((role) => genderNamed(role) === gender)) ? 1 : 0
}
