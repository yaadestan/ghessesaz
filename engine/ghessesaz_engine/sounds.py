"""Stable Audio 3 Small on the processor: sound effects and music from a description in English.

The steps follow optimized/tflite of https://github.com/Stability-AI/stable-audio-3 (MIT, Copyright (c) 2026 Stability AI).
The model files have a licence of their own, the Stability AI Community License; the page says so before the download.
"""

from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import Literal, Protocol

import numpy as np

Kind = Literal["effect", "music"]
KINDS: tuple[Kind, ...] = ("effect", "music")
RATE = 24_000  # of what is returned
LONGEST = 120  # seconds

_MODEL_RATE = 44_100
_SAMPLES = 4096  # in one latent
_CHANNELS = 256  # numbers in one latent
_TOKENS = 256  # places for the description
_MEMORY = 64  # places that the model keeps for itself before the latents
_STEPS = 8
_OVERLAP = 16  # latents that two decoded pieces share on each side
_PEAK = 0.9


class SoundMaker(Protocol):
    def make(self, kind: Kind, prompt: str, seconds: float, seed: int) -> np.ndarray: ...


def schedule(steps: int = _STEPS) -> np.ndarray:
    """How much noise is left after each step, from all of it to none."""
    left = np.linspace(1, 0, steps + 1)
    noise = 1 / (1 + np.exp(2 - left * 8.2))
    noise[0], noise[-1] = 1, 0
    return noise.astype(np.float32)


def resampled(sound: np.ndarray, rate: int = _MODEL_RATE, wanted: int = RATE) -> np.ndarray:
    """At a lower rate, through the spectrum, so that nothing folds back into what can be heard."""
    size = round(len(sound) * wanted / rate)
    spectrum = np.fft.rfft(sound)[: size // 2 + 1]
    return (np.fft.irfft(spectrum, size) * (size / len(sound))).astype(np.float32)


def pieces(length: int, size: int) -> list[tuple[int, int, int]]:
    """Pieces of a size that cover a length: where each starts, and from where to where it is used."""
    if length <= size:
        return [(0, 0, length)]
    starts = [*range(0, length - size, size - 2 * _OVERLAP), length - size]
    return [(start, _OVERLAP if start else 0, size if start == starts[-1] else size - _OVERLAP) for start in starts]


class _Network:
    """A model file that holds the same network for several lengths, named s8, s48 and so on, with one set of weights."""

    def __init__(self, path: Path):
        from ai_edge_litert.compiled_model import CompiledModel, Options
        from ai_edge_litert.cpu_options import CpuOptions

        cpu = CpuOptions(num_threads=min(8, os.cpu_count() or 4), xnnpack_weight_cache_path=f"{path}.xnnwc")
        self._model = CompiledModel.from_file(str(path), options=Options(cpu_options=cpu))
        self._numbers = {self._model.get_signature_by_index(i)["key"]: i for i in range(self._model.get_num_signatures())}
        self.lengths = sorted(int(name[1:]) for name in self._numbers if name[0] == "s" and name[1:].isdigit())
        self._buffers: dict[str, tuple] = {}

    def run(self, name: str, inputs: dict[int, np.ndarray], size: int) -> np.ndarray:
        """Inputs that are left out keep what was written last."""
        number = self._numbers[name]
        if name not in self._buffers:
            self._buffers[name] = self._model.create_input_buffers(number), self._model.create_output_buffers(number)
        places, results = self._buffers[name]
        for place, values in inputs.items():
            places[place].write(np.ascontiguousarray(values, np.float32))
        self._model.run_by_index(number, places, results)
        return np.asarray(results[0].read(size, np.float32))


class _Reader:
    """The description as the numbers that the model understands."""

    def __init__(self, network: Path, tokenizer: Path):
        import sentencepiece
        from ai_edge_litert.interpreter import Interpreter

        self._tokenizer = sentencepiece.SentencePieceProcessor(model_proto=tokenizer.read_bytes())
        self._network = Interpreter(model_path=str(network), num_threads=min(8, os.cpu_count() or 4))
        self._network.allocate_tensors()

    def read(self, prompt: str) -> tuple[np.ndarray, np.ndarray]:
        tokens = self._tokenizer.Encode(prompt)[:_TOKENS]
        ids, mask = np.zeros((2, 1, _TOKENS), np.int32)
        ids[0, : len(tokens)], mask[0, : len(tokens)] = tokens, 1
        places = sorted(self._network.get_input_details(), key=lambda place: place["name"])
        for place, values in zip(places, (ids, mask), strict=True):
            self._network.set_tensor(place["index"], values)
        self._network.invoke()
        return self._network.get_tensor(self._network.get_output_details()[0]["index"]).copy(), mask


def _input_named(shape: list[int]) -> str:
    match shape:
        case [_]:
            return "seconds"
        case [_, size]:
            return "mask" if size == _TOKENS else "style"
        case [_, 257, _]:
            return "kept"
        case [_, _, 768]:
            return "text"
        case [_, _, _]:
            return "noise"
        case _:
            return "attention"


class _Painter:
    """Turns noise into the latents of a sound, step by step."""

    def __init__(self, path: Path):
        from ai_edge_litert.interpreter import Interpreter

        self._network = _Network(path)
        shapes = [[int(size) for size in place["shape"]] for place in Interpreter(model_path=str(path)).get_input_details()]
        self._places = {_input_named(shape): i for i, shape in enumerate(shapes)}
        self._style = shapes[self._places["style"]][1]

    def paint(self, text: np.ndarray, mask: np.ndarray, seconds: float, length: int, seed: int) -> np.ndarray:
        size = next(size for size in self._network.lengths if size >= length)
        attention = np.zeros((1, 1, 1, _MEMORY + size), np.float32)
        attention[..., _MEMORY + length :] = -1e9  # what is longer than the sound does not count
        fixed = {
            "seconds": np.array([seconds]),
            "mask": mask,
            "text": text,
            "attention": attention,
            "kept": np.zeros((1, _CHANNELS + 1, size)),
        }
        inputs = {self._places[name]: values for name, values in fixed.items()}
        chance = np.random.default_rng(seed)
        latents = chance.standard_normal((1, _CHANNELS, length)).astype(np.float32)
        noise = schedule()
        for now, after in zip(noise, noise[1:], strict=False):
            style = self._network.run("gcond", {0: np.array([seconds]), 1: np.array([now])}, self._style)
            padded = np.zeros((1, _CHANNELS, size), np.float32)
            padded[..., :length] = latents
            inputs |= {self._places["style"]: style.reshape(1, -1), self._places["noise"]: padded}
            flow = self._network.run(f"s{size}", inputs, _CHANNELS * size).reshape(1, _CHANNELS, size)[..., :length]
            inputs = {}
            clean = latents - now * flow
            latents = (1 - after) * clean + after * chance.standard_normal(clean.shape).astype(np.float32) if after else clean
        return latents


class _Decoder:
    """Turns latents into sound, long ones piece by piece."""

    def __init__(self, path: Path):
        self._network = _Network(path)

    def decode(self, latents: np.ndarray) -> np.ndarray:
        length = latents.shape[2]
        sizes = self._network.lengths
        fitting = [size for size in sizes if size == length or 2 * _OVERLAP < size < length]
        size = fitting[-1] if fitting else next(size for size in sizes if size >= length)
        sound = np.zeros((2, length * _SAMPLES), np.float32)
        for start, first, last in pieces(length, size):
            piece = latents[..., start : start + size]
            piece = np.pad(piece, ((0, 0), (0, 0), (0, size - piece.shape[2])), mode="edge")
            heard = self._network.run(f"s{size}", {0: piece}, 2 * size * _SAMPLES).reshape(2, -1)
            sound[:, (start + first) * _SAMPLES : (start + last) * _SAMPLES] = heard[:, first * _SAMPLES : last * _SAMPLES]
        return sound


class StableAudio:
    """Loads on the first call and keeps the last kind that was used. One sound at a time."""

    def __init__(self, directory: Path):
        self._directory = directory
        self._lock = threading.Lock()
        self._painter: tuple[Kind, _Painter] | None = None
        self._decoder: _Decoder | None = None

    def make(self, kind: Kind, prompt: str, seconds: float, seed: int) -> np.ndarray:
        with self._lock:
            # The reader is large and quick to load, so it does not stay.
            text, mask = _Reader(self._directory / "reader.tflite", self._directory / "tokenizer.model").read(prompt)
            if self._painter is None or self._painter[0] != kind:
                self._painter = None
                self._painter = kind, _Painter(self._directory / f"{kind}.tflite")
            self._decoder = self._decoder or _Decoder(self._directory / "decoder.tflite")
            length = int(np.ceil(seconds * _MODEL_RATE / _SAMPLES))
            latents = self._painter[1].paint(text, mask, seconds, length + length % 2, seed)  # the decoder wants an even number
            stereo = self._decoder.decode(latents)[:, : round(seconds * _MODEL_RATE)]
        sound = resampled(stereo.mean(axis=0))
        peak = float(np.abs(sound).max(initial=0))
        return sound * (_PEAK / peak) if peak > _PEAK else sound
