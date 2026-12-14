"""Select the operating point on valid and evaluate the frozen detector."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import torch
import yaml
from ultralytics import YOLO

from evaluate_frames import check_matcher, evaluate

ROOT = Path(__file__).resolve().parent
LAB06 = ROOT.parent / "lab06"
RESULTS = ROOT / "results"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8")


def load_detector():
    selected = read_json(LAB06 / "results" / "selected_model.json")
    weights = LAB06 / selected["weights"]
    if hashlib.sha256(weights.read_bytes()).hexdigest() != selected["weights_sha256"]:
        raise ValueError("Weights differ from the selected Lab 6 checkpoint")
    model = YOLO(str(weights))
    config = yaml.safe_load((LAB06 / selected["dataset_yaml"]).read_text())
    names = config["names"]
    names = dict(enumerate(names)) if isinstance(names, list) else names
    if model.names != names or list(names.values()) != selected["classes"]:
        raise ValueError("Class order differs from the Lab 6 selection")
    torch.set_num_threads(7)
    return model, selected


def select_threshold(model, selected):
    mode = dict(weights=selected["weights"], weights_sha256=selected["weights_sha256"],
                imgsz=selected["imgsz"], classes=selected["classes"], device="cpu",
                torch_threads=torch.get_num_threads(), opencv_threads=cv2.getNumThreads(),
                nms_iou=0.7, match_iou=0.5, blur_kernels=[0, 3, 7])
    rows = []
    for conf in (0.15, 0.35, 0.55):
        result = evaluate(model, LAB06 / "dataset/valid", dict(mode, conf=conf))
        if result["F1"] is None:
            raise ValueError("The validation split has no reference instances")
        rows.append(dict(conf=conf, **result))
    best = max(rows, key=lambda row: (row["F1"], row["P"], row["conf"]))
    mode["conf"] = best["conf"]
    write_json(RESULTS / "lr7_thresholds.json", rows)
    write_json(RESULTS / "lr7_mode.json", mode)
    return mode


def load_mode(selected):
    mode = read_json(RESULTS / "lr7_mode.json")
    for key in ("weights", "weights_sha256", "imgsz", "classes"):
        if mode[key] != selected[key]:
            raise ValueError(f"Frozen mode differs from the Lab 6 selection: {key}")
    return mode


def evaluate_test(model, selected, mode):
    result = evaluate(model, LAB06 / "dataset/test", mode)
    metrics = model.val(data=str(LAB06 / selected["dataset_yaml"]), split="test",
                        imgsz=mode["imgsz"], device=mode["device"], batch=1,
                        workers=0, conf=0.001, iou=mode["nms_iou"],
                        plots=False, project=str(ROOT / "runs"), name="test_final")
    result.update(map50=float(metrics.box.map50), map50_95=float(metrics.box.map))
    write_json(RESULTS / "lr7_test.json", result)


def evaluate_video(model, mode):
    split = ROOT / "video_test"
    samples = read_json(split / "frames.json")
    files = {path.name for path in (split / "images").glob("*.png")}
    if len(files) < 30 or files != {sample["image"] for sample in samples}:
        raise ValueError("Video evaluation requires at least 30 extracted frames")
    for kernel in mode["blur_kernels"]:
        transform = None
        if kernel:
            transform = lambda image: cv2.GaussianBlur(image, (kernel, kernel), 0)
        result = evaluate(model, split, mode, transform=transform)
        name = f"lr7_blur_{kernel}.json" if kernel else "lr7_video_test.json"
        write_json(RESULTS / name, result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("stills", "video"))
    args = parser.parse_args()
    model, selected = load_detector()
    if args.stage == "stills":
        write_json(RESULTS / "matcher_check.json", check_matcher())
        mode = select_threshold(model, selected)
        evaluate_test(model, selected, mode)
    else:
        evaluate_video(model, load_mode(selected))


if __name__ == "__main__":
    main()
