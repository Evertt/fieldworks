---
title: Roles and shells
summary: Who uses Fieldworks, the three shells they work in, and what each role can do there.
section: start
order: 2
status: built
covers: [shell:office, shell:engineer, shell:customer]
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import RoleSwitcher from "#wiki/widgets/role-switcher/role-switcher.svelte";
</script>

Fieldworks has one app but three **shells**: the office app, the engineer portal and the customer
portal. A person works in one of them, chosen by their role in the organization. Each shell has
its own pages, its own menu and its own limits on what it shows.

<RoleSwitcher />

## The office app

For the people who run the company: planners, and the owners and admins who also manage the
organization. It starts at `/`, the dashboard, and has the whole company in it:

- **Orders**: the list, the order page, the form. Create an order, give it a status, plan it
  (an engineer, a day, a time), and accept or reject the breakdowns customers report. A badge on
  Orders counts the reports still waiting.
- **Customers, Equipment and Engineers**: the records, with their sites, units and locations.
- **Activity**: the log of who changed what.
- **Modules**: what the organization has switched on, such as Schedule or Invoicing, each with its
  own entry in the menu.
- **Settings**, for owners and admins only: members, invitations, order types, equipment
  categories, which modules are on, and [Recently deleted](/wiki/across/undo).

Under **Settings → Depots**, an owner or admin can add an office or workshop that engineers
can choose as a starting point or destination. Enter a name, the address and the coordinates
of the entrance. Check the pin on the map and confirm it when saving. The office and engineers
can see these depots. The billing address stays separate.

The [search](/wiki/across/search) at the top of every page finds any of it. The menu under your name, at the foot of
the sidebar, has your account and the language, theme and mode.

Roles in the office: `owner` and `admin` (the managers) and `member`. A member does everything
above except the settings.

On a phone there's a smaller set of pages for them, at `/planner`: **To do** (reports to accept, orders
to plan, and what's left of earlier days), **Day** (who does what), **Orders** (find any of them),
**Customers** and **More**. An
order opens to accept or plan it and to call the engineer or the customer, and **New order**, on To do and
on a customer's page, makes one in four steps. Day shows the whole day, even for a team with more than 50 visits. A visit appears under the lead and each colleague. The month counts it once. Reopen the planning dialog if someone changed the order while it was open.

A new order asks one thing at a time: **Contact** (the customer and their site), **Order** (what kind of
work, and when), **Work** (what needs doing, on which units) and **Extra** (the engineer, photos and
remarks). What follows from an answer is filled in: a customer's only site, its address and contact,
a time on the chosen day, and the last day. The browser's back button, or a swipe, goes a step back. The office's own
form is in the same steps on a phone.

In the planner, **New order** opens a fresh form immediately. To finish a draft instead, open
**Unfinished orders** and choose **Resume**. **Discard draft**
removes it. Drafts are available while the planner stays open. Choose the photos again when you return.
If you lose the connection while creating an order, retry with the same details. If the order has
already been created, you get its number back. **Open order again** retries the details page.

**More** leads to everything else in the office: each section of its menu, the scanner for QR codes and, for owners
and admins, the settings. From an order or a customer there, **Everything about this order** (or
**customer**) opens its full page in the office.

## The mobile app

One iPhone app has the pages for a phone: who signs in decides whether it opens the engineer portal,
the customer portal or the planner's pages. The office's pages are in it too, under the planner's **More** tab,
and the tabs stay at the foot of the screen there. Printing, saving the hours as a spreadsheet,
reporting a bug and this wiki need a browser; an invoice opens as a PDF. The engineer's own pages are
still for who is linked to an engineer: an owner who also does jobs links their own account on the
engineer's page.

The app goes about as a phone's own apps do. A swipe from the left edge (on Android, the back
gesture) goes back a page, pulling a page down refreshes it, and a form comes up from the foot of the
screen and closes when it's pulled down. The bars make room while you scroll down (on Android they
slide away, on an iPhone they shrink), and are back once you scroll up. On an iPhone its bars are frosted glass, on Android they
look like Android's own. An engineer's order is shorter there than in a browser: its main button stays
at the foot of the screen, and its time, materials, photos, chat and notes each open as a page of
their own. Check the names, draw both signatures on the same screen and choose **Complete job**.

## The engineer portal

For field engineers, on a phone: a phone app, with buttons, rows and fields as large as a thumb
needs. On a desk's screen it shows inside a phone, as the engineer sees it. It starts at `/my`: the
orders planned for the engineer, by day, and the recent ones. An order opens to what the engineer needs on site: the job, the units, the
site and its access notes, the customer's contact with call and email buttons. The tabs at the foot
of the screen are **My work**, the pages of the modules the organization has (**Trips**, **Hours**)
and **Scan**.

At the top of an open job, tap the contact to call or the meeting site for directions. The order's
contact details take precedence over the customer's. If the job covers several sites, the shortcut
needs a meeting site. Access instructions come from that site's own notes. Dispatch can confirm
parts are ready in the planning notes. Stock levels alone tell you nothing about collection.

When there's room, tap a dated checklist rejection to open the earlier order for the same
unit. Current instructions take priority. The crew sees this summary while assigned to the open
job. It stays out of the customer portal, emails and PDFs. The installed app may show a copy of an
order you opened for up to a week offline. Check when it was saved before relying on it.

In synthetic tests, **Prioritize earlier findings** appears when more rejections compete for the remaining space. The test service chooses among numbered findings. The app supplies their original text, dates, serial numbers and links. Choose **Show original briefing** to return to the first suggestions. If the selection takes too long, the briefing stays in view. If the evidence changes during selection, the app requests a fresh copy.

On a scheduled order the engineer taps **On my way** when they set out, which the customer reads
in their portal and is told of; then they start the job (or start it at once), register their time, adds notes and photos, and completes it: the customer
signs on the screen (or the engineer notes why they can't), and so does the engineer. Scanning a unit's or a place's QR code opens it in
this portal, with the engineer's open orders for it, a unit also with its manuals and documents
to open on the spot and its timeline (see [A unit's timeline](/wiki/domains/unit-timeline)): with the phone's camera, or with the **Scan** tab,
which reads the code in the app.

An engineer sees only the orders assigned to them. The role is `engineer`, and the account is
linked to an engineer's record by an owner or admin, on the engineer's page.

## The customer portal

For the customer's own contacts, on a phone: a phone app like the engineer portal, shown inside a
phone on a desk's screen. Each page has a bar at the top in the organization's colour, with the
page's title, what it's about (a unit, an order's number), a back arrow and the bell, and a tab bar
at the foot: Home, Orders, Scan, Equipment and More. More holds the organization's modules' pages
(energy, the parts shop, the partner bonus), the language and appearance, switching organization, and signing out.

Home is `/portal`: a button to report a breakdown, the customer's open orders (also those not
accepted yet) and their latest finished work. Besides that, pages for their orders, units and
locations, as lists of rows to tap. An order's page follows it on a timeline: received,
an engineer scheduled, the engineer on the way, resolved (or rejected, with the reason). The bell
in the header tells each change of their orders, and the contact who reported a breakdown also
gets an email per change, in the language they reported it in.

The calendar at the top of Orders shows a month, with a mark on the days someone comes. Tap a day to see
its visits.

A row on Home, **All sites**, opens `/portal/sites`: every site the contact follows in one view,
live, worst first, so a head office sees at a glance where a fault is open, an engineer is on the
way or a unit is critical (see [All sites](/wiki/domains/sites-overview)). Each site has its page
with its units and open work, and its printable maintenance report (see
[Site report](/wiki/domains/site-report)).

Scanning a unit's QR code, with the phone's camera or the Scan tab, opens the unit's page: a card
with what it is and where, its status, and what the organization's modules add (its condition as a badge, its
inspection status and the day of its last maintenance), then a big Report a breakdown button with
the unit filled in, then a link to its manuals and documents, with how many there are (see
[Manuals and documents](/wiki/domains/unit-documents)), then what's happening with it: today's
figures and its timeline (see [A unit's timeline](/wiki/domains/unit-timeline)). Scanning a location's
code opens Report a breakdown with the location's units to choose from. The Scan tab opens only
the codes of this app; another code, it says, isn't one of ours. Without a camera, or with the
camera refused, it offers to type the serial number under the code instead.

Reporting a breakdown asks what's going on (door won't close, damage, noise or other), what's
wrong, how urgent it is (the top urgency reads "standstill" here, where the office says "urgent")
and takes up to five photos, which the phone shrinks before sending. The kind and the urgency are
large chips, the photos square tiles with a "+" to add one, and the send button stays at the foot
of the screen. A unit already known (scanned, or reported from its page) is named under the
title. The order's page shows them
again, to the contact and to the office, with those the engineer or the office add later (see
[Photos of an order](/wiki/orders/photos)).

A contact sees only their own customer's records, and, if the office invited them for some sites
only, only those sites'. They don't see the engineers' notes; of an engineer they see the first
name. The role is `customer`; an owner or admin invites a contact from the customer's page,
under Portal access.

## Your account

Everyone has **Your account** in their menu, whatever their role: their name, and their password. Changing
it signs you out everywhere else. **Forgot your password?** on the sign-in page mails a link to choose
a new one. The link works once for an hour. Each account gets up to three requests per hour. A successful reset invalidates all links and signs you out on every device.

## More than one organization

Someone in several organizations works in one at a time, and may have another role in each, so
switching can bring them to another shell. In the office, the organization's name at the top of the
sidebar opens the list. On the phone pages, **Switch organization** is in the menu at the top right,
and in the customer portal it's on the More tab. Who has one organization doesn't see it there.

## And a fourth place: /ops

Developers have a small area at `/ops` for reading the bug reports people record, and for
restoring any organization's deleted records or deleting them for good. **Organizations** lists the companies here with how much
they use it, and adds one: its owner gets an invitation by mail. It isn't a tenant's shell
and isn't in `shells.ts`; only the emails listed in `DEVELOPER_EMAILS` get in.

Until someone joins, you can resend the owner's invitation from the overview. This replaces the old link. If delivery fails, the organization stays in the list. Check the mail setup and resend.

<HowItWorks />

One file knows the shells: `src/lib/auth/shells.ts`. Each shell has a `name`, a `home` (where its
members start, and where the guard sends them back to from a page that isn't theirs) and
`owns(routeId)` (which pages are theirs, by SvelteKit's route id, so a module's pages in the same
route group count).

| Shell      | `home`    | Owns                                                                        |
| ---------- | --------- | --------------------------------------------------------------------------- |
| `office`   | `/`       | every route but the customer portal (an office member may look at `/my`)    |
| `engineer` | `/my`     | the `(mobile)/(engineer)` route group, and the QR codes' links `/q/[token]` |
| `customer` | `/portal` | the `(mobile)/(customer)` route group, and the QR codes' links              |

**Which shell a member gets** is `shellOf(roles)`, from their roles in the current organization:
a member whose only team role is `engineer` gets the engineer portal, one whose only role is
`customer` gets the customer portal, anyone else the office. Someone with an office role as well as
`engineer` works in the office.

**The guard** is `handleGuard` in `hooks.server.ts`. On every page request of a signed-in user it
asks `shellOf(roles).owns(routeId)` and redirects to the shell's `home` if the page isn't theirs.
Signed out, the visitor goes to the login page and back. `/wiki` is public and left alone.

The guard only decides which page you may open. What you may read is decided again on the server,
by the gate every remote function is made with (`forMembers`, `forEngineers`, `forCustomers`, …)
and by the access registry, so a customer who guesses an order number of another customer gets a
404 whichever page they ask from.

**Engineers, customers and planners share one phone layout.** A planner uses office permissions.
The three layouts under `(mobile)` use the same `<PhoneShell>`. On a wide screen with a mouse,
each page appears in a phone frame. On a phone, it fills the screen. The
frame's root has `data-touch`, which the tap sizes read: the kit's controls, by their `data-slot`,
get 44 px buttons, rows and menu items, 48 px chips and fields with 16 px text (a phone zooms into
smaller), and labels over fields in small capitals. The office has no `data-touch` and keeps its
denser sizes, but in the mobile app, which has it on every page. Each page gives its `<AppBar>` a title and, when needed, a link back.
The role layout supplies the tabs and controls and keeps listening for notifications across page
changes. The full-screen scanner has its own title and close button. The scanner reads codes with the browser's `BarcodeDetector`, or the `barcode-detector`
package where there's none, and opens only the app's own `/q/<token>` links.

The demo accounts are the same split: Jan is a member (office), Lev is an engineer, Marieke a
customer's contact.

- <SourceLink path="src/lib/auth/shells.ts" line={31}><code>shells</code> and <code>shellOf()</code></SourceLink>
- <SourceLink path="src/lib/auth/roles.ts">the roles</SourceLink>, with <code>isFieldEngineer()</code> and
  <code>isCustomerContact()</code>
- <SourceLink path="src/hooks.server.ts" line={171}><code>handleGuard</code></SourceLink>
- <SourceLink path="src/wiki/widgets/role-switcher/roles.ts">the cards above</SourceLink>
- <SourceLink path="src/lib/shells/phone-shell.svelte">the shared phone layout</SourceLink>
- <SourceLink path="src/lib/shells/phone-frame.svelte">the phone frame</SourceLink> and
  <SourceLink path="src/lib/themes/touch.css">the tap sizes</SourceLink>
- <SourceLink path="src/routes/qr-scanner.ts" line={14}><code>scannedPath()</code></SourceLink>, what the scanner opens

<DocsPointer doc="docs/agents/tenancy.md" section="Tenancy" />
