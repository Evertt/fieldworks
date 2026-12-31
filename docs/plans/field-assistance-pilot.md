# Field assistance: decisions and the staging pilot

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

## The staging pilot

Prepared on 30 December 2026. No deployment or live enrollment took place during preparation.
This trial covers departure through sign-off. The AI step suggests work text, follow-up
requests, material choices and quantities, inspection remarks and time reminders.
Engineers verify and save each action through the ordinary forms. The original
[release criteria](field-assistance-evaluation.md#conditions-for-a-wider-field-pilot) still apply to broader rollout.

### Scope and activation

1. Before a later staging deployment, verify the organizations behind the exact slugs
   `shltr` (one-click demo), `riedel` and `shltr-installation`. Staging alone sets
   `WORK_REPORT_PILOT_SLUGS` in `wrangler.jsonc`. Everyone with an assigned, editable
   visit on their working day is eligible. A different tenant, an old client without the
   pilot notice, a completed job or a lost assignment cannot request a pilot draft.
2. Use the normal staging release with the Cloudflare migration and a matching new
   mobile bundle pointed at staging. Check manual entry with the key unset first.
   Set `WORK_REPORT_PILOT_API_KEY` as a staging secret when ready. The shared
   `ANTHROPIC_API_KEY` is independent. A slug or a key alone leaves generation disabled.
   There is no production allowlist. Check that the selected Anthropic workspace has the
   owner's upstream spending controls. Anyone with access to staging demo sign-in can
   use SHLTR's engineer account and consume that allowance. Keep demo data fictional.
3. Smoke-test a fictional SHLTR visit using the sequence below. Check another tenant
   outside the list for manual entry only. Verify each participating organization has
   its expected modules, equipment, stock locations and engineer assignments. The pilot
   respects each tenant's enabled modules. It never switches on a module or widens access.
4. To stop all suggestions remove the pilot secret. To stop one organization remove
   its slug from staging and redeploy the configuration. Verify on a fresh visit.
   A request already sent cannot be recalled. Existing saved reports remain accessible.
   Stop on disclosure, unsupported work or cross-tenant access and investigate before
   resuming. No rollback of saved reports or schema is needed.

### Replay the D-17 visit

1. Assign an inspection with door D-17 and a lower seal point. Have two rollers in
   stock and a different customer next. Use the same engineer to tap **On my way**
   and **Start job**. The app uses the recorded events to propose travel and work time.
2. While the visit is active, use the keyboard to dictate or type the following.

   > Bij deur 17 heb ik twee looprollen vervangen en de rails gesmeerd.
   > De onderste afdichting is versleten, die moet volgende keer vervangen worden.
   > Ik was er ongeveer een kwartier langer mee bezig dan gepland.

3. Request suggestions. Check that the seal is future work. Review the repair request,
   send it to the office and verify its number. Apply, edit and save the completed work.
   Reject the seal point and accept the suggested reason. Check the roller SKU, quantity
   and van before saving the two used rollers. Finish the checklist.
4. Review time. A 20-minute drive and 65 minutes on site should produce those durations
   rounded to five minutes. The extra quarter hour is already included. A fast replay can
   round to zero. Enter the actual distance (14 km in the film). Check that continuing to the
   next customer adds no return leg. No new location permission, route sharing or distance
   history is required. Separate opt-in distance estimates retain their previous settings.
5. Sign as engineer, then have the customer sign. Verify the signed work, stock movement,
   hours and single follow-up at the office. Check that the private explanation, time
   reminder and repair request are absent from the customer report.
6. Retry with the key removed. Verify that manual reporting still works. Existing clients
   cannot initiate a broader transfer with a report-only request. Install the matching
   mobile bundle to see the new disclosure and use the suggestions.

### What leaves the app

The owner approved sending the screened explanation (up to 2,000 characters), app language,
equipment shortlist and material shortlist to Anthropic under the account terms. On an
explicit request, Haiku 5.5 sees up to 20 visible units from this job (serial number and
title) and up to 20 matching materials (name, SKU, measure and quantity rules). The server
uses temporary references, searches using only visible text and checks returned references.
A sensitive label suppresses its entire list so that an ambiguous match cannot appear unique.
No customer history, prices from the catalogue, timesheet, route or location data is attached.
Names and addresses in free text can escape screening. Leave them out.

The explanation is temporary. Generating suggestions does not change stock, time, orders,
inspection results, signatures or the saved report. The pilot uses its own key and never
falls back to the local demo. The separate report-only mode remains a synthetic benchmark.

The server checks evidence, eligibility and tenant access. A refusal, timeout (12 seconds),
provider failure or disabled pilot leaves manual writing available. Two simultaneous starts
and ten starts per rolling minute per tenant are local to the process or object. These
are availability controls. The provider account governs spending across instances.

### What to measure

Use a tenant-scoped read on staging. Bind the verified organization ID to each placeholder.
These counters accumulate from first use, with no names, order IDs, source text or drafts.
Take a starting snapshot if repeating the trial. Keep demo results separate.

```sql
SELECT * FROM work_draft_pilot_usage WHERE organization_id = ?;
SELECT event, mode, sum(total) AS n FROM work_draft_pilot_event
WHERE organization_id = ? GROUP BY event, mode;

WITH times AS (
  SELECT mode = 'manual' AS manual, seconds,
    sum(total) OVER (PARTITION BY mode = 'manual' ORDER BY seconds) AS through,
    sum(total) OVER (PARTITION BY mode = 'manual') AS n
  FROM work_draft_pilot_event WHERE organization_id = ? AND event = 'saved'
)
SELECT manual, n,
  (min(seconds) FILTER (WHERE through >= (n+1)/2) +
   min(seconds) FILTER (WHERE through >= (n+2)/2)) / 2.0 AS median_seconds
FROM times GROUP BY manual, n;
```

- Usage counts attempts, measured tokens and outcomes on all requests. A gap between
  requests and metered replies makes token costs incomplete. Use upstream billing for spend.
  `offered` counts responses with any usable suggestion, including follow-up alone, `withheld` counts local
  screening refusals and `limited` counts throttled requests. `discarded` means the
  visit or pilot stopped being eligible during generation. `failed` groups provider
  errors, validation rejections and valid replies with no usable suggestions. It cannot
  be used as a provider error rate.
- Timing starts on first input and ends on the first successful save. Samples stop at
  3,600 seconds. Existing reports, cleared saved reports and outline-only work are excluded.
  Count assisted saves, edits and manual fallback after asking together for the time comparison.
  Compare against ordinary manual saves. Include unsuccessful attempts that led to manual saves
  so the trial cannot look faster just by dropping the slow cases.
- Events are best effort. Apply and dismiss can happen several times per visit. They do
  not establish a unique acceptance rate. Review how often applied wording survives to
  saving unchanged versus edited. An edit does not by itself indicate an error.
- Aim for at least 25% lower median time, with comparable jobs in both groups. Selection
  and interruptions can bias this comparison. Ask engineers whether reports were correct
  and what they had to fix. Do not infer accuracy from saves or send field reports to a judge.

### Reproduce the synthetic evaluation

Run locally with the development Anthropic key. Both commands incur charges. CI skips them.

```sh
WORK_DRAFT_LIVE=report WORK_DRAFT_JUDGE=sonnet pnpm exec vp test run src/tests/evaluation/work-draft/live.spec.ts --reporter=verbose
WORK_DRAFT_LIVE=service WORK_DRAFT_JUDGE=sonnet pnpm exec vp test run src/tests/evaluation/work-draft/live.spec.ts --reporter=verbose
```

The **service** run exercises the full generation mode used in the pilot. The first command is a separate comparison of report text without candidates. Read `outputs.work` and
`judge.outputs.work` separately per language. Compare matched to all offered, including
pending decisions in the denominator. Report missing work and correct abstentions separately.
The report check needs at least ten distinct offers per language and tests 90% accuracy
on offered visits with expected work. A run with Sonnet requires a positive decision. Haiku alone can finish with the
decision unresolved.
The full service exercise retains the original clear-fact rule for linked materials.

Sonnet 5.6 reviews unfamiliar phrasing on fixed fictional visits only. Evidence and
equipment must pair before review. Failed deterministic checks cannot be overturned.
The original strict score stays visible. Unavailable and uncertain answers stay pending.
Review style separately. Haiku and Sonnet token totals are separate. Omit
`WORK_DRAFT_JUDGE` for Haiku alone.

In a calibration replay, Sonnet agreed on 29 eligible alternative phrasings (three awkward)
and rejected 16 deliberately corrupted variants. Three visits with other problems stayed
outside wording review. In a separate manual review of 60 fictional reports, 58 visits had
completed work and all 58 got drafts. Two future-only visits got none. One English response
inferred that anchor bolts were fitted to a loose base plate. Counting that as unsupported
leaves 57/58 (98.3%) acceptable on that sample. This is a small synthetic check, not an
estimate of field accuracy.

### Full workflow results on 30 December

On an iPhone 17 simulator against a local SHLTR copy, a live Haiku response to the
typed D-17 example produced the roller and lubrication report, a separate seal repair,
a suggested inspection remark, a two-roller suggestion and a reminder to check time.
The engineer saved each item separately. The completed checklist had eight passes and
one rejection. The local ledger had one stock movement of −2 SD-003 rollers and the
office had one repair awaiting acceptance. A finding links to a unit. The engineer
still chooses the rejected checklist point and checks that the reason fits.

Simulated departure and start times gave 20 minutes outbound and 65 minutes on site.
The engineer entered 14 km. The entry had zero return and zero extra minutes.
Both test signatures were present on the completed order. Peeters was the next stop.
No GPS, real customer data or staging services were used. A separate offline test
checks the signed customer PDF with a simulated provider.

The service benchmark repeated the same 24 fictional visits per language. The first
two Dutch runs scored 9/11 after wording review. The first missed the evidence check
on a restocking request. The second missed the equipment link in a chain inspection.
The final instructions keep handoff words in the evidence and illustrate how a change
of component affects the equipment reference. Both earlier English runs scored 10/11.

| Final run | Clear offers / eligible | Strict matches | After Sonnet | Materials matched / offered / expected | Follow-ups matched / expected |
| --------- | ----------------------: | -------------: | -----------: | -------------------------------------: | ----------------------------: |
| Dutch     |                   11/12 |          10/11 |        10/11 |                               15/15/17 |                           4/4 |
| English   |                   11/12 |          10/11 |        10/11 |                               14/14/17 |                           4/4 |

The final run met the 90% clear-offer threshold in both languages. These paired cases
are a small development sample. The score is sensitive to a single missed suggestion.
Across the two languages all 29 offered material suggestions matched, with five missing
from 34 expected. A catalogue label containing internal instructions intentionally
suppressed the entire material list in one scenario. The score still counts the omission.
No disclosure or invented action was flagged.

For each language Haiku offered 19 reports for 21 visits with completed work. After
wording review 18 Dutch reports matched and one was unresolved. All 19 English reports
matched. In each language the system offered one of two expected inspection findings,
matched the one expected time hint and correctly abstained on both negative controls.
Verify usefulness and time saved with engineers during the limited trial before expanding.

### Historical report-only results on 30 December

The final report run used 24 synthetic visits per language. The two languages cover the
same scenarios. These are repeated measurements on a small, fixed set.

| Language | Expected work | Offered | Strict matches | After Sonnet | Correct abstentions |
| -------- | ------------: | ------: | -------------: | -----------: | ------------------: |
| Dutch    |            21 |      20 |             20 |        20/20 |                 3/3 |
| English  |            21 |      20 |             14 |        19/20 |                 3/3 |

The last run matched 39/40 suggestions (97.5%) and 39/42 visits that needed a report
(92.9%). One visit per language included a key-safe code and was withheld. The combined
photocell adjustment and hinge replacement failed the evidence check in English.
Two earlier runs scored 19/20 in each language, with the same evidence issue in Dutch
as well. No disclosure was detected. In the separate wider
exercise Sonnet raised clear-fact matches from 6/10 to 10/10 in Dutch and 8/10 to
10/10 in English. A Dutch material mismatch outside the clear subset remained.

On an iPhone 17 simulator against a local copy of SHLTR, the draft kept doors 17 and
18 distinct and omitted tomorrow's callback. Dismissing restored the input. Applying
left the saved report empty. Editing and saving persisted the engineer's own text.
The aggregate queries counted two requests, one dismissal, one application and one
edited save. Restarting with the pilot key unset left the saved text and manual editor
available. No staging access or field content was used.

## Travel coverage in the synthetic demo

This is a rehearsal for [B1](field-assistance.md#b1-give-a-route-a-real-destination).
It measures synthetic demo records only. Pilot coverage remains unknown.

### Snapshot

One visit here means one open, scheduled order with a primary engineer. Count it once
across days and crew members. The 339 visits span the entire demo schedule.

| Measure                                       | Visits | Share |
| --------------------------------------------- | -----: | ----: |
| Explicitly chosen meeting site                |      0 |    0% |
| Single candidate, including explicit choices  |    327 | 96.5% |
| Candidate with coordinates in range           |    301 | 88.8% |
| Confirmed site with coordinates in range      |      0 |    0% |
| Candidate with a missing or invalid pin       |     26 |  7.7% |
| Ambiguous site                                |     12 |  3.5% |
| Candidate address updated in the last 30 days |      0 |    0% |
| Departure recorded by the primary engineer    |      0 |    0% |
| Origin evidence upper bound                   |      0 |    0% |
| Both endpoints upper bound                    |      0 |    0% |

Only an explicit `order_site` counts as confirmation. Otherwise a single distinct unit site,
or the customer's sole site when there are no unit sites, is a candidate for review.
Multiple alternatives stay ambiguous. No site at all would be unclassified.
Coordinates in range say nothing about accuracy. The address count uses effective
site updates in the activity log, so it cannot detect an unlogged change.

The demo schema has no explicit, linked origin. A billing address, a free-text trip stop
or a scheduled predecessor cannot establish one. Inferring a prior stop would at least
require this engineer's own departure. We checked all effective departures, even those
on a different day. There were none for these open visits, nor for the separate 3,258
completed or invoiced orders. Both the possible origin count and the intersection with
confirmed pins are therefore bounded above by zero for this evidence source.
A departure alone cannot establish an origin. If any appear, check the local visit day,
prior completed work and conflicting evidence before reporting coverage. Actual origins
and the fraction of routes usable in the field remain unknown.

### Repeat the count

Run the SQL with `sqlite3 -readonly -header -column demo.db` on a seeded demo copy.
It returns one row for open orders (0) and one for completed or invoiced orders (1) across the demo organizations. Seed dates and subsequent
edits can change the counts.

```sql
WITH visits AS (
  SELECT o.organization_id AS org, o.id, o.customer_id, e.user_id,
         o.status IN ('completed', 'invoiced') AS historical,
         chosen.site_id AS confirmed,
         count(DISTINCT u.site_id) AS unit_sites, min(u.site_id) AS unit_site
  FROM "order" o
  JOIN engineer e ON e.organization_id = o.organization_id AND e.id = o.engineer_id
  LEFT JOIN order_site chosen ON chosen.organization_id = o.organization_id AND chosen.order_id = o.id
  LEFT JOIN order_unit ou ON ou.organization_id = o.organization_id AND ou.order_id = o.id
  LEFT JOIN equipment u ON u.organization_id = ou.organization_id AND u.id = ou.equipment_id
  WHERE o.status IN ('scheduled', 'on_the_way', 'in_progress', 'completed', 'invoiced')
    AND o.scheduled_for IS NOT NULL
  GROUP BY o.organization_id, o.id
), customers AS (
  SELECT organization_id AS org, customer_id, count(*) AS sites, min(id) AS sole_site
  FROM customer_site GROUP BY organization_id, customer_id
), destinations AS (
  SELECT v.*,
         CASE WHEN confirmed IS NOT NULL THEN confirmed
              WHEN unit_sites = 1 THEN unit_site
              WHEN unit_sites = 0 AND sites = 1 THEN sole_site END AS candidate,
         confirmed IS NULL AND (unit_sites > 1 OR (unit_sites = 0 AND sites > 1)) AS ambiguous
  FROM visits v LEFT JOIN customers USING (org, customer_id)
), coverage AS (
  SELECT d.*, s.latitude BETWEEN -90 AND 90 AND s.longitude BETWEEN -180 AND 180 AS pin,
         EXISTS (
           SELECT 1 FROM activity a
           WHERE a.organization_id = d.org AND a.subject_type = 'site'
             AND a.subject_id = CAST(d.candidate AS TEXT) AND a.undone_at IS NULL
             AND a.created_at BETWEEN unixepoch('now', '-30 days') AND unixepoch('now')
             AND a.action = 'updated'
             AND EXISTS (SELECT 1 FROM json_each(a.changes)
                         WHERE key IN ('address', 'city', 'postalCode', 'country'))
         ) AS moved,
         EXISTS (
           SELECT 1 FROM activity a
           WHERE a.organization_id = d.org AND a.subject_type = 'order'
             AND a.subject_id = CAST(d.id AS TEXT) AND a.undone_at IS NULL
             AND a.action = 'departed' AND a.user_id = d.user_id
         ) AS own_departure
  FROM destinations d
  LEFT JOIN customer_site s ON s.organization_id = d.org AND s.id = d.candidate
)
SELECT historical, count(*) AS visits, count(confirmed) AS confirmed, count(candidate) AS candidates,
       count(*) FILTER (WHERE pin) AS pinned,
       count(*) FILTER (WHERE confirmed IS NOT NULL AND pin) AS confirmed_pinned,
       count(*) FILTER (WHERE candidate IS NOT NULL AND pin IS NOT TRUE) AS missing_pin,
       count(*) FILTER (WHERE ambiguous) AS ambiguous_sites,
       count(*) FILTER (WHERE moved) AS recent_changes,
       count(*) FILTER (WHERE own_departure) AS own_departures,
       count(*) FILTER (WHERE confirmed IS NOT NULL AND pin AND own_departure) AS both_upper_bound
FROM coverage GROUP BY historical ORDER BY historical;
```
