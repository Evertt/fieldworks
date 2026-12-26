# What to do after the two reviews of the mobile app: one ranked list

27 December 2026. Claude and Astra each reviewed the mobile app on iPhone simulators, with demo data and the same app
code. Claude did it in Dutch, Astra mostly in English. This list replaces both plans. The reports stay the place for
screenshots and details:

- Claude: [Mobile app review](https://claude.ai/artifact/YEdMntkYvJLjf5pCL7bWq1)
- Astra: on Evert's Mac, in
  `~/.codex/visualizations/2026/12/26/01a2b440-7943-7c63-92fe-3a24be940ea3/Fieldworks/index.html`

**In short: the visit comes first.** Today a finished job can carry signatures for something else than was signed, and
work can disappear on the way. Fix that before an engineer uses the app on a real job. Most of the rest is good, so keep
it and improve it step by step.

**How it's ranked.** First what makes a signed record untrue or loses work. Then what misleads people. Then what many
screens share. Last the larger ideas, which need a test with people.

**How sure it is.** _Repeated_: one of us found it, and Claude made it happen again. _Seen_: it happened in a review.
_In code_: the source shows it. The sizes are Claude's rough estimates. Nothing here has been built.

## Step 1. Before an engineer uses it on a real job

These also belong before the trial with the first company, step 4 of
[the architecture plan](2026-12-26-architecture/joint-recommendation.md).

1. **Signatures belong to what was signed.** _Found by Astra, repeated. Medium._

   Both people sign, the app refuses because the checklist isn't finished, the engineer then rejects a point, and the old
   signatures count for the new result. One tap in the box is also enough: a job was completed with two dots.
   - Check what's missing before anyone signs, and lead to the exact point.
   - Clear both signatures when something the customer sees has changed. Keep names and mail addresses.
   - Send along which version was shown, and let the server refuse any other. A change on another device counts too.
   - Don't take a single tap or an interrupted gesture as a signature. Now `pointercancel` saves one as well.

   Where: `complete-form.svelte` and `completeWork` in `src/routes/(field)/my/`, and
   `src/lib/components/form/signature-pad.svelte`.
   _Done when_ a finding that changes after signing, on either device, can't be completed without signing again, and an
   internal note doesn't ask for it.

2. **The defect form fits the phone.** _Found by both, measured. Small._

   After "Afkeur" the page becomes wider than the screen. At 375 px, "Eindstadium" can't be chosen at all in portrait, and
   neither can "Final stage" in English. "N.v.t." is off the screen too. The cause is the `<fieldset>` in
   `src/modules/checklists/portal/field-checklist.svelte`, which a browser never makes narrower than its content. With a
   minimum width of zero it went from 507 back to 295 px. Give the other fieldsets the same, and show the grades as tiles.
   _Done when_ every grade, all three answers and the whole remark are visible at 375 px, in both languages.

3. **A picked part isn't lost.** _Found by Claude, seen. Small._

   Pick a part, skip "Materialen opslaan" and complete the job: the order has no material, and nothing warned. Until
   everything saves itself (13), "Klus afronden" stops with "1 onderdeel is nog niet bewaard".
   _Done when_ an unsaved part, defect or advice can't be left behind without a choice.

4. **The notes' "Op telefoon bewaren" works.** _Found by Astra, in code. Small._

   It always answers "Schrijf een notitie", also online. `notes-card.svelte` reads a field called `text`, while the form
   names it `text/<form id>`. The queue below it has tests, but none presses the real button.
   _Done when_ a test types a note and presses the button, and the note survives closing the app and arrives once.

5. **A failed save says what happened.** _Found by both. Small._

   Without a connection the app says "Er ging iets mis" and shows no offline bar, because only failed queries report it
   (`callRemote()` in `src/mobile/transport.ts`). Say "Geen verbinding. Dit is nog niet opgeslagen."
   _Done when_ every form on a job says this with the server stopped, and keeps what was typed.

6. **The first time entry doesn't silently replace the hours.** _Found by Astra, in code. Small, after a decision._

   An order showed 41 hours 30. After one entry of two minutes it showed 2 minutes, also to the customer. Whether that's
   right depends on what typed hours mean, the same open question as in the architecture plan. Until then, show both
   numbers before saving. Also label the number on the job page, because "Tijd 45 min" now looks like registered time.
   With it: right after the start, the suggested entry begins and ends at the same minute, and is then refused.
   _Done when_ an engineer can say beforehand which total the work order will show.

7. **Creating an order never ends on an error page.** _Found by Claude, seen once. Size unknown._

   The order existed, but the app showed "Er ging iets mis" with four buttons. The log names a missing `href` on
   `/planner/[number]`. That it's the header's back link is a guess, so make it happen again first.
   _Done when_ twenty new orders in a row each open their own page.

## Step 2. What misleads people

8. **People see what they sign.** _Found by both. Medium._

   First "Klopt dit?" for the engineer: result, time, parts and photos, with what's missing as rows to tap. Then a page
   for the customer in plain words, without the app's bars: what was done, what was rejected, what happens next. The
   version of 1 is what this page shows.
   _Done when_ someone who wasn't there can say what was rejected before signing.

9. **A rejected point isn't "Opgelost".** _Found by both. Medium, after a decision._

   A finished inspection with a rejected point ends in a green "Opgelost". A unit can read "Buiten gebruik",
   "Uitstekend", "Gepland" and "Geldig" at once. Say "Bezoek klaar, 1 punt afgekeurd", then who follows it up and when, or
   "Er is nog geen vervolgbezoek gepland". Give each unit one coloured status, the worst first. If it isn't known, say
   "onbekend". Also separate the engineer's photos from "Je melding", where they appear now.
   _Done when_ a customer can say, from the first screen, what failed and who acts next.

10. **"Te doen" starts with the most urgent, and the complaint comes before the decision.** _Found by both. Medium._

    The list is sorted by age and stops at 50, so an urgent report can stay out of sight. On the page, "Accepteren" comes
    before the customer's own words. Sort by urgency and promised response time before the limit, and don't let old ones
    sink forever. Show complaint, door, deadline and suggested visit in that order, with the buttons at the foot. Keep "geen
    specialist beschikbaar" in view up to the confirmation. Call the button "Accepteren en inplannen" when it does both.
    _Done when_ the first row is the one a planner would pick, also with more than 50 older ones.

11. **Errors go away once they're fixed, and a new order survives a glance at the diary.** _Found by both. Medium._

    A chosen unit or photo keeps its red text until the next attempt: check again on each change after a refused attempt.
    A new order is lost by touching a tab: keep it as a draft of that person and company, and offer to continue. Let the
    list of units open as a sheet that stays put, because it now moves after each tick and the next tap hits another unit.

12. **It reads well in Dutch, on every phone.** _Mostly found by Claude. Medium._
    - Names get two lines on a phone, with status and number below them. Two fire doors now look the same.
    - Two buttons side by side only with short words. "+ Materiaal toevoegen" falls out of its button.
    - A test at 375 px that no button's text is wider than the button.
    - The table of better words in Claude's report, and Dutch in the iOS app itself (photo menu, permission questions).

    With it, three small repairs that Astra found:
    - after a search, an iPhone SE stayed zoomed in. The likely cause is the field's text of 14 px: iOS zooms in below 16.
      `touch.css` gives fields 16 px, but misses this one because it's called `command-input`;
    - the customer's "Facturen" uses another header than the other pages, and loses its way back;
    - white on the light red of "Afkeur" in dark mode has a contrast of 2.9 to 1. It should be 4.5.

## Step 3. What many screens share

13. **A visit saves itself, also without a connection.** _Found by both. Large._

    One rule for checklist, defect, photos, parts, time and advice: what you enter is saved, and "Bewaard op deze telefoon"
    or "Verstuurd" says where. Build on the notes' queue and its rules in
    [offline.md](../plans/my24service/offline.md), one kind of entry at a time. The signature comes last, because it needs
    the version of 1. If the order changed meanwhile, keep the entry and ask.
    _Done when_ a whole inspection in airplane mode arrives once, with the right times, or says what couldn't be sent.

14. **The job page says how far you are.** _Found by both. Medium._

    Replace "Materiaal, controles en status" with a row for each part and its state: "Checklist, 1 van 4", "Materiaal, 1
    onderdeel". Each module supplies its own row, what's still required, and where to find it. Numbers 1 and 8 can then use
    the same facts.

15. **The iPhone's text size works.** _Found by both. Medium._

    Even the largest setting changes nothing. Do 12 first: larger text overflows in the same places.

16. **Planner: one place for orders.** _Found by both. Large, in small pieces._

    Start with the search: keep it after going back, say "nieuwste 50" when there are more, and sort by the date that's
    shown. Then let the tab and the page under "Meer" become one.

17. **Customer: the right door, and no double report.** _Found by both. Medium._

    Someone with several sites now gets the first one filled in: ask instead. Let them search units by name, place or
    number, or scan. If that door already has an open report, show it, with "Aanvullen" and "Iets anders melden". Never
    block a new report.

## Step 4. Larger ideas, to test with people first

18. **The guided visit.** Astra's job page that says what's left, with Claude's one checklist point per screen inside it.
    Test it against the repaired pages with three engineers at a real door, with gloves on and in airplane mode. Keep an
    overview for anyone who prefers a list.
19. **The customer opens with the answer:** "Alles in orde", or what isn't and what's being done. Only after 9.
20. **Accept from the list.** Only if the complaint and the warnings fit in the row. Otherwise it hides what 10 brings out.

## What only you can decide

| Decision                                                                                                     | Needed for |
| ------------------------------------------------------------------------------------------------------------ | ---------- |
| Which facts does a customer sign for: result, parts, time, photos?                                           | 1 and 8    |
| Are typed hours an estimate, or an agreement? Also open in the architecture plan                             | 6          |
| Does a rejected point always need a follow-up, who picks it up, and what may customers see?                  | 9          |
| May a job be signed without a connection? The discovery says it must; Claude would do it last                | 13         |
| One button for notes instead of two? `offline.md` chose two on purpose; Astra advises one, and Claude agrees | 13         |

## Keep as it is

Accepting with the assistant's proposal. The customer's page that changes while they look at it. The unit's history. The
van's own stock first. "De klant kan niet tekenen", with a reason. The new order in steps. The day list. The foot button
that joins the tab bar. The parts shop's "before and after" of the credit.

**Not at all:** a button "Alles goed" for a whole checklist. Answering each point is the inspection.

## Where the reviewers still differ

- **The defect form.** Astra ranked it fifth, because the form could still be saved. Claude calls it a blocker. The
  measurement decided it: some grades can't be chosen.
- **Signing without a connection.** Astra would only say "afgerond" after the server confirms, and wants the rules
  designed first. Claude would let the customer sign, and show "getekend, nog niet verstuurd". This plan does both, in
  that order.
- **Photos.** Claude would send them as soon as they're chosen. Astra wants a full look first, because the customer sees
  them. Not decided. Try it while building 13.

## Known limits

- Claude merged the two reviews. Astra hasn't read this list yet.
- iPhone simulators only. No Android, no VoiceOver, no real phone in the field, and nobody but the reviewers.
- Astra tested on an iPhone SE and 17, Claude on a 13 mini and 17. Claude measured the defect form and repeated the
  signatures in a browser at 375 px, on the web version of the same page.
- Nothing is said about speed: the Mac was overloaded.
- Smaller remarks on looks and words are only in the two reports.
