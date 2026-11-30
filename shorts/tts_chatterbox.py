"""Run with .venv-cb (Python 3.11 + Chatterbox). Called by make.py.

Usage: tts_chatterbox.py <lines.json> <out_dir>
lines.json: {"lines": [...], "exaggeration": 0.55, "cfg": 0.45, "ref": "optional/voice_sample.wav"}
Writes out_dir/line{i}.wav for each line.
"""
import json, sys, warnings
from pathlib import Path

warnings.filterwarnings("ignore")
import torch, torchaudio
from chatterbox.tts import ChatterboxTTS

cfg = json.load(open(sys.argv[1]))
out = Path(sys.argv[2])
dev = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
model = ChatterboxTTS.from_pretrained(device=dev)
torch.manual_seed(7)  # same voice character every run
for i, text in enumerate(cfg["lines"]):
    wav = model.generate(text, audio_prompt_path=cfg.get("ref") or None,
                         exaggeration=cfg.get("exaggeration", 0.55), cfg_weight=cfg.get("cfg", 0.45))
    torchaudio.save(str(out / f"line{i}.wav"), wav, model.sr)
    print(f"  line {i + 1}/{len(cfg['lines'])}", flush=True)
