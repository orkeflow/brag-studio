# brag-studio overrides — these rules win over SKILL.md and its references

## 1. Non-interactive run
- No human is watching. Never ask questions, never wait for approval, never start `npx hyperframes preview`.
- Do not run the `hyperframes` entry-point intent interview, `npx hyperframes auth`, or any HeyGen / media-use sign-in preflight. The voice provider is already decided (section 4).
- After `npx hyperframes check` passes, render directly from inside the composition directory: `npx hyperframes render --quality high --output ../brag.mp4`.

## 2. Output directory
- `<output-dir>` is `{{OUTPUT_DIR}}`. Write brag-plan.md, composition-brief.md, composition/, brag.mp4, brag.jpg and share-copy.txt there. Do not create brag-output/.
- Never create, edit or delete anything inside the project you are bragging about.
- `job.json` in the output directory belongs to the app: read it if useful, never edit it.

## 3. Exact canvas size: {{WIDTH}}x{{HEIGHT}}
- Use the brag format `{{FORMAT}}` for planning, but the canvas is NOT a preset size: set `data-width="{{WIDTH}}"` and `data-height="{{HEIGHT}}"` on the root composition and design every scene for this exact aspect ratio.
- Write `Format: {{FORMAT}} — {{WIDTH}}x{{HEIGHT}}` in brag-plan.md and composition-brief.md.
- After rendering, run `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 brag.mp4` in the output directory. It must print `{{WIDTH}},{{HEIGHT}}`. If it does not, fix the composition and render again.

## 4. Voice: ElevenLabs only (replaces Kokoro)
- Voiceover is ON for this run. Follow brag's narration guidance, but write the narration in {{LANGUAGE_LABEL}} ({{LANGUAGE_CODE}}).
- Put the script under `## Voiceover script` in brag-plan.md AND save the plain narration text (no headings, no stage directions, no timestamps) to `{{OUTPUT_DIR}}/voiceover.txt`.
- Generate the audio ONLY with this exact command (never `npx hyperframes tts`, never Kokoro, never another provider):

  {{TTS_COMMAND}}

- It prints one JSON line such as `{"durationSec":18.4,...}`. Use durationSec to flex scene durations exactly as brag's voiceover rules describe, and duck the music to 0.12–0.15 under the voice.
- {{DURATION_RULE}}
- Pace guide: roughly 2–2.5 words per second; a 20 s video holds about 40–48 words.
- If the command fails, stop the run and print its error. Do not fall back to any other voice.
- Never modify, re-encode, trim or replace `voiceover.wav` or `voiceover.elevenlabs.json` after the command writes them. The app checks the wav's checksum against that file, and a changed wav fails the job.

## 5. Language of on-screen text
- Copy quoted verbatim from the project stays exactly as written.
- Every new line you write for the video (hook, captions, outro) is in {{LANGUAGE_LABEL}}.
- share-copy.txt is written in {{LANGUAGE_LABEL}}.

## 6. Secrets
- ELEVENLABS_API_KEY is in the environment only for the TTS command. Never print it, never echo or list environment variables, never write it to any file.
