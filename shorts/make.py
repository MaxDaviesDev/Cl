#!/usr/bin/env python3
"""batch.json -> voice (Kokoro) -> word timings -> Remotion render -> out/<id>.mp4

Usage:  .venv/bin/python make.py [--only ID] [--voice am_michael] [--speed 1.1] [--no-render]
Uses 0 Claude tokens. Word timings come from faster-whisper when its model is available,
otherwise they are estimated from each line's audio length (lines are synthesized separately).
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent
VIDEO = ROOT / "video"
GAP = 0.12  # seconds of silence between lines
FADE = 0.015  # short fades so joins between lines never click
MIN_SECONDS = 60.5  # every video must be >= 1:00
NUMBERS = ROOT / "numbers.json"  # id -> "AI TIP #N", stable across re-renders
BROWSER = os.environ.get(
    "REMOTION_BROWSER",
    "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell",
)


def load_whisper():
    try:
        from faster_whisper import WhisperModel
        return WhisperModel("base.en", device="cpu", compute_type="int8",
                            download_root=str(ROOT / "models" / "whisper"))
    except Exception as e:  # not installed or model download blocked
        print(f"  (whisper unavailable, estimating word timings: {type(e).__name__})")
        return None


def estimate_words(text, start, dur, line_idx):
    words = text.split()
    weights = [len(re.sub(r"\W", "", w)) + 2 for w in words]
    total, t, out = sum(weights), start, []
    for w, wt in zip(words, weights):
        d = dur * wt / total
        out.append({"text": w, "start": round(t, 3), "end": round(t + d, 3), "line": line_idx})
        t += d
    return out


def whisper_words(model, wav, text, start, line_idx):
    segs, _ = model.transcribe(wav, word_timestamps=True, initial_prompt=text)
    ws = [w for s in segs for w in s.words]
    script_words = text.split()
    if len(ws) != len(script_words):  # mismatch: keep script spelling, fall back to estimate
        return None
    return [{"text": sw, "start": round(start + w.start, 3), "end": round(start + w.end, 3), "line": line_idx}
            for sw, w in zip(script_words, ws)]


def trim(audio, sr, thresh=0.01):
    """Trim silence at both ends, then fade in/out so concatenated lines join smoothly."""
    idx = np.where(np.abs(audio) > thresh)[0]
    if not idx.size:
        return audio
    a = audio[max(0, idx[0] - int(0.02 * sr)): idx[-1] + int(0.06 * sr)].copy()
    n = int(FADE * sr)
    a[:n] *= np.linspace(0, 1, n)
    a[-n:] *= np.linspace(1, 0, n)
    return a


def tip_number(sid):
    nums = json.loads(NUMBERS.read_text()) if NUMBERS.exists() else {}
    if sid not in nums:
        nums[sid] = max(nums.values(), default=0) + 1
        NUMBERS.write_text(json.dumps(nums, indent=1))
    return nums[sid]


def build(script, tts, whisper, voice, speed):
    """Synthesize; if the voiceover is under MIN_SECONDS, re-synthesize slightly slower (down to 0.85x)."""
    props, t = _build(script, tts, whisper, voice, speed)
    if t < MIN_SECONDS:
        slower = max(0.85, speed * t / MIN_SECONDS)
        print(f"  {t:.1f}s is under {MIN_SECONDS}s, retrying at speed {slower:.2f}")
        props, t = _build(script, tts, whisper, voice, slower)
    if t < MIN_SECONDS:
        sys.exit(f"[{script['id']}] only {t:.1f}s even at 0.85x: script too short, regenerate it with more lines")
    return props, t


def _build(script, tts, whisper, voice, speed):
    sid = script["id"]
    pub = VIDEO / "public" / sid
    pub.mkdir(parents=True, exist_ok=True)
    hook = f"{script['kicker'].rstrip(': ')}: {script['hook']}" if script.get("kicker") else script["hook"]
    seq = [("hook", hook)] + [("step", l) for l in script["lines"]] + [("loop", script["loop_line"])]

    chunks, lines, words, t, sr = [], [], [], 0.0, 24000
    for i, (kind, text) in enumerate(seq):
        audio, sr = tts.create(text, voice=voice, speed=speed, lang="en-us")
        audio = trim(audio, sr)
        dur = len(audio) / sr
        tmp = pub / f"line{i}.wav"
        sf.write(tmp, audio, sr)
        ws = whisper_words(whisper, str(tmp), text, t, i) if whisper else None
        words += ws or estimate_words(text, t, dur, i)
        tmp.unlink()
        lines.append({"text": text, "start": round(t, 3), "end": round(t + dur, 3), "kind": kind})
        chunks += [audio, np.zeros(int(GAP * sr), dtype=audio.dtype)]
        t += dur + GAP

    raw = pub / "raw.wav"
    sf.write(raw, np.concatenate(chunks), sr)
    # gentle cleanup: cut rumble, soften harsh highs, even out loudness to -14 LUFS (platform target)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-af",
                    "highpass=f=70,lowpass=f=11000,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120,"
                    "loudnorm=I=-14:TP=-1.5:LRA=9", "-ar", "48000", str(pub / "voice.wav")], check=True)
    raw.unlink()
    props = {"audio": f"{sid}/voice.wav", "duration": round(t, 3),
             "onScreenText": script["on_screen_text"], "tipNumber": tip_number(sid), "lines": lines, "words": words}
    (pub / "props.json").write_text(json.dumps(props))
    return pub / "props.json", t


def render(sid, props_path):
    out = ROOT / "out" / f"{sid}.mp4"
    out.parent.mkdir(exist_ok=True)
    cmd = ["npx", "remotion", "render", "src/index.ts", "Short", str(out), f"--props={props_path}",
           "--log=error", "--concurrency=50%"]
    if Path(BROWSER).exists():
        cmd.append(f"--browser-executable={BROWSER}")
    subprocess.run(cmd, cwd=VIDEO, check=True)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--batch", default=str(ROOT / "batch.json"))
    ap.add_argument("--only", help="render a single script id")
    ap.add_argument("--voice", default="af_heart")
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--no-render", action="store_true")
    a = ap.parse_args()

    scripts = json.load(open(a.batch))
    if a.only:
        scripts = [s for s in scripts if s["id"] == a.only] or sys.exit(f"no script with id {a.only}")
    tts = Kokoro(str(ROOT / "models/kokoro-v1.0.onnx"), str(ROOT / "models/voices-v1.0.bin"))
    whisper = load_whisper()
    for s in scripts:
        props, dur = build(s, tts, whisper, a.voice, a.speed)
        print(f"[{s['id']}] voice {dur:.1f}s")
        if not a.no_render:
            print(f"  -> {render(s['id'], props)}")


if __name__ == "__main__":
    main()
