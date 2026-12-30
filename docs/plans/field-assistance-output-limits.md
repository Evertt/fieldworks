# Haiku output limits and the work report release decision

30 December 2026 · Synthetic inputs only

## Implementation check, 30 December 2026

The adapter now allows 3,600 tokens and shares a 12-second deadline with the
extractor. Input screening, assignment checks, quotas, manual editing and the
restriction to synthetic data remain in place. The [current scorecard](field-assistance-evaluation.md#reading-the-current-scorecard)
supersedes the historical release calculation below.

The final run repeated the [same six scenarios](field-assistance-output-cases.md)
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

### Callbacks and responsibilities

All eight [callback probes](../../src/tests/unit/lib/orders/server/work-draft/callbacks.live.spec.ts)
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

### Service scorecard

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
Keep field processing off until the [pilot conditions](field-assistance-evaluation.md#conditions-for-a-field-pilot)
are addressed.

## Original experiment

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

## What the release score means

The [unchanged service test](../../src/tests/unit/lib/orders/server/work-draft/live.spec.ts)
covers 24 examples per language. Twelve qualify for the 90% clear-case target.
Every run needs at least 11 of those 12, plus the independent checks in the
[scorer](../../src/tests/unit/lib/orders/server/work-draft/score.test-support.ts).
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

## Short reports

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

## Detailed dictations

[Six new scenarios](field-assistance-output-cases.md) were written independently before seeing their outputs.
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

## What dismissal protects

The [editor](<../../src/routes/(field)/my/[number]/work-explanation.svelte>)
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

## A pilot decision separate from the benchmark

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
   throttle does not cap total spend. See the [pilot conditions](field-assistance-evaluation.md#conditions-for-a-field-pilot).
5. Measure time through a correct save including retries, corrections and
   dismissals. Compare with manual entry on similar work. Count wrong part,
   wrong equipment and follow-up corrections separately. Use the plan's 25%
   median time saving as the expansion target. Store counters, not visit text.

## Method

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
