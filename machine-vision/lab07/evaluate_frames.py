"""Evaluate class-aware detections on prepared images with YOLO labels."""
import math
from pathlib import Path

import cv2


def iou(a, b):
    width = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    height = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    intersection = width * height
    union = ((a[2] - a[0]) * (a[3] - a[1])
             + (b[2] - b[0]) * (b[3] - b[1]) - intersection)
    return intersection / union if union > 0 else 0.0


def match_boxes(truth, predicted, match_iou=0.5):
    """Match predictions in descending confidence order to unused references."""
    used = set()
    matches = []
    order = sorted(range(len(predicted)),
                   key=lambda j: predicted[j][1], reverse=True)
    for j in order:
        cls, _, box = predicted[j]
        candidates = ((iou(box, other), i)
                      for i, (label, other) in enumerate(truth)
                      if label == cls and i not in used)
        overlap, i = max(candidates, default=(0.0, -1))
        if i >= 0 and overlap >= match_iou:
            used.add(i)
            matches.append((i, j, overlap))
    return matches


def match_counts(truth, predicted, match_iou=0.5):
    tp = len(match_boxes(truth, predicted, match_iou))
    return tp, len(predicted) - tp, len(truth) - tp


def scores(tp, fp, fn):
    return dict(TP=tp, FP=fp, FN=fn,
                P=tp / (tp + fp) if tp + fp else 0.0,
                R=tp / (tp + fn) if tp + fn else None,
                F1=2 * tp / (2 * tp + fp + fn) if tp + fn else None)


def read_truth(path, width, height, names):
    truth = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        cls_token, xc, yc, bw, bh = line.split()
        cls = int(cls_token)
        xc, yc, bw, bh = map(float, (xc, yc, bw, bh))
        if (cls not in names or not all(math.isfinite(x) for x in (xc, yc, bw, bh))
                or min(bw, bh) <= 0):
            raise ValueError(f"Invalid annotation: {path} ({line})")
        x1, y1, x2, y2 = xc - bw / 2, yc - bh / 2, xc + bw / 2, yc + bh / 2
        if min(x1, y1) < -1e-5 or max(x2, y2) > 1 + 1e-5:
            raise ValueError(f"Annotation outside the image: {path} ({line})")
        truth.append((cls, [x1 * width, y1 * height, x2 * width, y2 * height]))
    return truth


def predict(model, image, mode):
    return model.predict(image, conf=mode["conf"], imgsz=mode["imgsz"],
                         iou=mode["nms_iou"], device=mode["device"],
                         rect=False, verbose=False)[0]


def predictions(result):
    boxes = result.boxes.cpu()
    return [(int(cls), score, box) for cls, score, box in
            zip(boxes.cls.tolist(), boxes.conf.tolist(), boxes.xyxy.tolist())]


def evaluate(model, split, mode, transform=None):
    split = Path(split)
    extensions = {".jpg", ".jpeg", ".png", ".bmp"}
    paths = sorted(p for p in (split / "images").iterdir()
                   if p.suffix.lower() in extensions)
    if not paths:
        raise ValueError(f"No images to evaluate: {split}")
    counts = {cls: [0, 0, 0] for cls in model.names}
    frames = []
    for path in paths:
        image = cv2.imread(str(path))
        if image is None:
            raise ValueError(f"Unreadable image: {path}")
        height, width = image.shape[:2]
        truth = read_truth(split / "labels" / (path.stem + ".txt"),
                           width, height, model.names)
        if transform is not None:
            image = transform(image)
            if image.shape[:2] != (height, width):
                raise ValueError("Transformation changed the frame geometry")
        predicted = predictions(predict(model, image, mode))
        matches = match_boxes(truth, predicted, mode["match_iou"])
        for cls, _ in truth:
            counts[cls][2] += 1
        for cls, _, _ in predicted:
            counts[cls][1] += 1
        for i, _, _ in matches:
            tp, fp, fn = counts[truth[i][0]]
            counts[truth[i][0]] = [tp + 1, fp - 1, fn - 1]
        frames.append(dict(image=path.name, truth=truth, predictions=predicted,
                           matches=matches))
    totals = [sum(row[i] for row in counts.values()) for i in range(3)]
    classes = {model.names[cls]: scores(*row) for cls, row in counts.items()}
    return dict(images=len(paths), **scores(*totals), classes=classes, frames=frames)


def check_matcher():
    box = [0, 0, 10, 10]
    truth = [(0, box)]
    prediction = (0, 0.9, box)
    cases = [
        ("correct", [prediction], (1, 0, 0)),
        ("duplicate", [prediction, (0, 0.7, box)], (1, 1, 0)),
        ("wrong_class", [(1, 0.9, box)], (0, 1, 1)),
    ]
    checked = {}
    for name, predicted, expected in cases:
        actual = match_counts(truth, predicted)
        if actual != expected:
            raise AssertionError((name, actual, expected))
        checked[name] = actual
    return checked
