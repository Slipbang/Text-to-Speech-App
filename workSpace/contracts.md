# Speech synthesis contracts

This baseline supports the [plan](./work_plan.md) and [scenarios](./scenario.md). When a contract changes, record the decision here and the verification result in the [summary](./summary.md).

## Client and Express

| Route | Request and response | Caller |
| --- | --- | --- |
| `GET /api/health` | `200` with `status: "ok"` and `hasApiKey`. The boolean indicates whether `GEMINI_API_KEY` is set and nonempty. | `src/App.tsx` at startup |
| `GET /api/config` | `voices` and `styles` from the server configuration. | The client currently uses `src/constants.ts`. Compare its identifiers with `server.ts` when making changes. |
| `POST /api/analyze-voice` | JSON with `audioBase64` as standard padded Base64 or a Base64 Data URL, and `mimeType`. If omitted, the server uses the Data URL MIME or defaults raw Base64 to `audio/webm`. A successful response contains `success: true` and `analysis`. | `src/components/AddVoiceModal.tsx` → `server.ts` |
| `POST /api/tts` | JSON with `text`, `voice`, `style`, `pitch`, `pitchLock`, and optional `customPrompt` and `userProfile`. A successful response contains `success`, `audioBase64`, `mimeType`, `format`, `duration`, `voice`, and `style`. A cache hit also includes `cached`. | `src/App.tsx` → `server.ts` → player and history |

Express limits the analysis request body to the maximum encoded sample plus 4 KiB for JSON and Data URL metadata. The synthesis route keeps its `25mb` JSON limit. The server needs the API key, and the client receives only a flag indicating its presence. Keep secrets and real audio data out of the log and verification scenarios.

## Sample analysis

- The form and API accept samples up to 14 MiB (14,680,064 decoded bytes) inclusive. At the limit, Base64 uses 19,573,420 bytes before the JSON envelope, prompt, and response schema. Gemini documents a 20 MB total inline audio request limit. [Audio in Gemini](https://aistudio.google.com/docs/audio#inline-audio)
- The supported sample formats are WAV, MP3, AAC, M4A, FLAC, OGG, AIFF, WebM, and Opus. The shared MIME policy normalizes recognized aliases and strips codec parameters for the Gemini request. The form infers a supported MIME from the extension if the upload MIME is blank or generic. The API rejects unsupported MIME types and Data URLs whose MIME disagrees with the explicit MIME. The form preserves the recognized MIME in the sample Data URL for preview. [Supported audio formats](https://aistudio.google.com/docs/audio#supported-formats)
- The server calls `v1` `generateContent` with `inlineData` and a JSON response schema on `gemini-4-hydrogen` (with `ThinkingLevel.LOW` and fallback to `gemini-3.1-flash-lite` on transient availability spikes). The analysis must have six nonblank string fields, `gender`, `timbre`, `pitch`, `accent`, `closestVoice`, and `mimicPrompt`. The value of `closestVoice` must match a built-in voice. The form checks the result before saving and discards responses from canceled sessions. [GenerateContent](https://aistudio.google.com/api-reference/generate-content)
- Errors return a Russian `error` string. Invalid requests and Gemini sample rejections return `400`, oversized requests return `413`, unsupported MIME returns `415`, and Gemini rate limits return `429`. A missing key returns `503` with `missingKey: true`. Other upstream failures and unusable analysis responses return `502`. The form also shows a size error for non-JSON `413` responses and reports network failures.

## Synthesis and caching

- The server defaults to `Kore`, `demo`, `stable`, and `pitchLock: true`. The built-in voices are `Kore`, `Zephyr`, `Aoede`, `Puck`, `Charon`, and `Fenrir`. Shared styles are `demo`, `tutorial`, `release`, `onboarding`, `tech_explainer`, and `support`. The server also defines `natural` and `friendly`.
- The optional `userProfile` contains `name` and, if analysis is available, `analysis.closestVoice`, `analysis.mimicPrompt`, `analysis.gender`, and `analysis.timbre`. Sample bytes and storage metadata stay in the browser. The name labels the response.
- The server uses `v1beta` `generateContent` with `gemini-3.8-flash-lite-tts`, then tries `gemini-3.8-flash-tts`. The spoken text and delivery instructions use `text` and `speechMetadata.style`. Unknown bracketed tags contribute their inner words to the spoken text. Gemini returns audio in `inlineData`. Unary Gemini 3.8 defaults to 24 kHz, 16-bit mono WAV. The app converts supported WAV or raw PCM responses to MP3. [GenerateContent reference](https://aistudio.google.com/api-reference/generate-content) · [Gemini speech formats](https://aistudio.google.com/docs/speech-generation#audio-output-formats)
- The in-memory cache hashes the prepared Gemini payload and model order. Its input includes the normalized transcript, the effective voice, and delivery instructions derived from the style, pitch, pitch lock, custom prompt, tags, and profile analysis. Renaming a profile reuses the audio and returns the current label.
- Express returns `format: "mp3"`, `mimeType: "audio/mp3"`, and `duration` in seconds based on the decoded PCM frames and sample rate. Only successfully converted audio enters the cache. Empty and unconvertible audio trigger the fallback model.
- If neither model produces audio, Express returns `429` with `isRateLimit: true` when an attempted model reported a quota error. Other upstream or audio conversion failures return a Russian `502` error. The browser shows the error and allows retry. For quota errors it shows a 20-second countdown on the retry button.

## Browser data

| `localStorage` key | Current value | What to consider when changing it |
| --- | --- | --- |
| `tts_user_voice_profiles` | Legacy profile list. | Imported to IndexedDB in list order. An empty list also takes precedence over the single-profile key. |
| `tts_user_voice_profile` | Legacy single profile. | Imported when no valid profile list is present. |
| `tts_audio_clip_history` | Legacy history of up to ten clips. | IndexedDB imports either audio field and keeps text-only clips for device playback. |
| `tts_saved_text_history` | An array of `TextHistoryItem` objects. | A missing key shows the examples. A saved empty array stays empty. |
| `tts_current_draft_text` | The draft text as a string. | An explicitly empty draft stays empty. |
| `tts_voice_preferences` | `VoicePreferences` with voice, style, pitch settings, prompt, speed, and engine. | After migration, the selected profile must still resolve by ID. |
| `tts_custom_voice_tags` | Custom tags. | Verify that refactoring text processing preserves saved custom tags. |

[`src/storage.ts`](../src/storage.ts) owns app storage. The `profiles` and `clips` stores in the `tts-app-storage` IndexedDB database each contain an ordered snapshot. Audio is stored once as a Blob with its MIME type. The storage layer regenerates Data URLs for profile samples, clip playback, and downloads. A legacy `blob:` URL is transient. The migration uses saved bytes from the profile or clip, with the filename or format as a fallback for samples stored as raw Base64.

Migration commits the snapshot before removing its legacy source. Valid records from a partially malformed list are imported while the original list is retained. An explicit empty snapshot records deletion or clearing. Failed writes preserve the previous snapshot and the app shows a warning that session changes may be lost. [S06](./scenario.md#s06) and [S07](./scenario.md#s07) cover migration recovery and write errors.
