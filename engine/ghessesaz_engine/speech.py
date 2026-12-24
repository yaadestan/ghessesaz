"""Pokka on the processor."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Protocol

import numpy as np

LANGUAGE = "fa"
LATENT_SIZE = 32


class Speaker(Protocol):
    def encode_voice(self, clip: np.ndarray) -> np.ndarray: ...
    def speak(self, text: str, voice: np.ndarray, seed: int, temperature: float, pause: float) -> np.ndarray: ...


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
        return self._model

    def encode_voice(self, clip: np.ndarray) -> np.ndarray:
        with self._lock:
            return np.asarray(self._loaded().encode_voice(clip), np.float32)

    def speak(self, text: str, voice: np.ndarray, seed: int, temperature: float, pause: float) -> np.ndarray:
        with self._lock:
            sound, _ = self._loaded().generate(text, LANGUAGE, voice=voice, temp=temperature, seed=seed, pause_seconds=pause)
        return np.asarray(sound, np.float32)
