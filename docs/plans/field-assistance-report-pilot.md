# Editable work reports on staging

Prepared on 30 December 2026. No deployment or live enrollment took place during preparation.
This is a trial of the first **work performed** report. The broader synthetic demo and its
[release criteria](field-assistance-evaluation.md) remain separate.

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
3. Smoke-test a fictional SHLTR visit. Dictate “Bij dock 3 twee rollen vervangen.
   Morgen de klant terugbellen.” Check that the suggestion retains the dock and count,
   excludes the callback and changes nothing until applied. Edit and save, reopen the order,
   then verify the saved text and aggregate counts. Check another tenant outside the list
   for manual entry only. Check a participating engineer in each imported tenant before
   inviting the group.
4. To stop all suggestions remove the pilot secret. To stop one organization remove
   its slug from staging and redeploy the configuration. Verify on a fresh visit.
   A request already sent cannot be recalled. Existing saved reports remain accessible.
   Stop on disclosure, unsupported work or cross-tenant access and investigate before
   resuming. No rollback of saved reports or schema is needed.

## What leaves the app

The owner confirmed approval for the chosen explanation and language under the account's
Anthropic terms. On an explicit request Haiku 5.5 gets the screened text (up to 2,000
characters) and language. No customer lookup, job history, unit list or parts catalogue
is attached. The screen can miss names and addresses. Leave them out. The original
explanation is temporary. Only the engineer's saved report goes into the ordinary record.
No parts, time, follow-ups, orders or signatures are written by generation.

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
  `offered` counts usable suggestions returned by the server, `withheld` counts local
  screening refusals and `limited` counts throttled requests. `discarded` means the
  visit or pilot stopped being eligible during generation. `failed` groups provider
  errors, validation rejections and valid replies with no completed work. It cannot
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
WORK_DRAFT_LIVE=report WORK_DRAFT_JUDGE=sonnet pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft-live.spec.ts --reporter=verbose
WORK_DRAFT_LIVE=service WORK_DRAFT_JUDGE=sonnet pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft-live.spec.ts --reporter=verbose
```

The first exercises report text without candidates. Read `outputs.work` and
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

## Branch verification on 30 December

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
