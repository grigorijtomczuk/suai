"""Generate reproducible visual checks for the selected validation run."""
import json
from pathlib import Path

import cv2
import numpy as np
from matplotlib.font_manager import findfont
from PIL import Image, ImageDraw, ImageFont
from ultralytics import YOLO

from preprocess import prepare_frame

ROOT = Path(__file__).resolve().parent
RESULTS = ROOT / "results"
DATASET = ROOT / "dataset"
COLORS = ("#0072B2", "#B23435", "#8B4F00")
CONFIDENCE = 0.25
MATCH_IOU = 0.50


def iou(box_a, box_b):
    a0, a1 = np.asarray(box_a).reshape(2, 2)
    b0, b1 = np.asarray(box_b).reshape(2, 2)
    shared = (np.minimum(a1, b1) - np.maximum(a0, b0)).clip(0).prod()
    return float(shared / ((a1 - a0).prod() + (b1 - b0).prod() - shared))


def review(reference, prediction, names):
    pairs = [(iou(gt["box"], pred["box"]), j, k)
             for j, gt in enumerate(reference) for k, pred in enumerate(prediction)]
    remaining_ref = set(range(len(reference)))
    remaining_pred = set(range(len(prediction)))
    events = []
    for same_class in (True, False):
        for overlap, j, k in sorted(pairs, reverse=True):
            if overlap < MATCH_IOU:
                break
            if j not in remaining_ref or k not in remaining_pred:
                continue
            gt, pred = reference[j], prediction[k]
            if (gt["class_id"] == pred["class_id"]) != same_class:
                continue
            remaining_ref.remove(j)
            remaining_pred.remove(k)
            events.append(dict(type="match" if same_class else "wrong_class",
                               expected=names[gt["class_id"]], predicted=names[pred["class_id"]],
                               iou=round(overlap, 4), confidence=pred["confidence"]))
    for j in sorted(remaining_ref):
        gt = reference[j]
        near = max((iou(gt["box"], pred["box"]) for pred in prediction
                    if gt["class_id"] == pred["class_id"]), default=0.0)
        events.append(dict(type="miss", expected=names[gt["class_id"]], best_same_iou=round(near, 4)))
    for k in sorted(remaining_pred):
        pred = prediction[k]
        events.append(dict(type="extra", predicted=names[pred["class_id"]],
                           confidence=pred["confidence"]))
    return events


def render(frame, boxes, names, size, font):
    image = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    old_width, old_height = image.size
    image.thumbnail(size)
    canvas = Image.new("RGB", size, "#f5f5f5")
    ox, oy = (size[0] - image.width) // 2, (size[1] - image.height) // 2
    canvas.paste(image, (ox, oy))
    sx, sy = image.width / old_width, image.height / old_height
    draw = ImageDraw.Draw(canvas)
    labels = []
    for box in boxes:
        label = names[box["class_id"]]
        confidence = box.get("confidence")
        if confidence is not None:
            label += f" {confidence:.2f}"
        x0, y0, x1, y1 = box["box"]
        x0, x1, y0, y1 = ox + x0 * sx, ox + x1 * sx, oy + y0 * sy, oy + y1 * sy
        color = COLORS[box["class_id"]]
        draw.rectangle((x0, y0, x1, y1), outline=color, width=3)
        labels.append((label, color, x0, y0, x1, y1))

    placed = []
    for label, color, x0, y0, x1, y1 in labels:
        width = draw.textlength(label, font=font) + 6
        height = 25
        anchors = ((x0, y0 - height), (x1 - width, y0 + 2),
                   (x0, y1 - height), (x1 - width, y1 + 2))
        for x, y in anchors:
            x = max(0, min(x, size[0] - width))
            y = max(0, min(y, size[1] - height))
            rect = (x, y, x + width, y + height)
            if all(x + width <= left or x >= right or y + height <= top or y >= bottom
                   for left, top, right, bottom in placed):
                break
        placed.append(rect)
        draw.rectangle(rect, fill=color)
        draw.text((x + 3, y), label, font=font, fill="white")
    return canvas


def main():
    selection = json.loads((RESULTS / "selected_model.json").read_text(encoding="utf-8"))
    model = YOLO(str(ROOT / selection["weights"]))
    names = model.names
    assert list(names.values()) == selection["classes"]
    font_path = findfont("DejaVu Sans")
    font = ImageFont.truetype(font_path, 21)
    title = ImageFont.truetype(font_path, 22)
    tile = (290, 222)
    pairs, report = [], []
    for path in sorted((DATASET / "valid/images").glob("*.jpg")):
        frame = cv2.imread(str(path))
        prepared = prepare_frame(frame)
        height, width = prepared.shape[:2]
        annotations = DATASET / "valid/labels" / (path.stem + ".txt")
        reference = []
        for row in annotations.read_text(encoding="utf-8").splitlines():
            class_id, xc, yc, w, h = row.split()
            xc, yc, w, h = map(float, (xc, yc, w, h))
            box = [(xc - w / 2) * width, (yc - h / 2) * height,
                   (xc + w / 2) * width, (yc + h / 2) * height]
            reference.append(dict(class_id=int(class_id), box=box))
        result = model.predict(prepared, imgsz=selection["imgsz"], conf=CONFIDENCE,
                               iou=0.7, device="cpu", verbose=False)[0]
        prediction = [dict(class_id=int(cls), confidence=round(float(conf), 4), box=box)
                      for box, cls, conf in zip(result.boxes.xyxy.tolist(),
                                                result.boxes.cls.tolist(),
                                                result.boxes.conf.tolist())]
        report.append(dict(image=path.stem, events=review(reference, prediction, names),
                           reference=reference, prediction=prediction))
        pairs.append((path.stem, render(prepared, reference, names, tile, font),
                      render(prepared, prediction, names, tile, font)))
    for start in range(0, len(pairs), 4):
        grid = Image.new("RGB", (1190, 546), "white")
        draw = ImageDraw.Draw(grid)
        for j, (name, left, right) in enumerate(pairs[start:start + 4]):
            x, y = 600 * (j % 2), 273 * (j // 2)
            draw.text((x + 4, y), name, fill="black", font=title)
            draw.text((x + 4, y + 24), "Разметка", fill="black", font=font)
            draw.text((x + 300, y + 24), "Предсказание", fill="black", font=font)
            grid.paste(left, (x, y + 48))
            grid.paste(right, (x + 296, y + 48))
        grid.save(RESULTS / f"valid_examples_{start // 4 + 1}.png")
    (RESULTS / "valid_review.json").write_text(
        json.dumps(dict(conf=CONFIDENCE, iou=MATCH_IOU, frames=report), indent=2),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
