"""Train and validate the two runs for variant 6."""
import csv
import json
from pathlib import Path
import random
from time import perf_counter

import numpy as np
import torch
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT / "runs" / "lr6"
RESULTS = ROOT / "results"
DATA = ROOT / "dataset" / "data.yaml"
SOURCE = ROOT / "yolov8n.pt"
DEVICE = 0 if torch.cuda.is_available() else "cpu"
SEED = 42

COMMON = dict(
    epochs=40, imgsz=640, batch=4, optimizer="AdamW",
    lr0=0.001, lrf=0.01, patience=0, device=DEVICE, workers=0,
    seed=SEED, deterministic=True, amp=False, freeze=0,
    hsv_h=0.0, hsv_s=0.0, hsv_v=0.0, degrees=0.0,
    translate=0.0, scale=0.0, shear=0.0, perspective=0.0,
    flipud=0.0, mosaic=0.0, mixup=0.0, cutmix=0.0,
    copy_paste=0.0, close_mosaic=0, plots=True, save=True,
)


def run_experiment(name, fliplr):
    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)
    model = YOLO(str(SOURCE))
    started = perf_counter()
    model.train(data=str(DATA), project=str(PROJECT), name=name,
                fliplr=fliplr, **COMMON)
    train_s = perf_counter() - started
    weights = Path(model.trainer.save_dir) / "weights" / "best.pt"
    best = YOLO(str(weights))
    metrics = best.val(
        data=str(DATA), split="val", imgsz=COMMON["imgsz"], batch=1,
        device=DEVICE, workers=0, conf=0.001, iou=0.7,
        plots=True, project=str(PROJECT), name=name + "_valid",
    )
    return dict(
        run=name, factor="fliplr", value=fliplr, source=SOURCE.name,
        imgsz=COMMON["imgsz"], epochs=COMMON["epochs"],
        train_s=round(train_s, 2), map50=float(metrics.box.map50),
        map50_95=float(metrics.box.map),
        ap_by_class={best.names[i]: float(metrics.box.maps[i]) for i in best.names},
        weights_mb=round(weights.stat().st_size / 1e6, 3),
        weights=weights.relative_to(ROOT).as_posix(),
    )


def main():
    experiments = (("v06_a", 0.0), ("v06_b", 0.5))
    for name, _ in experiments:
        for run in (name, name + "_valid"):
            if (PROJECT / run).exists():
                raise FileExistsError(PROJECT / run)
    if not SOURCE.is_file():
        raise FileNotFoundError(SOURCE)
    RESULTS.mkdir(exist_ok=True)
    rows = []
    for name, fliplr in experiments:
        row = run_experiment(name, fliplr)
        rows.append(row)
        (RESULTS / f"{name}.json").write_text(json.dumps(row, indent=2), encoding="utf-8")
        with (RESULTS / "lr6_compare.csv").open("w", newline="", encoding="utf-8-sig") as file:
            writer = csv.DictWriter(file, fieldnames=[key for key in row if key != "ap_by_class"],
                                    extrasaction="ignore")
            writer.writeheader()
            writer.writerows(rows)


if __name__ == "__main__":
    main()
