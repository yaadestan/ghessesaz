import { existsSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { guessSounds, PHONEMES, pokkaText, readIpa } from '@/domain/text/phonemes'
import { phonemeSound } from '@/ui/pronunciation/phonemeSound'

describe('the sounds of Persian', () => {
  it('has the 6 vowels and 23 consonants, each in a word that really has it', () => {
    expect(new Set(PHONEMES.map(({ ipa }) => ipa)).size).toBe(29)
    for (const { ipa, sound } of PHONEMES) expect(readIpa(sound)).toContain(ipa)
  })
  it('can be heard, every one of them', () => {
    for (const phoneme of PHONEMES) expect(existsSync(`public/${phonemeSound(phoneme)}`) && statSync(`public/${phonemeSound(phoneme)}`).size, phoneme.word).toBeGreaterThan(2000)
    expect(readdirSync('public/phonemes')).toHaveLength(PHONEMES.length)
  })
  it('reads the ways people write IPA', () => {
    expect(readIpa('kæduːje')).toEqual(['k', 'æ', 'd', 'u', 'j', 'e'])
    expect(readIpa('ʧaj')).toEqual(['tʃ', 'æ', 'j'])
    expect(readIpa('qofl')).toEqual(['ɢ', 'o', 'f', 'l'])
    expect(readIpa('wθ')).toBeUndefined()
    expect(readIpa('')).toBeUndefined()
  })
  it('gives Pokka its tokens and leaves the rest', () => {
    expect(pokkaText('یه /ɢofl/ بود')).toBe('یه ق<fr:o><en:f><en:l> بود')
    expect(pokkaText('الف/ب و /wθ/')).toBe('الف/ب و /wθ/')
  })
  it('guesses the sounds that the letters and marks show', () => {
    const guesses = { کَدوی: 'kæduj', شیر: 'ʃir', آب: 'ɒb', خانه: 'xɒne', یَخ: 'jæx', بَرّه: 'bærre', اِژدِها: 'eʒdehɒ', او: 'u', گاو: 'ɡɒv', هَوا: 'hævɒ', گربه: 'ɡrbe' }
    for (const [word, sounds] of Object.entries(guesses)) expect(guessSounds(word).join(''), word).toBe(sounds)
  })
})
