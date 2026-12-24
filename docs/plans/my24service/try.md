# Try it: from a malfunction to a signed job

Everything runs on this Mac, on made-up data in `.trial/`. Your own `local.db` isn't touched, and no
mail leaves the machine (what would be sent is printed in the terminal).

## Start

With a simulator open (Xcode, Open Developer Tool, Simulator):

```bash
pnpm trial --app
```

It makes the data the first time, builds the server and the app, and opens the app. The office is at
<http://localhost:4310>. Later: `pnpm trial --no-build` to go on, `--fresh` to start over. Stop it with
Ctrl-C.

For Android, with an emulator or a phone connected and the server running:

```bash
MOBILE_BACKEND=http://localhost:4310 pnpm mobile:android
```

The sign-in page has a button per role; no password needed. In the app, **View as** (under More, or
the ⋮ at the top) switches between them.

## The workflow

1. **App, as Customer**: report a malfunction, on a unit of yours. It shows as received.
2. **Browser, as Planner**: the badge at Orders counts it. Open it, look at the proposal, and
   **Accept** it with an engineer (Lev Hoekstra, who the app's Engineer button signs in as), today
   and a time. Or do this in the app, as Planner.
3. **App, as Engineer**: the bell has it, and it's under My work. **On my way**, then **Start job**.
4. **Register time**: when you started and ended, travel, distance, extra work.
5. **Materials**: take a part; it comes from Lev's own van.
6. **Complete job**: the customer signs on the screen, and so does the engineer.
7. **App, as Customer**, and the browser: both see it done, with the work order.

## More to try

- **Quotations** (browser, then the app as Customer, under More): send one, choose an extra, sign.
  It becomes an order.
- **Purchasing**: what runs low, order it, receive half of it, and what the materials brought in.
- **The calendar** in the app: at the top of the customer's Orders, and under the date on the planner's
  Day.
- **Messages** on an order, between the office and the engineer.
- **Forgot your password?** on the sign-in page: the mail with the link is in the terminal.
- **Settings, Automations**: your own statuses, and a mail or alert that follows from them.
- **Hours and leave**, **Statistics** (on the Orders page), **Import** (in Settings).
- **Trips**: a round of visits that engineers sign up for; one is waiting for a crew.
- **Yearly budget**: on the Customers page and on a customer, what the year is expected to cost.
- **Buildings and places**: on a customer, open a place for its units, documents and QR label.
- **Account managers**: choose one on a customer, then tick **My customers** in the list.
- **Partners**: sign in as Fieldworks Noord's owner to see the other side of a shared order.

What's covered and what isn't: [parity.md](parity.md). Moving a tenant over: [import.md](import.md).
