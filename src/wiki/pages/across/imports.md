---
title: Import CSV
summary: Preview a spreadsheet of customers, sites, equipment or materials before saving it.
section: across
order: 30
status: built
covers: []
---

Managers open **Settings → Import CSV**. Copy the column names shown there into the first row. Save up to 500 rows as UTF-8 CSV (300 kB), separated by commas or semicolons. Quote values containing the separator. Double a quote inside a quoted value.

## Matching records

- Customers match by code. Supply the name, site, city and country. Repeat identical customer details for each different site name. The first row supplies the customer's city and country. A new site name adds a site.
- Equipment matches by serial in uppercase. Give the exact customer code and site name, manufacturer, model, category and installation day in `YYYY-MM-DD`. New categories are created. Move units in the app before importing.
- With materials enabled, supply SKU, name, unit (`pcs`, `m`, `kg`, `l`) and price in euros. Stock stays unchanged and starts at zero.

## Confirming

Review the line numbers and proposed changes. Blank cells clear the corresponding fields. Omitted records stay as they are. Correct errors in the file and preview again. Confirmation rechecks every row and saves all changes and activity together.
