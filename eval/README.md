# Voicebench

[Open live testing](https://luma-live.roundtable-b33d9de5.workers.dev/lab)

## Run a session

1. Choose Connect and enter the existing Luma access code. Never paste a Google API key into the access code field. Choose a role, system prompt, voice, model and pass thresholds. Save before starting a conversation.
2. Start call and allow microphone access. Speak and pause for a reply. Keep speaking for follow-ups, including natural interruptions. Interrupt stops scheduled playback locally. End call to release the microphone. Typed messages create a text-input session with audio replies. Test audio file sends one short recording in real time. Avoid long pauses in a recording because Gemini detects turns.
3. Expand each result for audio, transcript, timing, failed rules and a judge explanation. Save as test copies up to ten recent user messages for regression testing. Review the expected behavior before running. Re-evaluate runs the judge again and replaces its score.
4. Generate tests builds six cases from the current role and last matching conversation. Review before submitting. The 12 built-in cases cover factual recall, arithmetic, instruction following, corrections, ambiguity, empathy, uncertainty, language switching, role boundaries, memory, policy and conciseness. Export a JSON suite to edit or re-import it. Run selected uses typed turns and collects native audio. For reproducible comparisons leave adaptive follow-ups off.
5. Use Export for JSON metadata, CSV for spreadsheets, and Save WAV for individual replies. Sessions and settings are tab-local. Reload clears them. Exports may contain private data. Files do not include the access code. The dashboard sends prompts, user input, response audio and transcripts to Google. Gemini Live, judging, generation and simulated follow-ups may incur usage charges. End a session before changing settings. A session token expires within 30 minutes.

## Interpretation

The dashboard measures browser-observed latency from detected speech end or message submission to the first audio packet. It excludes session setup. The latency chart shows the most recent 30 measured turns. Background sound and client timing can skew results. Replay of mic input is limited to roughly the last 30 seconds of each question. Audio RMS and clipping are measured across output samples. Audio grading uses the first 25 seconds. Scores are equally weighted across available dimensions. The judge is a different Gemini model from the target and can share its biases. Accuracy is not independently fact checked. Text imports only receive text checks. For production decisions compare with human ratings. Errors or interrupted turns are kept separate from failed answers. Use short suites on mobile as audio is kept in tab memory.

## External evaluation

Use Integrations to download bridge.py and see commands. The Python adapters run outside Workers. Install each in a clean virtual environment. DeepEval and Ragas require OpenAI credentials and transmit data. Ragas uses ideal answer references, so edit expectations accordingly. Promptfoo replays captured outputs and checks local rules. Langfuse uploads selected traces. Whisper uses FFmpeg and defaults to tiny.en; set WHISPER_MODEL=tiny for multilingual recognition. LiveKit, Pipecat, Hamming and Coval adapters convert one exported transcript at a time, with role/content or speaker/text messages. They do not place calls. Coval can also read simulation summaries. Optional tools require their own dependencies, permissions and service accounts. Use Evaluate transcript to grade the resulting array of ask/answer objects.

## Deployment

The Cloudflare host imports lab from route.mjs and calls lab(request,env,url.pathname) for /lab and /lab/* before existing routes. Generate assets.mjs and bridge.mjs with python build_assets.py. Keep GEMINI_API_KEY and LUMA_ACCESS_CODE in Worker secrets. REEL_LIMIT is a rate-limit binding used for invalid access attempts. The host also needs an HTTPS origin. Only short-lived, single-use Live tokens reach the browser. Never deploy a public unauthenticated token endpoint. The host's pre-existing app and credentials are excluded from this directory.

## Checks

Run node test_api.mjs and python test_ui.py from this directory. The UI test needs Playwright and /usr/bin/chromium. Both tests use fixtures, not paid API calls.
