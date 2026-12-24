# ElevenLabs

- Voice design: `eleven_ttv_v3`, `POST /v1/text-to-voice/design` (description of 20 to 1000 characters, text of 100 to 1000), then `POST /v1/text-to-voice` keeps a voice.
- Acting: `eleven_v4`, `POST /v1/text-to-speech/{voice_id}`, with tags such as `[warmly]`.
- Calls from a browser are allowed (CORS) with the `xi-api-key` header.
- The free plan is for non-commercial use with attribution. Output may not be used to train models.
- It can act the whole story too: one take per segment, a second one only when the first is misread. Each character needs a voice kept in the account, and plans limit how many.
- Status: the calls follow the published API description; nobody has run them with a real key yet.
