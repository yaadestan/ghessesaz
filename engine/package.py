"""Packs the engine with the built page as a program that needs no Python: uv run --group package python package.py

On Windows it also makes the installer, when Inno Setup 6 is there: on the PATH, in its usual folder, or as ISCC.
"""

import os
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

import PyInstaller.__main__

HERE = Path(__file__).resolve().parent
PAGE = Path(os.environ.get("GHESSESAZ_PAGE") or HERE.parent / "web" / "dist")
INSTALLER = HERE / "installer"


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
            "--collect-binaries=onnxruntime",
            "--collect-submodules=uvicorn",
            f"--distpath={HERE / 'dist'}",
            f"--workpath={HERE / 'build'}",
            f"--specpath={HERE / 'build'}",
            # On Windows the program has an icon beside the clock instead of a console; see ghessesaz_engine/desktop.py.
            *(["--noconsole"] if sys.platform == "win32" else []),
        ]
    )


def inno_setup() -> str | None:
    usual = Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Inno Setup 6" / "ISCC.exe"
    return os.environ.get("ISCC") or shutil.which("iscc") or (str(usual) if usual.exists() else None)


def make_installer(compiler: str) -> None:
    version = tomllib.loads((HERE / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
    subprocess.run([compiler, "/Q", f"/DVersion={version}", str(INSTALLER / "ghessesaz.iss")], check=True)


if __name__ == "__main__":
    if not (PAGE / "index.html").exists():
        raise SystemExit("Build the page first: npm run build in web")
    pack()
    if sys.platform == "win32":
        if compiler := inno_setup():
            make_installer(compiler)
        else:
            print("Inno Setup 6 was not found, so there is no installer; the program is in dist/ghessesaz.")
