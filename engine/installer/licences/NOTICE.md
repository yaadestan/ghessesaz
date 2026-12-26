# Licences and credits

قصه‌ساز (Ghessesaz) is free software under Apache-2.0; its code is at https://github.com/yaadestan/ghessesaz.

The full installer (`ghessesaz-windows-setup-offline.exe`) also carries the models below. Because the TinyASR files are
GPL-3.0-or-later, that installer as a whole is distributed under the terms of GPL-3.0 (`GPL-3.0.txt`). The small
installer does not carry them: the program downloads them from their authors. The models are unchanged.

| Files in `models/` | By | Licence |
| --- | --- | --- |
| `pokka/` | Pokka 1.0, Copyright 2026 Ben Gubler, https://huggingface.co/bgub/pokka | Apache-2.0 (`Apache-2.0.txt`); voices in `pokka-voices.md` |
| inside `pokka/model.safetensors` | Mimi by Kyutai, https://huggingface.co/kyutai/mimi; reduced to 16 bit in Pokka | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |
| `tinyasr/tinyasr.wasm`, `tinyasr/fa.tzf.gz` | TinyASR by Telegram and dkaraush, https://huggingface.co/TelegramMessenger/TinyASR; the model learned mainly from YODAS (CC BY 3.0, https://creativecommons.org/licenses/by/3.0/) | GPL-3.0-or-later (`GPL-3.0.txt`) |
| `tinyasr/silero_vad.onnx.gz` | Silero VAD, https://github.com/snakers4/silero-vad | MIT (`silero-vad-MIT.txt`) |
| `wespeaker/voice.onnx` | ResNet34-LM of WeSpeaker (Wang et al., ICASSP 2023), https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM, trained on VoxCeleb | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |

The ready voices of the page are synthetic: Pokka spoke Persian with its own voices, and the sound was cleaned. Three of
them come from voices under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/): `woman` from `it` and `wolf` from
`pl` (FLEURS-R by Google), and `grandmother` from `hi` (SYSPIN by IISc). The others come from CC0 voices. The table in
`pokka-voices.md` names every source.

## Source code of the GPL parts

- `tinyasr.wasm`: the file `tinyasr-source.tar.gz` of the same release as the installer, or
  https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b (build: `web/build.sh`).
- `fa.tzf.gz`: the full-precision checkpoint in `checkpoints/float32/fa/` and the training code in `train/` of
  https://huggingface.co/TelegramMessenger/TinyASR/tree/7a22af6ecb5b28aab96afb92be6b528b079a4d7d
