# Field assistance

**Built, and merged on 30 December 2026 (pull request 30).** What follows is the plan it was built from, for its
reasons and its release checks.

- **Built:** A1–A9, B1–B10, C0–C4, C6–C11, D1, D2, D7 and D8.
- **Decided against for now:** a recorder in the app (C5), and measuring a journey continuously (D3). So D4–D6 stay
  closed. [The decisions](field-assistance-pilot.md) say what would reopen them.
- **Off outside the pilot:** suggestions written by a model. See [the measurements](field-assistance-evaluation.md).

A routine visit should take **Onderweg → Start werkzaamheden → do the work → describe it
once → sign**. The engineer should see a credible record of the visit, including kilometres,
before saving it. A customer should recognize the work, materials and travel on their copy.
The engineer should recognize the same day in Hours, even if the last journey changed.

**Prefill kilometres whenever we have a defensible estimate.** This does not require continuous
GPS. For example, an engineer leaving their usual depot for Atlas can see **14 km · route vanaf
kantoor**. For a known return, estimate Atlas → depot too. For a drive from Atlas to Bosch,
put the 18 km on Bosch alone. If the origin is unknown, let the engineer pick it or type just
the missing figure. Never turn a blank into a confident-looking 0 km.

## Delivery map

Keep the original step IDs so findings in both design reviews still point to the right work.
The sections below give the revised build order. **Needs** lists hard dependencies. Each step
has an observable result. A pilot may use fixtures before a provider is enabled.

| Deliverable                                                     | Build in this order                           | Ship when                                                                    |
| --------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------- |
| [Return travel](#1-return-travel)                               | A1 → A2 → A3 → A4 → A8                        | One switch replaces two manual clears. Existing time entry still works alone |
| [Distance and quick save](#2-distance-and-quick-save)           | B1 → B2 → B4, then A9 → A5                    | Both legs show their own kilometres and the save is safe to retry            |
| [Work performed](#3-work-performed)                             | C0 → C1, in parallel with travel              | A manually written report reaches only its intended audience                 |
| [Typing and dictation](#4-typing-and-dictation)                 | C2 → C9 → C3 → C4                             | Text is useful before any cross-form integration, microphone or image work   |
| [On-site assistance](#5-on-site-assistance)                     | A6, A7, B5–B9 independently, then C11 and C10 | Each addition removes a lookup or repeated entry                             |
| [Optional capabilities](#6-optional-capabilities)               | B3, B10, C5–C8 as justified                   | Each improves on its simpler alternative                                     |
| [Hours and allocation](#7-hours-and-allocation)                 | D1 → D2, D7 → D8                              | A changed return can be reconciled by hand without changing a signed amount  |
| [Journey measurement research](#8-journey-measurement-research) | D3 first. Only proceed to D4–D6 if justified  | Evidence warrants background measurement on that platform                    |
| [Release checks](#release-checks)                               | Apply to the affected surfaces at each step   | The same correct outcome takes less effort                                   |

**First milestone.** Ship the existing-form improvement at A8 and manual **Uitgevoerd werk**
at C1 as soon as each is ready. Start B1's coverage check immediately. Deliver route-based
prefill before exposing A5's one-tap save. Neither initial travel milestone waits for AI, inspections,
material ranking, a new Hours view or permission to track people. The earliest useful AI
experiment is one short explanation turned into editable report text.

## Product decisions

- **Certain facts** fill in directly. **Likely values** appear in the normal editable control with
  a short reason when it matters. **Weak guesses** get a shortcut. An explicit edit, including
  clearing a value, wins over later suggestions. No confidence percentages. **Overnemen** means
  fill a draft. **Tijd opslaan** means commit the visible time figures.
- **No new compulsory screen.** Keep the existing time sheet, material picker, checklist,
  follow-up form and signing page. Make suggestions available where work happens. Retain the short
  route for someone already on site and the current way to finish without recording time.
- **Separate planning, customer agreement and actuals.** A scheduled destination is evidence of
  intent. A saved time entry is the work order's figure. A measured journey belongs to the
  engineer's own day. Only an explicit save can turn a suggestion into an order change.
- **Use arithmetic and business rules for quantities, times, prices, permissions and status.** Use
  AI for extracting what was said, matching candidates and writing concise text. A model has no
  write tools. Never infer an inspection pass, work performed, a part used, a break, invoice
  approval or a signature from silence.
- **Keep the simplified signing flow.** Ordinary edits to signed facts before completion keep the
  current invalidation rules. A new recommendation, GPS fix or internal travel correction never
  clears a signature. Keep intentional manual edits after completion under existing permissions.
  The PDF is generated from current data, so only promise that assistance cannot silently change
  it. No reopening, document-version workflow, new invoice block or customer reapproval. This plan
  takes precedence for these features over conflicting ideas in [Mobile UX](mobile-ux.md)
  and [Voice notes](field-assistance-ideas.md#voice-notes).
- **Spend complexity where the cost is real.** Prevent duplicate travel, stock mistakes and
  disclosure of private information. Leave unusual routes and uncertain matches easy to enter by
  hand. No global workflow engine, mandatory tracking or general-purpose chatbot.

## The day to build against

Use fictional sites and a fixed clock in Europe/Amsterdam. These names and route values are
test inputs. Never depend on a public routing service, a live model or a real employee's location in CI.

| Event                   | Interval    | Work    | Travel        | Work order under the default policy |
| ----------------------- | ----------- | ------- | ------------- | ----------------------------------- |
| Office → Atlas          | 08:00–08:20 |         | 20 min, 14 km | Atlas outbound                      |
| Work at Atlas           | 08:20–09:50 | 90 min  |               | Atlas                               |
| Atlas → Bosch           | 09:50–10:15 |         | 25 min, 18 km | Bosch outbound                      |
| Work at Bosch           | 10:15–12:00 | 105 min |               | Bosch                               |
| Recorded break          | 12:00–12:30 | 0 min   |               | Excluded                            |
| Work at Bosch           | 12:30–14:15 | 105 min |               | Bosch                               |
| Bosch → office, planned | 14:15–14:30 |         | 15 min, 9 km  | Bosch return estimate               |

**Expected before signing** — Atlas 90 work minutes and 20 min / 14 km travel. Bosch 210 work
minutes and 40 min / 27 km travel. Total 300 work minutes and 60 min / 41 km travel. The old
mirrored default produces 90 min / 64 km. The middle drive belongs to Bosch exactly once.
Use one Bosch work interval with a 30-minute break and repeat with two separate intervals.

**Expected after returning** — if the last drive actually takes 22 minutes and 11 km, the
work orders still show 60 min / 41 km combined. Once the actual is accepted, Hours shows
67 min / 43 km of travel and 367 minutes of work plus travel. Replaying a measurement or
refreshing the page gives the same totals. Removing that actual restores the original estimate.

Also seed a single planned round trip, two orders at one site, a day with no known next stop, two
colleagues in one van, separate vehicles, day two of a job, a direct start, and the 16-unit
inspection with one rejected point on D-17. Use the same cases across releases. Capture baseline
taps, time, corrections and screenshots before changing the corresponding UI.

## Where the implementation starts

| Existing behaviour                                                                                                                                                                                 | Extend here                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getMyWork` combines assignments, worker days and optional stop positions. Its directions shortcut finds a next job for the home page.                                                             | `src/routes/(field)/my/portal.remote.ts`, `my/work.ts` in the same route group, `src/lib/portal/extensions.ts`, `src/lib/orders/server/crew.ts`                             |
| `visitOf` takes the latest departure and work start from order activity. These are order events, even on a shared job.                                                                             | `src/lib/orders/server/time.ts`, `setOut` and `startWork` in the field portal                                                                                               |
| `suggestEntry` already rounds the first same-day journey to five minutes, proposes work up to completion or now, and handles later entries differently. The form also mirrors values while typing. | `src/lib/orders/time/time.ts`, `time-card.svelte`, `time.remote.ts` and the existing labour preview                                                                         |
| The office and engineer use the same time form. Service charges and workforce totals both sum both legs of `order_time`.                                                                           | `src/modules/charges/server/costs.ts`, `src/modules/workforce/server/read.ts`, `src/modules/workforce/week.ts`                                                              |
| The PDF is produced on demand. Time totals, description, customer remarks, photos and module facts can matter to signatures.                                                                       | `src/lib/orders/server/work-record.ts`, `work-order.ts`, `work-order-pdf.ts`, `src/lib/portal/visit-edits.svelte.ts`, `my/[number]/+page.svelte` and `complete-form.svelte` |
| Engineers can request follow-up work. The office work check already uses facts, optional Claude analysis and a rules fallback after completion.                                                    | `src/lib/orders/server/follow-up.ts`, `work-check.ts`, `src/routes/(field)/my/follow-up.svelte`                                                                             |
| Map sharing stores a last position for the map alone. The installed app caches some reads and explicitly queues notes.                                                                             | `src/modules/map/share/location.ts`, `src/lib/never-kept.ts`, `src/mobile/offline.ts`, `src/routes/(field)/note-outbox.ts`                                                  |

## 1. Return travel

### A1. Pin the baseline and decide how to count a shared van

**Needs** — none. Seed the reference day, a true 20 min / 14 km round trip and a single
appointment with an unknown destination. Record taps, time to an accurate saved record,
skipped entries and corrections by visit type. Compare the shared time sheet, the PDF,
charges and Hours. Identify tenants that charge for time, distance or both.

Today Charges sums each worker's kilometres. Ask the pilot company whether it bills once
per vehicle or per worker. Preserve existing rules until explicitly changed. For the shared-van
pilot use minutes per person and distance once per vehicle. Provide **Meegereden** in the
crew case to copy confirmed shared minutes and set this passenger's distance to an explicit
zero. Keep separate travel easy. Never infer passengers from assignments or invent a van.
Check with the company how personal mileage should appear in Hours.

**Verify** — two engineers travelling 20 minutes in one van record 40 person-minutes
and, under that pilot rule, 14 vehicle km. With separate vans, 28 km. With no stated
policy, don't automatically allocate the second person's distance. Capture existing mirror
expectations in `src/tests/e2e/portal.test.ts` and `src/tests/unit/lib/orders/time/time.spec.ts`.
Replace those assertions with the new cases alongside A3 and A4. Update the travel hint
and both work-record wiki pages when the old rule changes.

### A2. Add just enough day context to avoid a false return

**Needs** — A1. Add optional hints to `getMyOrder` for another open visit after this one,
its accessible name when reliable, and whether the engineer already visited another site today.
Use the same worker days and stop ordering as My work, including `myDaysOn` and
`visitSequence` where present. Skip cancelled, completed and reassigned stops. Treat missing
or stale evidence as unknown. Do not fetch a work record per stop or build a second planner.
Leave precise endpoint resolution to B1.

Separately, pair this engineer's own effective departure and start on the same visit and local
day. Exclude undone actions. `visitOf` currently takes separate maxima across everyone.
Order transitions occur once. A colleague, a second day or someone already there may have no
such pair. Preserve the existing manual form and allow a confirmed shared ride. No extra
customer notification or status change to manufacture a personal timestamp.

**Verify** — reorder two stops, remove an assignment, disable Schedule and try a different
worker day. The hint follows the engineer's own day without naming inaccessible customers.
Have one person depart and another start, undo a departure, start directly and continue on
day two. None creates a fictitious interval. Measure how often personal events are available.

### A3. Make the return independent of the outward journey

**Needs** — A2. Put one pure rule beside `suggestEntry`. Use it in the existing form and
the later completion summary. Remove the unconditional return in `suggestEntry` and both
live mirrors in `time-card.svelte`. Keep the old fields and older clients working.

| Evidence, highest priority first                                      | Initial Terugrit     | What gets included                                                                  |
| --------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------- |
| Saved row or explicit edit                                            | Keep the decision    | Preserve exact entered values, including zero and cleared fields                    |
| Another work interval on the same visit                               | Off                  | No repeated outbound or return by default                                           |
| Declared return to a known starting point                             | On                   | Reverse route if available, otherwise a labelled copy of the outward values         |
| Another visit next                                                    | Off                  | No return here. Calculate the next outbound independently                           |
| Known return to base from a different origin                          | On                   | Estimate from the current site to base. Never reverse the previous customer's drive |
| One scheduled job and an explicitly chosen usual out-and-back pattern | On                   | A visible round-trip estimate. Allow a single tap to remove it                      |
| Last stop in a chain or unclear destination                           | Off, visibly offered | Show that no return is counted. Offer the return in place                           |

A first or only calendar entry alone cannot establish a round trip. Let an engineer opt into
the usual pattern once, per organization, with a clear way to change it. No onboarding
question. A later stop or contrary trip evidence overrides that preference. A selected
office origin by itself is insufficient. Prefer an explicit itinerary over a generic hint.

The rule changes this draft's return only. Adjacent jobs at the same gate can involve a
detour for parts. Never erase actual travel or silently set the next visit's kilometres.
The office editing another person's time gets no personal defaults.

**Verify** — table-test every row, including a single unscheduled call, a habitual round trip,
a mid-day depot visit and a 20-minute detour between jobs at one site. Saved one-way entries
stay one-way. An explicitly cleared return stays cleared after edits, blur and replanning.

### A4. Use one Terugrit switch

**Needs** — A3. Show the switch, the travel total and one contextual line in the existing sheet.
For Atlas, show **Hierna naar Bosch · geen terugrit**. At the end of a chain show
**Terugrit niet meegerekend** alongside the switch. When on, show editable minutes and
kilometres. For the known round trip show **Geschat op basis van de heenreis**. Never
include the next customer's identity in the signed record.

Switching off removes both values from the submitted total. Switching back restores a
manually edited pair for this draft. When returning along the same route, one tap can
copy both figures. A different or unknown return route keeps its own editable pair.
Offer **Zelfde rit terug** inside the expanded fields only if copying is useful.
While a copy is active, only untouched fields follow their outbound counterparts.
The next sections add better estimates behind this same control.

**Verify** — save and reopen the three cases below. Inspect submitted numbers, row,
travel totals and charges. On iOS verify the switch and both values with the keyboard
open. Repeat on the office form, with an older client payload and without Schedule.

- Another stop planned — 20 min / 14 km stays 20 / 14 with no clearing.
- Known or preferred round trip — 40 / 28 with no additional tap. One tap removes the return.
- Last stop after another customer — turning on the return never copies 25 / 18 into
  a different route. Enter 15 / 9 without retyping the outbound journey.

### A8. Release the return fix on its own

**Needs** — A4. Finish the reference day using the existing form, manual distances wherever
necessary and the actual break. Test with and without a customer signature. No quick save
yet. Compare the saved rows, office totals, PDF, service charges and Hours. Record taps
separately for a known round trip, an unknown return, a middle stop and a last stop.

**Verify** — exactly 60 min / 41 km, no duplicate leg, no additional permission or compulsory
screen. Count any extra tap needed on an ambiguous trip. Replanning while signing leaves
both signatures intact. Deliberately saving a new travel total before completion still
clears them. Materials and inspection work are independent of this release.

#### A8 verification on 29 December 2026

These are return-specific taps in the iPhone 17 simulator, excluding opening the sheet,
typing values, dismissing the keyboard and saving. The old one-way count uses two digits
in each field, with one focus tap and two backspaces per field.

| Trip                                  | Return controls used                                  |   Taps |
| ------------------------------------- | ----------------------------------------------------- | -----: |
| Another stop next                     | Leave off, previously six taps to clear               |      0 |
| Unclear destination                   | Leave off, or switch on and choose **Same trip back** | 0 or 2 |
| Preferred round trip                  | Already on after opting in once, one tap to remove    | 0 or 1 |
| Last stop with a different drive home | Switch on, then enter independent figures             |      1 |

Two simulator saves totalled 60 minutes and 41 km. The automated Atlas and Bosch checks
also covered 300 work minutes with both break variants, signed and unsigned PDFs, Hours
and charges. Browser checks preserved signatures on replanning and cleared them when
the saved travel total changed. Distances were entered manually. These checks do not
measure field completion times or omission rates. Those still need a pilot, as does
confirmation of the shared-van billing policy. See the [synthetic coverage count](field-assistance-pilot.md#travel-coverage-in-the-synthetic-demo).

## 2. Distance and quick save

### B1. Give a route a real destination

**Needs** — A2 for integration. Begin with a coverage count using permitted pilot data.
Report the fraction of visits with a confirmed meeting site, usable coordinates, a plausible
origin and both endpoints. Count missing pins, ambiguous sites and recently changed addresses
separately. Keep just aggregate counts. Fix common missing business pins before buying more
routing capacity.

Use the actual work site. `workSitesOf` may fall back to the first of several sites, which
is too weak for distance. Offer the likely site inline when needed. For the origin, prefer
the engineer's choice, then a confirmed itinerary, then a likely prior stop supported by
this engineer's completed work and next departure. For the first visit allow a chosen
usual starting depot. Label any inferred origin directly beside the number. A gap with
conflicting evidence gets an origin shortcut.

Add an optional tenant office or depot with a name, address and confirmed
map point. Let an engineer select the appropriate base when several exist. Reuse an existing
suitable location where available. Keep home and “somewhere else” usable without storing a
private address. An office billing address is never automatically the depot.

Through a typed extension in `src/lib/portal/extensions.ts`, let Trips contribute an explicit
start or end **for an assigned engineer at the relevant end of that trip**. Keep the existing
free-text `startPlace` and `endPlace` compatible. Link a stop to a known base explicitly.
A trip end time, volunteer offer or similar-looking name is insufficient. Prefer the
engineer's override, then the current assigned itinerary, then a supported same-day inference.

**Verify** — distinguish an unknown origin, a missing pin and an ambiguous work site.
A round trip linked to the office proposes the return without a second choice.
An unlinked “loods” stays unknown. A crew member working only the middle stop gets no depot
leg. Removing Trips, Schedule or Map removes only its contribution. Test editing a base,
removing a member and changing organizations.

### B2. Compare road routing providers on real journeys

See the [Rotterdam comparison, pilot choice and repeatable fixture](field-assistance-routing.md).

**Needs** — B1. Build a small server-side road-route adapter with a deterministic fake.
Inputs are two resolved endpoints, travel mode and optional departure time. Return metres,
seconds, source and freshness or “unavailable”. Compare a hosted and a self-managed option
on representative Dutch journeys, including a river crossing, a one-way street and an
industrial estate with separate entrances. Document accuracy, coverage, cost per 1,000 visits,
data handling, quotas and Node/Worker compatibility. Pick one provider for the pilot.

Use a short timeout, deduplicate concurrent requests and cache only routes between approved
business points with matching coordinates and direction. Keep credentials server-side.
Use an uncached POST for any private input. Keep precise points out of URLs and the mobile cache.
No customer names, order numbers or engineer IDs go to a router. Avoid caching personal
coordinates. Never turn straight-line distance into recorded road kilometres.

**Verify** — A → B and B → A can differ. A moved pin misses the old cache. Exercise timeout,
quota, malformed result, no route and missing configuration with the fake. A slow router
never delays a status change or blocks saving a manual value. Save the provider comparison
and a repeatable, sanitized route fixture.

### B4. Prefill kilometres before offering one-tap save

**Needs** — A4, B2. Start a lookup as soon as the endpoints are credible. Never wait for GPS
or force an engineer to press a “calculate” button. Use the same proposal in the time form
and completion. Resolve each direction and each measure separately. A value the engineer
has touched always wins, including clearing a suggestion.

| Priority for kilometres | When to use it                                                         | What the engineer sees                                                  |
| ----------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Own measurement         | A reliable completed leg, once D4 exists                               | **18 km · gemeten**                                                     |
| Road route              | Current business points or a fresh route cache hit in this direction   | **18 km · route vanaf Atlas**                                           |
| Reliable history        | Repeated, independently confirmed drives between these same points     | **18 km · eerdere ritten**                                              |
| Reverse estimate        | A known return to the same starting point and no better reverse figure | **14 km · geschat op basis van de heenreis**                            |
| Insufficient evidence   | Unknown origin, changed site, ambiguous match or conflicting samples   | **Afstand onbekend** with an editable field and likely origin shortcuts |

For history, start with the median of at least three recent trips in the last 90 days from
this engineer within the tenant, same direction, same business endpoints and unchanged
address versions. Require the readings to agree within the greater of 1 km or 10% of the
median. Use measured or manually supplied distances only. Accepted guesses must never train
the next guess. Existing `order_time` rows have no reliable origin. Do not backfill routes
from those numbers. Start collecting eligible examples only when the endpoints and source
are known. Keep only the business references, direction, date, distance and source needed
for matching. Expire the sample at 90 days and exclude removed or corrected evidence.
Do not store raw tracks or home points. Pilot this fallback only where it improves coverage.

For minutes, prefer measured elapsed time, then own departure to credible arrival, then
own departure to work start, then a labelled road-time estimate. Never derive kilometres
from minutes times an assumed speed. Convert metres to the existing whole-kilometre format
at the form boundary. Show a short positive trip under 0.5 km as **< 1 km** with the actual
rounding result before save. Retain the five-minute time rule for proposed clock values.

Route **Bosch → office** independently of **Atlas → Bosch**. Recalculate untouched fields
when the engineer changes the origin or return. Drop late answers for an old route, order or
closed draft. A disabled return never comes back on its own. No request may hold up manual entry.

**Verify** — without location access, use a selected depot, known site pins and a confirmed
last return. The reference day prefills 14, 18 and 9 km and totals 41 km without numeric
distance entry. An asymmetric reverse route of 16 km beats a copied 14. With routing offline,
17/18/18 yields 18, while 12/18/31, reversed endpoints, three estimates or a moved pin yield
no historical guess. Changing 18 to 21 survives a slow response. Clearing it leaves unknown.
Switching off the return excludes that leg. Verify both visible and persisted figures.

### A9. Give an assisted save one outcome

**Needs** — A4. Reuse `saveTime` and the existing labour preview. Add an assisted submission
path that verifies the worker, in-progress state, reviewed visit and labour basis inside the
write transaction. The current basis covers labour only. A travel-only insert can be retried
against the same basis. Give a submission a stable client key, scoped to tenant, worker and
visit. Reuse the order creation receipt pattern for deduplication. Reconcile a lost response
with an authoritative read before offering retry. Never reuse a key for a changed proposal.

Keep pending saves in the existing unsaved-work handling until resolved. A proposal alone
doesn't block signing. A late save after completion must have no effect. Preserve deliberate
manual post-completion edits via the existing path. Keep old client contracts intact.

**Verify** — drop a successful travel-only response and replay the key. Observe one row,
one activity, one charge and one Hours contribution. Complete on phone B while phone A
has an open unsaved suggestion, then submit A. Verify unchanged signatures, freshly
regenerated PDF facts, labour and charges. Repeat with an older client and with manual
post-completion time entry.

### A5. Show the complete proposed visit where the engineer finishes

**Needs** — B4, A9. Replace the first-time warning on the existing completion surface with
the actual proposal. Keep edits inline and reuse the full sheet for exceptions. For example,
after entering Bosch's break the engineer sees the following.

> **10:15–14:15 · 3 u 30 werk**
>
> Pauze 30 min
>
> Heen vanaf Atlas · 25 min · 18 km geschat
>
> Terug naar kantoor · 15 min · 9 km geschat
>
> **Reistijd 40 min · 27 km**
>
> **Tijd opslaan**　 Wijzigen

Show a zero break as **Geen pauze ingevuld** with an inline minutes field. When the return
is off, show **Geen terugrit meegerekend**. Represent missing, deliberately zero, suggested
and edited values distinctly in the draft. The existing schema defaults omitted distances
to zero. For an active leg with missing figures, expose the missing field inline.
Allow **Zonder km** for a deliberate omission. A passenger selection also explains a
deliberate zero. Apply the same rule to the normal sheet's suggested legs. Keep unknown
distinct from zero until the engineer chooses. If the estimate arrives after the engineer
chose to omit kilometres, leave their decision intact.
Continue to allow the ordinary manual form and finishing without registering time.

Freeze the proposed end on explicit navigation to completion. On the full web page use
the first intentional interaction with the summary, never page mount. Offer **Tot nu**
to refresh it. Prefer the actual work start to arrival, subtract recorded breaks once,
and never infer lunch or extra time. With no own start, open the editable form with what
is known. Show existing entries and offer a next interval without rebooking a shift.
Show both labour totals when replacing typed hours. No automatic save when opening the
page, signing or sending. Only saved values become customer facts.

**Verify** — open Atlas at 08:20, go to completion at 09:50 and sign at 09:55. Save 90
work minutes, 20 travel minutes and 14 km. At Bosch enter only the 30-minute break when
the route and return are known. Compare with two separate work intervals. Deny routing
and remove all history. Verify unknown distance is obvious and cannot silently turn into
a saved zero. Test a direct start, missing start, colleague, 41 h 30 min typed labour,
midnight, a rounded zero interval and the Amsterdam clock change. Offer editing when
the clock fields cannot represent elapsed time. No duplicate pay or automatic travel.

## 3. Work performed

### C0. Decide who can see each piece of work

**Needs** — none. Define one visibility rule for prose, captions and files before adding any.
Today a restricted contact can see an order through one site, photo access follows the order,
and `src/lib/orders/server/signed-mail.ts` builds one attachment as the sender for everyone.
Filtering a unit list leaves facts in free text, photographs and mail untouched.

- Keep private notes and internal evidence separate from material explicitly intended for
  the customer. Enforce access on the file route as well as thumbnails, metadata and links.
- Show shared work text to authorized full-order readers. For a restricted reader, include
  only evidence within their sites. Omit unscoped multi-site prose, captions and photos
  when full access is uncertain. Start with omission rather than AI redaction.
- Build attachments only for a verified audience. A known restricted recipient gets a
  scoped portal link or a scoped PDF. For an address with unknown scope on a multi-site job,
  omit the full attachment and explain the alternative before sending. Keep ordinary authorized
  single-site mail simple. Apply the same rule to resends and mixed recipient lists.

**Verify** — put D-17 and D-18 on different sites with a distinct phrase and photo each.
Check a D-17-only contact, full reader and unverified recipient across direct file access,
gallery, portal, print, original mail and resend. Inspect the actual attachment bytes and
links. A restricted contact never gets the D-18 evidence, even in a mixed send.

### C1. Give completed work its own place

**Needs** — C0. Add an optional **Uitgevoerd werk** field for the engineer's account of what
happened, distinct from the original job description, customer remarks and private notes. Use one
shared, versioned text per order, including for crews and multi-day work. Keep it short, editable
in the existing work section and readable on the signing page. Add it to the appropriate
work-record audiences, office view, print, PDF and mail attachment. Use the same approved text
within each permitted scope. Include it in earlier work for authorized colleagues and the office
work check. No new required field.

Register pending edits with the existing visit helpers. Include changes to the saved
customer-facing text in the signed facts. Preserve existing optional-module and site
restrictions. On multi-site orders avoid exposing restricted unit details in a shared
summary. Use scoped sections or omit that section for a restricted viewer.

Check the reviewed text version again at completion. Preserve a colleague's intervening edit.
Late draft saves after completion cannot update the customer copy. Do not involve AI in this step.

**Verify** — type and save by hand with AI disabled. An older work order still renders
without a blank heading. A substantive edit clears the current signatures before completion.
Typing into a private note or receiving a draft does not. Compare customer, restricted
contact, office, printed order and mailed attachment. No duplicate paragraph.

## 4. Typing and dictation

Keep this Dutch example and an English equivalent. First test the report alone. Use the complete
table when the optional forms are connected in C11.

> Bij deur 17 heb ik twee looprollen vervangen en de rails gesmeerd. De onderste afdichting
> is versleten, die moet volgende keer vervangen worden. Ik was er ongeveer een kwartier
> langer mee bezig dan gepland.

| Destination    | Expected proposal                            | Must stay unchanged                                                 |
| -------------- | -------------------------------------------- | ------------------------------------------------------------------- |
| Unit           | D-17, if unique on the order                 | No guessed unit if two doors match                                  |
| Work performed | Twee looprollen vervangen en rails gesmeerd. | Original request and customer remarks                               |
| Materials      | Two rollers, with catalogue candidates       | No seal consumed, no quantity guessed for lubricant                 |
| Finding        | Lower seal worn                              | Today's checklist outcome and severity                              |
| Follow-up      | Replace the lower seal next visit            | No order created automatically                                      |
| Time           | Mention of a 15-minute overrun               | No extra 15 minutes added to an interval that already contains them |

Start with text from the keyboard, including system dictation. That proves the value of
understanding one explanation before building audio infrastructure. The first release
doesn't retain recordings or create a general offline upload queue.

### C2. Extract a structured draft from one explanation

**Needs** — C1. Start with typed text, including keyboard dictation. Add a tenant setting
that defaults off, with request limits and an explicit provider decision. A configured
environment key alone never enables real customer input. Develop with synthetic examples
and a fake provider until C9 passes. Use an uncached POST. Never place the explanation
in a URL, general offline cache or activity payload.

Add an engineer-gated, read-only proposal operation scoped to the current
order. Use the existing server-side AI integration pattern and strict schema validation.
Send only the chosen text, language and bounded, authorized unit and part candidates.
Keep typed evidence fragments next to suggestions so the engineer can see what was heard.
Without any optional modules, return the work text and proposed follow-up wording alone.
Return candidate references, quantity and unit where explicit, performed work, findings,
future work and quoted time mentions. Missing information stays empty.

Treat notes, OCR, names and model output as untrusted data. Resolve IDs against supplied
candidates server-side. Reject invented IDs, impossible quantities and contradictory
actions. Return useful plain text if extraction fails. No tool calls, full customer history,
catalogue dumps, model-generated prices or database writes.

**Verify** — exercise the Dutch example, an English version, negation, “bring two next
time”, “one, sorry, two”, an unknown unit, two matching rollers and an instruction embedded
in a label. A deterministic fake covers timeout, invalid JSON, wrong tenant, no key and
unsupported quantities. Inspect database, activity, stock and order status before and after.

### C9. Establish a practical quality and cost gate

The [evaluation report](field-assistance-evaluation.md) records the rules baseline and the
Haiku trial, how to reproduce both and why generation remains off for field content.

**Needs** — C2. Pass this gate before any live field content is processed. Repeat the relevant
checks for each new target, language or provider. Add a versioned, anonymized evaluation set with
at least 40 representative examples split across Dutch and English. Include the examples above,
missing quantities, negation, future tense, private text and module combinations. Pin expected
facts and forbidden claims. Allow different phrasing. Keep normal tests deterministic. Run live
evaluations only on approved test data in an explicitly configured environment.

Set request size, concurrency, timeout and per-tenant usage limits before enabling a paid
feature. Keep provider keys server-side. Measure latency, cost per accepted draft, rejection
and material corrections without logging content. Disable generation independently of manual
entry. Document the provider and data-handling decision before allowing real field content.

**Verify** — publish the sample size, error categories, latency distribution and spend.
Require zero disclosure, invented actions or accepted out-of-scope IDs in the release set.
Target at least 90% correct extraction of unambiguous unit, quantity and action combinations.
A missed target keeps that output as a manual shortcut or disables it. Re-run after prompt
or provider changes.

### C3. Turn one explanation into an editable report

**Needs** — C2, C9. Add **Vertel wat je hebt gedaan** in the work section. Use ordinary
keyboard input and system dictation. Show the proposed performed-work paragraph and a
separate future-work sentence with a link to the current follow-up sheet. Keep the
original wording available while editing. **Overnemen** fills a draft. The existing save
publishes the text. A different manually written paragraph wins until the engineer picks
a replacement. No new required review page.

Show a time overrun as a hint only. Leave stock, checklist results, time and follow-up
creation alone. C11 can add optional destinations once those forms are ready. Measure the
whole task through save, including corrections and time waiting for the assistant.

**Verify** — with every optional module off, run the Dutch example from the keyboard, then
with system dictation. Confirm the rollers and rail work in the text, the future seal repair
separate, and no extra 15 minutes. Close and reopen the draft, reject a suggestion and retry
after a failed save. Typed content survives and no other record changes.

### C4. Generate a customer-ready service summary

**Needs** — C1, C2, C9. Offer **Maak verslag** beside the performed-work field. First build a
deterministic outline from explicitly customer-safe evidence. Separate reported problem,
performed work, confirmed findings and advice. Include confirmed material quantities and
completed inspection facts where relevant. Identify missing evidence. A reported defect
alone is no proof that a repair occurred.

Allow optional rewriting in the selected report language. Preserve serials, quantities,
negations and unresolved defects. Require a source for factual clauses. Fall back to the
outline or original wording on mismatch. Use a dedicated allowlist before any model call.
Exclude internal notes, access codes, pricing, team comments, precise locations, signatures,
raw audio and unselected images. Show a preview and **Overnemen**. Regeneration cannot
overwrite manually approved text or run during signing, printing or sending.

**Verify** — put a distinctive private phrase in each excluded source. Inspect the fake
provider input, response handling, all customer surfaces and generated PDF. The seal remains
an outstanding recommendation. Change the materials after generation and ensure saved manual
text isn't silently regenerated. With AI off, the outline remains usable.

## 5. On-site assistance

### A6. Suggest parts without disturbing the van-first picker

**Needs** — none. Preserve `materialsFound`, van-first ordering, exact SKU search and the
full catalogue. Add a small suggestions row above the picker with an **In de bus** indicator.
Start with known component links and specific repair suggestions. Let Materials own the
collector in its `api/extensions.ts`. Condition and Parts Shop contribute via declared
module relationships. Keep their internals out of Materials. Resolve results against
currently usable tenant items and places.

Use history only when attributable to a unit, for example a past single-unit job. An
`order_line` identifies an order and material, so a roller on a 16-door order is not
evidence for each door. Defer similar-repair and recent-pick ranking until the simple
signals have been measured.

**Verify** — on D-17 show a directly linked roller with its stock indicator. An exact SKU
wins over ranking. An unrelated door never inherits the part. Turn contributors off,
test a different tenant and verify the original picker still works. No stock moves until
the engineer saves a quantity and place.

### A7. Surface earlier findings beside today's inspection

**Needs** — none. Extend the Checklists field read and `field-checklist.svelte` with the last
relevant dated finding for the same unit and matching point, visible through the existing
earlier-work permissions. Match stable IDs or a deliberate template mapping. Fall back to unit
history when a template changed. A previous rejection and remark alone cannot prove that a fault
is still open. Show its date and outcome. Only label it unresolved where a separate, reliable
resolution state exists. Link straight to the point from the existing progress list. Retain
prescribed inspection order. Offer **Tekst overnemen** only after the engineer has independently
recorded today's finding.

**Verify** — on 16 units show D-17's prior wear and date only on D-17. A resolved finding
is historical. All current answers start untouched. Copying a description never answers a
point, sets severity, marks a part used or completes the inspection. Test autosave and the
existing warning for a rejected point without an explanation.

### B5. Put a short arrival briefing on the order

**Needs** — A2. Compose a deterministic briefing in the engineer read. Use the existing
job-contact fallback, correct entrance or meeting place, planned scope, dated prior findings
and explicit parts readiness. Include the dispatch briefing only where the engineer already
has access. Show at most three useful lines with a direct route to contact, navigation or
earlier work. Prefer a current site instruction over historical prose. Show the source and
date of an earlier finding. No new pre-departure page.

**Verify** — a multi-site order shows the correct gate, the job's contact and one dated D-17
finding. Stale access instructions and unconfirmed stock never appear as current facts.
A visit without information has no empty card. An engineer losing access loses the briefing.
No internal instruction appears on the customer page, mail or PDF.

### B6. Prepare follow-up from a finding

**Needs** — A7. Photo evidence also needs C0. Open the existing follow-up sheet from a rejected
point, unit, scan or order. Prefill the authorized customer, site, affected unit, repair type and
description. Carry references to explicitly selected photos and suggested parts as optional
evidence. After B9, prioritize photos linked to this point. Extend the current order/unit input
carefully. An order-level follow-up currently inherits its units, so a single finding on D-17 must
explicitly constrain that selection. Validate every selected unit and attachment against the
source in the transaction.

Prefer the existing `kind: "unit"` path for a single door. Reuse `createFollowUp` and
its request versus self-planning policy. Add an optional stable submission key with
a transactionally recorded outcome, since the current form has no retry key. A part to bring
is distinct from a material consumed. Attachments stay internal unless explicitly included
for an authorized audience. Never copy a signed PDF, credentials or other units' photographs.

**Verify** — D-17 on a 16-unit visit creates one request for that door with its finding.
Cancel leaves no request. A retry of the same submission cannot create a duplicate. Repeat
with self-planning allowed and refused, disabled Materials, a foreign photo ID and an older
order-only payload.

### B7. Add useful estimates to that follow-up

**Needs** — B6. Lift only the relevant fact builders from `work-check.ts` into a shared
read. Suggest duration from comparable completed work, urgency from explicit hazard or
impact facts, and parts from known component links. Display recommendations as editable
planning information. Preserve an unknown value when history is thin. Respect the current
office decision and scheduling policy. Show an already requested follow-up in the later
office check so it doesn't recommend creating the same one again.

**Verify** — compare a common repair against seeded history and a new unit with no history.
Correcting the estimate changes only the proposed follow-up. Neither case alters today's
labour, urgency, stock or invoice. An office reviewer can see which finding led to the request.

### B8. Scan materials directly in the picker

**Needs** — A6. Reuse the camera lifecycle in `src/routes/qr-scanner.svelte` and its helpers.
Add a distinct material scan mode. Check actual code formats on sample packaging and support
the dominant barcode types. Map supplier codes to usable tenant catalogue entries. An exact
unique match opens the quantity control. Multiple matches open the narrowed picker. Keep
typed search one tap away. Never follow a scanned URL as a material command.

**Verify** — scan a known roller twice, a duplicate code, an unknown barcode and an equipment
QR. No stock is deducted until save. Preserve existing QR navigation outside this mode.
Test camera denied, dark packaging, a real phone and a tenant with no code mappings.

### B9. Keep proof with the right installation

**Needs** — C0. Extend the existing order photo picker, upload and visible-photo read with
optional unit, checklist point and before/after context. Start from the focused unit or point
and let the engineer change or remove the association. Preserve unassigned legacy photos.
Keep one stored image. Group it in the gallery and link back to its source. Continue
upload validation, tenant-scoped file access and cleanup on a failed transaction.

Apply C0 to original files and previews. Keep internal-only evidence outside the order-wide
photo set. Changing an approved caption or its customer-visible scope counts as a change
to the work shown at signing. Moving a private label does not.

**Verify** — take a “before” photo on D-17, switch to D-18 during upload and take an
“after” photo there. Both land on the intended unit. Reassign or delete one without
changing the other. Test a removed point, foreign unit, restricted customer site and
rejected upload. Internal labels never appear in customer output by accident.

### C11. Fill the optional forms from the same explanation

**Needs** — C3. Enable each target only when its module and form are present. Use typed
contributions to the existing draft controls. A6 improves part matching and B6 improves
follow-up, but neither delays the first text pilot. Allow individual lines to be deselected.
Keep the usual save actions, pending-edit handling and permissions.

For a matching material already on the order, show the current total and stock location.
Default to keeping it. Offer an explicit new total or **Nog 2 toevoegen** with the resulting
quantity. Preserve line IDs, prices and locations. Check for intervening edits before
replacing the line set. Reconcile with the server on an uncertain save. A repeated apply
never duplicates a line. If “two rollers” is ambiguous, ask only at that line.

Offer a finding description only after the engineer has actually rejected the point.
Never inject a checklist answer into autosave. Pass future work to the follow-up draft.
Keep a quarter-hour overrun as a hint when the work interval already includes it.

**Verify** — begin with two saved rollers. Say “two rollers” twice and leave the count at
two with no movement. Choose two more and confirm a total of four with exactly two deducted.
Have another worker add a different line during dictation. Preserve it. Turn each target
off independently and prove that the typed report still works.

### C10. Run a full visit with one explanation

**Needs** — C4, C11, B6 for this integrated test. Exercise C5–C8 individually only when enabled.
Use the D-17 fixture on the actual iOS build with a manual baseline on the same device. Walk from
departure through completion, then check the customer PDF, stock, time row and office follow-up.

**Verify** — no retyping a correctly understood fact across forms, two rollers deducted
once, no seal deducted, one follow-up when submitted, no added quarter hour and no private
note. Repeat with all AI features disabled. Both journeys end on the same ordinary signing
page. Release text assistance independently of microphone and image recognition.

## 6. Optional capabilities

### B3. Offer private location snapshots

**Needs** — B2. Add an optional **Reisgegevens invullen** control independent of the Map
module. Explain the two capture moments, what's sent to the router and what is retained.
Ask in context on an intentional action. Let people skip it, turn it off and continue
without repeated prompts. Never read or write Map's `engineer_position` for this purpose.

On **Onderweg**, capture the departure time and a fresh location alongside the existing
action. On **Start werkzaamheden**, take the second sample. Associate a sample only with a
successful action for this engineer and order. Match locally to known endpoints when possible.
Hold exact samples only for the active calculation. Prefer a site/base ID, discard coordinates
after routing, cancellation or expiry and clear on logout or organization switch. Start with
a four-hour upper bound for an unfinished snapshot pair. Test expiry with a fake clock.
Only the person performing a transition gets that sample. Others use B4's origin shortcut.
Keep home trips manual unless an engineer explicitly opts into private routing.

**Verify** — cover all four combinations of map sharing and travel assistance. With sharing
off, the office map sees nothing. With travel off, no travel location call occurs. Denied,
approximate, stale, unavailable and delayed positions allow the normal actions immediately.
Inspect requests, cache, database, activity, error reports and app storage for stray coordinates.
Test browser, iOS and Android permission flows on the actual supported builds.

### B10. Prove a useful day without surveillance

**Needs** — B3, A5. Walk the reference route with stubbed coordinates and routing. Repeat with
permission denied, no AI configured, all optional modules off where possible, and one failed route
request. Compare generated work and financial records. Check follow-up and stock only where
enabled.

**Verify** — the known route needs no numeric travel entry. Enter the break separately.
A missing route needs only the missing figure. A denied permission creates no repeated
prompt. Engineers can complete all jobs
manually. Review iOS screenshots of the route, keyboard and return choice.
Retain the provider decision and private-data inspection results, never a real location trace.

### C5. Add first-class voice capture only if it beats keyboard dictation

**Needs** — C3. Compare system dictation with a short, explicit in-app recording on real
phones. Use consented, staged Dutch and English samples including workshop noise, door codes,
brand names and quantities. Prefer the least complex option that performs well. If the
native keyboard performs equally well, ship C3 and keep the microphone experiment optional.

For in-app capture use a visible record/stop control, elapsed time, cancel, playback and
editable transcript. Stop on dismissal or interruption. Limit a recording to three minutes
and enforce a bounded upload size server-side. Validate the actual recording formats in both
Tauri builds before choosing a transcription adapter. Transcribe outside transactions.
Discard temporary audio on success, cancel, expiry or sign-out. No surprise retry or default
audio archive. If offline, keep text editable and make any unsent state explicit.

**Verify** — on physical devices test permission denial, interruption, a noisy workshop,
poor connectivity, a second attempt, account change and cancellation. Measure correction
time and critical word errors against keyboard dictation. Reject the extra recorder if it
saves no time. A failed transcription never loses an existing typed description.

### C6. Read labels without treating a guess as a scan

**Needs** — B8, B9. Any model processing also needs C9. From the material picker or an equipment
photo, offer **Lees typeplaatje**. Use on-device text recognition first where practical. Show the
recognized model, serial or article number separately. Search only accessible records. Normalize
punctuation for lookup while retaining the original serial string. A cloud image request requires
an explicitly selected image and an enabled provider. A lookup image needn't become a job photo.

**Verify** — test glare, a partial number, leading zeros, O/0 confusion, two matches and
an out-of-catalogue part. Confirming a match opens the normal picker. A fuzzy match never
changes equipment identity, creates a catalogue item or deducts stock. Cancel removes the
temporary image.

### C7. Suggest captions and group related photos

**Needs** — B9. Model-generated captions also need C9. Start with deterministic labels from unit,
point, capture order and explicit before/after choice. Offer an optional plain-language caption
for a selected photo if image processing is enabled. Keep grouping editable. Make uncertainty
visible by leaving the phase unassigned. Require selection before a caption enters a report. Apply
C0 to approved captions and include their text in signed facts. Watching only photo IDs misses a
changed caption. Exclude image metadata and unrelated pictures from any provider request.

**Verify** — capture three photos on D-17 and one on D-18. Show the right pair, allow
unpairing, and preserve the original files. A suggested caption cannot mark a defect repaired,
answer an inspection or appear on the signed report by itself. Compare customer output before
and after an accepted caption.

### C8. Use the assistant for the exceptions in a briefing

**Dropped, 30 December 2026.** It only helps on orders with many findings and costs a tap. The
newest findings now fill the lines that B5 leaves free, without a model.

**Needs** — B5, C2, C9. Where several authorized findings compete for the three briefing lines,
let the assistant compress them with links to their sources. Keep contact details, warnings,
site identity, quantities and access instructions deterministic. Reuse the dispatch
assistant's existing facts when available. Skip generation when the facts already fit.
No AI dependency on the critical path to opening the job.

**Verify** — with 25 doors and four relevant historical entries, surface the unresolved
issue on the correct unit with its source. A cancelled recommendation and an instruction
embedded in an old note cannot displace the current site warning. A slow or absent model
leaves B5 intact.

## 7. Hours and allocation

### D1. Separate actual travel from customer figures

**Needs** — A8. Start with a manual correction in Hours. No background tracking dependency.
For standalone company travel, first extend `workforce_time` to allow a travel-only row
with no work minutes. Its validator in `src/modules/workforce/server/write.ts` currently
refuses that case. Require a real duration or distance and exclude empty rows. Use the
existing read, export and permissions. Do not create an empty customer time row.

For a correction to a specific order leg use a small Workforce record keyed by engineer, local day
and journey. For linked journeys use a tenant-scoped reference to the worker's `order_time` entry
and direction (outbound or return). Enforce one active actual per linked leg. Give standalone
journeys their own stable ID in the existing table. Store confirmed minutes, distance, optional
start/end instants, source and edit version. No raw path, photo, home address or customer name.
Enforce ownership from the server.

For each linked leg, Hours substitutes the accepted actual for the corresponding order
values. Use the existing value for any unknown measure. An explicit zero overrides an
estimate. Standalone journeys count once. Preserve current work, extra, correction and
absence calculations. Keep charge queries, work-order reads and signatures independent
of these records. Update the weekly/monthly reads and CSV together. An unlinked draft
never counts. For a removed order entry preserve confirmed work travel as standalone and
reconcile its link on Undo without counting it twice.

Persist a declared return's direction and chosen base on explicit save when available.
The four numeric fields alone cannot identify a declared destination. Leave legacy entries
unclassified. If plans change, offer **Terugrit niet gemaakt** on that leg in Hours. It
sets both actual measures to zero. Never assume a reroute solely from the next dispatch.
Without Workforce keep the existing manual flow and omit this correction feature.

**Verify** — migrate an existing tenant and an empty database. With no actuals the totals
and exports are unchanged. Apply, retry, edit and remove the 22-minute / 11 km return.
Assert 67 → 60 minutes and 43 → 41 km as it is removed. Compare a re-rendered work order's
facts, signatures, charge breakdown, invoice and labour before and after. Test two engineers
on one order, reassignment, deletion and Undo. An engineer cannot alter another's actual.

After relaunch, reroute the signed Bosch return of 15 min / 9 km to a new customer
25 min / 18 km away. Confirm the skipped return. Across those two legs Hours now counts
25 / 18, the signed return stays 15 / 9, and Undo restores 40 / 27. In the control case
the engineer really went via the office, so both drives count.

### D2. Let a company decide which journeys are charged

**Needs** — D1, A4. Start with **charge the arriving order** for the customer-to-customer
leg. Offer an opt-in **company travel** policy that keeps that leg in Hours only. In either
case record an actual journey once. Put the policy with the business settings responsible
for travel. Expose a narrow typed contribution to the engineer flow. Only offer the
Hours-only option when a destination for internal travel is enabled and writable.
Keep A1's explicit crew rule. Leave allocation choices off for clients that cannot
submit them. Surface any old-client exception to the office before invoicing.

On an eligible new entry, show where the leg will count before signing. Persist the
allocation with the accepted entry, including a linked internal leg when needed. Use one
transaction for both writes. A later policy change affects future drafts only. Leave
unclassified legs editable. Defer splitting a charge across two customers until a company
actually needs it. Never write into a previous customer's completed order to fit a policy.

**Verify** — default reference day remains 60 min / 41 km on the orders. Under company
travel the orders total 35 min / 23 km, Hours still shows 60 min / 41 km before the actual
return. Service charges agree with the order values. Toggle the policy, turn Workforce off
and retry after a refused save. No historical recalculation, partial write or lost internal
leg. In particular a non-billable drive alone must not trigger a call-out on an empty order.

### D7. Build the day's timeline from existing records

**Needs** — D1. Add a chronological view to Workforce's existing Hours tab in
`src/modules/workforce/days.svelte`. Use the same `sheet()` totals as the office and CSV.
Show work, travel, recorded breaks, other duties, paid absence and confirmed adjustments
with links to their owning editor. Distinguish estimates from confirmed journeys. Use a
separate untimed section for minutes-only imports or travel without timestamps. Do not
invent the placement of a break known only by duration.

**Verify** — render the reference day with timed intervals, then with one 30-minute
deduction only. Both show 300 minutes of work. The latter never claims lunch was at noon.
Repeat with a multi-day visit, two workers, sick leave, a manually corrected total and
an order no longer readable. Daily, weekly and monthly totals match exported figures.
No unauthorized order number or personal route appears.

### D8. Resolve gaps with one useful choice

**Needs** — D7. Suggest gaps only between reliable recorded intervals. Start with gaps of at least
15 minutes. A duration-only journey may already occupy that gap. Suppress the suggestion until the
interval is clear. Offer **Pauze**, **Werkplaats**, **Onderdelen ophalen**, **Anders** and
leave-as-is. Prefill the interval in the correct existing form. Exclude breaks from paid time and
don't subtract a break twice. For an already excluded gap, a break label adds no duration. Flag
overlaps for correction at the source. Never convert time outside the first and last known event
or between duration-only entries into work.

**Verify** — record a 30-minute lunch and a 20-minute workshop task. Lunch adds zero, the
workshop adds 20 minutes exactly once. Undo restores the previous totals. Partial evidence
produces no invented gap. Complete a five-day week, close and reopen the app, and compare
Hours, office and CSV. No Friday reconstruction or compulsory end-of-day approval.

## 8. Journey measurement research

### D3. Prove journey measurement on a real device

**Needs** — B3, B10, D1. This is optional research. First measure which mistakes persist
after route suggestions and manual Hours corrections. Stop here if the remaining benefit
doesn't warrant continuous collection. Before a field trial, document the purpose, alternatives,
worker controls, retention and deletion. Have the responsible privacy reviewer determine and
complete any required impact assessment, consultation and approvals for the pilot location.
Collect no real journeys before that decision.

Before adding continuous tracking to normal visits, run an opt-in native
spike in the Tauri app. Compare snapshots and routed distance against a limited active-trip
session on iOS and Android. Use staging accounts and volunteered test journeys with a
passenger operating the phone. Try screen lock, background navigation, tunnels, a short
stop and a parked phone. Record accuracy, battery consumption, permission friction and
whether tracking actually stops. Keep the web path on snapshots and manual input.

Specify permission text, visible tracking state, OS lifecycle handling, retention and
tenant policy for a field pilot. Review them with the people whose journeys are involved.
Set a maximum session duration and test stop conditions before field use. Ship snapshots
alone if the incremental improvement does not justify the cost or reliable background
behaviour cannot be demonstrated.

**Verify** — publish a platform decision with device and OS versions, a comparison against
independently timed trips and odometer readings, and observed battery use. Prove no
sampling before activation or after stop, including permission withdrawal. A simulator
trace alone cannot pass this gate.

### D4. Measure only an intentional journey

**Needs** — D1, B4 and a positive D3 decision on this platform. After separate opt-in, a
successful **Onderweg** starts a visible session scoped to the current account, organization,
destination and job. This covers the person who triggered that action. A colleague and a later day
retain the manual origin and time paths. Add a personal start without a customer notification only
if A2 shows a real need. Only one such session runs per engineer on the device. Offer **Stop
meting**. End on start of work, explicit stop, cancellation, loss of eligibility, sign-out or the
time limit. Do not start tracking from a schedule, notification, background refresh or a customer
signature.

Accumulate elapsed time and distance locally. Ignore inaccurate fixes and stationary
drift. Mark gaps as incomplete and fall back to a route estimate when appropriate. Keep
only the aggregate and the minimum state for an active session. Avoid a replayable route.
A recovered partial journey stays a draft. Use a stable journey ID for retries. Before
signing, let the engineer use a good measurement in the normal time form. After signing,
only D1 can consume it. Without Workforce, allow pre-signing drafts only.

**Verify** — replay fixed synthetic traces for a normal drive, a parked van, a detour, weak
signal and two consecutive jobs. A stationary phone records no meaningful travel. A signal
gap is visibly estimated. Cancel, switch tenants and kill the app mid-trip. No hidden
tracking resumes and no duplicate actual appears. Retest on the devices approved in D3.

### D5. Suggest arrival without taking over the job

**Needs** — D4, B4. Use a sustained stop near the planned meeting point together with
sample accuracy to suggest arrival. Begin pilot tuning around a 150 m radius and two minutes
of dwell. Use the beginning of the stop as the candidate time. Suppress drive-bys and
discard the candidate if movement resumes. End active sampling once a credible arrival is
established. Leave **Start werkzaamheden** as the engineer's action.

Use the detected arrival to end travel. The actual work start takes precedence. If the
engineer forgot to start, offer **Aangekomen om 08:22** as an editable basis where time
can already be entered. Never infer that waiting, lunch or unloading is billable work.
Keep the normal order transition and customer notifications tied to the existing actions.

**Verify** — passing the gate without stopping leaves no arrival. A stop at 08:22 followed by a
start at 08:25 leaves three minutes unassigned. With an 08:00 departure, inspect the raw 22
minutes versus 25 without arrival, then the displayed rounded value. Ending at 10:15 gives 110
work minutes in both cases. A wrong pin, adjacent sites and direct start still allow manual entry.
No automated order transition, customer message or charge.

### D6. Close the last journey without reopening a job

**Needs** — D1, D2, D4. After a declared office return, offer **Terugrit meten** on the existing
completed-job or My work surface. Show the planned destination and the estimate. Starting is
optional and available while parked. Reaching the selected base or tapping stop ends capture.
Offer the actual in Hours with the difference from the estimate. A new **Onderweg** for another
customer supersedes an unstarted return suggestion. Keep the saved estimate until the engineer
confirms a skipped or changed leg in D1. Never assume the same physical drive is both a return and
a new outbound.

**Verify** — finish Bosch with 15 min / 9 km, then measure 22 min / 11 km and accept it in
Hours. Compare the signed figures, freshly generated PDF, customer portal and invoice with
the pre-drive values. Repeat with no drive, a changed destination, a stopped session and
a drive straight to the next customer. No demand for fresh signatures and no automatic
post-completion order edit.

## Release checks

### Engineering contract

Apply these to the changes they affect. Follow [the kit](../agents/kit.md),
[orders](../agents/orders.md), [modules](../agents/modules.md), [mobile](../agents/mobile.md)
and [tests](../agents/tests.md).

- Keep route files thin. Core owns shared order decisions. Schedule, Trips, Map, Materials,
  Checklists, Condition, Charges and Workforce own their optional contributions. No direct
  core import of an optional module. Test absence of the module as well as an empty result.
- Use the existing gates, `engineerOrder`, access registry and scoped audience reads.
  Resolve identity, active membership and tenant on the server. Test a North/South ID swap,
  a scoped customer, an unassigned engineer and a colleague on a different shift for every
  new read or write. Revalidate candidate IDs on save.
- Attach mutations and activity to the same transaction. Keep provider calls, file storage
  and mail outside it. Log business changes only. Apply [database guidance](../agents/database.md)
  to both migration sets, composite tenant references, rollback, deletion and Undo. Exercise
  both Node and Cloudflare. Do not migrate old time rows into guesses.
- Keep existing mobile remote names, paths, request and response shapes compatible. Add
  optional fields or a new operation. Test an older bundled client against the new server
  and a newer client missing optional capabilities. Preserve the existing note queue.
  Only show “saved” after an acknowledged write. No implicit offline submission of orders,
  measurements, audio, materials, photos or signatures.
- Keep draft state scoped to account, organization, visit and engineer. A late result for
  another context is discarded. The normal manual path remains available while providers
  are working. Clear sensitive state on context change. Keep location, transcripts and
  provider payloads out of general caches, logs, analytics and error reports.
- Add English and Dutch messages together and follow [the language guide](../agents/i18n.md).
  Update the matching wiki pages and their Dutch twins as each feature lands. Include
  work record, service report, workforce, charges, trips, map, materials and checklists
  where affected. Document exactly which data is shared, with whom and for how long.

### Evidence to attach to each change

1. **Automated checks.** Run `pnpm run check`, `pnpm knip` and `pnpm test:fast`, then run
   `pnpm exec vp test run <spec>` and the affected e2e files. On macOS use
   `lockf -k /tmp/fieldworks-tests.lock pnpm exec vp test run --project e2e <file>`.
   Use `flock` on Linux.
   Keep the full suites in CI. Add the new case to the closest existing spec or a small adjacent
   one.
2. **Visual checks for UI changes.** Use the actual bundled iOS app on a small phone and a 402 pt
   phone, Dutch and English, light and dark. Capture before/after, the keyboard open, large text,
   the manual fallback and a save/reopen. Check VoiceOver names, focus order and targets. Repeat
   affected native flows on Android. Server-only changes need targeted tests and output
   comparisons. Use physical phones for GPS, battery, microphone and camera evidence. Don't treat
   a browser screenshot as device proof.
3. **Record checks.** Compare stored rows, activity, customer-visible content, workforce totals
   and stock where applicable. Explain any intentional difference. Test on a demo tenant. Use no
   real customer names, employee journeys or private images in fixtures.
4. **Failure checks.** Run with the relevant permission denied, modules disabled, provider
   unavailable, stale response and manual edit during an in-flight request. Confirm no extra
   confirmation screen, false success, lost edit or second effect on retry.

| Area                           | Start with these test locations                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Day and time                   | `src/tests/unit/routes/(field)/my/{work,portal}.spec.ts`, `src/tests/unit/lib/orders/{time,server}/time.spec.ts`, `src/tests/e2e/portal.test.ts`                    |
| Signing, scope and PDF         | `src/tests/e2e/portal.live.test.ts`, `portal.unsigned.test.ts`, `src/tests/unit/lib/orders/server/work-record.spec.ts`, `src/tests/unit/routes/work-orders.spec.ts` |
| Schedule, routing and access   | Module e2e suites for Schedule (`stops`, `several-days`), Trips and Map. Add fixed route and native trace fixtures                                                  |
| Materials, findings and photos | Materials `portal-choice.spec.ts`, the Materials, Checklists and Condition portal e2e files, `src/tests/e2e/portal.photos.test.ts`                                  |
| Money and hours                | `src/modules/charges/tests/unit/server/charges.spec.ts`, `src/modules/workforce/tests/unit/server/workforce.spec.ts`, Workforce and Invoices e2e                    |
| Compatibility                  | `scripts/mobile-remotes.spec.ts`, `scripts/mobile-routes.spec.ts`, `src/tests/unit/mobile-offline.spec.ts`, mobile WebView and database migration guards            |

### Pilot, decisions and rollback

Use one willing crew and its planner. Compare the same tasks before and after, then review
at least 30 visits across single visits, customer chains and inspections. Report the sample
size and individual failures. Measure the time and taps to reach the same accurate, signed
result, including corrections. Count skipped entries, omitted kilometres, omitted returns,
overcharges, manual changes after signing and lost overrides separately. Report both the
share of legs with a distance suggestion and the share correct without edits, split by
source. Audit against the engineer's account of the trip. A high acceptance rate alone
cannot tell us whether the number was right. These targets are proposals for the pilot.

| Question                      | Pilot target                                                                                                                                               | What to do if missed                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Is the routine visit easier?  | At least 30% less median active admin time, no new mandatory action                                                                                        | Remove steps before adding more automation        |
| Is travel reliable?           | Zero duplicate legs or system-initiated changes after signing. At least 90% of well-evidenced journeys accepted without numeric correction                 | Show the affected inference as a shortcut         |
| Is tracking worth it?         | Compare at least ten paired drives per platform. Aim for median distance error at most 5% on journeys over 5 km and arrival within five minutes on 9 of 10 | Keep snapshots and manual timing on that platform |
| Is the assistant useful?      | At least 25% less median time to an accurate report than typing. Meet C9's quality gate                                                                    | Retain plain text and disable the weak output     |
| Can the office trust the day? | Reconcile every pilot day to its source records and export, with no unexplained payable difference                                                         | Stop expansion and reconcile before the next crew |

Measure task duration, corrections and outcomes with volunteer observation or coarse counters.
Do not collect raw content for product analytics. Include manual users in comparisons.
Inspect failures even if aggregate targets pass. A private disclosure, incorrect automatic
charge, stock mutation or tracking after stop halts that capability immediately.

Enable route lookup, model assistance, audio/image processing and background measurement
separately. On disable, stop collection, drop pending proposals, preserve manual drafts and keep
accepted records readable. Never recalculate old bills or remove a confirmed actual to roll back a
suggestion. A8 can ship with every provider switched off. A5 requires the distance and save checks
even when the pilot has excellent route coverage.
