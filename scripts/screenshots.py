#!/usr/bin/env python3
"""Retakes the website's screenshots on Linux. Needs `nsh` and Pillow."""
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
OUT = REPO / "website" / "shots"
# The same path `capture.ts` writes to.
WORK = Path("/tmp/timemark-shots")

# Parts of the 1200x760 window: the preview pane and the settings dialog.
CROPS = {
    "style": (279, 41, 1200, 641),
    "appearance": (200, 80, 1000, 680),
    "vault": (200, 80, 1000, 680),
    "general": (200, 80, 1000, 480),
}


def rounded(image, radius, whole):
    """Clears the window showing behind the dialog's corners."""
    w, h = image.size
    k = 4
    mask = Image.new("L", (w * k, h * k), 0)
    bottom = h * k if whole else h * k * 2
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w * k - 1, bottom - 1), radius * k, fill=255)
    image.putalpha(mask.resize((w, h), Image.LANCZOS))
    return image


def capture():
    shutil.rmtree(WORK, ignore_errors=True)
    # `nsh test` only runs `*.test.ts`, and would pick this up on every run.
    with tempfile.NamedTemporaryFile(dir=HERE, prefix="run-", suffix=".test.ts", delete=False) as f:
        f.write((HERE / "capture.ts").read_bytes())
    runner = Path(f.name)
    try:
        subprocess.run(["nsh", "test", str(runner.relative_to(REPO)), "--target", "linux", "--headless"], cwd=REPO, check=True)
    finally:
        runner.unlink()


def convert():
    for lang in ("en", "zh"):
        target = OUT / lang
        target.mkdir(parents=True, exist_ok=True)
        for png in sorted((WORK / lang / "png").glob("*.png")):
            image = Image.open(png).convert("RGB")
            name = png.stem
            box = CROPS.get(name) or CROPS.get(name.split("-")[0])
            if box:
                scale = image.width / 1200
                cut = tuple(round(v * scale) for v in box)
                image = image.crop(cut)
                if name in CROPS:
                    image = rounded(image, round(12 * scale), whole=name != "general")
            image.save(target / f"{name}.webp", quality=90, method=6)
    cover = Image.open(WORK / "en" / "png" / "workspace.png").convert("RGB")
    cover.resize((1200, 760)).crop((0, 0, 1200, 630)).save(REPO / "website" / "cover.jpg", quality=88)


if __name__ == "__main__":
    capture()
    convert()
