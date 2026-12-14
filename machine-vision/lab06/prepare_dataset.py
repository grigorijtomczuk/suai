"""Prepare and audit the bounding-box export from Lab 5."""
import csv
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile

from PIL import Image
import yaml

ROOT = Path(__file__).resolve().parent
LAB05 = ROOT.parent / "lab05"
DATASET = ROOT / "dataset"
SPLITS = ("train", "valid", "test")
CLASSES = ("apple", "defect", "orange")
VERSION = "Lab 5 Fruit Detection v1 / LR6 grouped split v1"
# Keep photos with similar shooting setup together, retaining 28/8/4.
GROUPS = {"wood_background": ("fruit_302", "fruit_307"),
          "white_mold_orange": ("fruit_303", "fruit_308")}
MOVE = {"fruit_307": "train", "fruit_304": "valid",
        "fruit_308": "valid", "fruit_123": "train"}
MEMBER = re.compile(
    r"(train|valid|test)/(images|labels)/(fruit_\d+)_jpg\.rf\.[0-9a-f]+\.(jpg|txt)"
)


def main():
    archive_path = LAB05 / "roboflow/roboflow_detect_v1.zip"
    expected = {split: {"images": set(), "labels": set()} for split in SPLITS}
    sources = {}
    with (LAB05 / "sources.tsv").open(encoding="utf-8", newline="") as file:
        for record in csv.DictReader(file, delimiter="\t"):
            sources[Path(record["image"]).stem] = record["source_path"]
    DATASET.mkdir(exist_ok=True)
    records, hashes = {}, set()
    with ZipFile(archive_path) as archive:
        original = archive.read("data.yaml")
        if tuple(yaml.safe_load(original)["names"]) != CLASSES:
            raise ValueError("Unexpected class order in the Roboflow export")
        (DATASET / "data_original.yaml").write_bytes(original)
        for member in archive.namelist():
            match = MEMBER.fullmatch(member)
            if not match:
                continue
            original_split, folder, stem, ext = match.groups()
            split = MOVE.get(stem, original_split)
            dest = DATASET / split / folder / f"{stem}.{ext}"
            dest.parent.mkdir(parents=True, exist_ok=True)
            data = archive.read(member)
            if stem in expected[split][folder]:
                raise ValueError(f"Duplicate export member: {member}")
            expected[split][folder].add(stem)
            dest.write_bytes(data)
            if folder == "images":
                with Image.open(dest) as image:
                    pixels = image.convert("RGB")
                    digest = hashlib.sha256(pixels.tobytes()).hexdigest()
                    width, height = image.size
                if digest in hashes or stem in records:
                    raise ValueError(f"Duplicate image: {member}")
                hashes.add(digest)
                records[stem] = dict(
                    image=dest.relative_to(DATASET).as_posix(), original_split=original_split,
                    split=split, width=width, height=height, source=sources[stem], sha256_rgb=digest,
                )
    counts = {}
    for split, folders in expected.items():
        if folders["images"] != folders["labels"]:
            raise ValueError(f"Unpaired image or label: {split}")
        for folder, stems in folders.items():
            suffix = "*.jpg" if folder == "images" else "*.txt"
            if {p.stem for p in (DATASET / split / folder).glob(suffix)} != stems:
                raise ValueError(f"Unexpected files in dataset/{split}/{folder}")
        boxes = Counter()
        for stem in sorted(folders["labels"]):
            labels = DATASET / split / "labels" / f"{stem}.txt"
            counts_in_image = Counter()
            for row in labels.read_text(encoding="utf-8").splitlines():
                class_id, x, y, w, h = row.split()
                x, y, w, h = map(float, (x, y, w, h))
                if not (0 <= int(class_id) < len(CLASSES) and w > 0 and h > 0
                        and 0 <= x - w / 2 <= x + w / 2 <= 1.00001
                        and 0 <= y - h / 2 <= y + h / 2 <= 1.00001):
                    raise ValueError(f"Invalid annotation: {labels}: {row}")
                counts_in_image[CLASSES[int(class_id)]] += 1
            boxes.update(counts_in_image)
            records[stem]["boxes"] = {name: counts_in_image[name] for name in CLASSES}
        if set(boxes) != set(CLASSES):
            raise ValueError(f"At least one class is missing in {split}")
        counts[split] = {"images": len(folders["images"]), "boxes": dict(boxes)}

    for group in GROUPS.values():
        if len({records[name]["split"] for name in group}) != 1:
            raise ValueError(f"Group leaked across splits: {group}")
    cfg = dict(path=str(DATASET), train="train/images", val="valid/images",
               test="test/images", names=dict(enumerate(CLASSES)))
    (DATASET / "data.yaml").write_text(yaml.safe_dump(cfg, sort_keys=False), encoding="utf-8")
    manifest = dict(version=VERSION, classes=CLASSES, counts=counts, groups=GROUPS,
                    archive_sha256=hashlib.sha256(archive_path.read_bytes()).hexdigest(),
                    images=[records[key] for key in sorted(records)])
    (DATASET / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(counts, indent=2))


if __name__ == "__main__":
    main()
