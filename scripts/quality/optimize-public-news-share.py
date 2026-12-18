"""Losslessly compact the generated Wirkungsticker JPEGs in the Pages artifact."""

import re
import subprocess
from pathlib import Path


def main():
    root = Path("_site")
    directory = root / "assets/img/news-share"
    for parent in (root, root / "assets", root / "assets/img", directory):
        if parent.is_symlink() or not parent.is_dir():
            raise SystemExit(f"Expected Pages artifact directory: {parent}")

    saved = 0
    files = 0
    for image in sorted(directory.iterdir()):
        if not re.fullmatch(r"[a-f0-9]{24}\.jpg", image.name):
            continue
        if image.is_symlink() or not image.is_file() or image.stat().st_nlink != 1:
            raise SystemExit(f"Expected regular Pages share image: {image.name}")

        original = image.read_bytes()
        # jpegtran rearranges JPEG coefficients and entropy coding without
        # re-encoding the pixels. Preserve all original ancillary markers.
        optimized = subprocess.run(
            ["jpegtran", "-copy", "all", "-optimize", "-progressive"],
            input=original, capture_output=True, check=True,
        ).stdout
        if not optimized.startswith(b"\xff\xd8") or not optimized.endswith(b"\xff\xd9"):
            raise SystemExit(f"Invalid optimized JPEG: {image.name}")
        if len(optimized) < len(original):
            image.write_bytes(optimized)
            saved += len(original) - len(optimized)
            files += 1

    print(f"Pages share images: saved {saved} bytes across {files} generated JPEGs.")


if __name__ == "__main__":
    main()
