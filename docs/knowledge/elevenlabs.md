# ElevenLabs

- Voice design: `eleven_ttv_v4`, `POST /v1/text-to-voice/design` (text of 100 to 1000 characters, charged once for the three voices; it acts tags), then `POST /v1/text-to-voice` keeps a voice.
- A description says who, «Persona:» and «Emotion:», then timbre and pace, starting with the language. Only what is wanted: words such as «reverb» or «echo» hurt the sound even after «no», and «accent» shifts the dialect. A child's voice is refused.
- Acting: `eleven_v4`, `POST /v1/text-to-speech/{voice_id}`, with free tags such as `[warmly]` right before the words. Of the settings it has only stability and similarity; no style, speed or SSML. IPA between slashes gives a pronunciation. `language_code` is `fa`.
- The tags carry the mood. Low stability and similarity make every clip another person, so they are 0.4 to 0.5 and 0.85.
- `output_format=pcm_24000` is lossless at the rate that Pokka wants; only 44.1 kHz needs the Pro plan.
- The same voice in another mood: instant clone, `POST /v1/voices/add` with at least 10 s of the clip's own voice, then `eleven_v4` with tags. The result is a new reference clip for Pokka.
- Effects: `eleven_text_to_sound_v3`, 40 credits a second. Music: `POST /v1/music`, `music_v2_5`, 3 s to 10 minutes.
- Calls from a browser are allowed (CORS) with the `xi-api-key` header.
- The free plan is for non-commercial use with attribution. Output may not be used to train models.
- It can act the whole story too: one take per segment, a second one only when the first is misread. Each character needs a voice kept in the account, and plans limit how many.
- Status: the calls follow the published API description; nobody has run them with a real key yet.
