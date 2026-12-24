"""Pokka on the processor."""

from __future__ import annotations

import re
import threading
from pathlib import Path
from typing import Protocol

import numpy as np

LANGUAGE = "fa"
LATENT_SIZE = 32


class Speaker(Protocol):
    def encode_voice(self, clip: np.ndarray) -> np.ndarray: ...
    def speak(self, text: str, voice: np.ndarray, seed: int, temperature: float, pause: float) -> np.ndarray: ...


PHONEME = re.compile(r"(<(?:en|fr):[^<>\s]{1,2}>)")


class PhonemeFrontend:
    """Pokka reads phoneme tokens (`<en:k>`, `<fr:e>`) only in English and French. Here they may stand between Persian words."""

    def __init__(self, frontend):
        self._frontend = frontend

    def encode(self, language: str, text: str, **options) -> list[int]:
        tokens: list[int] = []
        for part in PHONEME.split(text):
            number = self._frontend.tokenizer.token_to_id(part) if PHONEME.fullmatch(part) else None
            if number is not None and tokens:
                tokens.append(number)
            elif part or not tokens:
                encoded = self._frontend.encode(language, part, **options)
                # Every call starts with the token of the language, which belongs only at the beginning.
                tokens += encoded[1:] if tokens else encoded
        return tokens


class PokkaSpeaker:
    """Loads on the first call. One call at a time: Pokka already uses all the cores."""

    def __init__(self, directory: Path):
        self._directory = directory
        self._lock = threading.Lock()
        self._model = None

    def _loaded(self):
        if self._model is None:
            from pokka import PokkaTTS

            self._model = PokkaTTS.from_pretrained(str(self._directory), backend="cpu")
            self._model.frontend = PhonemeFrontend(self._model.frontend)
        return self._model

    def encode_voice(self, clip: np.ndarray) -> np.ndarray:
        with self._lock:
            return np.asarray(self._loaded().encode_voice(clip), np.float32)

    def speak(self, text: str, voice: np.ndarray, seed: int, temperature: float, pause: float) -> np.ndarray:
        with self._lock:
            sound, _ = self._loaded().generate(text, LANGUAGE, voice=voice, temp=temperature, seed=seed, pause_seconds=pause)
        return np.asarray(sound, np.float32)
