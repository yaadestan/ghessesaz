"""Packs the engine with the built page as a program that needs no Python: uv run --group package python package.py

On Windows it also makes the installer, when Inno Setup 6 is there: on the PATH, in its usual folder, or as ISCC.
With --offline a second installer carries the models too: copied from the folder of the engine, or downloaded.
"""

import os
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

import PyInstaller.__main__

from ghessesaz_engine.models import FILES, SUMS, fetch, matches, models_folder

HERE = Path(__file__).resolve().parent
PAGE = Path(os.environ.get("GHESSESAZ_PAGE") or HERE.parent / "web" / "dist")
INSTALLER = HERE / "installer"
STAGED_MODELS = HERE / "build" / "models"


def pack() -> None:
    PyInstaller.__main__.run(
        [
            str(HERE / "ghessesaz.py"),
            "--name=ghessesaz",
            "--noconfirm",
            f"--icon={INSTALLER / 'ghessesaz.ico'}",
            f"--add-data={PAGE}:page",
            "--collect-all=pokka",
            "--collect-all=ai_edge_litert",
            "--collect-submodules=uvicorn",
            f"--distpath={HERE / 'dist'}",
            f"--workpath={HERE / 'build'}",
            f"--specpath={HERE / 'build'}",
            # On Windows the program has an icon beside the clock instead of a console; see ghessesaz_engine/desktop.py.
            *(["--noconsole"] if sys.platform == "win32" else []),
        ]
    )
    # The C library of onnxruntime, 20 MB that Python does not use: its module has all of it built in.
    (HERE / "dist" / "ghessesaz" / "_internal" / "onnxruntime" / "capi" / "onnxruntime.dll").unlink(missing_ok=True)


def stage_models() -> Path:
    """The files that the offline installer carries, each checked."""
    have = models_folder()
    for name, url in FILES.items():
        target = STAGED_MODELS / name
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            if (have / name).exists():
                shutil.copyfile(have / name, target)
            else:
                print(f"downloading {name}")
                fetch(url, target, lambda _: None, SUMS[name])
        if not matches(target, SUMS[name]):
            raise SystemExit(f"{target} is not the expected file; delete it and run again")
    return STAGED_MODELS


def inno_setup() -> str | None:
    usual = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Inno Setup 6" / "ISCC.exe"
    return os.environ.get("ISCC") or shutil.which("iscc") or (str(usual) if usual.exists() else None)


def make_installer(compiler: str, models: Path | None = None) -> None:
    version = tomllib.loads((HERE / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
    extra = [f"/DModels={models}"] if models else []
    subprocess.run([compiler, "/Q", f"/DVersion={version}", *extra, str(INSTALLER / "ghessesaz.iss")], check=True)


if __name__ == "__main__":
    if not (PAGE / "index.html").exists():
        raise SystemExit("Build the page first: npm run build in web")
    pack()
    if sys.platform == "win32":
        if compiler := inno_setup():
            make_installer(compiler)
            if "--offline" in sys.argv:
                make_installer(compiler, stage_models())
        else:
            print("Inno Setup 6 was not found, so there is no installer; the program is in dist/ghessesaz.")
