/**
 * What AI agents see over MCP: the tools, the guide and the prompts, defined once here. The build writes them into mcp.json,
 * which the engine serves; the page runs the tools (run.ts). Only relative imports: vite.config.ts loads this file too.
 */
import { STOCK_VOICE_IDS } from '../../domain/casting/stockVoices'
import { PRESETS } from '../../domain/production/effects'
import { COMPLAINTS } from '../../domain/production/revision'
import { REST_STYLES } from '../../domain/prosody/style'
import { DEFAULT_WISHES } from '../../domain/story/promptWishes'
import { MOOD_IDS, MOODS } from '../../domain/story/mood'
import { scriptPrompt } from '../../domain/story/scriptPrompt'
import { PHONEMES } from '../../domain/text/phonemes'
import type { Schema } from './schema'

export interface Tool {
  name: string
  title: string
  description: string
  /** What the page says while an agent uses it. */
  fa: string
  inputSchema: Schema
  /** Answered by the engine, also without a page. */
  engine?: boolean
  /** Arguments that name a file of the user, by the kind that may be read. */
  files?: Record<string, 'audio' | 'backup'>
  /** It puts a file into the export folder. */
  writes?: boolean
  readOnly?: boolean
}

const text = (description: string, more: Partial<Schema> = {}): Schema => ({ type: 'string', description, ...more })
const number = (description: string, minimum: number, maximum: number): Schema => ({ type: 'number', description, minimum, maximum })
const integer = (description: string, minimum: number, maximum: number): Schema => ({ type: 'integer', description, minimum, maximum })
const flag = (description: string): Schema => ({ type: 'boolean', description })
const one = (values: readonly string[], description: string): Schema => ({ type: 'string', enum: values, description })
const object = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({ type: 'object', properties, required, additionalProperties: false, ...(description && { description }) })
const list = (items: Schema, description: string, most = 200): Schema => ({ type: 'array', items, maxItems: most, description })

const LINE = text('A line id as story_read returns it.', { maxLength: 200 })
const LINES = list(LINE, 'Line ids as story_read returns them.')
const MOOD = one([...MOOD_IDS, ...Object.values(MOODS)], `The tone of a line: ${MOOD_IDS.map((id) => `${id} (${MOODS[id]})`).join(', ')}.`)
const PERFORMER = one(['pokka', 'elevenlabs'], 'pokka is free and local; elevenlabs costs the user credit and needs their key in the page.')
const EFFECTS = object({
  pitch: number('Semitones higher or lower.', -12, 12),
  bass: number('dB', -12, 12), middle: number('dB', -12, 12), treble: number('dB', -12, 12),
  clean: number('Noise removal.', 0, 1), hiss: number('Softens sharp «س».', 0, 1), clicks: number('Removes mouth clicks.', 0, 1), even: number('Evens loud and quiet.', 0, 1),
  echo: number('Echo.', 0, 1), room: number('Room reverb.', 0, 1),
  colour: one(['phone', 'radio', 'wall', 'robot'], 'Heard through something.'),
  reversed: flag('Played backwards.'),
}, [], 'Sound effects on a voice. An empty object removes them.')
const PRESET_NAMES = ['none', ...PRESETS.map(({ name }) => name)]

export const TOOLS: readonly Tool[] = [
  {
    name: 'studio_status', title: 'Studio status', fa: 'نگاهی به استودیو می‌اندازد', engine: true, readOnly: true,
    description: 'Whether a studio page is connected, what it has open and what runs. Call first. No cost.',
    inputSchema: object({}),
  },
  {
    name: 'studio_open', title: 'Open the studio', fa: 'استودیو را باز می‌کند', engine: true,
    description: "Opens the studio in the user's default browser. The user must then turn on the «دستیار» (assistant) switch there once; no tool can do that for them.",
    inputSchema: object({}),
  },
  {
    name: 'guide', title: 'Guide', fa: 'راهنما را می‌خواند', engine: true, readOnly: true,
    description: 'How to make a story here. Read "workflow" first, then "script" before writing one. Works without a page.',
    inputSchema: object({ topic: one(['workflow', 'writing', 'with_elevenlabs', 'script', 'script_elevenlabs', 'voices', 'pronunciation', 'quality', 'sounds_and_export', 'limits'], 'Default: workflow.') }),
  },
  {
    name: 'story_list', title: 'List stories', fa: 'فهرست قصه‌ها را می‌بیند', readOnly: true,
    description: 'The stories kept in the connected browser, newest first, and which one is open.',
    inputSchema: object({}),
  },
  {
    name: 'story_open', title: 'Open a story', fa: 'قصه‌ای را باز می‌کند',
    description: "Opens a story in the user's page. Editing tools work on the open story. Refused while lines are being made for another story.",
    inputSchema: object({ id: text('A story id from story_list.') }, ['id']),
  },
  {
    name: 'story_new', title: 'New story', fa: 'قصهٔ تازه می‌سازد', files: { backup_path: 'backup' },
    description: 'Makes a new story from a script (see guide "script"; run script_check first) or from a .ghessesaz backup file of the user, and opens it. Never changes other stories. Returns the summary, what was not understood (problems_in_the_script) and the findings per line.',
    inputSchema: object({
      script: text('The whole script, one line per entry.', { maxLength: 200_000 }),
      backup_path: text('Absolute path of a .ghessesaz backup file, instead of a script.'),
      title: text('The name of the story; default: its first line.', { maxLength: 100 }),
      ready_voices: flag('Give every character a kept character of the same name, else a ready voice of the program. Default true.'),
    }),
  },
  {
    name: 'story_delete', title: 'Delete a story', fa: 'می‌خواهد قصه‌ای را پاک کند',
    description: 'Asks the user in the page to delete a story for ever. Returns "waiting_for_user"; only the user can confirm.',
    inputSchema: object({ id: text('A story id from story_list.') }, ['id']),
  },
  {
    name: 'story_read', title: 'Read the story', fa: 'قصه را می‌خواند', readOnly: true,
    description: 'The open story: summary, characters and a page of its lines with stable ids, mood, text and whether the sound is made.',
    inputSchema: object({ offset: integer('First entry, from 0.', 0, 100_000), limit: integer('Entries in the page. Default 40.', 1, 200), ids: LINES }),
  },
  {
    name: 'story_edit', title: 'Edit the story', fa: 'متن قصه را ویرایش می‌کند',
    description: 'Applies several changes to the script as one undoable step; nothing changes when one of them is wrong. Give "expect" (the line as you read it) so that a line that changed meanwhile is not overwritten. Returns the difference and make_again: the lines whose sound is now missing (call produce). Takes of other lines are kept.',
    inputSchema: object({
      ops: list(object({
        op: one(['set', 'insert', 'delete', 'move', 'split', 'rename', 'title', 'replace_script'], 'set: change one entry. insert: add lines written as script after an entry. delete: entries. move: an entry before another. split: a line in two. rename: a character everywhere. title: rename the story. replace_script: read a whole new script (voices stay with their characters).'),
        id: LINE,
        ids: LINES,
        expect: text('set, split, delete of one line: the text it has now; refused when it differs.', { maxLength: 5000 }),
        after: text('insert: the entry to add after; "start" for the beginning; default: the end.'),
        before: text('move: the entry to put it before; default: the end.'),
        script: text('insert and replace_script: lines in the script format.', { maxLength: 200_000 }),
        speaker: text('set: who says it.', { maxLength: 40 }),
        mood: MOOD,
        text: text('set: the words. title: the new name.', { maxLength: 1000 }),
        seconds: number('set: length of a pause or a sound effect.', 0.1, 30),
        label: text('set: the Persian name of a sound or background.', { maxLength: 100 }),
        prompt: text('set: English description of a sound or background, for a sound generator.', { maxLength: 1000 }),
        at_words: text('split: the second half starts with these words of the line.'),
        from: text('rename: the old name.'),
        to: text('rename: the new name.', { maxLength: 40 }),
      }, ['op']), 'Applied in order.', 100),
    }, ['ops']),
  },
  {
    name: 'script_brief', title: 'Brief for a new story', fa: 'دستور نوشتن قصه را می‌خواند', readOnly: true,
    description: 'The exact rules for writing a new story that the program will read well: format, moods, sounds, length, audience. You write the script yourself from it, then script_check and story_new. No cost.',
    inputSchema: object({
      idea: text('What the story is about, in any language.', { maxLength: 4000 }),
      age: one(['small', 'young', 'older', 'teen', 'youth', 'adult', 'family'], 'small 3-5, young 5-8 (default), older 8-12, teen, youth, adult, family.'),
      minutes: number('About how long; about 130 spoken words a minute.', 1, 180),
      tone: one(['playful', 'bedtime', 'adventure', 'comic', 'mystery', 'scary', 'tender', 'epic'], 'Default playful.'),
      tone_wish: text('The tone in your own words, instead of tone.', { maxLength: 300 }),
      characters: integer('The most characters besides the narrator.', 1, 8),
      performer: PERFORMER,
      language: one(['spoken', 'mixed', 'written'], 'Everyday speech (default), or a bookish narrator, or all written style.'),
      narration: one(['free', 'always', 'never'], 'How much a narrator tells.'),
      ending: one(['happy', 'surprise', 'open', 'bitter'], 'Default happy.'),
      intro: one(['none', 'hook', 'classic', 'radio', 'chat', 'riddle', 'scene'], 'How the programme starts. Default hook.'),
      outro: one(['none', 'recap', 'short', 'questions', 'activity', 'sleep', 'next', 'credits'], 'How it ends. Default recap.'),
      asks: one(['none', 'few', 'many'], 'Pauses in which the narrator asks the listener something.'),
      sounds: one(['none', 'few', 'rich'], 'Sound effects and backgrounds.'),
      music: flag('Describe music for start, under the story and end. Default true.'),
      voices: flag('Describe each voice and a sample line per mood. Default true.'),
      show: text('The name of the programme.', { maxLength: 100 }),
      message: text('What the listener should take from it.', { maxLength: 500 }),
      include: text('What must be in it.', { maxLength: 500 }),
      avoid: text('What must not.', { maxLength: 500 }),
    }, ['idea']),
  },
  {
    name: 'script_check', title: 'Find the faults of a script', fa: 'متن قصه را بررسی می‌کند', readOnly: true,
    description: 'Without "script": checks the open story and gives every finding with line_id, kind, severity (error, warning, hint), reason and, where rules can propose one, a "fix" that is an op of story_edit (apply one fix per line, then check again). With "script": checks a draft without creating anything. Also returns a checklist of what only you can judge (plot, numbers, moods, silences, sounds). No cost.',
    inputSchema: object({ script: text('A draft; omit to check the open story.', { maxLength: 200_000 }), performer: PERFORMER, minutes: number('The wanted length, to have it checked.', 1, 180) }),
  },
  {
    name: 'history', title: 'Undo and redo', fa: 'برمی‌گرداند',
    description: "Undo or redo changes of the open story. The history is shared with the user's own actions. Takes (sounds) are never thrown away by it.",
    inputSchema: object({ action: one(['undo', 'redo'], 'Which way.'), steps: integer('Default 1.', 1, 50) }, ['action']),
  },
  {
    name: 'cast_read', title: 'Read the cast', fa: 'نقش‌ها و صداها را می‌بیند', readOnly: true,
    description: 'For every character: the moods it speaks, which reference clip serves each, problems of clips; plus ready voices, kept characters and library voices that can be given.',
    inputSchema: object({ character: text('Only this one.') }),
  },
  {
    name: 'cast_set', title: 'Cast voices', fa: 'به نقش‌ها صدا می‌دهد', files: { clip_path: 'audio' },
    description: 'Gives a character its voice or changes how all its lines sound. Free. Give one of gender, ready_voice, kept_character, clip_path, library_id, remove_mood, keep_as, or effects/preset/speed/steady.',
    inputSchema: object({
      character: text('The name as in the script; "*" with ready_voice "auto" casts everybody without a voice.'),
      gender: one(['man', 'woman'], 'Whether a man or a woman speaks, when the guess in cast_read is wrong or unknown. A ready voice that does not fit is replaced.'),
      ready_voice: one([...STOCK_VOICE_IDS, 'auto'], 'A ready synthetic voice as its calm clip; it replaces the other clips of the character.'),
      kept_character: text('A kept character from cast_read, with all its moods.'),
      clip_path: text('Absolute path of an audio file (3 to 5 s of clean speech) as the reference clip of a mood. Only use a voice the user has permission for.'),
      library_id: text('A library voice from cast_read, as the clip of a mood.'),
      mood: MOOD,
      remove_mood: flag('Remove the clip of this mood.'),
      keep_as: text('Keep the character with its clips in the library under this name.', { maxLength: 40 }),
      effects: EFFECTS,
      preset: one(PRESET_NAMES, 'A named set of effects; "none" removes them.'),
      speed: number('How fast all its lines are read; 1 is as made.', 0.7, 1.5),
      steady: flag('Speak every mood from the calm clip, so the voice surely stays the same.'),
    }, ['character']),
  },
  {
    name: 'cast_elevenlabs', title: 'ElevenLabs voices', fa: 'صدا با ElevenLabs می‌سازد', writes: true,
    description: 'Voices and clips made by ElevenLabs. design, record_mood, record_missing and same_voice COST the user credit: the page shows the price and only the user can confirm (the result says waiting_for_user; then call progress). choose and accept are free; listen writes an offer to a file for the user.',
    inputSchema: object({
      action: one(['design', 'choose', 'record_mood', 'record_missing', 'same_voice', 'accept', 'listen'], 'design: three new voices to choose from. choose: keep one of them and cut its clips. record_mood / record_missing: clips with the chosen voice. same_voice: the current voice acting a mood (for pokka). accept: use a same_voice result.'),
      character: text('The character.'),
      mood: MOOD,
      choice: integer('Which offer, from 0.', 0, 20),
    }, ['action', 'character']),
  },
  {
    name: 'pronunciation', title: 'Pronunciation', fa: 'تلفظ‌ها را درست می‌کند', writes: true,
    description: 'How words are said. list; set/remove: the user\'s dictionary for all stories (not undoable); here: one word in one line; test: hear words with the free local voice (writes a WAV and says what the recogniser heard); guess: IPA of a word; pace: draw one word out in the take that exists. After set or here, make the lines again with produce (mode "again").',
    inputSchema: object({
      action: one(['list', 'set', 'remove', 'here', 'test', 'guess', 'pace'], 'What to do.'),
      word: text('The word as written in the story.', { maxLength: 100 }),
      use: text('How to say it: other Persian letters, vowel marks, or IPA between slashes like /keɾm/. For "here", omit to say it as everywhere else again.', { maxLength: 200 }),
      performer: PERFORMER,
      line_id: LINE,
      occurrence: integer('Which time in the line the word stands, from 0.', 0, 50),
      text: text('test: a whole sentence to say; default: the word.', { maxLength: 300 }),
      by: number('pace: 1 is as it is, 1.6 drawn out, 0.8 faster.', 0.7, 3),
      ending: flag('pace: only the last vowel of the word, for an ezafe «ـِ» that should be heard longer.'),
    }, ['action']),
  },
  {
    name: 'settings', title: 'Settings', fa: 'تنظیم‌ها را عوض می‌کند',
    description: 'Without arguments: the settings of the story and the program. With arguments: changes them. Keys are never readable or settable.',
    inputSchema: object({
      performer: PERFORMER,
      care: one(['quick', 'careful'], 'pokka: 2 or 4 sound takes per line. careful is slower and better.'),
      speech_place: one(['engine', 'browser'], 'Where pokka runs; engine is faster.'),
      sound_maker: one(['computer', 'fal', 'elevenlabs'], 'Who makes sounds and music; computer is free and local.'),
      loudness: one(['podcast', 'night', 'mixed'], 'Of the finished file: -16 LUFS, -23 LUFS, or as mixed.'),
      author: text('Written into the files.', { maxLength: 100 }),
      studio_polish: flag('Light studio processing of every take; default on.'),
    }),
  },
  {
    name: 'produce', title: 'Make the sound of lines', fa: 'صدای قصه را می‌سازد',
    description: 'Starts making takes and returns at once; ask progress for the rest. With pokka it is free and takes a few seconds to minutes per line. With elevenlabs it COSTS credit: the page shows the price and waits for the user. Lines of one character in a row with the same mood are made as one piece.',
    inputSchema: object({
      line_ids: LINES,
      character: text('All lines of this character.'),
      mode: one(['missing', 'more', 'again'], 'missing (default): only lines without sound. more: extra takes beside the old. again: new takes, the old ones go.'),
    }),
  },
  {
    name: 'progress', title: 'Progress', fa: 'پیشرفت کار را می‌بیند', readOnly: true,
    description: 'What runs (production, sounds, ElevenLabs voices, exports), errors, and whether the page waits for the user. Can wait for the work to end.',
    inputSchema: object({ wait_seconds: integer('Wait until idle or until the user answers, at most this long. Default 0.', 0, 50), stop: flag('Stop making lines; what is made stays.') }),
  },
  {
    name: 'quality_report', title: 'Quality report', fa: 'کیفیت صداها را اندازه می‌گیرد', readOnly: true,
    description: 'Measurements of the takes in use: recognition accuracy and what was heard, hiss, noise floor, pace, pitch and drift, difference from the character\'s calm clip; the worst lines first; loudness, peak and gaps of the whole. No program can judge the acting: let the user listen.',
    inputSchema: object({ line_ids: LINES, limit: integer('Lines in the list. Default 12.', 1, 100), all: flag('Also lines with nothing wrong.') }),
  },
  {
    name: 'takes', title: 'Takes of a line', fa: 'برداشت‌ها را بررسی می‌کند',
    description: 'The takes of one line: list, choose one, remove one, complain (another take without that fault, or new ones), unpin (let the program choose), or wish (ElevenLabs only: an acting instruction and a new take; costs credit, confirmed by the user).',
    inputSchema: object({
      line_id: LINE,
      action: one(['list', 'choose', 'remove', 'complain', 'unpin', 'wish'], 'Default list.'),
      seed: integer('choose/remove: the take.', 0, 1_000_000),
      complaint: one(Object.keys(COMPLAINTS), 'slow, fast, high, low (pitch), noise, cut (start or end cut off), question (a question that sounds like a statement), acting.'),
      wish: text('How the line should be acted, in English.', { maxLength: 200 }),
    }, ['line_id']),
  },
  {
    name: 'listen', title: 'Write a listening file', fa: 'فایل شنیدن می‌سازد', writes: true,
    description: 'Writes a line, a range of lines or the whole story as it sounds now into the export folder, for the user to listen to. Returns the file path, or a running job to ask progress for.',
    inputSchema: object({ line_ids: LINES, from_id: LINE, to_id: LINE, format: one(['wav', 'mp3'], 'Default mp3.'), name: text('File name without folders.', { maxLength: 80 }) }),
  },
  {
    name: 'sounds', title: 'Sounds and music', fa: 'صدای صحنه و آهنگ می‌گذارد', files: { path: 'audio' },
    description: 'Sound effects, backgrounds and music (intro, music under the story, outro). list: what the story describes. search: the library with its built-in sounds. set: put a sound at a target, or describe it. make: generate missing ones (free on this computer; fal and elevenlabs cost money and are confirmed by the user). remove. keep: add a file to the library.',
    inputSchema: object({
      action: one(['list', 'search', 'set', 'make', 'remove', 'keep'], 'What to do.'),
      target: text('A sound or background line id, or "intro", "music", "outro".'),
      targets: list(text('A target.'), 'make: only these; default every described sound that is missing.'),
      library_id: text('set: a sound from search.'),
      path: text('set/keep: absolute path of an audio file.'),
      prompt: text('set: English description for a sound generator.', { maxLength: 1000 }),
      name: text('set/keep: Persian name.', { maxLength: 100 }),
      seconds: number('set: wanted length.', 0.5, 190),
      gain_db: number('set, music: louder or quieter than usual.', -12, 12),
      query: text('search: words, Persian or English.'),
      kind: one(['effect', 'ambience', 'music', 'voice'], 'search/keep.'),
    }, ['action']),
  },
  {
    name: 'sound_order', title: 'What to order elsewhere', fa: 'سفارش صدا را آماده می‌کند', readOnly: true,
    description: 'Before making a sound with another service (ElevenLabs): the exact v4 script with tags, voice description, stability/similarity, language, length limits and estimated credits for a character clip or a line, or the English prompt and seconds for a sound or music. No cost by itself. See guide "with_elevenlabs".',
    inputSchema: object({ for: one(['clip', 'line', 'sound'], 'What is wanted.'), character: text('clip: who.'), mood: MOOD, line_id: LINE, target: text('sound: a sound or background line id, "intro", "music" or "outro".') }, ['for']),
  },
  {
    name: 'add_sound', title: 'Take a sound into the story', fa: 'صدای آماده را به قصه می‌افزاید', files: { source: 'audio' },
    description: 'Takes a sound made elsewhere, by https link or absolute file path (audio only, up to 30 MB; no private addresses), as the clip of a mood (up to 60 s, 5 used), a take of a line (up to 120 s, chosen at once), a sound effect or background (190 s), music (600 s) or a library item. Keeps its origin as credit. Free.',
    inputSchema: object({
      source: text('https URL of the audio file itself, or an absolute path on this computer.', { maxLength: 4000 }),
      use: one(['clip', 'take', 'sound', 'library'], 'What it becomes.'),
      character: text('clip: whose.'),
      mood: MOOD,
      line_id: LINE,
      target: text('sound: a sound or background line id, "intro", "music" or "outro".'),
      name: text('Persian name of the sound.', { maxLength: 100 }),
      kind: one(['effect', 'ambience', 'music', 'voice'], 'library: what it is.'),
      origin: one(['elevenlabs', 'other'], 'Default elevenlabs; it is credited and kept in the library.'),
      credit: text('origin other: who made it.', { maxLength: 200 }),
      gain_db: number('sound, music: louder or quieter.', -12, 12),
    }, ['source', 'use']),
  },
  {
    name: 'timeline_read', title: 'Read the timeline', fa: 'تایم‌لاین را می‌بیند', readOnly: true,
    description: 'The story in time: start and length of every piece in seconds, silence before it, loudness, cuts, fades, speed, chapters, tracks and music.',
    inputSchema: object({ offset: integer('First clip.', 0, 100_000), limit: integer('Default 60.', 1, 200) }),
  },
  {
    name: 'timeline_edit', title: 'Edit the timeline', fa: 'تایم‌لاین را تنظیم می‌کند',
    description: 'Changes placing and sound of pieces and tracks as one undoable step. Nothing is generated again. The program rests at the marks of the text and draws words out by itself, and leaves 0.3 to 1 s between pieces by what is said.',
    inputSchema: object({
      clips: list(object({
        line_id: LINE,
        gap_seconds: number('Silence before it.', 0, 30),
        gain_db: number('Louder or quieter.', -36, 12),
        muted: flag('Keeps its place but is silent.'),
        cut_start: number('Seconds cut off the start.', 0, 60),
        cut_end: number('Seconds cut off the end.', 0, 60),
        fade_in: number('Seconds.', 0, 10),
        fade_out: number('Seconds.', 0, 10),
        speed: number('1 is as made.', 0.7, 1.5),
        rests: one(['story', ...REST_STYLES], 'How much this piece rests at its marks; "story" is as the whole story.'),
        chapter: text('A chapter with this name starts here; "" removes it.', { maxLength: 80 }),
        effects: EFFECTS,
        curve: list(object({ at: number('Seconds into the take.', 0, 600), gain_db: number('-36 is silence.', -36, 12) }, ['at', 'gain_db']), 'Loudness changes inside the piece; empty removes them.', 50),
        splices: list(object({ from: number('Seconds into the take.', 0, 600), to: number('End of the part that is taken out.', 0, 600), silence: number('Silence put in its place.', 0, 10) }, ['from', 'to', 'silence']), 'Parts taken out or silences let in; empty removes them.', 20),
        reset: flag('Back to the usual place and sound first.'),
      }, ['line_id']), 'Pieces.', 100),
      tracks: list(object({
        track: text('A character name, "sounds", "music" or "backgrounds".'),
        gain_db: number('Louder or quieter.', -36, 12),
        muted: flag('Silent.'),
        solo: flag('Only solo tracks are heard.'),
        speed: number('A character only.', 0.7, 1.5),
        effects: EFFECTS,
        steady: flag('A character only: every mood from the calm clip.'),
        rises: flag('Music only: comes up where nobody speaks.'),
      }, ['track']), 'Tracks.', 50),
      rests: one([...REST_STYLES], 'How much the voices rest in the whole story: "none" is as the model read it, "many" is measured. Default: natural.'),
    }),
  },
  {
    name: 'export', title: 'Export', fa: 'خروجی می‌گیرد', writes: true,
    description: 'Writes the finished story into the export folder the user chose: mp3, wav, page (read-along HTML), video (MP4 with captions), subtitles (SRT), parts (ZIP for audio editors), backup (.ghessesaz), credits. Long ones return a job; ask progress. Files are never overwritten.',
    inputSchema: object({ format: one(['mp3', 'wav', 'page', 'video', 'subtitles', 'parts', 'backup', 'credits'], 'What to write.'), name: text('File name without folders; default: the title.', { maxLength: 80 }), shape: one(['tall', 'square', 'wide'], 'video only. Default tall.') }, ['format']),
  },
]

export const INSTRUCTIONS = `Ghessesaz (قصه‌ساز) is a studio on the user's computer that turns a Persian script into an audio play with many voices. Your tools act on the story that is open in the user's browser; the user sees every change and can undo it.
Start with studio_status, then guide("workflow"). Write the script in the format of guide("script"), check it with script_check, make a story, cast it, make a few lines first, read quality_report, fix, then the rest, sounds, and export.
To write or correct text see guide "writing"; with ElevenLabs' own MCP server also connected, guide "with_elevenlabs".
Anything that costs the user money (ElevenLabs, fal) is confirmed by the user in the page, never by you. No program can judge the acting: ask the user to listen (listen writes a file) and never claim that it sounds good.`

const WORKFLOW = `# Making a story
1. studio_status. If no page is connected: ask the user to open the studio (studio_open can do that) and turn on the «دستیار» switch there.
2. Write the script (guide "script", or "script_elevenlabs" when the story is performed by ElevenLabs). script_check it and repair what it reports.
3. story_new with the script. Characters get ready voices. story_read shows lines and ids.
4. cast_read: give every character its voice (cast_set). A mood without its own clip uses the closest one; the calm clip is usually best for fear and softness.
5. produce a few lines of two characters first (line_ids), progress with wait_seconds, listen, and let the user hear the file.
6. quality_report. For a flagged line: takes (list, choose, complain), pronunciation (misread words), or story_edit (rewrite the sentence, split a long one). Make again only what changed.
7. produce the rest; progress until done; quality_report again.
8. sounds (list, make or set), timeline_edit for silences, loudness, chapters and tracks.
9. listen to the whole, tell the user what to check by ear, then export (mp3; subtitles, page, video or backup as wanted).
Use history to undo. Editing the words, mood or speaker of a line only makes that line's sound missing.`

const VOICES = `# Voices and moods
Moods: ${MOOD_IDS.map((id) => `${id} = ${MOODS[id]}`).join(', ')}.
Pokka (free, local) has no emotion control: the mood picks the reference clip and the punctuation. ElevenLabs acts English tags in square brackets.
Ready voices for cast_set: ${STOCK_VOICE_IDS.join(', ')}.`

const SOUNDS = `# Sounds, mixing and export
Script lines: "* name | seconds | English description" (effect), "& name | English description" (background, "&" alone ends it), "% شروع|زیر قصه|پایان | name | seconds | English description" (music).
Sounds come from the library (also built-in synthetic ones: sounds search), from a file of the user, or from a generator: "computer" (Stable Audio on this computer, free, a large download the user confirms, licence of Stability AI), "fal" or "elevenlabs" (cost money, the user confirms).
Every take is levelled; music sits under the voices by itself. The finished file is brought to the loudness of the settings (podcast -16 LUFS, night -23 LUFS) with peaks under -1.5 dB.
Effect presets: ${PRESET_NAMES.join('، ')}.`

const LIMITS = `# Honest limits
- No program can judge the acting, the warmth of a voice or whether a character sounds right. The measurements find misreading, hiss, wrong pace and changed pitch only. The user must listen.
- The recogniser can accept a mispronounced word and reject a right one.
- Pokka invents nothing you can instruct: change the text, the clip, the spelling, or take another take.
- The page must stay open and awake. A browser may slow down or put to sleep a tab that is hidden for long.
- The ElevenLabs calls follow the published API but have not all been run with a real key.
- Not offered to agents: entering keys, recording with the microphone, confirming payments or deletions, choosing a cover picture, searching the internet for sounds.`

const WRITING = `# Writing and correcting the text
1. New story: script_brief (age, minutes, tone, characters, sounds...). Write the script yourself exactly in the form it gives.
2. script_check with "script". Correct the draft until errors and warnings are gone or you can say why they stay. Then judge the checklist yourself: go through the plot line by line and do every sum again.
3. story_new. Look at problems_in_the_script (what was not understood) and findings.
4. An existing story: story_read, then script_check without "script". Findings carry line ids; a "fix" is an op of story_edit.
5. story_edit with all corrections in one call (one step to undo for the user), each with "expect" = the text you read, so a line the user changed meanwhile is not overwritten. Show the user the returned difference.
6. produce the lines in make_again. Takes of untouched lines stay.
Do not rewrite what the user wrote beyond the fault. Ask before changing the plot. A misread word is usually fixed with pronunciation (the written word stays), not by changing the text.`

const WITH_ELEVENLABS = `# Working with ElevenLabs' own MCP server
Two servers, two jobs:
- This server (ghessesaz): the story, the script, casting, Pokka (free, on this computer), quality, sounds, timeline, export.
- ElevenLabs' server: making speech, voices, sound effects and music in the user's ElevenLabs account. It spends the user's credits.
Economy and accuracy: speak most lines with Pokka. Use ElevenLabs only for what needs it: a mood clip that Pokka cannot act from the calm clip, a few hard lines, and sounds or music that the free maker and the library do not have well enough.
Order of steps:
1. Finish and check the text first (guide "writing"); a changed line has to be paid again.
2. Make the lines with Pokka, read quality_report, let the user listen.
3. For each thing still wanted: sound_order here (script, voice, settings, limits, estimated credits).
4. Tell the user what you want to order and what it costs, and wait for a yes. Price it with estimate_only there when that exists. This server cannot confirm spending in another one; asking is your duty. Never repeat a paid call to retry.
5. Order it there. For a mood clip, speak with the voice of the character's calm clip (copied to a voice there if needed), never a new voice.
6. add_sound here with the generation's audio link or downloaded file. For a clip read from_the_calm_clip and the warning, and let the user hear calm and new before making lines.
7. produce, quality_report, listen, export. The credit of what came from ElevenLabs is in export format "credits".
ElevenLabs can also speak a whole story inside this program (settings performer "elevenlabs"), where the page asks the user with the price.`

const phonemes = `Sounds for IPA between slashes: ${PHONEMES.map(({ ipa, letters }) => `${ipa} (${letters})`).join(', ')}.`

/** The guide topics; `knowledge` reads a file of docs/knowledge, so that what was learned by ear is not written twice. */
export function guideTopics(knowledge: (name: string) => string): Record<string, string> {
  const rules = (performer: 'pokka' | 'elevenlabs') => scriptPrompt('(your own story or idea)', { ...DEFAULT_WISHES, task: 'write', performer })
  return {
    workflow: WORKFLOW,
    writing: WRITING,
    with_elevenlabs: WITH_ELEVENLABS,
    script: `The rules the program gives to a writer. You are that writer: pass the script to script_check, then story_new. Length, audience and tone are the user's choice; change them as the user wishes.\n\n${rules('pokka')}`,
    script_elevenlabs: `The same, for a story performed by ElevenLabs (acting tags).\n\n${rules('elevenlabs')}`,
    voices: `${VOICES}\n\n${knowledge('voices')}\n${knowledge('elevenlabs')}`,
    pronunciation: `# Pronunciation\nFix a misread word with the pronunciation tool: "here" for one place, "set" for every story. Test with "test" before making lines again. ${phonemes}\n\n${knowledge('pokka')}`,
    quality: `# Quality\nquality_report: accuracy below 0.9 means the recogniser heard other words; hiss means steady noise; pace outside 0.55..2.2 means too fast or slow; pitch far from the calm clip may sound like another person.\n\n${knowledge('recognition')}\n${knowledge('pokka')}`,
    sounds_and_export: SOUNDS,
    limits: LIMITS,
  }
}

export const PROMPTS = [
  {
    name: 'make_story',
    description: 'Make a Persian audio story in the studio, from an idea to an MP3.',
    arguments: [{ name: 'idea', description: 'What the story is about, in any language.', required: true }],
    text: `Make a Persian audio story in Ghessesaz about: {idea}\nRead guide("workflow") and guide("writing") first. Keep it short unless asked otherwise, let me listen before making everything, and tell me what you could not judge.`,
  },
  {
    name: 'with_elevenlabs',
    description: "Make a story with this studio and ElevenLabs' own MCP server together, at low cost.",
    arguments: [{ name: 'idea', description: 'What the story is about, or what to improve in the open one.', required: true }],
    text: `Work on a Persian audio story with Ghessesaz and the ElevenLabs MCP server: {idea}\nRead guide("with_elevenlabs") and guide("writing") first. Use Pokka wherever it is good enough, ask me before anything that spends credits, and tell me what you could not judge.`,
  },
]

export const catalog = (version: string, knowledge: (name: string) => string) => ({ version, instructions: INSTRUCTIONS, tools: TOOLS, guide: guideTopics(knowledge), prompts: PROMPTS })
