//! What the story studio needs of Pokka: encode a reference clip, speak a text with it. On WebGPU when the browser has it.

use pokka_core::{
    apply_edge_fade, chunking::default_max_tokens, mimi::MimiEncoder, trim_chunk_silence, GenParams, PokkaFrontend, PokkaModel,
    WgpuEngine,
};
use wasm_bindgen::prelude::*;

const LANGUAGE: &str = "fa";
/// A mark that is always a token of its own. Behind it, the space at the start of a text is kept.
const MARK: &str = "،";
const SPACE: &str = "Ġ";
const RATE: usize = 24_000;
const EDGE_FADE: usize = 120;
const LATENT_SIZE: usize = 32;
const GPU_TOKENS: usize = 1024;

fn error(message: impl Into<String>) -> JsValue {
    JsValue::from_str(&message.into())
}

#[wasm_bindgen]
pub struct Speaker {
    model: PokkaModel,
    encoder: MimiEncoder,
    frontend: PokkaFrontend,
    gpu: Option<WgpuEngine>,
}

#[wasm_bindgen]
impl Speaker {
    #[wasm_bindgen(constructor)]
    pub fn new(config: &str, weights: &[u8], tokenizer: &str) -> Result<Speaker, JsValue> {
        Ok(Speaker {
            encoder: MimiEncoder::from_bytes(weights).map_err(error)?,
            model: PokkaModel::from_bytes(config, weights, true).map_err(error)?,
            frontend: PokkaFrontend::from_tokenizer_json(tokenizer).map_err(error)?,
            gpu: None,
        })
    }

    /// Moves the work to the graphics card and returns its name.
    pub async fn use_gpu(&mut self) -> Result<String, JsValue> {
        let gpu = WgpuEngine::new_async(&self.model, GPU_TOKENS).await.map_err(error)?;
        let name = gpu.adapter_name.clone();
        self.gpu = Some(gpu);
        Ok(name)
    }

    /// The voice of a clip (24 kHz mono), as latents to give to `speak`.
    pub fn encode_voice(&self, samples: &[f32]) -> Result<Vec<f32>, JsValue> {
        self.encoder.encode(samples).map_err(error)
    }

    /// 24 kHz mono sound of the text.
    pub async fn speak(&self, text: String, voice: Vec<f32>, temperature: f32, seed: u32, pause: f32) -> Result<Vec<f32>, JsValue> {
        let frames = voice.len() / LATENT_SIZE;
        let chunks = self.frontend.split_text_for_tts(&text, LANGUAGE, None, default_max_tokens(LANGUAGE));
        let defaults = &self.model.config.defaults;
        let mut sound: Vec<f32> = Vec::new();
        for (index, (chunk, _)) in chunks.iter().enumerate() {
            if index > 0 {
                sound.resize(sound.len() + (pause * RATE as f32) as usize, 0.0);
            }
            let tokens = self.tokens(chunk);
            let params = GenParams {
                temp: temperature,
                eos_threshold: defaults.eos_threshold,
                steps_after_eos: defaults.steps_after_eos,
                min_steps_before_eos: defaults.min_steps_before_eos,
                seed: seed as u64 + index as u64,
                ..GenParams::default()
            };
            let raw = match &self.gpu {
                Some(gpu) => {
                    let mut pcm = Vec::new();
                    gpu.stream_tokens_async(&self.model, &tokens, &voice, frames, &params, None, |part| pcm.extend_from_slice(part))
                        .await
                        .map_err(error)?;
                    pcm
                }
                None => self.model.synthesize_tokens(&tokens, &voice, frames, &params, None).0,
            };
            let mut spoken = trim_chunk_silence(&raw);
            apply_edge_fade(&mut spoken, EDGE_FADE);
            sound.extend_from_slice(&spoken);
        }
        Ok(sound)
    }
}

impl Speaker {
    /// Pokka reads phoneme tokens (`<en:k>`, `<fr:e>`) in English and French texts only. Here they may stand between Persian words.
    fn tokens(&self, text: &str) -> Vec<u32> {
        let mut tokens = Vec::new();
        // The frontend drops the spaces at both ends of a text. They tell where a word begins: without them a word in phonemes
        // sticks to the one before it, and the one after it falls apart into letters. The same as in engine/ghessesaz_engine/speech.py.
        let add_words = |tokens: &mut Vec<u32>, part: &str| {
            let words = part.trim();
            let spaced = part.starts_with(char::is_whitespace) && !tokens.is_empty();
            if !words.is_empty() || tokens.is_empty() {
                // Every call starts with the token of the language, which belongs only at the beginning.
                if spaced {
                    tokens.extend_from_slice(&self.frontend.encode(LANGUAGE, &format!("{MARK} {words}"), None)[2..]);
                } else {
                    tokens.extend_from_slice(&self.frontend.encode(LANGUAGE, words, None)[usize::from(!tokens.is_empty())..]);
                }
            }
            if part.ends_with(char::is_whitespace) {
                tokens.extend(self.frontend.tokenizer.token_to_id(SPACE));
            }
        };
        if self.first_phoneme(text).is_none() {
            return self.frontend.encode(LANGUAGE, text, None);
        }
        let mut rest = text;
        while let Some((start, end, id)) = self.first_phoneme(rest) {
            if start > 0 || tokens.is_empty() {
                add_words(&mut tokens, &rest[..start]);
            }
            tokens.push(id);
            rest = &rest[end..];
        }
        if !rest.is_empty() || tokens.is_empty() {
            add_words(&mut tokens, rest);
        }
        tokens
    }

    /// Where the first phoneme token of the text starts and ends, and its number.
    fn first_phoneme(&self, text: &str) -> Option<(usize, usize, u32)> {
        text.match_indices('<').find_map(|(start, _)| {
            let end = start + text[start..].find('>')? + 1;
            let token = &text[start..end];
            let is_phoneme = token.starts_with("<en:") || token.starts_with("<fr:");
            Some((start, end, self.frontend.tokenizer.token_to_id(token).filter(|_| is_phoneme)?))
        })
    }
}
