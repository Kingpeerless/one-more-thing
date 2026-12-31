#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:$PATH"
if ! command -v uv >/dev/null; then
 python3 -m pip install --target .tools uv
 export PATH="$PWD/.tools/bin:$PATH"
fi
if [[ ! -x .vision/bin/python ]]; then uv venv --python 3.12 .vision; fi
uv pip install --python .vision/bin/python --no-deps numpy==2.2.6 tokenizers==0.22.1 onnxruntime==1.23.2
mkdir -p models
while read -r hash name; do
 case "$name" in
 tokenizer.json) path=$name;;
 text_model_quantized.onnx|vision_model_quantized.onnx) path="onnx/$name";;
 *) exit 1;;
 esac
 if ! echo "$hash  models/$name"|sha256sum -c --status 2>/dev/null; then
 echo "Fetching $name on the Sprite"
 curl -fsSL --retry 2 --max-time 360 "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/$path" -o "models/$name.tmp"
 echo "$hash  models/$name.tmp"|sha256sum -c -
 mv "models/$name.tmp" "models/$name"
 fi
done <models.sha256
(cd models && sha256sum -c -) <models.sha256
.vision/bin/python -c "import vision;vision.net('vision');vision.net('text');print('CLIP ready')"
