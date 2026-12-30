# Haiku follow-up descriptions and prompt examples

30 December 2026. Synthetic investigation and local demo update.
Treat a follow-up description as an instruction to someone opening the next job.
Keep the original quote in evidence. On the fictional D-17 repair, this allows
“De onderste afdichting vervangen.” alongside “die moet volgende keer vervangen
worden” as evidence. Keep concrete deadlines, conditions and safety prerequisites.

The original prompt explicitly required retaining “volgende keer” and “next time”
in place. Its example did the same. The [handoff](../../src/lib/portal/visit-suggestions.svelte.ts) copies the
trimmed text directly into the next order. The old evaluation also expects that
wording in some cases. Stripping the first two words would leave pronouns unresolved
and could hide a condition or timing that matters.

## Which change helped?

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

## Dutch handoffs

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

## Prompt excerpt tested in the trial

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

## Material side effects

The [material experiment](field-assistance-materials.md) used the same real Haiku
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

## Local demo follow-up

The [demo adapter](../../src/lib/orders/server/work-draft-anthropic.ts) now describes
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
- **Historical release check.** See the [current scorecard](field-assistance-evaluation.md#reading-the-current-scorecard). Run `WORK_DRAFT_LIVE=service pnpm exec vp test run src/tests/unit/lib/orders/server/work-draft-live.spec.ts`
  with a test key for a paid synthetic evaluation. This adds four servicing cases
  per language to the holdout. Only 5 of 12 eligible Dutch and 6 of 12 eligible
  English jobs passed the complete check against a 90% target. Each language had
  six outputs outside the accepted phrasing and four fallbacks across 24 jobs.
  The English run also flagged a material discrepancy on uncounted hinges.
  A wording mismatch requires review and does not by itself prove a factual error.
  No disclosure markers were found in the returned drafts.

Keep the demo gated. The broader [work report quality requirements](field-assistance-evaluation.md)
remain in effect. No field rollout is proposed.

The [output limit experiment](field-assistance-output-limits.md) separates wording mismatches, intentional withholding, token limits and timeouts, including twelve longer dictations.
