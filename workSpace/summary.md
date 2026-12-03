# Speech synthesis and voice profiles

Use this summary to resume work between sessions. The [plan](./work_plan.md) gives the implementation order, the [scenarios](./scenario.md) describe verification, and the [contracts](./contracts.md) define data boundaries.

**Next stage** — [stage 5](./work_plan.md#stage-5).

> Implement stage 5 from `workSpace/work_plan.md`. Read the summary and related scenarios, run the stage's checks, and update the log.

## Stage status

| Stage | Status |
| --- | --- |
| 0. Initial inspection | Complete |
| 1. Recording and voice dialog | Complete |
| 2. Analysis and upload | Complete with a local Gemini stub. Live format check pending. |
| 3. Data storage | Complete |
| 4. Synthesis and caching | Complete with a local Gemini stub. Live model availability and speech quality checks pending. |
| 5. Playback | Ready to start |
| 6. End-to-end acceptance | Waiting for stages 1–5 |

## Baseline before refactoring

- Closing the dialog before granting microphone access leaves an active track once permission is granted. An analysis response can save a profile after cancellation. On open, focus stays on the button behind the dialog.
- A Gemini error produces a successful Charon profile. A 19 MiB WAV passes form validation, but Express returns `413` and the UI shows a JSON parsing error.
- A profile stores a temporary `blob:` URL that stops working in the edit form after reloading. When storage is full, new clips disappear after reloading. Clearing text history makes the default examples reappear on the next launch.
- Profiles with the same base voice and different instructions receive the same cached result. Repeat playback via “Устройство” skips user-entered words in square brackets.

## Decisions and outstanding checks

- Use Express at `http://localhost:3000` for development and browser checks. `AddVoiceModal` is the main sample form, and `VoiceRecorderModal` re-exports it.
- In stage 1, the form stops recording, reading, analysis, and preview playback on close and unmount. Replacing a sample cancels the previous operation. Recording uses a supported WebM/Opus, WebM, or Ogg/Opus format. The resulting MIME type comes from the recorded data.
- The form stores the completed sample in `audioBase64` as a Data URL with its MIME type. Cleanup revokes temporary Blob URLs. Stage 2 uses a shared MIME allowlist and a 14 MiB decoded sample limit. Only a complete analysis with a built-in `closestVoice` can create a profile.
- The 14 MiB transport limit and the browser storage quota are independent. In Chrome, WAV samples at 14 MiB and one byte below were analyzed successfully. Those profiles were available for the current session, and the existing `localStorage` value was preserved when the quota prevented a write. A small sample and its analysis persisted through reload. Stage 3 covers durable storage for larger samples and feedback for write failures.
- Stage 3 stores ordered profile and clip snapshots in IndexedDB, with one Blob per recording. The editor, sample previews, player, and downloads receive Data URLs regenerated from the stored bytes. The text library, draft, and speech settings use the existing localStorage keys. An empty library is saved as `[]`.
- A current legacy profile list takes precedence over the older single-profile key, including when the list is empty. A failed migration keeps the source for retry. A legacy list with malformed entries stays in localStorage while valid records are imported. The committed IndexedDB snapshot takes precedence after migration.
- Stage 4 keys the audio cache on the prepared Gemini request and model order. Profile names label the response independently of audio identity. The browser sends the name and the four synthesis fields from the analysis. WAV and PCM are converted to MP3 before caching. If no model produces audio, any upstream quota error takes precedence over other synthesis failures.
- Investigate integration failures with fictional data and a local stub. Verify Gemini availability, formats, and quality in a separate live run when `GEMINI_API_KEY` is available.

## Log

| Date | Stage | Result | Verification and limitations |
| --- | --- | --- | --- |
| 2026-12-03 | 0 | Inspected `3a68313` and created `workSpace` | `npm run lint`, `npm run build`, and `GET /api/health` passed during inspection. Defects were confirmed in Chrome and with a local Gemini stub. With the stub, the production build returned an MP3 from a synthetic WAV. No local `GEMINI_API_KEY` was available. |
| 2026-12-03 | 1 | Completed [S01](./scenario.md#s01), [S02](./scenario.md#s02), and [S03](./scenario.md#s03). Luna implemented the form changes, Terra independently reviewed the diff, and the lead agent verified the scenarios in Chrome and clarified the unsupported MIME error message. | `npm run lint`, `npm run build`, `git diff --check -- src/components/AddVoiceModal.tsx`, and `GET /api/health` (`status: ok`, `hasApiKey: false`) passed. An isolated Chrome context with Strict Mode covered delayed permission, denials and recording errors, normal stop, actual WebM/Opus output, out-of-order WAV and WebM reads, cancellation of stale responses, cleanup on sample replacement and unmount, and keyboard focus. The run used a synthetic stream and a browser stub for the `/api/analyze-voice` response. A physical microphone and live Gemini were not tested in this run. |
| 2026-12-03 | 2 | Completed local [S04](./scenario.md#s04) and [S05](./scenario.md#s05). Luna implemented the form changes, the lead agent implemented the shared contract and Express route, and Terra independently reviewed the final diff. Confirmed and fixed the template profile after an upstream `400` and the unreadable HTML `413` at baseline. | `npm run lint`, `npm run build`, `git diff --check`, and `GET /api/health` passed. An HTTP stub via `GOOGLE_GEMINI_BASE_URL` covered successful analysis, Gemini `400`, `429`, `500`, `503`, empty, malformed and incomplete results, and invalid Base64 and MIME. Chrome with Strict Mode covered WAV, a real WebM/Opus recording from a synthetic stream, uploads without MIME, empty and unsupported files, HTML `413`, cancellation, keyboard focus, a stopped server, and `503` with no API key. The Node and Chrome upload checks both accepted WAV at 14 MiB and one byte below, and rejected one byte over. The serialized upstream request at the limit was 19,575,034 bytes. The HTTP stub also received a synthetic MP3. The run used the installed `@google/genai` 2.32.0. The `bun.lock` version 2.24.0 was checked against the tagged SDK source. **Live Gemini:** pending because no `GEMINI_API_KEY` was available. With a key, rerun S04 and S05 with synthetic WAV, MP3, and WebM/Opus through the Express endpoint and record each live result. |
| 2026-12-03 | 3 | Completed [S06](./scenario.md#s06), [S07](./scenario.md#s07), and [S08](./scenario.md#s08). Luna implemented the initial storage layer. The lead agent integrated it and finalized validation, migration, and ordered writes. Terra independently reviewed the result and reported no remaining blockers. | `npm run lint`, `npm run build`, `git diff --check`, and `GET /api/health` passed. In isolated Chrome contexts with Strict Mode, migrated single profiles and lists, replayed WAV previews, checked the analysis request MIME and byte count, saved an edit, verified keyboard focus on open and close, and retried migration after aborting an IndexedDB transaction. A 14 MiB synthetic sample round-tripped through storage byte for byte. Tested older clip shapes with one audio field, MP3 playback and downloadable bytes, device replay, write failure with data retained from the previous commit, and clip deletion and clearing across reloads. Tested malformed records, default examples, favorites, renaming, clearing, restoring settings and an empty draft, and a simulated draft quota error. Used browser response stubs for analysis and synthesis and a Web Speech stub for device replay. No live Gemini call was made (`hasApiKey: false`). |
| 2026-12-03 | 4 | Completed local [S09](./scenario.md#s09), [S10](./scenario.md#s10), and the server portion of [S11](./scenario.md#s11). Luna implemented the server and client changes. The lead agent reproduced the baseline collision, verified the changes, and updated the contracts. Terra independently reviewed the diff and found no blockers. | `npm run lint`, `npm run build`, `git diff --check`, and `GET /api/health` passed. Bun was unavailable. An HTTP stub via `GOOGLE_GEMINI_BASE_URL` captured the `v1beta` payload from `@google/genai` 2.32.0. Baseline built-in Charon and two profiles shared one upstream call. After the fix, the repeat and profile rename used cached bytes and the eight distinct requests called the stub eight times. Verified separate transcript and style metadata, preserved unknown tag words, WAV and PCM conversion, fallback after missing or truncated audio, unsupported MIME rejection, errors from both models, and quota and retry behavior. In an isolated Chrome context, verified the minimal profile payload, loading and error messages, keyboard synthesis and retry, no history entries on failure, and MP3 playback for WAV and PCM input. The API reported 1.2 s and Chrome decoded 1.248 s. The keyboard download action produced an MP3 filename and sent the same 19,968 bytes as the response to the browser download mechanism. The saved disk file was not inspected. **Live Gemini:** pending because `GEMINI_API_KEY` was unavailable. With a key, rerun S10 with short Russian text and check the availability and playback quality of both models. |

After each stage, update the status and the next stage. Record the date, completed scenarios, the independent review result, and anything that still needs to be checked in the log.
