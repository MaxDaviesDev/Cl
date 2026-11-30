#!/usr/bin/env python3
"""batch.json -> voice -> word timings -> mouth envelope -> Remotion render -> out/<id>.mp4

Usage:  .venv/bin/python make.py [--only ID] [--tts chatterbox|kokoro] [--voice-ref me.wav] [--no-render]
Uses 0 Claude tokens.
  --tts chatterbox  most human (default; runs tts_chatterbox.py in .venv-cb). --voice-ref clones a voice
                    from a 10s+ clean sample you have rights to.
  --tts kokoro      fast fallback (--voice af_heart, --speed 1.0)
Word timings come from faster-whisper when available, else are estimated per line.
"""
import argparse, json, os, re, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent
VIDEO = ROOT / "video"
FPS = 30
GAP = 0.14  # seconds of silence between lines
FADE = 0.015  # short fades so joins between lines never click
MIN_SECONDS = 60.5  # every video must be >= 1:00
MAX_STRETCH = 0.85  # slowest playback rate allowed to reach MIN_SECONDS
NUMBERS = ROOT / "numbers.json"  # id -> "AI TIP #N", stable across re-renders
CB_PY = ROOT / ".venv-cb" / "bin" / "python"
os.environ.setdefault("HF_HOME", str(ROOT / "models" / "hf"))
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
        out.append({"text": w, "start": t, "end": t + d, "line": line_idx})
        t += d
    return out


def whisper_words(model, audio, sr, text, start, line_idx):
    # pass 16 kHz mono float32 directly (avoids faster-whisper's file decoder / PyAV version issues)
    n = int(len(audio) * 16000 / sr)
    a16 = np.interp(np.linspace(0, len(audio) - 1, n), np.arange(len(audio)), audio).astype(np.float32)
    segs, _ = model.transcribe(a16, word_timestamps=True, initial_prompt=text)
    ws = [w for s in segs for w in s.words]
    script_words = text.split()
    if len(ws) != len(script_words):  # mismatch: keep script spelling, fall back to estimate
        return None
    return [{"text": sw, "start": start + w.start, "end": start + w.end, "line": line_idx}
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


def as_line(l):
    return l if isinstance(l, dict) else {"text": l}


def scenes(script):
    """(kind, text, pose, prop, ui) for every spoken line, in order."""
    hook = f"{script['kicker'].rstrip(': ')}: {script['hook']}" if script.get("kicker") else script["hook"]
    seq = [("hook", hook, script.get("hook_pose", "stressed"), script.get("hook_prop", "none"), None)]
    for l in map(as_line, script["lines"]):
        seq.append(("step", l["text"], l.get("pose"), l.get("prop", "none"), l.get("ui")))
    seq.append(("loop", script["loop_line"], "pointing", "none", None))
    return seq


def synth_lines(texts, a, workdir, cache):
    """Return [(audio, sr)] per line, reusing cached lines whose text/voice settings are unchanged."""
    import hashlib
    cache.mkdir(parents=True, exist_ok=True)
    key = lambda s: hashlib.sha1(json.dumps([s, a.tts, a.voice_ref, a.exaggeration, a.cfg, a.voice, a.speed]).encode()).hexdigest()[:16]
    paths = [cache / f"{key(s)}.wav" for s in texts]
    todo = [i for i, p in enumerate(paths) if not p.exists()]
    if todo:
        print(f"  synthesizing {len(todo)}/{len(texts)} lines")
        for i, res in zip(todo, _synth([texts[i] for i in todo], a, workdir)):
            sf.write(paths[i], *res)
    return [sf.read(p, dtype="float32") for p in paths]


def _synth(texts, a, workdir):
    if a.tts == "chatterbox":
        cfg = workdir / "lines.json"
        cfg.write_text(json.dumps({"lines": texts, "ref": a.voice_ref, "exaggeration": a.exaggeration, "cfg": a.cfg}))
        subprocess.run([str(CB_PY), str(ROOT / "tts_chatterbox.py"), str(cfg), str(workdir)], check=True)
        return [sf.read(workdir / f"line{i}.wav", dtype="float32") for i in range(len(texts))]
    from kokoro_onnx import Kokoro
    k = Kokoro(str(ROOT / "models/kokoro-v1.0.onnx"), str(ROOT / "models/voices-v1.0.bin"))
    return [k.create(t, voice=a.voice, speed=a.speed, lang="en-us") for t in texts]


def envelope(wav_path, n_frames):
    """Per-frame loudness 0..1 for lip sync."""
    audio, sr = sf.read(wav_path, dtype="float32")
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    hop = sr // FPS
    audio = np.pad(audio, (0, max(0, n_frames * hop - len(audio))))  # frames past the end are silent
    rms = np.array([np.sqrt(np.mean(audio[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(n_frames)])
    rms = rms / (np.percentile(rms, 95) + 1e-9)
    rms = np.convolve(np.clip(rms, 0, 1), [0.25, 0.5, 0.25], mode="same")
    return [round(float(x), 2) for x in rms]


def build(script, a, whisper):
    sid = script["id"]
    pub = VIDEO / "public" / sid
    pub.mkdir(parents=True, exist_ok=True)
    seq = scenes(script)

    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        audios = synth_lines([s[1] for s in seq], a, td, ROOT / "cache" / sid)
        chunks, lines, words, t, sr = [], [], [], 0.0, audios[0][1]
        for i, ((kind, text, pose, prop, ui), (audio, _)) in enumerate(zip(seq, audios)):
            audio = trim(audio, sr)
            dur = len(audio) / sr
            ws = whisper_words(whisper, audio, sr, text, t, i) if whisper else None
            words += ws or estimate_words(text, t, dur, i)
            lines.append({"text": text, "start": t, "end": t + dur, "kind": kind, "pose": pose, "prop": prop, "ui": ui})
            chunks += [audio, np.zeros(int(GAP * sr), dtype=audio.dtype)]
            t += dur + GAP
        sf.write(td / "raw.wav", np.concatenate(chunks), sr)

        # Guarantee >= 1:00 by slowing playback slightly (pitch preserved) instead of padding silence.
        rate = 1.0
        if t < MIN_SECONDS:
            rate = t / MIN_SECONDS
            if rate < MAX_STRETCH:
                sys.exit(f"[{sid}] voice is {t:.1f}s; needs >{MAX_STRETCH:.0%} stretch. Regenerate with a longer script.")
            print(f"  {t:.1f}s < {MIN_SECONDS}s: slowing to {rate:.3f}x")
        # gentle cleanup: cut rumble, soften harsh highs, even out loudness to -14 LUFS (platform target)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(td / "raw.wav"), "-af",
                        f"atempo={rate:.4f},highpass=f=70,lowpass=f=11000,"
                        "acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120,loudnorm=I=-14:TP=-1.5:LRA=9",
                        "-ar", "48000", str(pub / "voice.wav")], check=True)

    k = 1 / rate
    for x in lines + words:
        x["start"], x["end"] = round(x["start"] * k, 3), round(x["end"] * k, 3)
    duration = round(t * k, 3)
    props = {"audio": f"{sid}/voice.wav", "duration": duration, "onScreenText": script["on_screen_text"],
             "tipNumber": tip_number(sid), "lines": lines, "words": words,
             "amp": envelope(pub / "voice.wav", int(duration * FPS) + 12)}
    (pub / "props.json").write_text(json.dumps(props))
    return pub / "props.json", duration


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
    ap.add_argument("--tts", choices=["chatterbox", "kokoro"], default="chatterbox" if CB_PY.exists() else "kokoro")
    ap.add_argument("--voice-ref", help="chatterbox: wav of the voice to clone (10s+, clean, yours/licensed)")
    ap.add_argument("--exaggeration", type=float, default=0.55, help="chatterbox: 0.3 calm .. 0.9 dramatic")
    ap.add_argument("--cfg", type=float, default=0.45, help="chatterbox: lower = faster, more natural pacing")
    ap.add_argument("--voice", default="af_heart", help="kokoro voice")
    ap.add_argument("--speed", type=float, default=1.0, help="kokoro speed")
    ap.add_argument("--no-render", action="store_true")
    a = ap.parse_args()

    scripts = json.load(open(a.batch))
    if a.only:
        scripts = [s for s in scripts if s["id"] == a.only] or sys.exit(f"no script with id {a.only}")
    whisper = load_whisper()
    for s in scripts:
        print(f"[{s['id']}] synthesizing with {a.tts}...")
        props, dur = build(s, a, whisper)
        print(f"[{s['id']}] voice {dur:.1f}s")
        if not a.no_render:
            print(f"  -> {render(s['id'], props)}")


if __name__ == "__main__":
    main()
