"""Reproduce the PCB1 preprocessing experiment with the JPEGs in data/raw."""

import json
import platform
from pathlib import Path
from statistics import mean
from time import perf_counter

import cv2
import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent
REPEATS = 50
SIZE = 640
PADDING = 114
ALPHA, BETA, GAMMA = 1.10, 5, 0.80
CLIP_LIMIT, GRID = 2.0, (8, 8)


def read_image(path):
    image = cv2.imdecode(np.frombuffer(path.read_bytes(), np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"Cannot decode {path}")
    return image


def write_png(path, image):
    success, data = cv2.imencode(".png", image)
    if not success:
        raise ValueError(f"Cannot encode {path}")
    path.write_bytes(data.tobytes())


def gray(image):
    return cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)


def local_contrast(image, clahe):
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    lab[:, :, 0] = clahe.apply(lab[:, :, 0])
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def fit_size(image, size=SIZE):
    h, w = image.shape[:2]
    scale = size / max(w, h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    resized = cv2.resize(
        image, (nw, nh), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR
    )
    top, left = (size - nh) // 2, (size - nw) // 2
    bottom, right = size - nh - top, size - nw - left
    fitted = cv2.copyMakeBorder(
        resized, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(PADDING,) * 3
    )
    return fitted, {"size": [nw, nh], "padding": [top, bottom, left, right]}


def brightness_stats(image):
    arr = gray(image)
    return {
        "mean": float(arr.mean()),
        "std": float(arr.std()),
        "p01": float(np.percentile(arr, 1)),
        "p99": float(np.percentile(arr, 99)),
        "black_pct": float(100 * np.mean(arr == 0)),
        "white_pct": float(100 * np.mean(arr == 255)),
        "clipped_pct": float(100 * np.mean(np.any(image == 255, axis=2))),
    }


def impulse_noise(image):
    noisy = image.copy()
    rng = np.random.default_rng(42)
    pixels = noisy.reshape(-1, 3)
    picked = rng.choice(len(pixels), round(len(pixels) * 0.01), replace=False)
    split = len(picked) // 2
    pixels[picked[:split]] = 0
    pixels[picked[split:]] = 255
    return noisy


def mean_ms(function, images, repeats=REPEATS, warmups=5):
    for i in range(warmups):
        function(images[i % len(images)])
    times = []
    for i in range(repeats):
        start = perf_counter()
        function(images[i % len(images)])
        times.append((perf_counter() - start) * 1000)
    return mean(times)


def display(ax, image, title, limit=255):
    if image.ndim == 2:
        ax.imshow(image, cmap="gray", vmin=0, vmax=limit)
    else:
        ax.imshow(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
    ax.set_title(title, fontsize=11, pad=5)
    ax.axis("off")


def panels(path, items, rows, columns, figsize):
    fig, axes = plt.subplots(rows, columns, figsize=figsize, layout="constrained")
    for ax, item in zip(np.ravel(axes), items, strict=True):
        display(ax, *item)
    fig.savefig(path, dpi=185, bbox_inches="tight", pad_inches=0.05)
    plt.close(fig)


def detail(image):
    h, w = image.shape[:2]
    return image[round(h * 0.34):round(h * 0.50), round(w * 0.40):round(w * 0.56)]


def main():
    cv2.setNumThreads(1)
    plt.rcParams.update({"font.family": "DejaVu Sans", "axes.spines.top": False,
                         "axes.spines.right": False})
    raw = ROOT / "data" / "raw"
    processed = ROOT / "data" / "processed"
    results = ROOT / "results"
    paths = sorted(p for p in raw.iterdir() if p.suffix.lower() in {".jpg", ".jpeg"})
    if len(paths) < 20:
        raise ValueError("At least 20 source JPEGs are required")
    processed.mkdir(parents=True, exist_ok=True)
    results.mkdir(parents=True, exist_ok=True)

    source = [read_image(path) for path in paths]
    sample_idx = len(paths) // 2
    frame = source[sample_idx]
    luminance = gray(frame)
    hue, saturation, value = cv2.split(cv2.cvtColor(frame, cv2.COLOR_BGR2HSV))

    clahe = cv2.createCLAHE(clipLimit=CLIP_LIMIT, tileGridSize=GRID)
    lut = np.rint(255 * (np.arange(256) / 255) ** GAMMA).astype(np.uint8)
    corrections = [
        ("original", frame, "Исходный снимок"),
        ("linear", cv2.convertScaleAbs(frame, alpha=ALPHA, beta=BETA), "Линейная коррекция"),
        ("gamma", cv2.LUT(frame, lut), "Гамма-коррекция"),
        ("clahe", local_contrast(frame, clahe), "CLAHE"),
    ]
    filters = [
        ("gaussian", "Гауссов", lambda img: cv2.GaussianBlur(img, (5, 5), 0)),
        ("median", "Медианный", lambda img: cv2.medianBlur(img, 5)),
        ("bilateral", "Билатеральный", lambda img: cv2.bilateralFilter(img, 9, 75, 75)),
    ]
    noisy = impulse_noise(frame)
    filter_panels = [(detail(noisy), "Кадр с импульсным шумом")]
    filter_stats = {}
    for key, title, apply in filters:
        filtered = apply(noisy)
        filter_panels.append((detail(filtered), title))
        filter_stats[key] = {
            "mean_ms": mean_ms(apply, [frame]),
            "psnr_db": cv2.PSNR(frame, filtered),
            "clean_mae": float(np.abs(apply(frame).astype(np.int16) - frame).mean()),
        }

    def preprocess(image):
        return fit_size(local_contrast(image, clahe))

    prepared = []
    geometry = {}
    for path, image in zip(paths, source, strict=True):
        output, dimensions = preprocess(image)
        write_png(processed / (path.stem + ".png"), output)
        prepared.append(output)
        geometry[path.name] = dimensions

    stats = {
        "python": platform.python_version(),
        "opencv": cv2.__version__,
        "numpy": np.__version__,
        "system": f"macOS {platform.mac_ver()[0]} / {platform.machine()}",
        "repeats": REPEATS,
        "sample": paths[sample_idx].name,
        "samples": len(paths),
        "formats": sorted({(im.shape[1], im.shape[0], im.shape[2], str(im.dtype))
                           for im in source}),
        "brightness": {k: brightness_stats(im)
                       for k, im, _ in corrections},
        "noisy_psnr_db": cv2.PSNR(frame, noisy),
        "filters": filter_stats,
        "pipeline_ms": mean_ms(preprocess, source, 3 * len(source)),
        "pipeline_repeats": 3 * len(source),
        "geometry": geometry,
    }
    (results / "measurements.json").write_text(json.dumps(stats, indent=2) + "\n")

    fig, axes = plt.subplots(1, 2, figsize=(7.1, 2.6), layout="constrained")
    display(axes[0], frame, f"Исходный снимок {paths[sample_idx].name}")
    ax = axes[1]
    ax.plot(np.arange(256), np.bincount(luminance.ravel(), minlength=256),
            color="#1e4563", linewidth=1.2)
    ax.set(xlim=(0, 255), xlabel="Уровень яркости", ylabel="Количество пикселей")
    ax.grid(alpha=0.25)
    fig.savefig(results / "01_source_hist.png", dpi=185, bbox_inches="tight")
    plt.close(fig)
    panels(results / "02_channels.png", [
        (luminance, "Оттенки серого"), (hue, "Цветовой тон H", 179),
        (saturation, "Насыщенность S"), (value, "Яркость V"),
    ], 2, 2, (6.6, 4.7))
    panels(results / "03_correction.png",
           [(im, title) for _, im, title in corrections], 2, 2, (6.6, 4.7))
    panels(results / "04_filters.png", filter_panels, 2, 2, (6.1, 4.5))
    write_png(results / "05_prepared.png", prepared[sample_idx])

    pair_images = []
    for i in (0, sample_idx, len(paths) - 1):
        pair_images.extend([(source[i], paths[i].name), (prepared[i], paths[i].stem + ".png")])
    panels(results / "06_pairs.png", pair_images, 3, 2, (6.0, 6.7))
    print(f"Processed {len(source)} JPEGs. Mean pipeline time: {stats['pipeline_ms']:.3f} ms")


if __name__ == "__main__":
    main()
