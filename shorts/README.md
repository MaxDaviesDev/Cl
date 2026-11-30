# Shorts pipeline

```bash
# one-time setup
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
mkdir -p models && cd models && for f in kokoro-v1.0.onnx voices-v1.0.bin; do curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f; done && cd ..
(cd video && npm install)

# each batch
./gen.sh "AI tools and tricks that save people hours, one tip per video" 10   # ~1 cheap Claude call
.venv/bin/python make.py                     # 0 tokens -> out/<id>.mp4
.venv/bin/python make.py --only <id> --voice af_heart
(cd video && npx remotion studio)            # live-edit the template
```
