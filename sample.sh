#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
for name in sample.mp4 note.wav; do
  curl -fsSL "https://one-more-thing-studio.placidbluebell1024.chatgpt.site/$name" -o "$name.tmp"
  mv "$name.tmp" "$name"
done
sha256sum -c samples.sha256
mkdir -p demo
cp sample.mp4 note.wav plan.js demo/
for name in revision.mp4 still.jpg; do
  curl -fsSL "https://one-more-thing-studio.placidbluebell1024.chatgpt.site/$name" -o "demo/$name"
done
