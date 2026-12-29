# Travel coverage in the synthetic demo

This is a rehearsal for [B1](field-assistance.md#b1-give-a-route-a-real-destination).
It measures synthetic demo records only. Pilot coverage remains unknown.

## Snapshot

One visit here means one open, scheduled order with a primary engineer. Count it once
across days and crew members. The 339 visits span the entire demo schedule.

| Measure                                       | Visits | Share |
| --------------------------------------------- | -----: | ----: |
| Explicitly chosen meeting site                |      0 |    0% |
| Single candidate, including explicit choices  |    327 | 96.5% |
| Candidate with coordinates in range           |    301 | 88.8% |
| Confirmed site with coordinates in range      |      0 |    0% |
| Candidate with a missing or invalid pin       |     26 |  7.7% |
| Ambiguous site                                |     12 |  3.5% |
| Candidate address updated in the last 30 days |      0 |    0% |
| Departure recorded by the primary engineer    |      0 |    0% |
| Origin evidence upper bound                   |      0 |    0% |
| Both endpoints upper bound                    |      0 |    0% |

Only an explicit `order_site` counts as confirmation. Otherwise a single distinct unit site,
or the customer's sole site when there are no unit sites, is a candidate for review.
Multiple alternatives stay ambiguous. No site at all would be unclassified.
Coordinates in range say nothing about accuracy. The address count uses effective
site updates in the activity log, so it cannot detect an unlogged change.

The demo schema has no explicit, linked origin. A billing address, a free-text trip stop
or a scheduled predecessor cannot establish one. Inferring a prior stop would at least
require this engineer's own departure. We checked all effective departures, even those
on a different day. There were none for these open visits, nor for the separate 3,258
completed or invoiced orders. Both the possible origin count and the intersection with
confirmed pins are therefore bounded above by zero for this evidence source.
A departure alone cannot establish an origin. If any appear, check the local visit day,
prior completed work and conflicting evidence before reporting coverage. Actual origins
and the fraction of routes usable in the field remain unknown.

## Repeat the count

Run the SQL with `sqlite3 -readonly -header -column demo.db` on a seeded demo copy.
It returns one row for open orders (0) and one for completed or invoiced orders (1) across the demo organizations. Seed dates and subsequent
edits can change the counts.

```sql
WITH visits AS (
  SELECT o.organization_id AS org, o.id, o.customer_id, e.user_id,
         o.status IN ('completed', 'invoiced') AS historical,
         chosen.site_id AS confirmed,
         count(DISTINCT u.site_id) AS unit_sites, min(u.site_id) AS unit_site
  FROM "order" o
  JOIN engineer e ON e.organization_id = o.organization_id AND e.id = o.engineer_id
  LEFT JOIN order_site chosen ON chosen.organization_id = o.organization_id AND chosen.order_id = o.id
  LEFT JOIN order_unit ou ON ou.organization_id = o.organization_id AND ou.order_id = o.id
  LEFT JOIN equipment u ON u.organization_id = ou.organization_id AND u.id = ou.equipment_id
  WHERE o.status IN ('scheduled', 'on_the_way', 'in_progress', 'completed', 'invoiced')
    AND o.scheduled_for IS NOT NULL
  GROUP BY o.organization_id, o.id
), customers AS (
  SELECT organization_id AS org, customer_id, count(*) AS sites, min(id) AS sole_site
  FROM customer_site GROUP BY organization_id, customer_id
), destinations AS (
  SELECT v.*,
         CASE WHEN confirmed IS NOT NULL THEN confirmed
              WHEN unit_sites = 1 THEN unit_site
              WHEN unit_sites = 0 AND sites = 1 THEN sole_site END AS candidate,
         confirmed IS NULL AND (unit_sites > 1 OR (unit_sites = 0 AND sites > 1)) AS ambiguous
  FROM visits v LEFT JOIN customers USING (org, customer_id)
), coverage AS (
  SELECT d.*, s.latitude BETWEEN -90 AND 90 AND s.longitude BETWEEN -180 AND 180 AS pin,
         EXISTS (
           SELECT 1 FROM activity a
           WHERE a.organization_id = d.org AND a.subject_type = 'site'
             AND a.subject_id = CAST(d.candidate AS TEXT) AND a.undone_at IS NULL
             AND a.created_at BETWEEN unixepoch('now', '-30 days') AND unixepoch('now')
             AND a.action = 'updated'
             AND EXISTS (SELECT 1 FROM json_each(a.changes)
                         WHERE key IN ('address', 'city', 'postalCode', 'country'))
         ) AS moved,
         EXISTS (
           SELECT 1 FROM activity a
           WHERE a.organization_id = d.org AND a.subject_type = 'order'
             AND a.subject_id = CAST(d.id AS TEXT) AND a.undone_at IS NULL
             AND a.action = 'departed' AND a.user_id = d.user_id
         ) AS own_departure
  FROM destinations d
  LEFT JOIN customer_site s ON s.organization_id = d.org AND s.id = d.candidate
)
SELECT historical, count(*) AS visits, count(confirmed) AS confirmed, count(candidate) AS candidates,
       count(*) FILTER (WHERE pin) AS pinned,
       count(*) FILTER (WHERE confirmed IS NOT NULL AND pin) AS confirmed_pinned,
       count(*) FILTER (WHERE candidate IS NOT NULL AND pin IS NOT TRUE) AS missing_pin,
       count(*) FILTER (WHERE ambiguous) AS ambiguous_sites,
       count(*) FILTER (WHERE moved) AS recent_changes,
       count(*) FILTER (WHERE own_departure) AS own_departures,
       count(*) FILTER (WHERE confirmed IS NOT NULL AND pin AND own_departure) AS both_upper_bound
FROM coverage GROUP BY historical ORDER BY historical;
```
