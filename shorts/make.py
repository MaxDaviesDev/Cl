#!/usr/bin/env python3
"""batch.json -> voice -> word timings -> mouth envelope -> Remotion render -> out/<id>.mp4

Usage:  .venv/bin/python make.py [--only ID] [--tts chatterbox|kokoro] [--voice-ref me.wav] [--no-render]
Uses 0 Claude tokens.
  --tts chatterbox  most human (default; runs tts_chatterbox.py in .venv-cb). --voice-ref clones a voice
                    from a 10s+ clean sample you have rights to.
  --tts kokoro      fast fallback (--voice af_heart, --speed 1.0)
Word timings come from faster-whisper when available, else are estimated per line.
"""
import argparse, json, os, re, subprocess, sys, tempfile, time
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent
VIDEO = ROOT / "video"
FPS = 30
GAP = 0.3  # breath between sentence groups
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
    hook = f"{script['kicker'].rstrip(': ')} {script['hook']}" if script.get("kicker") else script["hook"]
    seq = [("hook", hook, script.get("hook_pose", "stressed"), script.get("hook_prop", "none"), None)]
    for l in map(as_line, script["lines"]):
        seq.append(("step", l["text"], l.get("pose"), l.get("prop", "none"), l.get("ui")))
    seq.append(("loop", script["loop_line"], "pointing", "none", None))
    return seq


def synth_lines(items, a, workdir, cache):
    """items: [{text, exaggeration, cfg}]. Return [(audio, sr)], reusing cached audio for unchanged items."""
    import hashlib
    cache.mkdir(parents=True, exist_ok=True)
    key = lambda it: hashlib.sha1(json.dumps([it, a.tts, a.voice_ref, a.voice, a.speed, a.edge_voice, a.edge_rate], sort_keys=True).encode()).hexdigest()[:16]
    paths = [cache / f"{key(it)}.wav" for it in items]
    todo = [i for i, p in enumerate(paths) if not p.exists()]
    if todo:
        print(f"  synthesizing {len(todo)}/{len(items)} chunks")
        for i, res in zip(todo, _synth([items[i] for i in todo], a, workdir)):
            sf.write(paths[i], *res)
    return [sf.read(p, dtype="float32") for p in paths]


def _synth(items, a, workdir):
    if a.tts == "edge":
        out = []
        env = dict(os.environ, SSL_CERT_FILE=os.environ.get("SSL_CERT_FILE", "/root/.ccr/ca-bundle.crt"))
        proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
        for i, it in enumerate(items):
            mp3, wav = workdir / f"e{i}.mp3", workdir / f"e{i}.wav"
            cmd = [str(ROOT / ".venv/bin/edge-tts"), "--voice", a.edge_voice, f"--rate={a.edge_rate}",
                   "--text", it["text"], "--write-media", str(mp3)]
            if proxy:
                cmd += ["--proxy", proxy]
            for attempt, wait in enumerate([0, 5, 20, 60, 120]):  # the free service drops connections now and then
                time.sleep(wait)
                if subprocess.run(cmd, env=env, capture_output=True).returncode == 0 and mp3.stat().st_size > 0:
                    break
                print(f"  voice service hiccup on chunk {i + 1}, retrying ({attempt + 1}/5)")
            else:
                sys.exit("Microsoft voice service unavailable; try later or use --tts chatterbox / --tts kokoro")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-ar", "24000", "-ac", "1", str(wav)], check=True)
            out.append(sf.read(wav, dtype="float32"))
        return out
    if a.tts == "chatterbox":
        cfg = workdir / "lines.json"
        cfg.write_text(json.dumps({"items": items, "ref": a.voice_ref}))
        subprocess.run([str(CB_PY), str(ROOT / "tts_chatterbox.py"), str(cfg), str(workdir)], check=True)
        return [sf.read(workdir / f"line{i}.wav", dtype="float32") for i in range(len(items))]
    from kokoro_onnx import Kokoro
    k = Kokoro(str(ROOT / "models/kokoro-v1.0.onnx"), str(ROOT / "models/voices-v1.0.bin"))
    return [k.create(it["text"], voice=a.voice, speed=a.speed, lang="en-us") for it in items]


def group_lines(seq, max_chars=230, max_lines=3):
    """Hook alone (punchy delivery); the rest in flowing chunks of 2-3 sentences for natural intonation."""
    groups, cur = [[0]], []
    for i in range(1, len(seq)):
        if cur and (len(cur) >= max_lines or sum(len(seq[j][1]) for j in cur) + len(seq[i][1]) > max_chars):
            groups.append(cur); cur = []
        cur.append(i)
    groups.append(cur)
    return groups


def align(script_words, ww, t0, dur):
    """Map script words to times by character position along whisper's words (robust to tokenisation
    differences like URLs or numbers). Falls back to even spread by characters if whisper returned nothing."""
    norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
    sl = np.array([max(1, len(norm(w))) for w in script_words], float)
    s_start = np.concatenate([[0], np.cumsum(sl)[:-1]]) / sl.sum()
    s_end = np.cumsum(sl) / sl.sum()
    if ww:
        wl = np.array([max(1, len(norm(w.word))) for w in ww], float)
        w0 = np.concatenate([[0], np.cumsum(wl)[:-1]]) / wl.sum()
        w1 = np.cumsum(wl) / wl.sum()
        pos = np.ravel(np.column_stack([w0, w1])); tim = np.ravel([[w.start, w.end] for w in ww])
        f = lambda p: np.interp(p, pos, tim)
    else:
        f = lambda p: p * dur
    return [(t0 + float(f(a)), t0 + float(f(b))) for a, b in zip(s_start, s_end)]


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
        groups = group_lines(seq)
        items = [{"text": " ".join(seq[i][1] for i in g),
                  "exaggeration": a.hook_exaggeration if g == [0] else a.exaggeration,
                  "cfg": a.hook_cfg if g == [0] else a.cfg} for g in groups]
        audios = synth_lines(items, a, td, ROOT / "cache" / sid)
        chunks, lines, words, t, sr = [], [None] * len(seq), [], 0.0, audios[0][1]
        for g, (audio, _) in zip(groups, audios):
            audio = trim(audio, sr)
            dur = len(audio) / sr
            sw = [(w, i) for i in g for w in seq[i][1].split()]
            ww = []
            if whisper:
                n = int(len(audio) * 16000 / sr)
                a16 = np.interp(np.linspace(0, len(audio) - 1, n), np.arange(len(audio)), audio).astype(np.float32)
                segs, _ = whisper.transcribe(a16, word_timestamps=True, initial_prompt=" ".join(w for w, _ in sw))
                ww = [w for s in segs for w in s.words]
            times = align([w for w, _ in sw], ww, t, dur)
            for (w, i), (s, e) in zip(sw, times):
                words.append({"text": w, "start": s, "end": e, "line": i})
            for i in g:
                kind, text, pose, prop, ui = seq[i]
                ts = [x for x, (_, li) in zip(times, sw) if li == i]
                nxt = t + dur if i == g[-1] else None
                lines[i] = {"text": text, "start": ts[0][0] if i != g[0] else t, "end": nxt or ts[-1][1],
                            "kind": kind, "pose": pose, "prop": prop, "ui": ui}
            chunks += [audio, np.zeros(int(GAP * sr), dtype=audio.dtype)]
            t += dur + GAP
        sf.write(td / "raw.wav", np.concatenate(chunks), sr)

        # Guarantee >= 1:00 by slowing playback slightly (pitch preserved) instead of padding silence.
        rate = a.tempo or (1.0 if a.tts == "edge" else 0.94)  # edge pace is set by --edge-rate
        if t / rate < MIN_SECONDS:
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
    ap.add_argument("--tts", choices=["edge", "chatterbox", "kokoro"], default="edge")
    ap.add_argument("--edge-voice", default="en-US-AndrewMultilingualNeural", help="edge: Microsoft voice name")
    ap.add_argument("--edge-rate", default="+0%", help="edge: speaking rate, e.g. -8%% slower, +5%% faster")
    ap.add_argument("--voice-ref", default=str(ROOT / "voices/refs/am_michael.wav"), help="chatterbox: wav of the voice to clone (10s+, clean, yours/licensed)")
    ap.add_argument("--exaggeration", type=float, default=0.5, help="chatterbox body: 0.3 calm .. 0.9 dramatic")
    ap.add_argument("--cfg", type=float, default=0.55, help="chatterbox body: lower = faster, livelier pacing")
    ap.add_argument("--hook-exaggeration", type=float, default=0.7, help="chatterbox hook: extra energy")
    ap.add_argument("--hook-cfg", type=float, default=0.45, help="chatterbox hook")
    ap.add_argument("--voice", default="af_heart", help="kokoro voice")
    ap.add_argument("--speed", type=float, default=1.0, help="kokoro speed")
    ap.add_argument("--tempo", type=float, default=None, help="overall playback speed (pitch kept); <1 = slower")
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
