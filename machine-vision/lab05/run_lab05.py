"""Проверка двух наборов YOLOv8 и расчет компактности полигонов (вариант 6)."""

import argparse
from ast import literal_eval
from collections import Counter
import csv
from math import hypot, isfinite, pi
from pathlib import Path
from random import Random
import re
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image, ImageDraw

CLASSES = ("apple", "orange", "defect")
SPLITS = ("train", "valid", "test")
COLORS = ("#008d54", "#0070cc", "#a836cc")


def parse_polygon(line, width, height):
    fields = line.split()
    if len(fields) < 7 or len(fields) % 2 == 0:
        raise ValueError("Ожидался класс и не менее трех пар координат")
    label = int(fields[0])
    coords = list(map(float, fields[1:]))
    if label not in range(len(CLASSES)):
        raise ValueError("Неизвестный класс")
    if any(not isfinite(value) or not 0 <= value <= 1 for value in coords):
        raise ValueError("Координата вне диапазона [0, 1]")
    points = [(x * width, y * height)
              for x, y in zip(coords[::2], coords[1::2])]
    if len(set(points)) != len(points):
        raise ValueError("Вершины полигона повторяются")
    return label, points


def measure_polygon(points):
    edges = list(zip(points, points[1:] + points[:1]))
    area = abs(sum(x1 * y2 - x2 * y1
                   for (x1, y1), (x2, y2) in edges)) / 2
    perimeter = sum(hypot(x2 - x1, y2 - y1)
                    for (x1, y1), (x2, y2) in edges)
    if area <= 0 or perimeter <= 0:
        raise ValueError("Вырожденный полигон")
    compactness = 4 * pi * area / perimeter**2
    return area, perimeter, compactness


def parse_box(line):
    label, xc, yc, width, height = line.split()
    label = int(label)
    xc, yc, width, height = map(float, (xc, yc, width, height))
    left, top = xc - width / 2, yc - height / 2
    right, bottom = xc + width / 2, yc + height / 2
    if label not in range(len(CLASSES)):
        raise ValueError("Неизвестный класс")
    if not (-1e-8 <= left < right <= 1 + 1e-8
            and -1e-8 <= top < bottom <= 1 + 1e-8):
        raise ValueError("Некорректная рамка")
    return label, (left, top, right, bottom)


def image_labels(root, split):
    images = sorted((root / split / "images").glob("*.jpg"))
    labels = sorted((root / split / "labels").glob("*.txt"))
    if not images or {p.stem for p in images} != {p.stem for p in labels}:
        raise ValueError(f"{root.name}/{split}: нарушено соответствие фото и меток")
    for image_path, label_path in zip(images, labels):
        lines = label_path.read_text(encoding="utf-8").splitlines()
        if not lines:
            raise ValueError(f"{label_path}: разметка отсутствует")
        yield image_path, lines


def preview(filename, paths, annotations, segments=False):
    cell_w, cell_h, columns = 360, 302, min(3, len(paths))
    rows = (len(paths) + columns - 1) // columns
    canvas = Image.new("RGB", (columns * cell_w, rows * cell_h), "white")
    draw = ImageDraw.Draw(canvas)
    for index, path in enumerate(paths):
        with Image.open(path) as original:
            image = original.convert("RGB")
        image.thumbnail((cell_w - 16, cell_h - 34))
        column, row = index % columns, index // columns
        x = column * cell_w + (cell_w - image.width) // 2
        y = row * cell_h + 8
        canvas.paste(image, (x, y))
        for label, coords in annotations[path]:
            color = COLORS[label]
            if segments:
                points = [(x + a * image.width, y + b * image.height)
                          for a, b in coords]
                draw.line(points + points[:1], fill=color, width=3)
                left, top = min(a for a, _ in points), min(b for _, b in points)
            else:
                x1, y1, x2, y2 = coords
                left, top = x + x1 * image.width, y + y1 * image.height
                draw.rectangle((left, top, x + x2 * image.width, y + y2 * image.height),
                               outline=color, width=3)
            draw.text((left + 2, max(y, top - 13)), CLASSES[label], fill="white",
                      stroke_width=2, stroke_fill=color)
        draw.text((column * cell_w + 12, (row + 1) * cell_h - 17),
                  f"{path.parent.parent.name} / {path.name}", fill="#1a2433")
    canvas.save(filename)


def unpack_roboflow(archive_path, destination):
    with ZipFile(archive_path) as archive:
        config = archive.read("data.yaml").decode("utf-8").splitlines()
        names = literal_eval(next(line.split(":", 1)[1]
                                  for line in config if line.startswith("names:")))
        if sorted(names) != sorted(CLASSES):
            raise ValueError(f"{archive_path.name}: неожиданный список классов")
        for member in archive.namelist():
            match = re.fullmatch(
                r"(train|valid|test)/(images|labels)/(fruit_\d+)_jpg\.rf\.[0-9a-f]+\.(jpg|txt)",
                member,
            )
            if not match:
                continue
            split, folder, stem, suffix = match.groups()
            path = destination / split / folder / f"{stem}.{suffix}"
            path.parent.mkdir(parents=True, exist_ok=True)
            if path.exists():
                raise ValueError(f"{archive_path.name}: повторяется {path.name}")
            if suffix == "jpg":
                path.write_bytes(archive.read(member))
            else:
                rows = []
                for line in archive.read(member).decode("utf-8").splitlines():
                    label, coordinates = line.split(maxsplit=1)
                    index = int(label)
                    if index not in range(len(names)):
                        raise ValueError(f"{member}: неизвестный класс {label}")
                    rows.append(f"{CLASSES.index(names[index])} {coordinates}")
                path.write_text("\n".join(rows) + "\n", encoding="utf-8")


def analyze(root, output):
    output.mkdir(parents=True, exist_ok=True)
    random = Random(5)
    boxes, polygons, inspected, rows = {}, {}, [], []
    totals = Counter()
    seen = set()
    for split, samples in zip(SPLITS, (4, 3, 3)):
        before = len(boxes)
        for path, lines in image_labels(root / "yolo_detect", split):
            if path.stem in seen:
                raise ValueError(f"Файл попал в несколько выборок: {path.name}")
            seen.add(path.stem)
            boxes[path] = [parse_box(line) for line in lines]
        paths = list(boxes)[before:]
        counts = Counter(label for path in paths for label, _ in boxes[path])
        totals.update(counts)
        inspected.extend(random.sample(paths, samples))
        print(f"{split:5} {len(paths):2} " + " ".join(
            f"{name}={counts[label]}" for label, name in enumerate(CLASSES)
        ))
        for path, lines in image_labels(root / "yolo_segment", split):
            with Image.open(path) as image:
                width, height = image.size
                image.verify()
            polygons[path] = []
            for index, line in enumerate(lines, 1):
                label, points = parse_polygon(line, width, height)
                area, perimeter, compactness = measure_polygon(points)
                if compactness > 1:
                    raise ValueError(f"Некорректный контур: {path.name}, строка {index}")
                rows.append((split, path.stem, index, CLASSES[label],
                             len(points), area, perimeter, compactness))
                polygons[path].append((label, [(x / width, y / height) for x, y in points]))
    with (output / "polygons.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(("split", "image", "object", "class", "vertices",
                         "area_px2", "perimeter_px", "compactness"))
        for row in rows:
            writer.writerow((*row[:5], *(f"{value:.6f}" for value in row[5:])))

    box_examples = ("fruit_104", "fruit_206", "fruit_309")
    segment_examples = ("fruit_208", "fruit_307", "fruit_309")
    preview(output / "boxes.png",
            [next(path for path in boxes if path.stem == name) for name in box_examples],
            boxes)
    preview(output / "polygons.png",
            [next(path for path in polygons if path.stem == name) for name in segment_examples],
            polygons, segments=True)
    preview(output / "inspection.png", inspected, boxes)
    print("Проверка выборки:", ", ".join(path.stem for path in inspected))
    print("Коэффициент дисбаланса:", f"{max(totals.values()) / min(totals.values()):.3f}")
    print(f"Сегментация: {len(polygons)} изображений, {len(rows)} полигонов")
    for name in CLASSES:
        values = [row[-1] for row in rows if row[3] == name]
        print(f"{name}: {len(values)}, компактность {min(values):.3f}–{max(values):.3f}")


def main():
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=root / "results")
    parser.add_argument("--roboflow", action="store_true", help="Проверить оригинальные архивы Roboflow")
    args = parser.parse_args()
    if not args.roboflow:
        analyze(root, args.output)
        return
    with TemporaryDirectory(prefix="lab05-roboflow-") as directory:
        extracted = Path(directory)
        for mode in ("detect", "segment"):
            unpack_roboflow(root / "roboflow" / f"roboflow_{mode}_v1.zip",
                            extracted / f"yolo_{mode}")
        analyze(extracted, args.output)


if __name__ == "__main__":
    main()
