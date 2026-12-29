# Field assistance pilot decisions

These are local engineering decisions. No volunteer field trial has taken place. Use the
[implementation plan](field-assistance.md) for release gates and the
[offline evaluation](field-assistance-evaluation.md) for the status of generated text.

## B3 · Permission and route checks

The Android API 36 emulator used fictional jobs, test positions and a local
route fixture. With sharing off, granting precise access at departure matched
Magazijn on the phone. The suggestion was 25 minutes and 18 km out, with
25 minutes and 16 km back to Werkplaats. The office position stayed empty.
Granting after the 12-second window left the planned origin in place at
20 minutes and 14 km. Refusing after the same delay switched assistance off.
The job had already departed and could start without another prompt.

An approximate grant let the engineer share an approximate position from
My work. Travel stayed manual without a precision upgrade request. With both
features enabled, matching a depot left the position and timestamp from My work
unchanged. Stop sharing cleared the position. On iOS the simulator also covered
refusal and a matched departure. These checks cover permission handling and
selection of a route, not distance accuracy on a real road.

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

## C10 · One explanation and the manual control

Two runs of the bundled app on the same simulated 402 pt iPhone 17 (iOS 26.5, Fieldworks 0.1.0, in Dutch) used
separate copies of a fictional visit. In the first, the local preview returned the C9
fixture provider's fixed reply. The second had all generated assistance off. Each run
used the normal departure and start actions, then backdated those two events in the
demo database. The elapsed times test the time calculation, not typing speed.

| Observation       | Fixture reply                                                | Manual                                                               |
| ----------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| Work on D-17      | Two rollers replaced and rails lubricated                    | Same                                                                 |
| Inspection        | Engineer rejected the seal and accepted the suggested reason | Engineer rejected the seal and typed the reason                      |
| Office            | One request to replace the seal later                        | One request from the failed point, with the point in its description |
| Stock             | 2 rollers used from van, 0 seals                             | Same                                                                 |
| Work and outbound | 18:20–19:25, 65 min. 20 min and 14 km                        | 18:30–19:35, 65 min. 20 min and 14 km                                |
| Completion        | Ordinary engineer and customer signatures, one sign-off      | Same                                                                 |

The two PDFs rendered for the linked customer matched in extracted text apart from
completion and signature times. Both contained both signatures, a single line for
two rollers, 65 minutes of work and the seal as a failed point only. Neither included
the seeded planning remark, private note or access code. No physical iPhone was tested.

Both runs required a distance because there was no known origin. Neither added
another quarter hour or a return. The engineer still chose the inspection result
and confirmed the stock movement. The accepted report, reason, quantity and
follow-up needed no second transcription in the assisted run. A saved follow-up
initially offered the same action again. A receipt now shows the order number
through regeneration in that editor. Retry, delayed responses and changed
suggestions have component tests. The receipt belongs to the open editor. A fresh
visit after relaunch is a new request and still requires explicit confirmation.
This run cannot establish model quality.

## D1, D2, D7 and D8 · Reconciliation checks

On the iPhone simulator, a 30-minute break added no paid time. Assigning
20 minutes to workshop work changed the day from 2 h 30 min to 2 h 50 min.
Undo restored the earlier total. A 15 min / 9 km return could be changed
in Hours to 22 min / 11 km or skipped. The customer order kept its original
figures. In the company-paid example the outbound 20 min / 18 km between
customers appeared only in Hours, while the 25 min / 16 km return remained
on the order. The tests used synthetic data on an iPhone 17 and a smaller SE,
including dark mode and larger text.

## D3 · Platform decision

Keep continuous measurement off. No real journeys were collected. The reference
day reconciled to 300 work minutes, 60 travel minutes and 41 km with simulated
routes. Missing travel evidence still requires manual entry. In the simulator,
changing the actual departure base changed the outbound estimate without changing
the return base. A missing fix or a wrong destination should first be addressed by
the existing origin, destination and Hours controls. There is no field evidence yet
that the errors left after those corrections warrant tracking a moving phone.

| Platform | Decision                                                           | Physical devices and OS | Paired drives | Odometer error, arrival error, battery |
| -------- | ------------------------------------------------------------------ | ----------------------- | ------------: | -------------------------------------- |
| iOS      | Two optional snapshots and manual entry                            | None                    |             0 | Unmeasured                             |
| Android  | Two optional snapshots and manual entry                            | None                    |             0 | Unmeasured                             |
| Web      | Optional browser snapshots where supported, no continuous sampling | None                    |             0 | Out of scope                           |

### Evidence needed to revisit this

1. Before observing any visits, collecting real journeys or starting a prototype,
   have the responsible privacy reviewer decide
   the local assessment, consultation and approval requirements and record their
   completion. Review the purpose, controls, wording and deletion procedure with
   participants. Limit any trial to improving the engineer's own travel entry.
   Exclude dispatch visibility, attendance checks and performance scoring. A tenant
   may disable the trial. A participant can decline or withdraw without losing
   manual entry. Do not send a route or live position to the office.
2. Only after approval, compare at least 30 visits with a willing crew and planner. Include single
   jobs, customer chains and inspections. Audit departures, omitted or duplicated
   legs, returns and manual corrections against the engineer's account. Separate
   incorrect routes from missing base data, time rounding and an intentional stop.
   Keep the existing path if there is no recurring error a measurement could fix.
3. Explain the separately approved trial before requesting permission.
   “Measure time and distance for this trip, even with the screen locked. Stop
   whenever you like. We do not save your route. Only accepted totals are shared.”
   Separately explain any lookup of business locations by the route provider.
   Require deliberate opt-in
   and a visible active indicator with Stop. Use test accounts, a passenger
   operating the device and a maximum two-hour session. Keep just the last usable
   fix in memory and running totals. Discard fixes on stop and expiry. Never write
   a track, a destination history or location logs. Delete unaccepted totals on
   dismissal, context change, withdrawal or within 24 hours. Erase identifiable
   study rows on withdrawal or within seven days of collection, whichever comes
   first. Use a shorter deadline if the reviewer requires it. Keep only group
   counts and error summaries. Accepted business entries follow normal retention.
4. Before road use, test the stop paths below on each physical platform. Then
   compare at least ten paired drives per platform. Record model, OS, build,
   permission prompts and denials, odometer distance, independently timed arrival,
   snapshot and session errors, and battery percentage points per hour under
   comparable screen, navigation and charging conditions. Include tunnels, locked
   screens, background navigation, a detour, a short stop and a parked control.
   Report missing observations and individual failures, including incomplete drives.
5. Require median absolute percentage distance error at most 5% for drives over
   5 km, arrival within five minutes on at least 90% of all drives and fewer
   corrections than the snapshot baseline. Agree a battery budget with the crew
   before the trial. Reject any platform exceeding it, missing a stop or continuing
   after withdrawal. Publish a separate decision for each OS and device tested.

### D4–D6 · Dependent steps remain closed

- **D4** needs a positive platform decision. There is no background location
  session. Before enabling one, count native samples on synthetic traces and
  physical devices. Require zero before successful departure and after work start,
  stop, cancellation, loss of eligibility, sign-out, permission withdrawal, tenant
  change or timeout. Kill and reopen must never restart collection. Drift on a
  parked phone must not add travel. Gaps produce a clearly estimated draft.
- **D5** needs D4. Start of work remains explicit. Test adjacent sites, a wrong pin
  and a drive-by before suggesting a stop. A verified 08:22 arrival and 08:25
  start after an 08:00 departure give 22 travel minutes before rounding and 110
  work minutes to 10:15. Leave the three waiting minutes unassigned.
- **D6** needs D4 and company allocation. No return starts on signing. Today an
  engineer can correct a 15 min / 9 km return to 22 min / 11 km in Hours. A
  future measurement must still require acceptance there, with the signed order,
  PDF, portal and invoice unchanged. A new customer departure supersedes an
  unstarted suggestion. Test skips, stops, changed destinations and replay.
