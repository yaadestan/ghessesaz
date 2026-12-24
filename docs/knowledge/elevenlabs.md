# ElevenLabs

Facts from the official docs and `https://api.elevenlabs.io/openapi.json`, read on 2026-12-24. **Nobody has run these calls with a real key yet.**

## Voices and acting

- Voice design: `eleven_ttv_v4`, `POST /v1/text-to-voice/design` (text of 100 to 1000 characters, charged once for the three voices; it acts tags), then `POST /v1/text-to-voice` keeps a voice.
- A description says who, «Persona:» and «Emotion:», then timbre and pace, starting with the language. Only what is wanted: words such as «reverb» or «echo» hurt the sound even after «no», and «accent» shifts the dialect. A child's voice is refused.
- Acting: `eleven_v4`, `POST /v1/text-to-speech/{voice_id}`, with free tags such as `[warmly]` right before the words. Of the settings it has only stability and similarity; no style, speed or SSML. IPA between slashes gives a pronunciation. `language_code` is `fa`.
- The tags carry the mood. Low stability and similarity make every clip another person, so they are 0.4 to 0.5 and 0.85.
- `output_format=pcm_24000` is lossless at the rate that Pokka wants; only 44.1 kHz needs the Pro plan.
- The same voice in another mood: instant clone, `POST /v1/voices/add` with at least 10 s of the clip's own voice, then `eleven_v4` with tags. The result is a new reference clip for Pokka. A clone takes a voice slot.
- It can act the whole story too: one take per segment, a second one only when the first is misread.

## Pokka and ElevenLabs in one story

- Pokka speaks; single lines are acted by ElevenLabs and kept as further takes (`Take.by`), standing in for the clip Pokka would use. They are used only when chosen, so undo gives back the Pokka take, and making a line again does not discard them.
- The same person: the character's studio voice only when the clip came from it, else an instant clone of the clip.
- v4 costs $0.08 per 1000 characters on the API price list; the free plan counts 10,000 characters as 10,000 credits, so the page calls one character one unit.

## Ready voices

- Own: `GET /v2/voices`. Shared library: `GET /v1/shared-voices` (search, language, gender, age, use_cases), then `POST /v1/voices/add/{public_user_id}/{voice_id}`. The list gives `notice_period` and `preview_url`. Library voices are not for the free plan's API.

## On recordings

- Voice changer: `POST /v1/voice-changer/{voice_id}` with `eleven_voice_changer_v2` (without a model the English-only one is used). Persian is **not** in its documented language list. At most 5 minutes.
- Voice isolator: `POST /v1/audio-isolation`; 1000 credits a minute.
- Speech to text: `POST /v1/speech-to-text`, `scribe_v3`, $0.20 an hour of sound. Used only to hear one take again when asked.

## Talk between speakers

- `POST /v1/text-to-dialogue/with-timestamps` takes `eleven_v4`; `inputs` of `{text, voice_id}`, at most 10 voices, best under 2000 characters. `voice_segments` name the input they come from, so the sound is cut back into one take per line. It also has `audio_effects` (phone, rooms, distance); not used, the program shapes places itself.

## Effects and music

- `POST /v1/sound-generation`: `eleven_text_to_sound_v3` (v2 is removed on 2027-03-01), `loop`, `duration_seconds` 0.5 to 30, `prompt_influence` 0 to 1. One sound a request, so versions are several paid requests. 40 credits a second.
- The API has **no** searchable library of ready effects.
- `POST /v1/music`: `music_v2_5` (`music_v1` is removed on 2027-01-31), 3 s to 10 minutes, `force_instrumental`, `generation_mode: loop`; $0.15 a minute. `composition_plan` (sections; `/v1/music/plan` is free) is not used: intro, background and outro are short and said in the prompt.

## Not used

- Pronunciation dictionaries: the docs do not say that v4 applies them. The program respells words itself, and v4 takes IPA between slashes.
- Dubbing, image, video, agents.

## Errors, prices, terms

- Errors: `{detail: {type, code, message}}`; 402 is out of credits, 429 is `rate_limit_exceeded` or `concurrent_limit_exceeded`.
- Calls from a browser are allowed (CORS) with the `xi-api-key` header.
- API price list (<https://elevenlabs.io/pricing/api>): v4 $0.08 per 1000 characters; effects, voice changer and isolator $0.12 a minute; music $0.15 a minute; Scribe $0.20 an hour.
- The free plan is for non-commercial use with attribution. Output may not be used to train models.
