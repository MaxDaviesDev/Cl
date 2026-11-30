# Shorts pipeline

```bash
# one-time setup
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
# Chatterbox (most human voice; needs Python 3.11, GPU strongly recommended)
uv venv -p 3.11 .venv-cb && VIRTUAL_ENV=.venv-cb uv pip install chatterbox-tts soundfile "setuptools<81"
mkdir -p models && cd models && for f in kokoro-v1.0.onnx voices-v1.0.bin; do curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f; done && cd ..
(cd video && npm install)

# each batch
./gen.sh "AI tools and tricks that save people hours, one tip per video" 10   # ~1 cheap Claude call
.venv/bin/python make.py                     # 0 tokens -> out/<id>.mp4 (Chatterbox voice + Sam animation)
.venv/bin/python make.py --tts kokoro        # fast fallback voice
.venv/bin/python make.py --voice-ref me.wav  # clone your own voice (10s+ clean sample)
.venv/bin/python make.py --only <id> --voice af_heart
(cd video && npx remotion studio)            # live-edit the template
```
