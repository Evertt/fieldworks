# Full field assistance pilot on staging

Prepared on 30 December 2026. No deployment or live enrollment took place during preparation.
This trial covers departure through sign-off. The AI step suggests work text, follow-up
requests, material choices and quantities, inspection remarks and time reminders.
Engineers verify and save each action through the ordinary forms. The original
[release criteria](field-assistance-evaluation.md) still apply to broader rollout.

## Scope and activation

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

## Replay the D-17 visit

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

## What leaves the app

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

## What to measure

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

## Reproduce the synthetic evaluation

Run locally with the development Anthropic key. Both commands incur charges. CI skips them.

```sh
WORK_DRAFT_LIVE=report WORK_DRAFT_JUDGE=sonnet pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft/live.spec.ts --reporter=verbose
WORK_DRAFT_LIVE=service WORK_DRAFT_JUDGE=sonnet pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft/live.spec.ts --reporter=verbose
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

## Full workflow results on 30 December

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

## Historical report-only results on 30 December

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
