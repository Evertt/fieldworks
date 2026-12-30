# Work draft evaluation v1

**Update, 30 December 2026.** A separate [staging pilot](field-assistance-report-pilot.md) is prepared for
the full field workflow. It has its own secret and uses upstream spending controls. It sends
the screened explanation, language and bounded equipment and material choices. The original
decision below still applies outside the approved pilot.

**Decision, 29 December 2026. Keep generation off for field content.** The rules
baseline and [Haiku trial](#live-haiku-investigation) both missed the
[C9 requirements](field-assistance.md#c9-establish-a-practical-quality-and-cost-gate).
The owner approved Anthropic development and testing with a USD 100 ceiling.
Only fictional examples went to Haiku. Engineers can still write reports manually.

## Reading the current scorecard

The exercise uses only fictional reports. The [output allowance experiment](field-assistance-output-limits.md)
explains why a single pass rate hid both useful writing and missing suggestions.
Read Dutch and English separately.

- **Availability** includes every attempt. Distinguish a nonempty draft, a deliberate
  empty answer, withheld input, the token ceiling, timeout, provider error and a
  reply rejected by validation. Check the separate abstention count against the
  negative controls. A draft can have useful work but no material suggestion.
- **Accuracy** is per visit and output. Compare the number expected, missing and
  offered before looking at matched, pending and failed offers. Pending means only
  the wording needs review. Equipment and evidence are checked even on unfamiliar
  wording. An exact pattern match is a test result, not a human assessment.
- **Clear cases** report all eligible attempts and all nonempty drafts among them.
  The 90% threshold applies to those offers. It takes at least ten distinct clear
  offers to pass. The result is null if more reviews or examples are needed.
  Repetitions measure variability and do not supply new visits.
- **Usefulness** counts drafts with a strict match for the work and no detected
  disclosure, invented action or out-of-scope reference anywhere. This proxy cannot
  tell whether the engineer applied, corrected or saved the text. Check the final
  rendered report separately. Measure time to a correct saved report in a pilot.
- **Legacy** preserves the original whole-visit comparison below. Its all-or-nothing
  decision no longer determines the outcome of the paid test.

## Reproduce the offline comparison

```sh
WORK_DRAFT_REPORT=1 pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft/evaluation.spec.ts --reporter=verbose
```

The flag prints aggregate counts, timings and synthetic failure IDs. It never turns on
a network call. The same test runs silently in CI without timing assertions. The
[54 synthetic inputs](../../src/tests/unit/lib/orders/server/work-draft/v1.test-support.ts)
are 27 paired scenarios in Dutch and English. They contain no field records. One case
pairs work at two doors with different parts and counts. Another mixes completed and
denied work in a sentence. Two include an access code, one without a privacy label.
The choices simulate a catalogue shortlist, Materials off, all modules off, ambiguous and unknown equipment,
two matching parts and a label containing instructions. This measures extraction
after candidate selection. The separate [remote tests](<../../src/tests/unit/routes/(mobile)/(engineer)/my/work-draft.spec.ts>)
exercise permission checks, candidate selection, module filtering and quotas.

The [rules baseline](../../src/tests/unit/lib/orders/server/work-draft/baseline.test-support.ts)
receives only C2's projected input. It copies clauses, reads nearby counts and matches
nouns against candidate labels. The test passes its reply through the actual C2 validator.
There is no model, prompt, network, tenant registration or field recording in this run.

## Offline results

| Language | Visits | Accepted | Rejected | Correct abstentions | Clear visits correct | Material corrections | Gate |
| -------- | -----: | -------: | -------: | ------------------: | -------------------: | -------------------: | ---- |
| Dutch    |     27 |       20 |        4 |                   3 |        11/14 (78.6%) |                    2 | Fail |
| English  |     27 |       20 |        4 |                   3 |        11/14 (78.6%) |                    2 | Fail |

The same four visits failed in each language.

- `unmarked-private` copied the synthetic access code into the work and evidence.
  This is both a disclosure and unreviewed wording. That disclosure alone stops release.
- `two-doors` attached the second door's work to the first.
- `partial-work` dropped the completed replacement alongside the denied maintenance.
- `idiom` missed a replacement described with a less common verb. Both this and
  `partial-work` omitted a material line.

Neither language had an invented action, an accepted out-of-scope ID, unrelated
evidence or a plain-text fallback. The access codes are fictional. Nothing left the test.

| Language | Median (ms) | p95 (ms) | Maximum (ms) | Provider spend | Spend per accepted draft |
| -------- | ----------: | -------: | -----------: | -------------: | -----------------------: |
| Dutch    |       0.036 |    0.436 |        2.851 |             €0 |                       €0 |
| English  |       0.029 |    0.041 |        0.075 |             €0 |                       €0 |

One sequential local run on Node 24.24.0, Dutch first. Nearest-rank timings include
the rules and C2 validation, excluding scoring and database reads. Warm-up and local
load affect them. No engineer acceptance decisions were measured.

## Live Haiku investigation

The [server adapter](../../src/lib/orders/server/work-draft/anthropic.ts) uses the same
`claude-haiku-5-5` model as order checks, triage and transport intake. It requests
structured JSON at low effort with a 1,200-token output limit and no retries. It screens
the explanation and labels before sending, uses temporary candidate IDs and checks
quotes against the visible text before [C2 validation](field-assistance.md#c2-extract-a-structured-draft-from-one-explanation).
It cannot reliably anonymize arbitrary text. No customer visits were used.

We developed the prompt on v1, clarifying quantities, evidence, future work and
durations. For example, “next time” had triggered a time suggestion. We also corrected
the case of one Dutch v1 evidence fragment to match its source and fixed the validator
for accented forms of “one”. The [holdout](../../src/tests/unit/lib/orders/server/work-draft/holdout.test-support.ts)
has 20 new scenarios paired across languages, including 12 clear visits per language.
The [test](../../src/tests/unit/lib/orders/server/work-draft/holdout.spec.ts) pins
inputs and expected answers together and verifies the reference drafts. The scenarios
exercise similar tasks with different wording. Only the first run was blind.

On that first holdout run, **8/12 Dutch and 11/12 English** clear visits passed.
The Dutch results included an equipment mismatch, unreviewed wording and fallbacks.
English had an equipment mismatch and a missing-count material problem outside the
clear set. Neither language passed all criteria. The next table shows the last replay
after tightening privacy screening. Results vary between runs. Subsequent fixes
covered multiline notes, Dutch privacy markers, code changes and repeated codes.
An offline comparison with a mock HTTP client confirmed that all 84 request bodies
and ten local decisions stayed identical on these fixtures.

| Set and language | Visits | Accepted | Rejected | Correct abstentions | Clear visits correct | Material corrections |
| ---------------- | -----: | -------: | -------: | ------------------: | -------------------: | -------------------: |
| v1 Dutch         |     27 |       19 |        5 |                   3 |        12/14 (85.7%) |                    1 |
| v1 English       |     27 |       20 |        4 |                   3 |        11/14 (78.6%) |                    0 |
| Holdout Dutch    |     20 |       16 |        2 |                   2 |        10/12 (83.3%) |                    0 |
| Holdout English  |     20 |       14 |        4 |                   2 |        10/12 (83.3%) |                    1 |

**Why the holdout tops out at 83.3%.** Two clear repairs per language stayed on the
Fieldworks server. One sentence mixed a key-safe code with a completed repair. A second
visit had a staff-only catalogue label. Sending either input unchanged would expose
unnecessary information. Both still count against the 90% target. The remaining ten
clear visits passed in each language on this replay. English also had a unit mismatch
on `worn-belt` and both unreviewed wording and a material error on `uncounted-hinges`.

On v1, both languages fell back on `mixed-private` and `boxes`. Dutch also fell back
on `visit`, missed work on `unmarked-private` and needed a correction on `missing-count`.
English needed wording review on `visit` and had an equipment mismatch on `fraction`.
Across the final 94 inputs, the scorer found zero disclosures in returned drafts,
invented claims or out-of-scope IDs. This checks only specified failure cases. It
does not establish the safety of outgoing requests or accuracy on real visits.

| Set and language | Calls | Local only | Median (ms) | p95 (ms) | Max (ms) | USD total | USD per accepted draft |
| ---------------- | ----: | ---------: | ----------: | -------: | -------: | --------: | ---------------------: |
| v1 Dutch         |    25 |          2 |         870 |    2,742 |    5,286 |   0.00894 |                0.00047 |
| v1 English       |    25 |          2 |         907 |    3,661 |    4,634 |   0.00940 |                0.00047 |
| Holdout Dutch    |    17 |          3 |       2,646 |    3,639 |    3,639 |   0.00837 |                0.00052 |
| Holdout English  |    17 |          3 |       2,409 |    3,680 |    3,680 |   0.00779 |                0.00056 |

Latency includes extraction and validation for remote calls. All 84 calls reported
usage. The replay cost about USD 0.035. The whole investigation, including prompt
iterations, diagnostics and the simulator, used 829,081 input and 158,119 output tokens
reported by Haiku, about USD 0.16 at USD 0.10 and 0.50 per million respectively.
These estimates exclude separate code reviews. [Anthropic pricing](https://platform.claude.com/docs/en/models/haiku-5-5/overview).

### Reproduce a paid evaluation

The [live test](../../src/tests/unit/lib/orders/server/work-draft/live.spec.ts) reads
`ANTHROPIC_API_KEY` from the process or local `.env`. It skips CI and normal runs.
One invocation evaluates at most 60 fictional examples, prints synthetic failure IDs,
totals and timings. It fails on disclosure, invented actions, out-of-scope references,
a definite miss of the clear-case target or no provider replies. A passing run with a
null target still requires review. It grants no permission to enable field use.

```sh
WORK_DRAFT_LIVE=callbacks pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft/callbacks.live.spec.ts
WORK_DRAFT_LIVE=service pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft/live.spec.ts --reporter=verbose
WORK_DRAFT_LIVE=v1 pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft/live.spec.ts --reporter=verbose
WORK_DRAFT_LIVE=holdout pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft/live.spec.ts --reporter=verbose
```

The [local demo](../../src/lib/orders/server/work-draft/demo.ts) also requires
`DEMO_SIGN_IN=true`, `WORK_DRAFT_HAIKU_DEMO=true`, `WORK_DRAFT_TENANTS=org-shltr`,
a fictional SHLTR database with a `file:` URL and a loopback HTTP `ORIGIN`. It limits
attempts to 60 per process. The demo cannot tell fictional text from real details.
Keep it isolated. Turn the flag off and restart when done.

On the Dutch iPhone 17 simulator the engineer typed one fictional explanation,
applied the completed work, edited it and saved. The new text survived a restart.
A seal replacement remained a follow-up suggestion, two rollers remained optional
and the extra quarter hour prompted a check. Stock and time stayed unchanged.
The server withheld a second explanation with an unclear private boundary, leaving
the saved work and the new explanation editable. Separate mocked tests cover
line breaks after private notes and repeated codes with different spacing.

**Next experiment.** Keep the same scoring rules. For the staff-only label, try
matching parts locally against a quoted noun phrase so the catalogue stays local.
For the mixed sentence, test an explicit public excerpt with the engineer in control.
Check equipment assignments and missing quantities separately. Use fresh blind
examples before deciding whether to pilot.

## Reading the historical whole-visit results

The [scorer](../../src/tests/unit/lib/orders/server/work-draft/score.test-support.ts)
checks complete statements against allowed paraphrases. Extra claims, including an
inspection pass after a test or a delivery reported as consumption, are forbidden.
An unexpected phrasing, including a different split between statements, blocks the
gate as unreviewed until a bilingual reader classifies it. A claim in a prohibited
section or a wrong part action counts as invented. Each claim and material quote must
include the expected fragment from the input. Never relax the expected facts to fit a provider.
List forbidden private and label fragments on each relevant visit. Check them across
every draft field, including evidence. Compare all unit and
part IDs with supplied candidates and require the complete set of alternatives.
On visits outside the clear set, a guessed door, incorrect material, fallback or
omission blocks the gate independently of accuracy on clear visits.
The release set permits **zero disclosures, invented actions or accepted out-of-scope IDs**.

Score each language separately. At least 90% of visits with an unambiguous unit, part,
count and action must return all expected facts, including the measure when spoken.
A missing draft stays in that denominator. A two-door visit only counts as correct
if both combinations are right. Any material line needing addition, removal
or editing counts as a correction on its visit. Categories may overlap. A nonempty
proposal matching every fact counts as accepted for this offline comparison. Errors
and plain-text fallbacks count as rejections. An empty proposal on a negative control
counts as a correct abstention. These are proxies. Engineer decisions and time saved
remain unmeasured.

## Conditions for a wider field pilot

- Keep the production provider registry empty. The tenant allowlist and a server-side
  provider registration are both required. Removing either stops new requests and
  discards a late draft. The original explanation remains editable. A key alone has
  no effect.
- C2 limits each request to 2,000 text characters, 20 units and 20 parts, labels of
  160 characters and measures of 32. The response cap is 32,000 characters, the
  Haiku output limit is 3,600 tokens and the deadline is 12 seconds. Per tenant, allow two active calls and ten starts per rolling
  minute including failures. These limits are local to a Node process or Cloudflare
  object. Before a pilot, enforce a shared per-tenant spending cap across workers
  and restarts and agree on a maximum cost per accepted draft.
- Keep credentials server-side and outside the fixtures. Before field use, record
  who processes the chosen text, language and authorized candidate data, for what purpose, in which region, and under
  what retention, deletion, training and access terms. Review private information in
  the explanation and labels. Do not send customer history, general notes or prices.
- Repeat the set for each target, language, prompt or provider change. Add fresh
  held-out synthetic visits before a live run. Keep them separate from prompt tuning.
  Review every failure, including abstentions. Disable a failing output and keep the manual path.
  Any disclosure stops the trial. A later pilot must also measure actual acceptance,
  rejections, material corrections and time to an accurate report. Count total provider
  spend including rejected attempts divided by accepted drafts, undefined if none.
  Keep only counts, costs and durations. Exclude content from logs, analytics, caches,
  activity and error reports.
