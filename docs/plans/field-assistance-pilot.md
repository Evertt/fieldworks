# Field assistance pilot decisions

These are local engineering decisions. No volunteer field trial has taken place. Use the
[implementation plan](field-assistance.md) for release gates and the
[offline evaluation](field-assistance-evaluation.md) for the status of generated text.

## C5 · Keep keyboard entry

Keep the existing editable work description and the keyboard's dictation control where
available. Fieldworks adds no recording permission, audio file, upload or transcription
provider. The keyboard provider may handle dictation under the device's settings. C9 has
not cleared generated reports for real use. There is also no measured improvement from
a recorder on either physical platform. A simulator microphone or a perfect fixture
transcript cannot answer this question.

### Repeatable comparison before reconsidering

1. Recruit willing Dutch and English speakers. Use only staged facts on test accounts and
   get permission for recording. Check the keyboard's dictation settings first. Stop if
   audio would reach an unapproved provider. Do not retain audio or transcribed speech as
   research notes.
2. On each supported physical platform record device, OS, keyboard, locale, connectivity
   and test build. Start each run with an existing unsaved sentence. Compare typing,
   keyboard dictation and, only in a separately approved prototype, explicit recording.
   Rotate the order across participants. Use quiet and workshop conditions.
3. Include the D-17 text from the plan in both languages, then change critical facts.
   “Deur D-18, twee Hörmann-looprollen, geen nieuwe afdichting. Eerst één, correctie,
   twee.” “Door D-18, two Hörmann rollers, no new seal. One at first, correction, two.”
   Include a serial with leading zeros, a future repair and a fictional private gate code.
   Score the correction as two rollers for D-18 with no new seal. For D-17 expect two rollers, lubricated rails, a worn seal to replace later and an overrun already included in the work interval. Check the displayed text before any report processing. Use no real access codes.
4. Time from focus to an accurate edited description. Count corrections and remaining
   errors separately for unit, quantity, negation, brand, serial and future work. Record
   only counts, times, platform and whether the original sentence survived. Confirm the
   engineer can cancel, retry or continue typing. Repeat with denied permission,
   interruption, a dropped connection, dismissal, account change and sign-out.
5. The prototype needs an explicit start, visible elapsed time, stop, playback, cancel,
   editable transcript and a three-minute cap. Verify actual formats and a server-enforced byte limit, transcription outside transactions, a visible unsent state offline,
   deletion on success, cancellation, expiry and sign-out, no automatic resend and no
   change to saved work. A lost draft, unintended capture or private disclosure stops
   the experiment. Draft loss on the keyboard path blocks C3 too. For this comparison
   require at least ten paired runs per platform, language and noise condition with at
   least three speakers. Require at least 20% less median time to accurate text than
   dictation without worse critical errors in each group. A tie keeps the keyboard.

Use one row per method, language and noise condition. Both platforms are untested.

| Platform | Method  | Language | Noise | Trials | Median time to accurate text | Corrections | Critical errors |
| -------- | ------- | -------- | ----- | -----: | ---------------------------- | ----------- | --------------- |
| iOS      | Pending | —        | —     |      0 | —                            | —           | —               |
| Android  | Pending | —        | —     |      0 | —                            | —           | —               |
