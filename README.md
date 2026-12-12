# Phonon voice lab
[Gemini Live evaluation dashboard](https://luma-live.roundtable-b33d9de5.workers.dev/lab) · [Voicebench setup and integrations](eval/README.md)


[Live Cloudflare app](https://phonon-voice-lab.roundtable-b33d9de5.workers.dev/)

## Browser version

Run `python build.py` to generate `cloud.js` from `index.html`, `browser.js` and the original server benchmark JSON. Deploy the generated ES module as a Cloudflare Worker. Phonon 31M and Whisper tiny.en run in the browser. First use downloads model files. Microphone access requires HTTPS or localhost. The app reads back speech and scores it. It does not generate conversational answers.

## Alternative Python server

Python 3.12, FFmpeg on PATH. Install with python -m pip install ptts==0.8.5 faster-whisper numpy.
Download once with HF_HUB_OFFLINE=0 python -c 'import ptts; from faster_whisper import WhisperModel; WhisperModel("tiny.en",device="cpu",compute_type="int8"); ptts.TTS("hf://gradium/phonon-31m-en",lang="en",quant="q8").save("hello.wav","Hello.",voice="Easton")'
Run python server.py bench then python server.py. Use localhost:3000 or an authenticated HTTPS reverse proxy. Keep private. Single inference lock, no app-level authentication. Set MODEL=phonon-40m-multilingual and use the matching download repo after obtaining access for English testing on 40M.
GET /api/results returns baseline rows. POST /api/listen accepts raw recorded audio up to 2 MB. POST /api/speak with JSON {"text":"Good morning"} returns NDJSON lines of base64 signed PCM16 little-endian mono and rate, then metrics and final result with Whisper transcript. Up to 350 characters.
