# Speech synthesis verification scenarios

The [work plan](./work_plan.md) references these scenario numbers. Run the checks in an isolated Chrome profile with fictional text and synthetic audio. For migration, use copies of records containing fictional data.

## Setup

From the project root, run `bun run dev` or `npm run dev`. Confirm that `GET http://localhost:3000/api/health` returns `status: "ok"`, then open `http://localhost:3000`. Use a delayed response or a local stub to check network errors and race conditions. Use `hasApiKey` from the health response to check whether the API key is available.

### S01

**Microphone permission.** Open “Залить голос начальника”, select recording, and click “Начать запись”. Close the dialog while the permission request is pending, then resolve it with a delayed synthetic stream. Repeat with permission denied, an unsupported MIME type, and an exception during `MediaRecorder` creation. Check a double click on the start button and a normal start-and-stop recording cycle.

Expect all late or partially opened tracks and the timer to stop. The dialog should reopen normally. A normal recording should be playable, and the form should explain any error. In the baseline version, the track remained `live` after the dialog closed.

### S02

**Replacing a sample and cancelling.** Select a WAV, then a WebM before the first file finishes loading. Return the read results in reverse order. Start analysis, close the dialog with “Отмена”, and reopen it before the response arrives. Repeat with the close icon and by changing files during preview playback.

Expect the form and request to refer to the same file and MIME type, the previous source to stop playing, and the stale analysis response to leave the profile list and new dialog intact. In the baseline version, a delayed response saved the profile after cancellation.

### S03

**Keyboard navigation in the voice dialog.** Open the dialog with `Enter`. Move through its controls with `Tab` and `Shift+Tab`, then close it with `Escape` or the cancel button. Repeat while waiting for recording and analysis.

Expect focus to enter the dialog, stay within its controls, and return to the opener. Loading and errors should be accessible from the keyboard. In the baseline version, initial focus stayed on the button behind the dialog.

### S04

**Analysis response.** Send a synthetic WAV. From the Gemini stub, return a complete analysis, then test `400`, `429`, `5xx`, an empty response, and JSON with missing fields or fields of the wrong type separately. Repeat with the server unavailable and with the local server running without an API key.

Expect a complete analysis to save one profile. On error, the form should show a clear message and remain available for retry. The baseline server received a Gemini `400` and returned `200` with a template profile.

### S05

**Sample size limit and MIME type.** Test synthetic WAV and WebM samples, a supported upload format, and a file with an empty or unsupported MIME type. Test a file below the limit, one at the limit, and one above it. Also return a `413` with an HTML body to the client.

Expect the form and server to accept the same formats and sizes and show a clear message for oversized files. In the baseline scenario, a 19 MiB WAV passes form validation and returns `413`, causing a JSON parsing error in the UI.

### S06

**Profile migration and preview.** Prepare the legacy single-profile key `tts_user_voice_profile` and the current `tts_user_voice_profiles` separately. Include a Base64-encoded WAV sample and a stale `blob:` URL. Reload the page, check previews in the card and edit form, update the profile, and verify the MIME type in the analysis request. Repeat after interrupting migration and with JSON of the wrong shape.

Expect the ID, analysis, audio, and selected voice settings to persist. Rerunning migration should leave one copy of each record. The app should render with a malformed record. In the baseline version, the `blob:` URL in the form was unusable after reloading.

### S07

**Clips after reload and on storage write failure.** Create a Gemini clip with audio and a “Устройство” clip. Reload the page, play both, and try downloading the Gemini clip as MP3. Then add several large clips or simulate a storage failure. Check another reload and clip deletion.

Expect clips that were successfully written to be restored. On write failure, previously saved data should remain available and the user should receive a notification. In the baseline version, Chrome showed two new test clips, but storage contained only the first.

### S08

**Library and draft.** Check the default examples in a clean profile. Save a fictional text, add it to favorites, and reload the page. Clear the history and reload again. Check separately that the empty history is distinct from first launch and that the draft and speech settings are still restored.

Expect favorites and edits to persist and the cleared list to stay empty. In the baseline version, four default examples reappeared after clearing the history and reloading.

### S09

**Synthesis cache key.** Send the same text twice with identical settings, then change the voice, style, pitch, pitch lock, and direction prompt one at a time. Create two profiles based on `Charon` with different instructions and compare both with the built-in `Charon`. Record how many times the stub is called and capture the actual payload.

Expect an identical repeat request to use the cache and different synthesis settings to trigger separate calls. In the baseline version, two different profiles and the built-in `Charon` received the same MP3 from a single call to the stub.

### S10

**MP3 and synthesis errors.** Return a supported WAV or PCM response from the stub and verify decoding, duration, and download of the resulting MP3. Then test `429`, a response without audio, and both models failing. Retry from the UI after an error.

Expect a successful response to produce playable audio. On error, the UI should allow retries and avoid saving the clip as successful. Run live Gemini with an API key in a separate check using a short Russian text.

### S11

**User-entered words and tags.** Enter `Проверка [Регистрация] [пауза] {токен} [радостно] готово.` Compare the editor preview, the text and directives in the Gemini request, initial playback in “Устройство”, and repeat playback from history. Stub `speak` to capture the `SpeechSynthesisUtterance` it receives.

Expect the words “Регистрация” and “токен” to survive in every path. Each engine should handle pause and direction tags consistently. In the baseline version, local playback stripped `Регистрация` when replaying a clip.

### S12

**Player and source changes.** Select a faster playback speed before the player appears. Play a clip from history, switch to a voice sample, then switch to local playback. Repeat with a rejected `play()` and a delayed synthesis response that arrives after switching sources. Check pausing, playback completion, replay, and starting playback from the keyboard.

Expect one active source and the speed, volume, and player state to match the current clip. After a playback error or a stale response, the playing indicator should reflect whether the active source is actually playing.

### S13

**End-to-end run.** In a clean profile, upload a sample, obtain an analysis, select the profile, synthesize a short text, and play the MP3. Check the history after reloading. Repeat the main actions with legacy data and check “Устройство”. If an API key is available, repeat upload and synthesis with live Gemini and record those results separately from the stubbed run.

Expect new profiles and migrated data to work from the form through to the player and history. Record unavailable checks in the [log](./summary.md#log).
