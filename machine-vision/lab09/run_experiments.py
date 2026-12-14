"""Run the Lab 9 experiments in order, selecting OCR on val before test."""

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
MODES = ("raw", "otsu", "adaptive")


def run_experiment(output_dir, name, executable, mode, *options):
    output = output_dir / name
    subprocess.run(
        [
            sys.executable, str(ROOT / "lr9_pc.py"),
            "--manifest", "data/video_truth.csv" if "--video" in options
            else "data/ground_truth.csv",
            "--mode", mode, "--psm", "7", "--lang", "eng",
            "--tesseract", executable, "--out", str(output), *options,
        ],
        cwd=ROOT, check=True, stdout=subprocess.DEVNULL,
    )
    print(f"Готово: {name}", flush=True)
    return json.loads((output / "summary.json").read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "results")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    output_dir = args.out.resolve()
    executable = shutil.which(args.tesseract)
    if not executable:
        parser.error("Укажите исполняемый файл Tesseract через --tesseract.")

    output_dir.mkdir(parents=True, exist_ok=True)
    if any(output_dir.iterdir()):
        parser.error("Выберите пустой каталог для нового комплекта результатов.")

    validation = {}
    for mode in MODES:
        validation[mode] = run_experiment(
            output_dir, f"val_{mode}", executable, mode, "--split", "val"
        )
    selected = min(
        MODES,
        key=lambda mode: (
            validation[mode]["ocr_false_read_n"],
            -validation[mode]["ocr_exact_rate"],
            validation[mode]["ocr_cer"],
        ),
    )
    selection = {
        "mode": selected,
        "split": "val",
        "rule": [
            "fewest false OCR reads",
            "highest exact OCR rate",
            "lowest CER",
            "first in raw, otsu, adaptive on ties",
        ],
        "parameters": {
            "psm": 7, "lang": "eng", "brightness": 1.0, "blur": 0,
            "resolution": 1.0, "jpeg": 0, "code_area": "full",
        },
    }
    (output_dir / "selection.json").write_text(
        json.dumps(selection, indent=2) + "\n", encoding="utf-8"
    )
    run_experiment(output_dir, "test_selected", executable, selected, "--split", "test")
    run_experiment(
        output_dir, "video_selected", executable, selected,
        "--video", "data/demo.avi", "--step", "5",
    )
    for repeat in range(1, 4):
        run_experiment(output_dir, f"time_{repeat}", executable, selected, "--split", "test")
    for kernel in (0, 3, 7):
        run_experiment(
            output_dir, f"val_blur_{kernel}", executable, selected,
            "--split", "val", "--blur", str(kernel),
        )


if __name__ == "__main__":
    main()
