---
title: What happens when you save
summary: The path of one change, from the form to the gate, the handler, the database and everyone else who has the record open.
section: internals
order: 2.5
status: built
covers: []
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import OneChange from "#wiki/widgets/one-change/one-change.svelte";
</script>

Every form and button in Fieldworks follows the same path. So each change is checked, logged, and
shown to everyone who has the record open, whoever wrote the page.

Read the diagram from top to bottom. A dashed arrow is an answer, or news that follows by itself.
Click an underlined word to read more about it.

<OneChange />

If anything on the way says no, nothing is saved: the gate refuses before the handler runs, and a
handler that refuses takes its whole transaction back.

<HowItWorks />

- **The gate** is the set a remote function is made with. See
  [Remote-function gates](/wiki/internals/gates).
- **The record** is looked up within the organization, and the
  [access registry](/wiki/internals/permissions) says whether this person may change it.
- **The change and its log entry** share one `db.transaction`. `recordActivity()` writes the entry
  after the change, so a rolled-back change logs nothing. See
  [Activity log](/wiki/across/activity-log).
- **The announcement** waits for the commit. The feed of each shell passes it on to the tabs that may
  hear it. See [Live updates](/wiki/across/live-updates).
- **Mail and other calls outside** wait for the commit too: a transaction holds up everyone else's
  requests. See <SourceLink path="src/lib/server/db/serialize.ts" />.

<DocsPointer doc="docs/agents/tenancy.md" />
