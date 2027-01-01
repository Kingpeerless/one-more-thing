# One More Thing

A personal video revision agent for freelance editors. Give it a rough cut and a client voice note. It proposes specific changes, flags uncertain requests, and exports a new MP4 only after you approve the settings.

**[Try the public demo](https://one-more-thing-16u.pages.dev/)** · Fly.io Hack-mas 2026

## Try a revision

Play the sample note. The client wants the first two seconds removed, a vertical crop and no sound. “Make it pop” stays open for clarification. The original is 9 seconds at 960 × 540. The verified export is 7 seconds at 540 × 960 with no audio track.

The Cloudflare Pages public demo compares the original ORVA watch sample with its verified revision, includes a 24-second walkthrough, and runs the planner locally against measured sample data. It does not expose the private editor or consume transcription credits.

## Run locally

Use Node 22+, Bash, curl, sha256sum, FFmpeg with libx264 and libass, and FFprobe. No npm packages are required.

```sh
bash sample.sh
node test.cjs
node server.mjs
```

Open http://127.0.0.1:8080 and try the prepared transcript or your own text. The sample script retrieves only the two public media fixtures and checks their hashes. Local text editing, analysis and export work without API credentials.

## Run on a private Fly Sprite

1. Create a Sprite and grant it access to exactly one Deepgram connector in the Fly dashboard. Enter your Deepgram credential only in Fly. Verify the grant inside the Sprite with `sprite-env connectors find deepgram`.
2. Clone this repository inside the Sprite. Install the same dependencies and run `bash sample.sh` and `node test.cjs`.
3. Run `node serve.mjs` inside the Sprite. This discovers the gateway address, enables prerecorded transcription, then starts the editor. Keep the process running or register the command as a private managed service.
4. On your laptop use `fly sprites proxy -s YOUR_SPRITE 8081:8080` and open http://127.0.0.1:8081. Choose Transcribe for feedback or CC for the original clip's speech. Both use Deepgram credits.

## How it works

- The browser maps direct instructions to constrained controls. A small example-based classifier suggests edits for less literal requests. It uses weighted word similarity and can misinterpret uncommon phrases.
- The Sprite analyses up to ten seconds for scene changes, average brightness and opening silence. Check proposed cuts for dialogue and centre crops for lost details.
- FFmpeg extracts retained audio for captions. Review words, save an SRT file or burn subtitles into the video even on a muted export.
- The server checks output duration, requested dimensions and audio track presence with FFprobe. It deletes temporary processing files after requests. Visual quality and caption accuracy need human review.

### Protected opening dialogue

If feedback requests both an opening trim and retention of the opening line, the planner marks the requested trim as blocked. In the private editor, export stays disabled until the editor retains the opening (0 seconds) or confirms the exact trim after reviewing the original dialogue. Changing the source, feedback or opening trim invalidates that review. The render endpoint also rejects conflicting feedback without a matching exact-trim review. This is a human review requirement, not automatic speech-timing verification. The public demo simulates this gate without rendering new footage.

## Limits

Private single-user prototype for trusted files. Keep the backend private. It has no public authentication or billing controls. Video inputs are MP4 or WebM up to 60 MB, 90 seconds and 9 megapixels. Voice notes are limited to 15 MB. The Sun Drop fixture used by the pinned sample script and the ORVA public demo are original motion graphics with a synthetic voice note.

To serve the static demo locally after running the sample script, use `python3 -m http.server 8090 --bind 127.0.0.1 --directory demo`.

## Visual search and microphone input

Run `bash setup-vision.sh` in the project directory with uv installed (or Python with pip). This installs an isolated Python 3.12 environment and downloads about 149 MiB of [quantized CLIP weights and tokenizer](https://huggingface.co/Xenova/clip-vit-base-patch32) from Hugging Face plus runtime dependencies. Checksums are in models.sha256. The Sprite uses CPU time and storage. No new inference account is required.

Choose Find a scene. Search for “orange slice” or leave the search empty for a scene overview. The model compares text with centre crops of up to 18 evenly sampled frames. It groups similar neighbours and ranks groups by relative similarity. A nearest match is not proof that an object appears. Review the frame, seek if needed, and choose Start here or End here. Keep at least half a second. Changing trim points clears existing subtitles.

For automatic suggestions, clear the instructions and choose Suggest edits. This analyses the first ten seconds with FFmpeg. On localhost or HTTPS, Voice note also supports browser recording for up to 60 seconds. Only Transcribe sends recorded speech to Deepgram.
