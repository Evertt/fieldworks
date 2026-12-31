# Field assistance ideas

These are candidates for a future decision. None is scheduled or enabled. The first
three are of interest, with goods receipt a lower priority. Test with fictional examples
first. Keep every source within the viewer's existing access and separate a suggestion
from the action that saves it.

## A. Repair history for one installation

At the installation, show the engineer a few relevant facts from earlier visits,
with a link from each fact to its work order. Focus on one selected door within the
customer’s site. If the photocell was cleaned and later realigned, show both dates.
Say “no replacement recorded” only within the period and records actually checked.

Try two similar doors at one site, a recurring fault, a later correction and a visit
the engineer cannot open. Can the engineer identify the last attempted fix faster
than by reading previous orders, with no facts crossing between doors?

## B. Ask the manual

Start with the manual the engineer has open. Send that document and one question,
stream the answer, and link to the page that supports it. For “What does E14 mean?”,
check the result against the fault table. If the document doesn't say, make that clear.

A single selectable PDF is a small experiment. Measure time to first useful answer,
accuracy of page references and cost. Try a scanned table, a missing answer and a
different model revision. Defer automatic manual selection, indexing and retrieval
until direct document input has a measured limitation. For safety procedures, take
the reader straight to the manufacturer's instructions.

## C. Quotation draft from accepted follow-up work

Let the office turn an accepted request into an editable quotation. “Replace two
rollers, allow 90 minutes, offer a spare” gives two rollers and 1.5 hours in the base
offer, with one optional roller. Link back to the request. Fieldworks supplies prices,
discounts, taxes and totals. Leave unclear product choices open. Sending remains
an explicit office action.

Check the spare stays out of the base total, a missing duration stays blank and
work already completed is never quoted again.

## D. Packing slip to partial goods receipt

Later, compare a slip photo with an open purchase order. Propose six received out of
ten ordered and leave four outstanding after confirmation. Show the corresponding
slip line for each match. Check mixed packs, duplicate slips and unknown products.
Stock changes only through the usual confirmed receipt.

## Material matching for work reports

The [paired material comparison](field-assistance-evaluation.md#who-should-match-the-parts) found that local
word matching lost 25.8 percentage points on fresh reports requiring materials.
Keep Haiku involved in choosing between safe candidates. Test retrieval of trade
synonyms and product variants before widening the list. Actual correction time
and engineer acceptance remain unmeasured. The
[work report release gate](field-assistance-evaluation.md#conditions-for-a-wider-field-pilot) remains closed.

## Voice notes

An idea of 23 October 2026. Since then an engineer can type or dictate one explanation and get a draft of the work,
the parts and a follow-up from it. On 30 December the keyboard's own dictation was kept instead of a recorder.
[The pilot decisions](field-assistance-pilot.md#c5--keep-keyboard-entry) say what a comparison must show before that
changes. What the recorder would add is a voice note that also works without a connection and can be played back.

### Problem

Engineers write the work record on a phone, often with dirty hands or gloves on. So the notes are
short or missing, and the office calls them to ask what was done. Speaking is quicker than typing.

### Idea

In the engineer portal (`/my`), a microphone button on an order records a voice note. On the
server, **Workers AI** transcribes it (Whisper) and a small model turns the transcript into a draft
of the work record: what was done, the parts used, and any follow-up. The engineer reads the draft,
corrects it and saves it. Nothing is saved that they haven't confirmed.

### Design

#### Recording

- `MediaRecorder` in the browser (Opus in WebM, or AAC on iOS Safari), at most about three minutes.
  A large, thumb-sized button. The recording shows as a waveform with play and delete.
- Recording works offline: the audio stays in IndexedDB until it's uploaded. The
  [service worker plan](service-worker-swr.md) would carry the retry.
- Upload through a `forEngineers` command scoped by `await engineerOrder(ref)`. The audio goes to R2
  (`VOICE_NOTES` bucket) under the tenant and order, and is deleted after N days (an R2 lifecycle
  rule).

#### Understanding

- **Transcription:** Workers AI's Whisper model, in the language of the engineer's locale (nl or en).
  The transcript is kept with the note, so the original words are never lost.
- **Structuring:** a small instruction model with JSON output gets the transcript, the order's units
  and, with the materials module, the tenant's materials list. It returns:
  - the work done (text)
  - the parts used, matched to materials by name, with quantities
  - a follow-up, if one was mentioned ("needs a new pump next visit")
  - the unit it was about, among the order's units

  Like intake, it never invents ids: anything not among the candidates is dropped or shown as free
  text.

- Slow work runs outside the request: the upload returns at once, and the draft arrives through the
  portal's feed of changes once it's ready. A Workflow does transcription then structuring, with
  retries.

#### Confirming

- The draft opens in the work record's form with the suggested fields marked as suggestions. Parts go
  through the materials module's form slot, like parts added by hand.
- Saving goes through the existing work record saves (notes, materials), so the activity log, stock
  movements and the bell work as they do today. The note records that it came from a voice note.
- A follow-up becomes a suggestion to the office: a draft order, or a note on the unit, never a new
  order by itself.

### Open questions

- Keep the audio at all after transcription? It helps when the transcript is wrong, but it's
  personal data. Default: keep it 30 days.
- How good is Whisper on Dutch technical words and brand names in a noisy boiler room? Test it on
  real recordings before building the structuring.
- Is this a module (`voice-notes`) or part of the engineer portal? Probably a module: it costs
  money per minute, so a tenant should be able to switch it off.

### Steps

1. Record and upload, with the audio playable on the order (office and portal). No AI yet. This is
   useful by itself.
2. Transcription, shown as the note's text.
3. Structuring into a draft of the work record.
4. Parts matched to materials (with the materials module).

### Tests

- Server specs with a stubbed model: an engineer can't upload to another engineer's order, nor
  North's engineer to South's; made-up material ids are dropped.
- E2e in the engineer portal: upload a fixture audio file, see the draft (stubbed model), confirm it
  and find the note in the office.
