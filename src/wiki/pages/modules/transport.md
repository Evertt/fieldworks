---
title: Transport
summary: Transport and warehouse (TMS/WMS) for a haulier with a depot, with AI order intake, trip planning whose load proposals fixed rules check, and warehouse scanning.
section: modules
order: 12
status: partly built
covers: [module:transport]
---

Transport is a transport management and warehouse system for a haulier with its own depot: the
demo is AMEX Logistics at Depot Lelystad. It reads order emails with AI, plans trips per driver
and vehicle, scans pallets in and out of the depot, and keeps a dossier per trip. One rule runs
through all of it: AI proposes, the planner decides. Its sidebar entry sits after the Dashboard.

## What it adds

- **Order intake** at `/transport/intake`. Paste a customer's order email and click "Read with
  AI". Claude reads it into a draft order: customer, reference, pallets, pickup and delivery with
  their dates and times. A field the email doesn't give stays empty and is marked missing; the
  model never fills one in. The planner checks the draft, fills in what's missing and creates the
  trip.
- **Trip planning** at `/transport/planning`. The day's figures, a timeline per driver with the
  trips as bars, the trips without a driver, and the selected trip's detail with its stops. "Make
  load proposals" proposes a driver and vehicle for each trip without one. Each proposal shows the
  checks it passed and the drivers it passed over, with why; the planner approves each on its own.
- **Warehouse** at `/transport/warehouse`. Inbound, putaway and picking, each with guided scan
  steps in a fixed order (dock, pallet, check; pallet, location, check). A hand scanner types into
  the field like a keyboard. The stock per zone, the locations, and a live log of every scan,
  refused ones too.
- **Overview and dossiers** at `/transport` and `/transport/dossiers`: today's figures, the
  vehicles and the warehouse's capacity; per trip whether the own fleet or a charter drives it,
  its CO2 estimate, and the week's revenue per department.
- **The driver's app** at `/transport/driver`, in the engineer portal: today's stops in order,
  "Arrived", and a proof of delivery with the receiver's name and signature.

## The rules that decide

- A trip's pallets fit its vehicle, never more than 33 pallet places.
- A driver and a vehicle are on one trip at a time.
- A driver whose certificate (code 95) has expired drives nothing.
- A pallet is in one place: a dock, a location, or gone with a trip; a location holds one pallet.

The same code makes a proposal and checks the planner's approval, so a proposal the rules refuse
can't be approved. Every change is logged in the activity log.

## Not built yet

The Exact Online link, documents per dossier, purchase invoices, telematics and live vehicle
positions are not built. The weekly report isn't exported yet.

## For developers

The rules are pure and tested apart from the screens: `planning.ts` (assignments and proposals),
`warehouse.ts` (scans) and `intake.ts` (the draft and the plain patterns used without an AI key).
The services in `server/` apply them in transactions with `recordActivity()`. The AI intake is
`server/intake.ts`: Claude Haiku with structured output, the email treated as data, never
instructions. The demo tenant is seeded in `src/lib/server/db/seed/amex/` and the module's
`server/seed.ts`.
