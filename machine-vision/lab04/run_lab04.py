"""Reproduce the measurements and figures for lab 4, variant 6."""

import argparse
import json
from pathlib import Path

import cv2
import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection


ROOT = Path(__file__).resolve().parent
LAB03 = ROOT.parent / "lab03"
FRAME = "0012"
CANNY_PAIRS = ((50, 150), (130, 240))


def grayscale(bgr):
    b, g, r = cv2.split(bgr.astype(np.float32))
    return np.rint(0.2126 * r + 0.7152 * g + 0.0722 * b).astype(np.uint8)


def threshold_sweep(gray):
    masks = {}
    for threshold in (60, 75, 90, 105, 120):
        masks[threshold] = np.where(gray > threshold, 255, 0).astype(np.uint8)
    return masks


def contour_record(contour, top):
    x, y, w, h = cv2.boundingRect(contour)
    return {
        "area": cv2.contourArea(contour),
        "perimeter": cv2.arcLength(contour, True),
        "bbox": [x, y + top, w, h],
    }


def compare_masks(mask, reference):
    foreground = mask != 0
    intersection = np.count_nonzero(foreground & reference)
    false_positive = np.count_nonzero(foreground & ~reference)
    return {
        "pixels": int(np.count_nonzero(foreground)),
        "intersection": int(intersection),
        "outside": int(false_positive),
        "iou": float(intersection / np.count_nonzero(foreground | reference)),
        "coverage": float(intersection / np.count_nonzero(reference)),
    }


def orb_matches(gray, mask, angle):
    height, width = gray.shape
    transform = cv2.getRotationMatrix2D((width / 2, height / 2), angle, 1)
    rotated = cv2.warpAffine(gray, transform, (width, height), borderValue=114)
    rotated_mask = cv2.warpAffine(
        mask, transform, (width, height), flags=cv2.INTER_NEAREST
    )
    orb = cv2.ORB_create(nfeatures=60)
    points, desc = orb.detectAndCompute(gray, mask)
    rotated_points, rotated_desc = orb.detectAndCompute(rotated, rotated_mask)
    candidates = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(
        desc, rotated_desc
    )
    accepted = []
    errors = []
    for match in candidates:
        x, y = points[match.queryIdx].pt
        expected = transform @ [x, y, 1]
        error = np.linalg.norm(expected - rotated_points[match.trainIdx].pt)
        if error <= 3:
            accepted.append(match)
            errors.append(error)
    plot = cv2.drawMatches(
        gray, points, rotated, rotated_points, accepted, None,
        matchColor=(32, 215, 72), singlePointColor=(255, 160, 20),
    )
    return plot, {
        "angle": angle,
        "original": len(points),
        "rotated": len(rotated_points),
        "mutual": len(candidates),
        "verified": len(accepted),
        "median_residual": float(np.median(errors)),
    }


def hog_cells(roi, cell=16, nbins=9):
    gx = cv2.Sobel(roi, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(roi, cv2.CV_32F, 0, 1, ksize=3)
    magnitude = np.hypot(gx, gy)
    position = (np.degrees(np.arctan2(gy, gx)) % 180) * nbins / 180
    ny, nx = (n // cell for n in roi.shape)
    hist = np.zeros((ny, nx, nbins))
    for y, x in np.ndindex(ny, nx):
        area = np.s_[y * cell:(y + 1) * cell, x * cell:(x + 1) * cell]
        weights = magnitude[area].ravel()
        values = position[area].ravel()
        lower = np.floor(values).astype(int)
        fraction = values - lower
        hist[y, x] = (
            np.bincount(lower % nbins, weights * (1 - fraction), minlength=nbins)
            + np.bincount((lower + 1) % nbins, weights * fraction, minlength=nbins)
        )

    display = np.zeros_like(hist)
    counts = np.zeros((ny, nx, 1))
    for y, x in np.ndindex(ny - 1, nx - 1):
        block = np.s_[y:y + 2, x:x + 2]
        values = hist[block]
        normalized = np.minimum(values / (np.linalg.norm(values) + 1e-6), 0.2)
        display[block] += normalized / (np.linalg.norm(normalized) + 1e-6)
        counts[block] += 1
    return display / counts


def draw_hog(ax, roi):
    cell = 16
    histogram = hog_cells(roi, cell)
    ax.imshow(roi, cmap="gray", vmin=0, vmax=255, alpha=0.36)
    segments = []
    strengths = []
    for y, x, k in np.ndindex(histogram.shape):
        strength = histogram[y, x, k] / histogram.max()
        if strength < 0.18:
            continue
        angle = k * np.pi / histogram.shape[2]
        center = np.array([x + 0.5, y + 0.5]) * cell
        delta = np.array([np.cos(angle), np.sin(angle)]) * cell * strength * 0.46
        segments.append([center - delta, center + delta])
        strengths.append(strength)
    colors = [(0.01, 0.21, 0.35, 0.35 + 0.65 * s) for s in strengths]
    ax.add_collection(LineCollection(segments, colors=colors, linewidths=1))
    ax.set_axis_off()


def panel(ax, img, title=None):
    if img.ndim == 3:
        ax.imshow(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    else:
        ax.imshow(img, cmap="gray", vmin=0, vmax=255)
    if title:
        ax.set_title(title, fontsize=11)
    ax.set_axis_off()


def save(fig, path):
    fig.savefig(path, dpi=185, bbox_inches="tight", pad_inches=0.07)
    plt.close(fig)


def main(output):
    output.mkdir(parents=True, exist_ok=True)
    full = cv2.imread(str(LAB03 / "data" / "processed" / f"{FRAME}.png"))
    if full is None:
        raise FileNotFoundError(f"Файл {FRAME}.png из ЛР № 3 не найден")
    preparation = json.loads((LAB03 / "results" / "measurements.json").read_text())
    top, bottom, left, right = preparation["geometry"][f"{FRAME}.JPG"]["padding"]
    scene = full[top:full.shape[0] - bottom, left:full.shape[1] - right]
    gray = grayscale(scene)
    smooth = cv2.GaussianBlur(gray, (5, 5), 1.2)

    fig, ax = plt.subplots(figsize=(3.05, 3.05), layout="constrained")
    panel(ax, full)
    save(fig, output / "01_source.png")

    fig, axes = plt.subplots(1, 2, figsize=(7.1, 2.64), layout="constrained")
    edges = {}
    for ax, pair in zip(axes, CANNY_PAIRS):
        edge = cv2.Canny(smooth, *pair)
        edge[:3] = edge[-3:] = 0
        edges[pair] = edge
        panel(ax, edge, f"Пороги {pair[0]} и {pair[1]}")
    save(fig, output / "02_canny.png")
    chosen_edges = edges[CANNY_PAIRS[-1]]
    closed = cv2.morphologyEx(
        chosen_edges, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)
    )
    contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    retained = [
        cnt for cnt in sorted(contours, key=cv2.contourArea, reverse=True)
        if cv2.contourArea(cnt) >= 300
    ]
    board = retained[0]
    x, y, width, height = cv2.boundingRect(board)
    board_mask = cv2.drawContours(np.zeros_like(gray), [board], -1, 255, cv2.FILLED)

    overlay = scene.copy()
    cv2.drawContours(overlay, retained, -1, (55, 238, 79), 2)
    for contour in retained:
        px, py, w, h = cv2.boundingRect(contour)
        cv2.rectangle(overlay, (px, py), (px + w - 1, py + h - 1), (30, 45, 255), 2)
    fig, ax = plt.subplots(figsize=(4.5, 3.2), layout="constrained")
    panel(ax, overlay)
    save(fig, output / "03_contours.png")

    orb_view, orb = orb_matches(gray, board_mask, 25)
    fig, ax = plt.subplots(figsize=(7.1, 2.75), layout="constrained")
    panel(ax, orb_view)
    save(fig, output / "04_orb.png")

    fig, (hist_ax, hog_ax) = plt.subplots(1, 2, figsize=(7.1, 2.55), layout="constrained")
    color_means = []
    sel = board_mask.astype(bool)
    for channel, label, color in zip((2, 1, 0), "RGB", ("#b62d3e", "#127652", "#2154a4")):
        hist = cv2.calcHist([scene], [channel], board_mask, [256], [0, 256]).ravel()
        hist_ax.plot(hist / hist.sum() * 100, label=label, color=color, linewidth=1.1)
        color_means.append(float(scene[:, :, channel][sel].mean()))
    hist_ax.legend(loc="upper left", ncol=3, fontsize=8)
    hist_ax.set(xlim=(0, 255), xlabel="Уровень канала", ylabel="Доля пикселей, %")
    hist_ax.grid(alpha=0.25)
    draw_hog(hog_ax, gray[y:y + height, x:x + width])
    save(fig, output / "05_features.png")

    masks = threshold_sweep(gray)
    scores = {t: compare_masks(mask, sel) for t, mask in masks.items()}
    best = max(scores, key=lambda t: scores[t]["iou"])
    fig, axes = plt.subplots(2, 3, figsize=(7.1, 3.7), layout="constrained")
    for ax, (threshold, mask) in zip(axes.flat, masks.items()):
        panel(ax, mask, f"Порог {threshold}")
    panel(axes.flat[-1], board_mask, "Маска по контуру")
    save(fig, output / "06_thresholds.png")

    stats = {
        "frame": FRAME,
        "opencv": cv2.__version__,
        "shape": list(full.shape),
        "scene_shape": list(gray.shape),
        "padding": [top, bottom, left, right],
        "canny": {str(pair): int(np.count_nonzero(e)) for pair, e in edges.items()},
        "all_contours": len(contours),
        "retained": [contour_record(cnt, top) for cnt in retained],
        "contour_pixels": int(np.count_nonzero(board_mask)),
        "color_mean_rgb": color_means,
        "orb": orb,
        "thresholds": scores,
        "best_threshold": best,
    }
    (output / "measurements.json").write_text(json.dumps(stats, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "results")
    main(parser.parse_args().output)
