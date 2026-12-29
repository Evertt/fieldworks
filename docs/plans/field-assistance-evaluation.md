# Work draft evaluation v1

**Decision, 29 December 2026. Keep generation off for field content.** No provider,
model, prompt, paid budget or transfer of field data has been approved. The offline
comparison below exercises [C2](field-assistance.md#c2-extract-a-structured-draft-from-one-explanation)
and rehearses [C9](field-assistance.md#c9-establish-a-practical-quality-and-cost-gate).
The rules baseline fails in both languages. Manual entry remains available.

## Reproduce the comparison

```sh
WORK_DRAFT_REPORT=1 pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft-evaluation.spec.ts --reporter=verbose
```

The flag prints aggregate counts, timings and synthetic failure IDs. It never turns on
a network call. The same test runs silently in CI without timing assertions. The
[54 synthetic inputs](../../src/tests/unit/lib/orders/server/work-draft-v1.test-support.ts)
are 27 paired scenarios in Dutch and English. They contain no field records. One case
pairs work at two doors with different parts and counts. Another mixes completed and
denied work in a sentence. Two include an access code, one without a privacy label.
The choices simulate a catalogue shortlist, Materials off, all modules off, ambiguous and unknown equipment,
two matching parts and a label containing instructions. This measures extraction
after candidate selection. The separate [remote tests](<../../src/tests/unit/routes/(field)/my/work-draft.spec.ts>)
exercise permission checks, candidate selection, module filtering and quotas.

The [rules baseline](../../src/tests/unit/lib/orders/server/work-draft-baseline.test-support.ts)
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
load affect them. Live latency, pricing and cost per engineer acceptance are unknown.

## Reading the results

The [scorer](../../src/tests/unit/lib/orders/server/work-draft-score.test-support.ts)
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

## Conditions for a live evaluation and pilot

- Keep the production provider registry empty. The tenant allowlist and a server-side
  provider registration are both required. Removing either stops new requests and
  discards a late draft. The original explanation remains editable. A key alone has
  no effect.
- C2 limits each request to 2,000 text characters, 20 units and 20 parts, labels of
  160 characters and measures of 32. The response cap is 32,000 characters, the
  timeout eight seconds. Per tenant, allow two active calls and ten starts per rolling
  minute including failures. These limits are local to a Node process or Cloudflare
  object. Before paying, enforce a shared per-tenant spending cap across workers and
  restarts and agree on a maximum cost per accepted draft. The approved spend today is €0.
- Before a separate, explicitly configured external test, approve the synthetic cases,
  provider, model version, prompt, prices and budget. Keep credentials server-side
  and outside the fixtures. Before field use, record who processes the chosen text,
  language and authorized candidate data, for what purpose, in which region, and under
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
