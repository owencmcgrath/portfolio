#!/usr/bin/env python3
# One-time, manual, local tool — NOT part of the Vercel build.
#
# Generates word-level timestamps from a recorded audio file using
# faster-whisper, for driving karaoke-style word highlighting during
# playback. Run this once per post, after recording narration, and commit
# the resulting .words.json alongside the post's content.
#
# Setup (once): pip install faster-whisper --break-system-packages
# Usage:
#   python3 scripts/align-words.py content/2026-09/slug.mp3 \
#       > content/2026-09/slug.words.json

import sys
import json
from faster_whisper import WhisperModel

def main():
    if len(sys.argv) < 2:
        print("Usage: align-words.py <audio-file>", file=sys.stderr)
        sys.exit(1)

    audio_path = sys.argv[1]

    # "small" balances accuracy and speed. Use "base" for faster/rougher,
    # "medium" for tighter word boundaries at the cost of runtime.
    model = WhisperModel("small", device="cpu", compute_type="int8")

    segments, _ = model.transcribe(
        audio_path,
        word_timestamps=True,
        language="en",
    )

    words = []
    for segment in segments:
        for word in segment.words:
            words.append({
                "word": word.word.strip(),
                "start": round(word.start, 3),
                "end": round(word.end, 3),
            })

    json.dump(words, sys.stdout, indent=2)

if __name__ == "__main__":
    main()
