"""Who is speaking: a sound as a direction in space, near those of the same voice.

ResNet34 of WeSpeaker (https://github.com/wenet-e2e/wespeaker), trained on VoxCeleb; the model is CC BY 4.0.
"""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Protocol

import numpy as np

from .sounds import resampled

_RATE = 16_000
_FRAME, _STEP, _SIZE = 400, 160, 512  # samples: 25 ms, 10 ms, and the length of the spectrum
_BANDS = 80
_SHORTEST = _FRAME + 20 * _STEP


class VoicePrinter(Protocol):
    def print(self, sound: np.ndarray, rate: int) -> np.ndarray: ...


def _mel(hertz):
    return 1127 * np.log1p(np.asarray(hertz) / 700)


def _bands() -> np.ndarray:
    edges = np.linspace(_mel(20), _mel(_RATE / 2), _BANDS + 2)[:, None]
    bins = _mel(np.arange(_SIZE // 2 + 1) * _RATE / _SIZE)[None]
    rising, falling = (bins - edges[:-2]) / (edges[1:-1] - edges[:-2]), (edges[2:] - bins) / (edges[2:] - edges[1:-1])
    return np.maximum(0, np.minimum(rising, falling))


_BANK = _bands().T
_WINDOW = np.hamming(_FRAME)


def features(sound: np.ndarray, rate: int) -> np.ndarray:
    """The loudness of 80 bands every 10 ms, as Kaldi computes it, without the colour that all of it has."""
    at_rate = resampled(sound, rate, _RATE) * 32768
    padded = np.pad(at_rate, (0, max(0, _SHORTEST - len(at_rate))))
    frames = np.lib.stride_tricks.sliding_window_view(padded, _FRAME)[::_STEP].astype(np.float64)
    frames = frames - frames.mean(1, keepdims=True)
    sharper = np.concatenate([frames[:, :1] * 0.03, frames[:, 1:] - 0.97 * frames[:, :-1]], 1)
    power = np.abs(np.fft.rfft(sharper * _WINDOW, _SIZE)) ** 2
    loudness = np.log(np.maximum(power @ _BANK, 1.19e-7))
    return (loudness - loudness.mean(0)).astype(np.float32)


class WeSpeaker:
    """Loads on the first call."""

    def __init__(self, file: Path):
        self._file = file
        self._lock = threading.Lock()
        self._session = None

    def print(self, sound: np.ndarray, rate: int) -> np.ndarray:
        with self._lock:
            if self._session is None:
                import onnxruntime

                options = onnxruntime.SessionOptions()
                options.add_session_config_entry("session.intra_op.allow_spinning", "0")  # the speech model needs the processor
                self._session = onnxruntime.InferenceSession(str(self._file), options, providers=["CPUExecutionProvider"])
            found = self._session.run(None, {self._session.get_inputs()[0].name: features(sound, rate)[None]})[0][0]
        return (found / np.linalg.norm(found)).astype(np.float32)
