#!/bin/sh
set -eu

research=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
platform=${DOCUUM_DIR:-"$HOME/dev/remote/docuum"}
weights="$research/.weights/rubert-nli.onnx"

set -- --mode hybrid
if [ -f "$weights" ]; then
    set -- "$@" --onnx-weights "$weights"
fi
exec uv run --project "$platform" --extra nli docuum \
    "$research/corpus/requirements.txt" "$research/corpus/design.txt" \
    --gold "$research/corpus/gold.json" --summary "$@"
