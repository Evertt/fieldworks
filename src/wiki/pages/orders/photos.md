---
title: Photos of an order
summary: Who adds photos to an order and when, who may delete them, where they show, and how their files are kept and cleaned up.
section: orders
order: 6
status: built
covers: []
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

An order can carry photos: of the fault, the type plate, the work done. Three kinds of people add
them:

- **the customer**, up to five when they report a breakdown in the customer portal (see
  [Orders awaiting acceptance](/wiki/orders/awaiting-acceptance));
- **the engineer**, on site, from the order in their portal, while they work on it (planned, on the
  way or under way);
- **the office**, on the order's page, until the order is invoiced, and in the form of a new order on
  a phone.

The phone or browser shrinks each photo before sending it, so even a large phone photo goes up as
a few hundred KB. Without JavaScript the photos go as they are, up to 10 MB each and 25 MB at once.

## Add photos to a unit or checklist point

On the visit, tap the camera beside a unit or a checklist point. Check **Unit**, choose **Before** or **After** if useful, and add your photos. All photos in this upload get the same details. You can start another upload from a different unit while the first is sending. If an upload fails, correct that selection and try again.

In the iOS engineer app, choose one photo and tap **Read nameplate**. Check the original serial number and model against the plate. You can choose a match from this job for the photo. A unit or checklist point you already chose stays in place. Recognition runs on the device. Only uploading shares the photo.

The caption goes to the customer. Choose **Internal only** for evidence that only the office and the assigned engineers should see. The checklist link and before or after label are always internal. In **Photos**, tap the group heading to return to its source. Use **Edit** on your own photo to change its details or choose **Whole order** to remove the unit. This keeps the original file. Changing the shared caption or who can see a photo clears signatures still being drawn.

If a unit moves to another site, its photos stay with the order for staff. Customers can no longer open them, even on a previously signed order. A fresh PDF omits the photos and captions. This does not change copies already downloaded.

If a unit has exactly one **Before** and one **After** photo at the same checklist point or both without a point, you see them side by side. Shared and internal photos stay separate. Other photos keep their capture order. To separate a pair, edit one photo and set **When** to **No label**. The files stay unchanged.

For a unit with a before or after label, you can copy a suggested caption, edit it and save. Only the saved caption appears on the customer’s report. The suggestion uses the unit’s serial number and the label you chose. It reads no image data and leaves out checklist text.

## Who may delete a photo

- **The office** may delete any photo of an order, at any time.
- **Whoever added a photo** (the engineer, the customer's contact) may delete it, as long as the
  order is still to be done: not once it is completed, invoiced or cancelled. An engineer who is
  taken off the order can no longer delete theirs.
- Nobody else, and nobody in another organization, sees a delete button or gets past the server.

Every photo added, edited or deleted is in the order's activity, with who did it.

## Where photos show

- The order's page in the office, with a photos card that adds and deletes them. Until it has
  photos, **Photos** is under **Add**.
- The engineer's order, with the same card.
- The customer's order page, for shared photos the contact can see.
- A unit's timeline, in every shell: small thumbnails with the order's completion or with the
  photos added; in the engineer portal a scanned unit's orders also count theirs.

A shared unit photo is visible to contacts with access to that site. If the unit moves to another site or leaves the order, the photo becomes internal until reassigned. Photos without a unit, including earlier uploads, require access to the whole order. These rules also apply to thumbnails, direct links and details on the work order. Internal photos stay off the timeline, partner handover and work order.

<TryIt as="engineer" /> <TryIt as="planner" />

<HowItWorks />

**One file per photo.** Every photo is an `order_photo` row (a tenant table whose rows go when
their order is deleted), with who added it (`userId`) and its place among the order's photos. The
file is in the photo store: the `PHOTOS` R2 bucket on Cloudflare, a folder elsewhere (`PHOTOS_DIR`),
under keys that start with the tenant's id. `/photos/<id>` serves a photo only to whoever may read
that photo (`servePhoto()`), and is a 404 for anyone else, also for a tampered id.

**Who may do what** is the access registry's `order_photo` rule: a part of `order`, narrowed for contacts by `sharedOrderPhoto()`. The `order_photo_unit` row records the original site. The optional `checklist_photo` row links the same image to a point. Its change (deleting) is the office's for all of them; engineers and
customers' contacts get a change of their own through `partOf()`'s `changedBy`: of the orders they
read, the photos they added while the order is in `pendingOrderStatuses`. `photosOf()` tells each
page per photo whether the viewer may delete it. Adding goes by the change of `order` (the office,
or the order's engineer) and `mayAddPhotos()` for its status.

**Adding** is `addPhotos`, and **deleting** `deletePhoto`, one form each for every shell
(`forAnyRole`: the registry decides the rest). Adding stores the files first, outside the
transaction (`withStoredPhotos()`), since on Cloudflare a transaction holds every other request;
then the transaction records and logs them. Should it fail, the stored files are deleted again.
The picker (`photo-picker.svelte`) shrinks each photo to 1600 pixels as a JPEG; the server checks
every file again by its bytes (JPEG, PNG or WebP) and its size.

**Clean-up.** Deleting a photo deletes its row in a transaction, then the file once it has
committed. A deleted order [can come back](/wiki/across/undo), so its photos' files stay. Those, and
whatever is missed (a server that stopped in between, a delete that failed), the daily run's
`sweepOrderPhotos()` deletes: files of the tenant that no row points to, a deleted order's kept rows
included, once they're a day old, so a form still being sent keeps its files. Both the folder and
the bucket list their files by a prefix for it.

**Shared with the units' documents.** Storing before the transaction, deleting after it, the sweep
and serving a file are one set of helpers, `#lib/server/files/stored.ts`, which the units'
[documents](/wiki/domains/unit-documents) use too: `withStoredFiles()`, `discardFiles()`,
`sweepFiles()` (by a key prefix and a query of the keys rows point to) and `serveStoredFile()`. The
photos' keys start with `<tenant>/orders/`, the documents' with `<tenant>/equipment/`, so one sweep
never sees the other's files.

**Request sizes.** Workers take 100 MB a request. A Node server of your own (`adapter-node`) takes
`BODY_SIZE_LIMIT`, 512 KB unless set: set it to `26M` (README.md).

- <SourceLink path="src/lib/orders/server/photos.ts" line={203}><code>addPhotosLater()</code></SourceLink>
  and <SourceLink path="src/lib/orders/server/photos.ts" line={255}><code>removeOrderPhoto()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/photos.ts" line={110}><code>withStoredPhotos()</code></SourceLink>
- <SourceLink path="src/lib/server/files/stored.ts" line={90}><code>withStoredFiles()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/photos.ts" line={343}><code>sweepOrderPhotos()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/photos.ts" line={364}><code>servePhoto()</code></SourceLink>
- <SourceLink path="src/lib/server/access/core.ts" line={143}><code>order_photo</code></SourceLink>
- <SourceLink path="src/lib/orders/photos.remote.ts" line={22}><code>addPhotos</code></SourceLink>
  and <SourceLink path="src/lib/orders/photos.remote.ts" line={30}><code>deletePhoto</code></SourceLink>
- <SourceLink path="src/lib/server/db/schema/orders.ts" line={425} symbol="orderPhoto"><code>order_photo</code></SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="Photos" />
