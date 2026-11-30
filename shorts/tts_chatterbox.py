"""Run with .venv-cb (Python 3.11 + Chatterbox). Called by make.py.

Usage: tts_chatterbox.py <lines.json> <out_dir>
lines.json: {"items": [{"text": ..., "exaggeration": 0.6, "cfg": 0.4}, ...], "ref": "optional/voice_sample.wav"}
Writes out_dir/line{i}.wav for each item.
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
for i, it in enumerate(cfg["items"]):
    torch.manual_seed(7)  # same voice character every chunk
    wav = model.generate(it["text"], audio_prompt_path=cfg.get("ref") or None,
                         exaggeration=it.get("exaggeration", 0.6), cfg_weight=it.get("cfg", 0.4))
    torchaudio.save(str(out / f"line{i}.wav"), wav, model.sr)
    print(f"  chunk {i + 1}/{len(cfg['items'])}", flush=True)
