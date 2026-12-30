# Who should match materials in a work report?

**30 December 2026. Keep Haiku involved in selecting parts.** On the same shortlists,
moving that choice to a local word matcher cost **25.8 percentage points**. With
model-generated synonyms, the loss shrank to **18.3 points**. The strongest local option
used the synonyms to search all eight to ten products privately. It trailed the
current Haiku shortlist by **11.7 points**. Its paired 95% bootstrap range ran from
25.8 points worse to 2.5 points better. That comparison remains uncertain and
depends on the small catalogue size. Improve which candidates reach the model
and keep sensitive catalogue data out of its input.

The [prompt follow-up](field-assistance-prompts.md) tests whether clearer instructions
and examples improve new-order descriptions and material selection.

## Confirmation results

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

## Where the difference came from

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

## Data sent and runtime

Across all 144 confirmation attempts, the current approach sent 458 product labels
over 134 requests. The one-call hybrid sent 432 over 108, saving only 5.7% of label
occurrences. Providing every candidate sent 1,244 labels. The local approaches sent
none. Counts include repeats. They do not measure sensitivity.

The entire investigation used 2,980,246 reported input tokens and 712,016 output
tokens, about USD 0.65 using the [previous evaluation's rates](field-assistance-evaluation.md#live-haiku-investigation).
This includes prompt comparisons, stress tests and the connection check. It excludes
code reviews and unreported usage. Of 1,323 model attempts after excluding 56
rate-limit rejections that were rescheduled, 1,322 reported usage. One synonym
request timed out at eight seconds and counts as a failure. Live timing is noisy
and these concurrent synthetic tests bypass the per-tenant scheduler.

## How to read the scores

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

## What changed between calls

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

## Why the first test looked reassuring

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

## Catalogue size and accessories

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

## What I would change next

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
no field records and does not open the [field pilot](field-assistance-evaluation.md).
