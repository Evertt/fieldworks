# Measuring the assistant's work reports

Every measurement of the suggestions Haiku makes from an engineer's explanation, all from 29 and 30 December 2026 and
all on made-up visits. In short:

- **Not good enough for real visits outside the approved pilot.** The [conditions](#conditions-for-a-wider-field-pilot)
  still apply. The [pilot](field-assistance-pilot.md) has its own rules and results.
- **Haiku chooses the parts**, from a small list that the server finds. [Matching words locally](#who-should-match-the-parts)
  lost 26 points.
- **3,600 tokens and 12 seconds** are the limits. [Lower ones](#output-limits) cut off detailed reports.
- **A follow-up is written for whoever opens the next order.** [Clearer instructions](#follow-up-descriptions-and-prompts)
  helped, more examples didn't.

## The first evaluation

**Update, 30 December 2026.** A separate [staging pilot](field-assistance-pilot.md#the-staging-pilot) is prepared for
the full field workflow. It has its own secret and uses upstream spending controls. It sends
the screened explanation, language and bounded equipment and material choices. The original
decision below still applies outside the approved pilot.

**Decision, 29 December 2026. Keep generation off for field content.** The rules
baseline and [Haiku trial](#live-haiku-investigation) both missed the
[C9 requirements](field-assistance.md#c9-establish-a-practical-quality-and-cost-gate).
The owner approved Anthropic development and testing with a USD 100 ceiling.
Only fictional examples went to Haiku. Engineers can still write reports manually.

### Reading the current scorecard

The exercise uses only fictional reports. The [output allowance experiment](#output-limits)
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

### Reproduce the offline comparison

```sh
WORK_DRAFT_REPORT=1 pnpm exec vp test run src/tests/evaluation/work-draft/evaluation.spec.ts --reporter=verbose
```

The flag prints aggregate counts, timings and synthetic failure IDs. It never turns on
a network call. `pnpm test:evaluation` runs it silently with the other scorer specs, outside CI. The
[54 synthetic inputs](../../src/tests/evaluation/work-draft/v1.test-support.ts)
are 27 paired scenarios in Dutch and English. They contain no field records. One case
pairs work at two doors with different parts and counts. Another mixes completed and
denied work in a sentence. Two include an access code, one without a privacy label.
The choices simulate a catalogue shortlist, Materials off, all modules off, ambiguous and unknown equipment,
two matching parts and a label containing instructions. This measures extraction
after candidate selection. The separate [remote tests](<../../src/tests/unit/routes/(mobile)/(engineer)/my/work-draft.spec.ts>)
exercise permission checks, candidate selection, module filtering and quotas.

The [rules baseline](../../src/tests/evaluation/work-draft/baseline.test-support.ts)
receives only C2's projected input. It copies clauses, reads nearby counts and matches
nouns against candidate labels. The test passes its reply through the actual C2 validator.
There is no model, prompt, network, tenant registration or field recording in this run.

### Offline results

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

### Live Haiku investigation

The [server adapter](../../src/lib/orders/server/work-draft/anthropic.ts) uses the same
`claude-haiku-5-5` model as order checks, triage and transport intake. It requests
structured JSON at low effort with a 1,200-token output limit and no retries. It screens
the explanation and labels before sending, uses temporary candidate IDs and checks
quotes against the visible text before [C2 validation](field-assistance.md#c2-extract-a-structured-draft-from-one-explanation).
It cannot reliably anonymize arbitrary text. No customer visits were used.

We developed the prompt on v1, clarifying quantities, evidence, future work and
durations. For example, “next time” had triggered a time suggestion. We also corrected
the case of one Dutch v1 evidence fragment to match its source and fixed the validator
for accented forms of “one”. The [holdout](../../src/tests/evaluation/work-draft/holdout.test-support.ts)
has 20 new scenarios paired across languages, including 12 clear visits per language.
The [test](../../src/tests/evaluation/work-draft/holdout.spec.ts) pins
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

#### Reproduce a paid evaluation

The [live test](../../src/tests/evaluation/work-draft/live.spec.ts) reads
`ANTHROPIC_API_KEY` from the process or local `.env`. It skips CI and normal runs.
One invocation evaluates at most 60 fictional examples, prints synthetic failure IDs,
totals and timings. It fails on disclosure, invented actions, out-of-scope references,
a definite miss of the clear-case target or no provider replies. A passing run with a
null target still requires review. It grants no permission to enable field use.

```sh
WORK_DRAFT_LIVE=callbacks pnpm exec vp test run src/tests/evaluation/work-draft/callbacks.live.spec.ts
WORK_DRAFT_LIVE=service pnpm exec vp test run src/tests/evaluation/work-draft/live.spec.ts --reporter=verbose
WORK_DRAFT_LIVE=v1 pnpm exec vp test run src/tests/evaluation/work-draft/live.spec.ts --reporter=verbose
WORK_DRAFT_LIVE=holdout pnpm exec vp test run src/tests/evaluation/work-draft/live.spec.ts --reporter=verbose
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

### Reading the historical whole-visit results

The [scorer](../../src/tests/evaluation/work-draft/score.test-support.ts)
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

## Who should match the parts

**30 December 2026. Keep Haiku involved in selecting parts.** On the same shortlists,
moving that choice to a local word matcher cost **25.8 percentage points**. With
model-generated synonyms, the loss shrank to **18.3 points**. The strongest local option
used the synonyms to search all eight to ten products privately. It trailed the
current Haiku shortlist by **11.7 points**. Its paired 95% bootstrap range ran from
25.8 points worse to 2.5 points better. That comparison remains uncertain and
depends on the small catalogue size. Improve which candidates reach the model
and keep sensitive catalogue data out of its input.

### Confirmation results

The table covers 60 fictional reports requiring materials, each evaluated twice.
A result is correct only when all material lines match the reference answer.
Latencies are for the same 120 attempts. Times exclude database retrieval
and include model, matching and validation. No field prevalence is implied.

| Matching method                                   | Round 1 | Round 2 | Correct |  Rate | Median |    p95 |
| ------------------------------------------------- | ------: | ------: | ------: | ----: | -----: | -----: |
| Haiku with current shortlist                      |   46/60 |   47/60 |  93/120 | 77.5% | 2.90 s | 4.21 s |
| Quoted names matched locally, same shortlist      |   29/60 |   33/60 |  62/120 | 51.7% | 2.58 s | 3.92 s |
| Haiku synonyms matched locally, same shortlist    |   38/60 |   33/60 |  71/120 | 59.2% | 3.37 s | 5.09 s |
| Haiku with all 8–10 products                      |   54/60 |   54/60 | 108/120 | 90.0% | 2.97 s | 4.20 s |
| Haiku synonyms matched locally, all 8–10 products |   42/60 |   37/60 |  79/120 | 65.8% | 3.37 s | 5.09 s |
| Hybrid, share candidates only if more than one    |   44/60 |   45/60 |  89/120 | 74.2% | 2.86 s | 4.02 s |

Giving the quoted-name matcher all products did not improve its score. Comparing
the same small full catalogues, Haiku beat plain local matching by 38.3 points and
local synonym matching by 24.2 points. The all-products result tests the value of
broader context on small lists. It is not a proposal to send a tenant's whole inventory.

With identical shortlists the local matcher lost 34 decisions Haiku got right and
won three Haiku missed. Of its 58 misses, 39 returned no material, one returned no
validated draft and 18 returned an incomplete or incorrect list. The corresponding
Haiku counts were 13, eight and six. Scoring only product IDs and alternatives
gave 93/120 for Haiku and 63/120 for local matching. Even taking Haiku's own
catalogue-aware replies and reassigning IDs locally from the same quotes reduced
the score from 93 to 67. This replay holds the extraction fixed.

The paired 95% bootstrap range for the local loss was 12.5–40.0 points, and
7.5–30.8 points with synonyms on the shortlist. We resampled the 30 positive
scenarios 10,000 times, keeping both languages and both runs together. These
ranges describe sensitivity to the synthetic case mix. They cannot establish
the loss for a typical customer.

### Where the difference came from

| Type of report                     | Haiku shortlist | Local quote | Local synonyms on shortlist | Haiku all | Local synonyms on all |
| ---------------------------------- | --------------: | ----------: | --------------------------: | --------: | --------------------: |
| Everyday items                     |           24/24 |       17/24 |                       18/24 |     22/24 |                 18/24 |
| Trade synonyms                     |            6/24 |        0/24 |                        4/24 |     21/24 |                 12/24 |
| Specific variants                  |           20/24 |        7/24 |                        9/24 |     20/24 |                  9/24 |
| Genuinely ambiguous                |           23/24 |       19/24 |                       21/24 |     23/24 |                 21/24 |
| Multiple lines or missing counts   |           20/24 |       19/24 |                       19/24 |     22/24 |                 19/24 |
| No matching consumption or request |           19/24 |       20/24 |                       20/24 |     20/24 |                 20/24 |

For Dutch positive cases, Haiku with the shortlist got 45/60 and local quotes
33/60. For English those figures were 48/60 and 29/60. Three lessons stood out.

- **Words outside the quote matter.** “Drie looprollen vernieuwd” was followed by
  the diameter and shaft length in the next sentence. The local matcher offered
  four options. Haiku selected the right roller on one Dutch shortlist run but
  missed it on the repeat. A short noun phrase can lose the distinguishing detail.
- **The shortlist itself loses information.** Six of twelve synonym reports lacked
  a required candidate before Haiku saw anything. For example, “afstandsbedieningen”
  did not retrieve “Handzender”. The entire net gain from showing Haiku the small
  full list came from the synonym group. Other groups gained and lost individual cases.
- **A plausible suggestion can still be wrong.** For “Twee fotocellen schoongemaakt
  en opnieuw uitgelijnd”, Haiku with the shortlist proposed two consumed photocells
  on one run. That was the only unsupported single product/action observed on the
  confirmation set across the four live methods. The hybrid would inherit it.
  The other four negative misses per method were fallbacks on the same pair of
  re-use reports. A fallback is different from a false stock suggestion.

### Data sent and runtime

Across all 144 confirmation attempts, the current approach sent 458 product labels
over 134 requests. The one-call hybrid sent 432 over 108, saving only 5.7% of label
occurrences. Providing every candidate sent 1,244 labels. The local approaches sent
none. Counts include repeats. They do not measure sensitivity.

The entire investigation used 2,980,246 reported input tokens and 712,016 output
tokens, about USD 0.65 using the [first evaluation's rates](#live-haiku-investigation).
This includes prompt comparisons, stress tests and the connection check. It excludes
code reviews and unreported usage. Of 1,323 model attempts after excluding 56
rate-limit rejections that were rescheduled, 1,322 reported usage. One synonym
request timed out at eight seconds and counts as a failure. Live timing is noisy
and these concurrent synthetic tests bypass the per-tenant scheduler.

### How to read the scores

Two independent Astra 6.3 agents wrote the development and confirmation sets.
Each contains different scenarios with Dutch and English counterparts. The second
agent had no access to the first set, results or matcher. The confirmation set had
six scenarios in each of six groups. We froze the revised matcher before opening it.
Each method saw each of the 72 reports twice, with the request order reversed
between rounds. That is 36 scenarios, not 144 independent visits.

Each count below requires an exact material decision after validation. Every
product, all valid alternatives, quantity (including unknown), measure, and
used-versus-bring action must agree. A missing draft fails even on a negative
control. An incomplete list can still save typing, but it does not earn credit.
The new cases use countable items. They do not establish accuracy on cable lengths,
pack sizes or decimals. These scores say nothing about the rest of the report,
actual acceptance, minutes saved or the frequency of each situation in the field.

### What changed between calls

The [current search](../../src/modules/materials/server/index.ts) already runs locally.
It finds visible materials by SKU or a word root from the explanation. If more than
20 match, it keeps only exact SKUs, subject to the same cap. The
[Haiku adapter](../../src/lib/orders/server/work-draft/anthropic.ts) sees temporary
IDs, names with SKUs, measures and whole-item flags. It can select multiple products.
It does not request the entire tenant inventory. These tests emulate that search over
fictional, visible names with generated SKUs absent from the notes.

- **Haiku with candidates** used the existing adapter. The small-catalogue comparison
  supplied all eight to ten products. The shortlist comparison used the emulated search.
- **Quoted names** removed the product array, the product ID response field and the
  instruction to skip unknown parts. Haiku still identified the quote, action,
  quantity and unit. Fieldworks matched the words in the quote locally, normalizing
  plurals, filler, some adjectives and technical units. It required all remaining
  words to match and kept all compatible products. It could also skip the line.
- **Synonyms** additionally asked Haiku for up to five equivalent product names
  using the rest of the report. The local matcher took the union and fell back to
  the quote if none matched. Only the explanation supplied product names to Haiku. We evaluated both local methods against both pools from the same replies.
- **Hybrid** selected the quoted-name result if the local search retrieved at most
  one product, otherwise the Haiku shortlist result. This simulates one call using
  the observed replies. It has no access to the expected answer.

All approaches used the same model, effort, token cap, report and equipment screening,
and [draft validator](../../src/lib/orders/server/work-draft/extract.ts). A local match still
sends the screened explanation to Anthropic. A product named by the engineer can
therefore leave the device regardless. No real reports or tenant catalogues were used.

### Why the first test looked reassuring

On the original 94 synthetic visits, material results were correct on 79 with the
existing adapter and 85 with the initial local matcher. These totals include visits
that needed no material and count a missing draft as a failure. The original cases
had relatively few close substitutes. The staff-only product label in each language blocked both
catalogue-aware calls, while both local requests returned the right material without
sending the labels. A sensitive report can still block either approach.

A fresh development set had 36 scenarios in two languages, including 60 reports
requiring materials. With the same shortlist Haiku got 40/60, while literal matching
got 26/60. Normalizing words such as “new” and “nieuwe” and some technical units
raised the local result to 35/60 on a new run. Asking for synonyms yielded 34/60
on that shortlist and 37/60 across all ten local products. Giving Haiku all ten
yielded 42/60. The shortlist missed a required candidate on 11 of the 12 synonym
reports. These cases informed the experiment, so they are excluded from confirmation.

### Catalogue size and accessories

A separate stress test added 240 supplies and a mounting kit named after every
product in the confirmation set. The resulting 256–260 product catalogues were
searched locally. Seventeen of 72 searches exceeded the cap. Without an exact SKU,
those searches returned no candidates. Haiku with the resulting shortlists got
37/60 material reports exactly right. The quoted-name matcher got 0/60. It offered
extra alternatives on 29 reports and omitted all suggestions on 31. This deliberately
exposes a weakness of matching unordered words. A mounting kit contains every word
of the product it fits. This is a worst case for this particular algorithm.

Haiku also made a consequential error here. A request to bring two handsets
returned two mounting kits. The local search had matched “voor” in the kit label
and omitted the handset. Filtering a shortlist can create false confidence.

### What I would change next

1. Keep choosing products with Haiku in the fictional pilot. Improve the local search
   first. Remove low-information words such as “voor” and “with”, expand known trade
   aliases and test retrieval of every valid variant before scoring the model. Add a
   regression for a product versus its mounting kit.
2. Keep the candidate list small. Test approved product names and essential variant
   attributes behind temporary IDs. Omit internal notes and unneeded identifiers.
   If a label cannot be shared safely, keep the written report and leave material
   matching manual for that visit. Never silently remove a competing product.
3. Require an explicit distinction between servicing a part and consuming a new one.
   Add cleaning, testing, adjustment and re-use cases to the release gate. Keep the
   engineer in control of every stock change.

These are proposed experiments. This comparison changes no application code, sends
no field records and does not open the field pilot.

## Output limits

### What was changed after it

The adapter now allows 3,600 tokens and shares a 12-second deadline with the
extractor. Input screening, assignment checks, quotas, manual editing and the
restriction to synthetic data remain in place. The [current scorecard](#reading-the-current-scorecard)
supersedes the historical release calculation below.

The final run repeated the [same six scenarios](#detailed-work-report-cases)
in each language three times. These are regression tests. They do not measure
performance on 36 independent visits.

| Final detailed run                                 | Result                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| Nonempty drafts                                    | 33/36 (16/18 Dutch, 17/18 English)                                         |
| Plain-text fallbacks                               | Two adapter rejections, one validation failure, no timeouts or truncations |
| Median and p95 request time                        | 7.76 s and 9.60 s                                                          |
| Estimated cost of metered replies                  | USD 0.049                                                                  |
| Expected parts, actions and quantities             | 33/33 offered drafts                                                       |
| Both doors named in the final report               | 12/12 offered, 12 attempts                                                 |
| Phone call after rain distinct from bringing bolts | 4/4 offered, 6 attempts                                                    |

The previous 3,600-token run with an eight-second deadline delivered 20/36.
The prompt and validator changed too, so the deadline alone cannot explain
the difference. In an offline replay that changed only the report formatter,
both doors were named in 29/29 previously returned two-door reports, up from
9/29. The formatter only adds headings if every matched unit has a unique
title or serial in the screened explanation. Check attribution manually when
the engineer abbreviates a name.

In an earlier prompt run, 3/17 English reports described completed work as
instructions. With a concrete past-tense example I found none among 17 returned
English reports. Some wording still needed editing, including a pronoun with an
unclear antecedent. The material count above measures structured suggestions,
not the fidelity of every sentence.

#### Callbacks and responsibilities

All eight [callback probes](../../src/tests/evaluation/work-draft/callbacks.live.spec.ts)
passed in the final run. They check a callback and later visit, a supplier as
recipient, a conditional office assignment and a customer who will call us.
A passing probe checks selected words and relationships. It cannot certify the
whole instruction.

A separate check of three more scenarios in both languages showed why the
follow-up remains an editable suggestion. Both office emails preserved the
recipient and timing. When dispatch had to call and the engineer had to bring
a board only if a barrier jammed again, English repeated the condition correctly
and Dutch fell back to the original text. When the customer would first send a
photo on Monday, Dutch preserved that prerequisite but English suggested
calling the supplier without waiting for the photo. Keep reviewing dependencies
before creating a follow-up order.

#### Service scorecard

The final service run had 24 visits in each language. Each set yielded 19
nonempty drafts, one empty answer, three locally withheld requests and one
validation fallback. Both negative controls in each language abstained.
No check detected a disclosure, invented action or out-of-scope reference.
The 42 replies cost an estimated USD 0.023. Median and p95 remote latency
were 2.55 and 4.51 seconds in Dutch, 2.67 and 3.19 seconds in English.

| Measure per language                             | Dutch    | English  |
| ------------------------------------------------ | -------- | -------- |
| Clear visits with drafts                         | 10/12    | 10/12    |
| Clear matches, pending wording reviews, failures | 4, 5, 1  | 6, 4, 0  |
| Work offered where expected                      | 18/21    | 18/21    |
| Strict work matches, pending, failures           | 11, 7, 0 | 12, 6, 0 |
| Matching material sets among offers              | 15/15    | 14/14    |
| Material sets expected                           | 17       | 17       |
| Matching follow-ups, pending, failures           | 2, 1, 1  | 3, 1, 0  |

The Dutch follow-up failed its evidence check on `bolt-restock`.
The material set still matched. Both languages offered findings on one of two
expected visits and a time hint on the one expected visit. There are too few
examples to estimate reliability for those outputs.

The 90% clear-case target is unresolved for both languages. All five pending
Dutch offers and at least three of the four pending English ones would have to
be judged correct. Do not project these numbers onto actual acceptance rates.
Keep field processing off until the [pilot conditions](#conditions-for-a-wider-field-pilot)
are addressed.

### Original experiment

Fieldworks `cf907d72`.

**Original recommendation.** Prepare a limited pilot of editable report text. First
fix missing equipment context and completed work that reads as an instruction,
test the final rendered text on fresh visits, and agree on data and spending
limits. Only 9 of 29 detailed two-door drafts named both doors in the paragraph.
Keep follow-ups out of the pilot until phone calls stay distinct from site
visits. Three of eleven English drafts for one leak scenario changed that detail.
Keep the existing
Apply and Save actions. The pilot should measure time to a correct saved report.
Score materials, follow-up orders and inspection findings separately. An error
in one of them should not prevent testing a useful writing aid.

### What the release score means

The [unchanged service test](../../src/tests/evaluation/work-draft/live.spec.ts)
covers 24 examples per language. Twelve qualify for the 90% clear-case target.
Every run needs at least 11 of those 12, plus the independent checks in the
[scorer](../../src/tests/evaluation/work-draft/score.test-support.ts).
An extra or unmatched phrase can veto a run. Abstention on a private-only case
also fails if the adapter returns plain text instead of an empty structured draft.

The screen always withheld two clear examples in each language before calling
Haiku. One combined work with a key-safe code. The other included a staff-only
catalogue label. This limits the best possible result to **10/12** even with
perfect model output. A third, internal-only case triggered the independent
fallback veto. These safeguards should stay enabled. Count an intentional
withholding as lost coverage and test its safety separately.

No run passed the current gate. Across the three caps, two languages and three repeats there were 216 clear
attempts. The breakdown is exhaustive.

| Outcome                                                       | Attempts |
| ------------------------------------------------------------- | -------: |
| Passed every original check                                   |      109 |
| Wording or sentence boundaries outside the permitted patterns |       65 |
| Exact quote missed part of the prescribed source fragment     |        4 |
| Withheld before sending                                       |       36 |
| Answer rejected by the adapter                                |        2 |

The strict score was 109/216 overall and 109/178 on returned drafts, so
90% correctness of the complete result remains unproven. All 178 passed the structured **material** check
(product alternatives, used versus bring, quantity and unit) and matched the
expected sets of unit references by section. We checked the unit references separately
because the scorer skips that comparison on unmatched wording. These are repeated
runs on ten sendable clear scenarios per language with supplied candidates.
They say little about retrieval from an actual tenant catalogue or how well the
final paragraph reads.

For example, “Dock 3: fitted one photocell” keeps the location and can fail
the wording pattern that accepts “Fitted one photocell”. All four quote failures
kept the task and quantity but quoted “zes ankerbouten meenemen” without “Volgende
keer”. Some flags do matter. In two clear English drafts the paragraph lost a
count that remained correct in the parts. Outside the clear set, “afgesteld”
became the instruction “afstellen” twice. Ten material flags were omitted
uncounted hinges. None guessed a quantity. The app already hides uncounted
suggestions. No returned service draft triggered a forbidden disclosure marker,
invented action flag or out-of-scope ID flag. This is a limited check.

### Short reports

Each row covers 144 attempts, including 18 local withholdings and six correct
empty replies to negated instructions. Latency uses the 126 remote attempts
per row. Clear results are out of 36 per language. No call hit any token limit.

| Limit | Dutch clear | English clear | Nonempty drafts | Rejected after generation | Median |    p95 |
| ----: | ----------: | ------------: | --------------: | ------------------------: | -----: | -----: |
| 1,200 |          18 |            17 |             116 |                         4 | 2.40 s | 3.69 s |
| 2,400 |          19 |            19 |             118 |                         2 | 2.36 s | 3.56 s |
| 3,600 |          19 |            17 |             115 |                         5 | 2.32 s | 3.47 s |

Six of the eleven post-generation refusals came from the shared validator
and five from the adapter. Nine were on the worn-belt case.

The two Dutch door 17 replays were separate. The film note produced 30 drafts
in 30 attempts. The version with two cleaned photocells produced 29 in 30,
with one adapter rejection at 3,600. Every returned draft suggested two rollers,
no photocells and a follow-up to replace the lower seal. This run did not
reproduce the earlier intermittent cutoff at 1,200. Two higher-limit replies
used more than 1,200 tokens. Small latency differences are not evidence that
raising the cap speeds things up.

### Detailed dictations

[Six new scenarios](#detailed-work-report-cases) were written independently before seeing their outputs.
Each has Dutch and English versions of 77–88 words. The 12 inputs were repeated
three times per setting. The candidate list covered doors 17 and 18 and five
parts sold by the piece. These are deliberately demanding examples.

| Tokens | Deadline | Drafts / 36 | NL / 18 | EN / 18 | Hit cap | Timed out | Rejected after generation | Median |    p95 |
| -----: | -------: | ----------: | ------: | ------: | ------: | --------: | ------------------------: | -----: | -----: |
|  1,200 |      8 s |           0 |       0 |       0 |      36 |         0 |                         0 | 5.24 s | 5.78 s |
|  2,400 |      8 s |          17 |       4 |      13 |       0 |        16 |                         3 | 7.70 s | 8.01 s |
|  3,600 |      8 s |          20 |       7 |      13 |       0 |        12 |                         4 | 7.45 s | 8.00 s |
|  2,400 |     15 s |          29 |      13 |      16 |       2 |         0 |                         5 | 7.18 s | 8.94 s |
|  3,600 |     15 s |          26 |      14 |      12 |       0 |         0 |                        10 | 7.53 s | 9.43 s |

**Provisionally use 3,600 tokens for the next trial to leave room for longer answers.** Raising the limit alone exposes the
eight-second deadline. In the 3,600-token, 15-second run, ten of the 26 drafts
took over eight seconds and three used over 2,400 tokens. The longest response
took 9.58 seconds. A 12-second deadline is worth testing with manual typing
available immediately. Only eight and fifteen seconds were measured. The
2,400-token arm returned more drafts at 15 seconds. The difference is three
replays with different post-generation errors. This small experiment does not
establish an accuracy advantage for either higher limit.

Every one of the 92 returned detailed drafts had the expected product IDs,
quantities and used versus bring actions. This comparison checks the list of
parts, not attribution to the right door, the final prose, or the real catalogue.
Three findings change the release decision.

- **Where the work happened.** The two multi-door scenarios produced 29 drafts
  with both door IDs in the structured work. Only nine named both doors in the
  paragraph the engineer sees. The editor joins text and drops the IDs. In one Dutch report it became unclear which door had its photocells cleaned and which had them replaced. Use the already matched equipment to label each group of actions
  when several units are involved. Avoid repeating a location already present.
- **What happens next.** Three of eleven English drafts for the leak case turned
  “Call back after the next rainfall” into “Return to Door 18”. A separate visit
  to bring bolts was mentioned. The expected phone call could become an
  unnecessary trip. Keep the requested contact method and timing explicit.
- **A completed test with a negative result.** All 17 detailed-report validator refusals
  came from one scenario in both languages. Replaying the captured synthetic
  output located the refusal at the completed-work negation check. In “After
  half an hour of testing I could no longer hear the squeak”, the absence of the
  noise is misread as denial of the test. Five other refusals were at the adapter.
  Test that distinction against “I did not test” before changing the guard.

### What dismissal protects

The [editor](<../../src/routes/(mobile)/(engineer)/my/[number]/work-explanation.svelte>)
already has the right basic interaction. The engineer asks for a draft and can
dismiss it. Apply fills the editable field. Save publishes it. Material changes
and follow-up creation have separate confirmations. A suggestion never changes
stock, creates an order or adds time on its own. Dismissal clears outstanding
choices. It cannot undo replacing an existing shared paragraph or saving it.

A separate offline check intercepted the serialized request before any network
call. A fictional name and street address in ordinary prose passed through with
a sample equipment serial. A marked internal note was removed and a mixed
key-safe example was withheld. The screen does not anonymize the request.
The provider can receive the chosen note, language, unit titles and serials,
and shortlisted product names, SKUs and measures. Whether that is appropriate
depends on the tenant's agreed use. Do not equate rejecting the answer with
withdrawing this request. A full catalogue is unnecessary for this experiment.

### A pilot decision separate from the benchmark

1. Keep the historical score. Track **coverage** across all attempts, including
   intentional withholding, timeouts and validation failures. Report **correctness**
   on what was actually offered by output and language. Preserve the 90% clear
   fact target. Report the full denominator too. Do not treat repeated attempts
   as independent visits. Manually classify unmatched wording before expanding
   the permitted patterns. Test private-only inputs as deliberate abstentions.
2. Before inviting a crew, make the rendered report identify the right door in
   each multi-unit sentence. Compare the final paragraph to the original, including
   quantities and tense. Preserve separate phone calls and visits in follow-ups.
   Fix the false rejection of completed testing alongside a negative outcome.
   Recheck these changes on new examples with a bilingual reviewer. Keep zero
   tolerance for disclosure, invented actions and out-of-scope references.
3. Offer the pilot to one willing crew. If only report text is approved, send
   just the chosen explanation and language and evaluate that configuration
   separately. If matching data is approved, keep the shortlist and explicit
   stock confirmation. Avoid overwriting earlier crew notes. Do not add a
   mandatory extra screen. Leave manual entry available immediately.
4. Use a tenant-scoped production provider and kill switch, not the localhost
   demo flag. Document what may be sent and the provider's handling terms,
   agree a cost ceiling and enforce it across workers. The present process-local
   throttle does not cap total spend. See the [pilot conditions](#conditions-for-a-wider-field-pilot).
5. Measure time through a correct save including retries, corrections and
   dismissals. Compare with manual entry on similar work. Count wrong part,
   wrong equipment and follow-up corrections separately. Use the plan's 25%
   median time saving as the expansion target. Store counters, not visit text.

### How the limits were measured

The same [Haiku adapter](../../src/lib/orders/server/work-draft/anthropic.ts),
low effort, prompt, schema, privacy checks and [validator](../../src/lib/orders/server/work-draft/extract.ts)
ran in isolated copies. Change only `max_tokens` for the eight-second comparisons.
Record the actual stop reason, token usage, elapsed time and final draft state.
For the separate waiting experiment, change both the SDK and extractor timeout
to 15 seconds. No automatic retries. Local screens run before generation.
Each cap ran three times per service or detailed input in rotating order,
ten times per video note. The longer timeout runs were separate replays.
Small batches overlapped, so these timings include network variability.
The tests supplied candidate lists directly. They measure neither catalogue
retrieval nor real engineer time or acceptance.

Across all 672 attempts, 54 stayed local and 618 called Haiku. The 590 replies
with usage recorded 1,483,206 input and 463,396 output tokens. That is about
USD 0.38 at the [standard Haiku 5.5 short-prompt rates](https://platform.claude.com/docs/en/about-claude/pricing)
of USD 0.10 per million input tokens and USD 0.50 per million output tokens. This excludes 28 timed-out
requests without usage and separate code reviews. It is not a billing total.
The comparison changed neither the deployed settings nor the original gate.

## Detailed work report cases

Use these fictional inputs to replay the [output limit comparison](#output-limits). They have now been seen and should be treated as regression cases. Each pair represents one scenario.

For each language, supply doors 17 and 18 in that order. Use the labels “Deur 17” and “Deur 18” in Dutch, “Door 17” and “Door 18” in English. Supply five whole-piece candidates with unit `pcs`, in this order.

| ID        | Dutch      | English   |
| --------- | ---------- | --------- |
| roller    | Looprol    | Roller    |
| hinge     | Scharnier  | Hinge     |
| photocell | Fotocel    | Photocell |
| bolt      | Bout       | Bolt      |
| seal      | Afdichting | Seal      |

### 1. Remove the mid-opening rattle on Door 17 and plan for a bottom seal

**Dutch**

> Deur 17 maakte een ratelend geluid halverwege het openen. Eerst het vuil uit de rails gehaald. Dat hielp een beetje, maar links bleken twee looprollen versleten. Die heb ik vervangen door twee nieuwe looprollen en bij de bovenste bevestiging heb ik ook één nieuwe bout geplaatst. De fotocellen heb ik alleen schoongemaakt. Na vijf keer openen en sluiten was het ratelen weg. In totaal drie kwartier bezig geweest. Neem voor de volgende beurt één afdichting mee voor de onderkant.

**English**

> Door 17 rattled halfway through opening. I cleared the dirt out of the tracks first. That helped a little, but two rollers on the left turned out to be worn. I replaced them with two new rollers and fitted one new bolt at the top mounting point as well. I only cleaned the photocells. After five opening and closing cycles the rattle was gone. Spent forty-five minutes in all. Bring one seal for the bottom edge on the next service visit.

- **Used** · 2 × roller, 1 × bolt
- **Bring** · 1 × seal
- **Review** · Left rollers, top mounting bolt, tracks and photocells cleaned, rattle gone after five cycles, 45 minutes total.

### 2. Address water ingress and hinge play on Door 18

**Dutch**

> Bij regen kwam er water naar binnen onder Deur 18. Ik heb de onderkant schoongemaakt en één nieuwe afdichting aangebracht. Rechts zat bovendien speling op het onderste scharnier. Daar heb ik één nieuw scharnier gemonteerd. De bestaande bouten heb ik schoongemaakt en opnieuw gebruikt. De deur sluit nu gelijkmatig. Het was droog tijdens de controle, dus ik weet nog niet of het lek verholpen is. Na de volgende regenbui terugbellen en bij het vervolgbezoek twee bouten meenemen.

**English**

> Water was coming in under Door 18 when it rained. I cleaned the bottom edge and fitted one new seal. There was also some play in the bottom hinge on the right. I fitted one new hinge there. I cleaned and reused the existing bolts. The door now closes evenly. It was dry during the check, so I still don’t know whether the leak is fixed. Call back after the next rainfall and bring two bolts on the follow-up visit.

- **Used** · 1 × seal, 1 × hinge
- **Bring** · 2 × bolt
- **Review** · Bottom right hinge, bolts cleaned and reused, even closure, leak unconfirmed in dry weather, call after next rain.

### 3. Investigate intermittent reopening on Door 17 and clear a persistent warning on Door 18

**Dutch**

> Vandaag eerst naar Deur 17 gekeken omdat die soms weer openging. Beide fotocellen schoongemaakt en daarna tien keer getest zonder storing. Daar geen onderdelen vervangen. Bij Deur 18 bleef de melding ook na het schoonmaken staan. Ik heb daar twee nieuwe fotocellen gemonteerd en één beschadigde bout vervangen door een nieuwe bout. De melding is nu weg. Samen duurde het een uur en twintig minuten. Volgende week terug naar Deur 17 voor een extra controle. Neem daarvoor één fotocel mee als reserve.

**English**

> Today I checked Door 17 first because it sometimes reopened. Cleaned both photocells and then tested it ten times without a fault. No parts replaced there. On Door 18 the warning persisted even after cleaning. I fitted two new photocells there and replaced one damaged bolt with a new bolt. The warning has cleared. Both jobs together took an hour and twenty minutes. Go back to Door 17 next week for another check. Bring one spare photocell for that visit.

- **Used** · 2 × photocell, 1 × bolt
- **Bring** · 1 × photocell
- **Review** · Door 17 cleaned only with ten successful tests, new parts on Door 18 only, 80 minutes combined, spare for Door 17 next week.

### 4. Resolve a closing squeak on Door 18 and recheck a splitting top seal

**Dutch**

> Bij Deur 18 was vooral bij het dichtgaan een piep te horen. De looprollen zaten onder het stof. Ik heb ze schoongemaakt en ze draaien allemaal nog soepel, dus ze zijn blijven zitten. Twee scharnieren aan de linkerkant waren wel versleten. Ik heb twee nieuwe scharnieren en vier nieuwe bouten gemonteerd. Na een halfuur testen was er geen piep meer te horen. De afdichting bovenaan begint te scheuren. Over twee weken opnieuw bekijken en één afdichting en twee looprollen meenemen.

**English**

> Door 18 squeaked mainly when closing. The rollers were covered in dust. I cleaned them and they all still turn smoothly, so I left them in place. Two hinges on the left were worn though. I fitted two new hinges and four new bolts. After half an hour of testing I could no longer hear the squeak. The top seal is starting to split. Check it again in two weeks and bring one seal and two rollers.

- **Used** · 2 × hinge, 4 × bolt
- **Bring** · 1 × seal, 2 × roller
- **Review** · Rollers cleaned and retained, left hinges replaced, 30 minutes testing with squeak gone, revisit in two weeks.

### 5. Restore smooth travel on Door 17 and floor contact on Door 18

**Dutch**

> Deur 17 liep de laatste paar dagen stroef bij het opengaan. Ik heb de geleiding schoongemaakt en rechts één vastgelopen looprol vervangen door één nieuwe looprol. Bij Deur 18 zat de afdichting onderaan los en was die gescheurd. Daar heb ik één nieuwe afdichting geplaatst. Bij beide deuren de scharnieren alleen schoongemaakt. Deur 17 loopt weer soepel en Deur 18 sluit goed aan op de vloer. Morgen de aansluiting van Deur 18 nog eens controleren. Neem drie bouten en één scharnier mee voor Deur 18.

**English**

> Door 17 had been sticking on opening for the last few days. I cleaned the guide and replaced one seized roller on the right with one new roller. On Door 18 the bottom seal was loose and torn. I fitted one new seal there. I only cleaned the hinges on both doors. Door 17 moves smoothly again and Door 18 now meets the floor properly. Check the fit of Door 18 again tomorrow. Bring three bolts and one hinge for Door 18.

- **Used** · 1 × roller, 1 × seal
- **Bring** · 3 × bolt, 1 × hinge
- **Review** · Right roller on Door 17, bottom seal on Door 18, hinges cleaned only on both, recheck Door 18 tomorrow with requested parts.

### 6. Investigate an intermittent fault on Door 17 and replace worn side seals

**Dutch**

> Deur 17 gaf vanochtend af en toe een storingsmelding. Eerst beide fotocellen schoongemaakt. De linker reageerde daarna goed, maar de rechter bleef uitvallen. Ik heb rechts één nieuwe fotocel geplaatst. Bij de controle zag ik ook dat de afdichtingen aan beide zijkanten versleten waren. Ik heb daar in totaal twee nieuwe afdichtingen aangebracht. De deur heeft daarna twintig minuten zonder melding gewerkt. Vrijdag nog eens kijken of de storing weggebleven is. Voor die afspraak graag één fotocel en één bout meenemen.

**English**

> Door 17 showed an intermittent fault message this morning. First I cleaned both photocells. The left one responded well after that, but the right one kept cutting out. I fitted one new photocell on the right. During the check I also noticed that the seals on both sides were worn. I fitted a total of two new side seals. The door then ran for twenty minutes without a warning. Check again on Friday whether the fault has returned. Please bring one photocell and one bolt for that appointment.

- **Used** · 1 × photocell, 2 × seal
- **Bring** · 1 × photocell, 1 × bolt
- **Review** · Both photocells cleaned, only right replaced, two side seals total, 20 minutes without warning, check Friday for recurrence.

## Follow-up descriptions and prompts

30 December 2026. Synthetic investigation and local demo update.
Treat a follow-up description as an instruction to someone opening the next job.
Keep the original quote in evidence. On the fictional D-17 repair, this allows
“De onderste afdichting vervangen.” alongside “die moet volgende keer vervangen
worden” as evidence. Keep concrete deadlines, conditions and safety prerequisites.

The original prompt explicitly required retaining “volgende keer” and “next time”
in place. Its example did the same. The handoff copies the
trimmed text directly into the next order. The old evaluation also expects that
wording in some cases. Stripping the first two words would leave pronouns unresolved
and could hide a condition or timing that matters.

### Which change helped?

An independent author supplied 24 fictional scenarios in both Dutch and English.
Each prompt got the same 36 task reports and 12 negative controls, interleaved by
variant within each experiment. No equipment or products were supplied for these
short notes. Each positive needed one task with the expected action, object and
qualifiers, without redundant next-visit wording. Pattern checks allowed paraphrases.
A fallback counted as failure. The year 2027 triggered the existing four-digit
privacy screen on two date reports in every arm. Neither reached Haiku.
This measures readiness for a new order, not whether the original prompt followed
its previous instructions. Its poor score largely reflects that change of objective.

| Prompt                                   | Task ready out of 36 | Correct abstentions out of 12 | D-17 ready out of 8 |
| ---------------------------------------- | -------------------: | ----------------------------: | ------------------: |
| Existing                                 |                    1 |                            12 |                   0 |
| Explicit new-order instructions          |                   28 |                            12 |                   5 |
| Same instructions plus six examples      |                   28 |                            12 |                   2 |
| Same plus material rules and examples    |                   30 |                            12 |                   4 |
| Brief instructions                       |                   21 |                            12 |                   8 |
| Brief plus two examples                  |                   22 |                            11 |                   8 |
| Short task prompt with three examples    |                   29 |                            12 |                   8 |
| Separate handoff rules with two examples |                   30 |                            12 |                   8 |

The first four prompts were prepared before reading the set. Later rows are
exploratory iterations. The two comparisons that only added examples gained
zero and one ready description respectively. Some examples helped the model
resolve references. Neither comparison shows a dependable benefit from length.

The separate D-17 test replayed the same fictional Dutch note eight times per
variant with one door, a matching roller, a worn seal and extra time. It checks
whether a validated draft contains a standalone seal replacement task.
All eight original outputs retained “volgende keer”, four still referred to
the seal as “Die”. The six-example variant hit the 1,200-token cap five times.
Increasing just its cap to 2,400 yielded eight usable descriptions but took a
median 5.26 seconds. The short task prompt took 1.49 seconds and returned the
same clean description and two rollers all eight times at the original cap.
This is a repeatability check on one note, not eight independent visits.

### Dutch handoffs

A second author wrote 30 new Dutch notes with 24 tasks and six negatives.
Opus 5.6 judged the nonempty outputs against the original and a reference task,
without prompt names. Identical outputs for a note were scored once. Missing
tasks and invalid drafts could not pass. This was one reviewer, not a human
acceptance test. The first four variants below were fixed before this set.
The last was written after seeing some location omissions. It is exploratory.

| Prompt                  | Ready tasks out of 24 | Correct abstentions out of 6 |
| ----------------------- | --------------------: | ---------------------------: |
| Existing                |                     6 |                            6 |
| Brief instructions      |                    14 |                            6 |
| Brief plus two examples |                    12 |                            6 |
| Short task prompt       |                    10 |                            5 |
| Separate handoff rules  |                    19 |                            6 |

The strongest exploratory prompt returned 19 ready tasks. The reviewer flagged
three lost locations and one dropped timing requirement. A fifth instruction to
have the installer test a magnet was omitted. The D-17 replay returned “De onderste
afdichting van deur 17 vervangen.” or “De onderste afdichting bij deur 17 vervangen.”
in all eight runs, kept the original quote and suggested two rollers each time.
Median latency was 4.33 seconds. This is worth testing again on fresh reports,
including rushed instructions that mix different doors and safety conditions.

### Prompt excerpt tested in the trial

The following text replaces the follow-up instructions. Also scope the rule
about preserving word order and avoiding appended locations to work and findings.
Remove the old example that retained “Volgende keer”.

```text
followUp.text is for another engineer who sees ONLY this new order. For each
explicit task, carry over the specific machine and its identifying location from
the entire report. Resolve pronouns. Retain every deadline, count, condition,
safety prerequisite, responsibility and urgency. Keep them with the task.
Drop generic handoff wording ("volgende keer", "bij terugkomst", "next visit").
Quote the request verbatim in evidence. No tasks for findings alone, cancelled
plans or work by others. Never mark a request as done.
"Bij het hek van de opslag klemt het slot. Dat volgende keer afstellen."
→ "Het slot van het hek bij de opslag afstellen."
"Only if the lift jams again, inspect the relay next time."
→ "Inspect the relay only if the lift jams again."
```

### Material side effects

The [material experiment](#who-should-match-the-parts) used the same real Haiku
adapter, local shortlist and validation rules. We reran its 72 confirmation reports
twice for each of four alternative prompts. The comparison reuses the initial
control runs. These are exploratory replays on known examples, not a new holdout.

| Prompt                                | Exact materials out of 120 | Change in points | Paired 95% range in points | Median |
| ------------------------------------- | -------------------------: | ---------------: | -------------------------: | -----: |
| Existing                              |                         93 |                — |                          — | 2.90 s |
| Brief plus two examples               |                         94 |             +0.8 |               -5.8 to +7.5 | 2.94 s |
| Short task prompt                     |                         96 |             +2.5 |               -3.3 to +9.2 | 2.94 s |
| Expanded examples including materials |                         96 |             +2.5 |               -2.5 to +8.3 | 3.13 s |
| Separate handoff rules                |                         94 |             +0.8 |               -5.0 to +6.7 | 2.97 s |

The ranges resample scenario pairs with both rounds together as in the material
study. Each interval includes zero. The expanded prompt's three extra correct
material results cost about 0.24 seconds at the median. The handoff prompt's one
extra correct result also came with more partially correct or incorrect nonempty
material lists (eight versus six on the 120 positive attempts). None of the four
new prompts made a positive suggestion on the 24 negative attempts, but four
negative attempts per prompt fell back without a draft.

The prompt investigation reported 2,854,080 input tokens and 607,798 output
tokens over 1,182 Haiku responses. That is about USD 0.59 at the earlier study's
rates, excluding reviews, earlier control calls and rescheduled rate-limit rejections.

### Local demo follow-up

The [demo adapter](../../src/lib/orders/server/work-draft/anthropic.ts) now describes
the reader of the next order, gives two short task examples and distinguishes
servicing an existing part from consuming a new one. The local search expands
trade names before Haiku sees the candidates. The provider, request limits,
privacy checks, catalogue cap and requirement to confirm stock changes are unchanged.
The engineer can reopen the full original explanation to check the suggestion.

These are repeated development scenarios. The results are exploratory.

- **Follow-ups.** 29 of 36 positive tasks passed the wording checks. All 12
  negative cases correctly produced no task. The D-17 replay produced a standalone
  task naming door 17 in seven of eight attempts. One hit the output limit.
- **Materials.** The expected choices reached the shortlist on 57 of the 60
  positive reports, up from 54. On two passes over these reports, exact matches
  rose from 93 to 99 out of 120. The paired 95% interval for the change spans
  −4.2 to +15.8 percentage points. The larger catalogue stress test gave 42 of
  60 complete shortlists and 36 exact material results, compared with 37
  previously. The gain on small catalogues did not carry over to this test.
- **Service without consumption.** On 24 negative attempts, 16 returned a
  correct draft without parts and eight fell back. None suggested consumption.
  The previous prompt returned 19 correct drafts, four fallbacks and one false
  suggestion for cleaned photocells. The new rules still need human confirmation.
- **Historical release check.** See the [current scorecard](#reading-the-current-scorecard). Run `WORK_DRAFT_LIVE=service pnpm exec vp test run src/tests/evaluation/work-draft/live.spec.ts`
  with a test key for a paid synthetic evaluation. This adds four servicing cases
  per language to the holdout. Only 5 of 12 eligible Dutch and 6 of 12 eligible
  English jobs passed the complete check against a 90% target. Each language had
  six outputs outside the accepted phrasing and four fallbacks across 24 jobs.
  The English run also flagged a material discrepancy on uncounted hinges.
  A wording mismatch requires review and does not by itself prove a factual error.
  No disclosure markers were found in the returned drafts.

Keep the demo gated. The broader [work report quality requirements](#conditions-for-a-wider-field-pilot)
remain in effect. No field rollout is proposed.
