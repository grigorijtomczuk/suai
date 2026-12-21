"""Цветной дизеринг 2 × 2: python dither.py INPUT --output results."""

import argparse
from pathlib import Path
from random import Random

from PIL import Image

# Маски описывают четыре ячейки в порядке слева направо и сверху вниз.
MASKS = [
    tuple(mask for mask in range(16) if mask.bit_count() == count)
    for count in range(5)
]
LEVELS = [(4 * value + 127) // 255 for value in range(256)]


def spatial_dither(image, seed):
    """Заменить каждый пиксель блоком из четырех двоичных RGB-ячеек."""
    width, height = image.size
    source = image.load()
    rng = Random(seed)
    output = bytearray()

    for y in range(height):
        upper, lower = bytearray(), bytearray()
        for x in range(width):
            # Независимо выбрать позиции включенных субпикселей.
            masks = [rng.choice(MASKS[LEVELS[c]]) for c in source[x, y]]
            for cell in range(4):
                row = upper if cell < 2 else lower
                row.extend(255 * ((mask >> cell) & 1) for mask in masks)

        # Две строки выходного растра соответствуют одной входной.
        output.extend(upper)
        output.extend(lower)

    return Image.frombytes("RGB", (2 * width, 2 * height), bytes(output))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--output", type=Path, default=Path("results"))
    parser.add_argument("--seed", type=int, default=16)
    args = parser.parse_args()

    args.output.mkdir(parents=True, exist_ok=True)
    with Image.open(args.input) as image:
        if image.mode != "RGB":
            parser.error("Требуется цветное изображение в режиме RGB.")
        image.save(args.output / "original.bmp")
        result = spatial_dither(image, args.seed)
        result.save(args.output / "dithered.bmp")


if __name__ == "__main__":
    main()
