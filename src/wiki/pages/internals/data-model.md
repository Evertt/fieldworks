---
title: The data model
summary: Every table in the database, what it holds, and which tables refer to which.
section: internals
order: 1.5
status: built
covers: []
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DataModel from "#wiki/widgets/data-model/data-model.svelte";
</script>

Every business table belongs to one organization, and its references include that organization, so
records of two companies can never be linked by accident. [Tenancy](/wiki/internals/tenancy) explains
how.

The diagram starts with the main records. Pick another part to see all of its tables, or type a
table's name to go to it.

<DataModel />

<HowItWorks />

The tables, columns and references are read from the newest snapshot of the schema when the wiki is
built, so the diagram shows the database as the code has it. A test fails when a table is in none of
the parts, or has no line that says what it holds.

- The core's tables are in <SourceLink path="src/lib/server/db/schema.ts" />, and a module's in its own
  `server/` folder.
- `tenantTable()` and `tenantRef()` declare a table and its references with the organization in them.
- `pnpm db:generate` writes a migration and the snapshot this diagram reads.

<DocsPointer doc="docs/agents/database.md" />
