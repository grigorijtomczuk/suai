"""Extract frames for manual annotation or process a new video end to end."""
import argparse
import csv
import json
import subprocess
import sys
import time
from pathlib import Path

import cv2
import numpy as np

from evaluate_frames import predict, predictions
from run_lab07 import LAB06, RESULTS, ROOT, load_detector, load_mode, write_json

sys.path.insert(0, str(LAB06))
from preprocess import prepare_frame


def probe(source):
    """Read presentation timestamps, including those of variable-rate videos."""
    output = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames",
        "-show_streams", "-show_entries",
        "stream=avg_frame_rate,r_frame_rate,duration:frame=best_effort_timestamp_time",
        "-of", "json", str(source),
    ])
    probe_data = json.loads(output)
    fps_num, fps_den = map(int, probe_data["streams"][0]["avg_frame_rate"].split("/"))
    if fps_num <= 0 or fps_den <= 0:
        raise ValueError("Invalid average frame rate")
    timestamps = np.array([float(row["best_effort_timestamp_time"])
                           for row in probe_data["frames"]])
    if len(timestamps) < 2:
        raise ValueError("The clip has fewer than two timestamped frames")
    if np.any(np.diff(timestamps) <= 0):
        raise ValueError("Presentation timestamps must be strictly increasing")
    return fps_num / fps_den, timestamps - timestamps[0]


def extract(source, timestamps, sample_count):
    """Keep distinct frames spaced across the full duration of the clip."""
    if not 30 <= sample_count <= len(timestamps):
        raise ValueError("Choose at least 30 frames within the duration of the clip")
    samples = dict.fromkeys(np.linspace(0, len(timestamps) - 1, sample_count,
                                        dtype=int).tolist())
    out = ROOT / "video_test"
    images = out / "images"
    images.mkdir(parents=True, exist_ok=False)
    (out / "labels").mkdir()
    cap = cv2.VideoCapture(str(source))
    try:
        for index in range(len(timestamps)):
            ok, raw = cap.read()
            if not ok:
                raise RuntimeError(f"Unable to decode frame {index}")
            if index in samples:
                path = images / f"test_video_{index:06d}.png"
                if not cv2.imwrite(str(path), prepare_frame(raw)):
                    raise RuntimeError(f"Unable to write {path}")
                samples[index] = path.name
    finally:
        cap.release()
    write_json(out / "frames.json", [
        dict(frame=index, time_s=float(timestamps[index]), image=name)
        for index, name in samples.items()
    ])


def distribution(seconds):
    return dict(mean_ms=float(np.mean(seconds) * 1000),
                median_ms=float(np.median(seconds) * 1000),
                p95_ms=float(np.percentile(seconds, 95) * 1000))


def process(source, out, fps, timestamps):
    model, selected = load_detector()
    mode = load_mode(selected)
    cap = cv2.VideoCapture(str(source))
    try:
        ok, raw = cap.read()
        if not ok:
            raise ValueError(f"Unreadable video: {source}")
        first_frame = prepare_frame(raw)
        height, width = first_frame.shape[:2]
        for _ in range(5):
            predict(model, first_frame, mode)
    finally:
        cap.release()

    out.mkdir(parents=True, exist_ok=False)
    cap = cv2.VideoCapture(str(source))
    writer = cv2.VideoWriter(str(out / "annotated.mp4"),
                             cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
    predict_times = []
    cycle_times = []
    try:
        if not writer.isOpened():
            raise RuntimeError("Unable to open the annotated MP4 for writing")
        with (out / "detections.csv").open("w", newline="", encoding="utf-8-sig") as detect_file, \
             (out / "timings.csv").open("w", newline="", encoding="utf-8-sig") as time_file:
            detection_log = csv.writer(detect_file)
            timing_log = csv.writer(time_file)
            detection_log.writerow(["frame", "time_s", "class", "conf",
                                    "x1", "y1", "x2", "y2"])
            timing_log.writerow(["frame", "time_s", "predict_ms", "cycle_ms", "objects"])
            for index, timestamp in enumerate(timestamps):
                started = time.perf_counter()
                ok, raw = cap.read()
                if not ok:
                    raise RuntimeError(f"Unable to decode frame {index}")
                frame = prepare_frame(raw)
                if frame.shape[:2] != (height, width):
                    raise ValueError("Video dimensions changed")
                before_predict = time.perf_counter()
                result = predict(model, frame, mode)
                predict_s = time.perf_counter() - before_predict
                boxes = predictions(result)
                writer.write(result.plot())
                for cls, confidence, box in boxes:
                    detection_log.writerow([index, timestamp, model.names[cls],
                                            confidence, *box])
                cycle_s = time.perf_counter() - started
                timing_log.writerow([index, timestamp, predict_s * 1000,
                                     cycle_s * 1000, len(boxes)])
                predict_times.append(predict_s)
                cycle_times.append(cycle_s)
            if cap.grab():
                raise RuntimeError("Decoded frame count differs from the timestamp count")
    finally:
        cap.release()
        writer.release()
    intervals = np.diff(timestamps)
    budgets = np.append(intervals, 1 / fps)
    write_json(out / "summary.json", dict(
        frames=len(cycle_times), source_fps=fps, width=width, height=height,
        duration_s=float(timestamps[-1] + 1 / fps),
        variable_intervals=bool(np.any(np.abs(intervals - 1 / fps) > 0.001)),
        predict=distribution(predict_times), cycle=distribution(cycle_times),
        processing_fps=len(cycle_times) / sum(cycle_times),
        over_budget_percent=float(100 * np.mean(np.asarray(cycle_times) > budgets)),
        mode=mode,
    ))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("extract", "process"))
    parser.add_argument("--source", type=Path, default=ROOT / "data/video/test_video.mp4")
    parser.add_argument("--samples", type=int, default=30)
    parser.add_argument("--output", type=Path, default=RESULTS / "video")
    args = parser.parse_args()
    fps, timestamps = probe(args.source)
    if args.stage == "extract":
        extract(args.source, timestamps, args.samples)
    else:
        process(args.source, args.output, fps, timestamps)


if __name__ == "__main__":
    main()
