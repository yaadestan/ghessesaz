# Checking takes

| Recogniser | Mean match on 63 takes | Time per take |
| --- | --- | --- |
| Whisper | 94.3 % | about 10 s, GPU |
| TinyASR `fa` | 97.8 % | 0.16 s, CPU |
| TinyASR `en-fa` | 96.8 % | |

- A higher match means fewer false alarms, not that every mispronunciation is caught.
- The recogniser does not hear tone, hiss or a changed pitch. Those are measured (`domain/audio/acoustics.ts`) or left to the listener.
- Detecting emotion was considered (emotion2vec): its accuracy for Persian is unknown. Comparing pitch, loudness and speed with an approved clip looks more promising.
