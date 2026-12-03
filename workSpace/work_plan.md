# Staged speech synthesis refactor

Start with the [summary](./summary.md). It lists the next stage and records verification results. The [scenarios](./scenario.md) define the acceptance criteria. The [contracts](./contracts.md) describe how the client, Express, Gemini, and browser storage interact.

## Starting a stage

Send Codex a request from the repository root using this format.

> Implement stage 1 from `workSpace/work_plan.md`. Read `workSpace/summary.md` and the linked scenarios and contracts. Run the stage's checks and update the summary.

Each request starts one stage. Before starting, run `git status --short` and review the required scenarios and current code. Assign implementation and independent review to Luna and Terra under the [project rules](../AGENTS.md), with one owner per edited file. Keep stage and scenario numbers stable so future sessions can refer to them.

After code changes, run `bun run lint` and `bun run build` or the equivalent npm scripts. Start browser verification with `GET /api/health`. Run the related scenarios and record the status, commands and results, decisions, and limitations in the summary. For Gemini, record the checks run with a stub and with the live API separately.

## Stage order

| Stage | Scope | Dependency |
| --- | --- | --- |
| 0 | Initial inspection | Complete |
| 1 | Recording, preview, and cancellation in the voice dialog | Initial inspection |
| 2 | Sample analysis contract and upload limit | Stage 1 stabilizes client-side cancellation |
| 3 | Storage for profiles, clips, and texts | Stages 1–2 define the sample and analysis formats |
| 4 | Gemini synthesis and caching | Stage 2 defines error handling and stage 3 establishes the profile format |
| 5 | Playback and tag handling | Stages 3–4 stabilize audio sources |
| 6 | End-to-end acceptance | Stages 1–5 |

### Stage 0

Initial inspection at `3a68313` with user changes in the working tree. See the [summary](./summary.md) and scenarios for the inspection results. Before implementing a stage, reproduce its defects against the current code if they still apply.

### Stage 1

**Recording and voice dialog.** The primary entry point is `src/components/AddVoiceModal.tsx`, opened from `src/App.tsx`. Use a shared cancellation and cleanup path when closing the dialog, replacing a sample, or unmounting. Verify the actual MIME type returned by `MediaRecorder`. Isolate recording controls from the form if that simplifies ownership of the stream and timer.

The stage is complete when delayed microphone access, permission denial, recording errors, and repeated starts all clean up resources correctly. A late file read or analysis result leaves the current session intact. The preview plays the selected sample, and focus moves into the dialog on open and returns to the opener on close.

Run [S01](./scenario.md#s01), [S02](./scenario.md#s02), and [S03](./scenario.md#s03) in Chrome with Strict Mode and controlled delays.

### Stage 2

**Sample analysis.** Trace `AddVoiceModal` → `/api/analyze-voice` → Gemini → profile persistence. Align the supported formats and size limits, accounting for Base64, JSON, and the chosen API's limits. Check the current model and SDK documentation. Show a clear client error for every response format, including an Express `413`.

The stage is complete when valid analysis results save a profile, and Gemini `400`, `429`, and `5xx` responses, empty responses, and incomplete JSON produce the correct error state. The client reports an oversized file, and a file at the limit has been checked on both sides.

Run [S04](./scenario.md#s04) and [S05](./scenario.md#s05) with a synthetic WAV and a Gemini stub. Record the live call that confirms the documented formats separately.

### Stage 3

**Storage.** Move profile and history reads, writes, and migrations out of the components and into a storage layer. Choose audio storage that can handle the data size and fully migrate legacy records. After a reload, build previews from the stored bytes with their original MIME type. Give users feedback when a write fails and preserve previously stored data. For text history, distinguish first launch from an explicitly cleared list.

The stage is complete when legacy profiles and clips open after a reload, an interrupted migration can be retried, and clearing or deleting records persists across reloads. Malformed data leaves the app usable. If a write fails, the user sees that data from the current session may be lost.

Run [S06](./scenario.md#s06), [S07](./scenario.md#s07), and [S08](./scenario.md#s08) in an isolated browser profile.

### Stage 4

**Gemini synthesis.** In `server.ts`, build the cache key from the actual synthesis request, including profile instructions, voice, style, and pitch. Check which profile fields `/api/tts` needs and align the client and server on the minimum request. Keep request preparation, caching, and audio conversion independently verifiable, extracting logic from the route if needed.

The stage is complete when different instructions produce separate results, identical requests use the cache, and a successful response contains a playable MP3. Responses without audio and quota exhaustion produce clear client states. The outgoing text preserves user-entered words in unknown tags.

Run [S09](./scenario.md#s09), [S10](./scenario.md#s10), and the server-side part of [S11](./scenario.md#s11). When a key is available, use live Gemini to verify model availability and Russian speech quality separately.

### Stage 5

**Playback.** Trace which parts of `App.tsx`, `AudioPlayerBar`, and `VoiceSelector` control the active source and playback flag. Share text processing between initial and repeat playback in the “Устройство” mode. Align tag conversion with the editor preview while accounting for engine capabilities. Check playback speed and volume when the player is created and when the source changes.

The stage is complete when initial and repeat local playback use the same words and pauses, the active clip controls the player, and a rejected `play()` clears the playing state. Switching the engine, clip, or sample stops the previous source. Stale responses leave audio playback as it is.

Run [S11](./scenario.md#s11) and [S12](./scenario.md#s12) with a stubbed Web Speech API and synthetic audio.

### Stage 6

**End-to-end acceptance.** Run [S13](./scenario.md#s13) in a clean profile, then with legacy data. Compare the scenario results, contract map, and log. If startup or the build changed, verify `start` from a fresh `dist` with `NODE_ENV=production`.

The stage is complete when the summary records actual results, remaining defects, and the status of the live Gemini call. If the current environment prevents a check, record the specific reason and the command or scenario needed to rerun it.
