"""Коррекция яркости: python brightness.py INPUT --output results."""

import argparse
import csv
from pathlib import Path

from PIL import Image


def grayscale(image):
    """Получить 8-битную яркость из исходных каналов."""
    if image.mode == "L":
        return image.tobytes()
    if image.mode != "RGB":
        raise ValueError("Ожидается изображение в режиме RGB или L.")
    width, height = image.size
    pixels = image.load()
    gray = bytearray()
    for y in range(height):
        for x in range(width):
            r, g, b = pixels[x, y]
            gray.append((2126 * r + 7152 * g + 722 * b + 5000) // 10000)
    return bytes(gray)


def histogram(pixels):
    """Подсчитать пиксели каждого уровня и нормировать частоты."""
    counts = [0] * 256
    for level in pixels:
        counts[level] += 1
    return [count / len(pixels) for count in counts]


def correct(pixels, low, high, gamma):
    """Вычислить таблицу соответствий для исходного диапазона."""
    if low == high:
        return pixels
    levels = (max(low, min(high, p)) for p in range(256))
    lookup = bytes(
        int(255 * ((p - low) / (high - low)) ** gamma + 0.5)
        for p in levels
    )
    return pixels.translate(lookup)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--output", type=Path, default=Path("results"))
    args = parser.parse_args()

    with Image.open(args.input) as image:
        size = image.size
        gray = grayscale(image)
    low, high = min(gray), max(gray)
    variants = {"original": gray}
    for name, gamma in (
        ("linear", 1), ("gamma_050", 0.5), ("gamma_080", 0.8),
        ("gamma_125", 1.25), ("gamma_200", 2),
    ):
        # Все преобразования получают одни и те же входные пиксели.
        variants[name] = correct(gray, low, high, gamma)

    args.output.mkdir(parents=True, exist_ok=True)
    frequencies = []
    for name, pixels in variants.items():
        bitmap = Image.frombytes("L", size, pixels)
        bitmap.save(args.output / f"{name}.bmp")
        frequencies.append(histogram(pixels))

    with (args.output / "histograms.csv").open(
        "w", encoding="utf-8", newline=""
    ) as file:
        writer = csv.writer(file)
        writer.writerow(["level", *variants])
        for level, values in enumerate(zip(*frequencies)):
            writer.writerow([level, *values])


if __name__ == "__main__":
    main()
