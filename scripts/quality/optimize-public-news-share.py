"""Losslessly compact selected JPEGs in the Pages artifact."""

import hashlib
import re
import subprocess
from pathlib import Path


ONLINE_BOOK_IMAGES = {
    "image25.jpeg": "fcd6e64f8b3125b17c15ef9a26c846aa5cbb5dd69016798e1cd3bf10fbe3dd5a",
    "image53.jpeg": "54c4167bfd164d1fa4a6d1cf1fc48c454df07c95464e6d7089ef95c48ba5488b",
    "image54.jpeg": "703532c5a8fc3bd2cdaab493f25549d26a7f43ae772fb705be03786735b10cce",
    "image64.jpeg": "6c622fe870eb16035b08577eecd097d1e430a169f0e246d3da29814204991602",
    "image66.jpeg": "01fa645d14fe840d8b0123ae02f19f66a6214568fdb70c0912e178b9c9c10ecc",
}


def optimize_image(image, expected_sha=None):
    if image.is_symlink() or not image.is_file() or image.stat().st_nlink != 1:
        raise SystemExit(f"Expected regular Pages image: {image.name}")
    original = image.read_bytes()
    if expected_sha and hashlib.sha256(original).hexdigest() != expected_sha:
        return 0
    # jpegtran changes the coding without re-encoding the pixels or removing
    # ancillary markers. Only copies in the Pages artifact may be changed.
    optimized = subprocess.run(
        ["jpegtran", "-copy", "all", "-optimize", "-progressive"],
        input=original, capture_output=True, check=True,
    ).stdout
    if not optimized.startswith(b"\xff\xd8") or not optimized.endswith(b"\xff\xd9"):
        raise SystemExit(f"Invalid optimized JPEG: {image.name}")
    if len(optimized) >= len(original):
        return 0
    image.write_bytes(optimized)
    return len(original) - len(optimized)


def optimize_online_book(root):
    # Limit this to five reviewed encodings of online display images. Keep
    # the source files, their approval hashes and all downloads unchanged.
    directory = root
    for part in ("public", "assets", "imported", "woek-main-2026"):
        directory /= part
        if directory.is_symlink() or (directory.exists() and not directory.is_dir()):
            raise SystemExit(f"Expected Pages artifact directory: {directory}")
        if not directory.exists():
            return 0
    return sum(
        optimize_image(directory / name, digest)
        for name, digest in ONLINE_BOOK_IMAGES.items()
        if (directory / name).exists() or (directory / name).is_symlink()
    )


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
        difference = optimize_image(image)
        if difference:
            saved += difference
            files += 1

    print(f"Pages share images: saved {saved} bytes across {files} generated JPEGs.")
    print(f"Pages online book images: saved {optimize_online_book(root)} bytes.")


if __name__ == "__main__":
    main()
