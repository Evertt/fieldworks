# Road distances for the Dutch pilot

Use a private, self-managed [Valhalla](https://github.com/valhalla/valhalla) instance for
[B2](field-assistance.md#b2-compare-road-routing-providers-on-real-journeys). It can keep
business locations inside our infrastructure and supports our short server cache.
Leave it disconnected until we have a private deployment and the B4 form. Never point
the app at a public demo. Engineers can still record time and distance manually.

## What we measured

Six car journeys on public roads in Rotterdam, 29 December 2026. We sent the same
two-point POSTs without a departure time to the public
[FOSSGIS Valhalla demo](https://github.com/valhalla/valhalla#demo-server) and to a local
Valhalla 3.9.3 instance. The two entrances are fictional gate pins on real streets in
Spaanse Polder. There are no customer locations or recorded drives in the fixture.

| Journey                                            | Local metres | Hosted metres | Local seconds | Hosted seconds |
| -------------------------------------------------- | -----------: | ------------: | ------------: | -------------: |
| Vasteland → Wilhelminakade                         |        2,341 |         2,341 |           203 |            371 |
| Wilhelminakade → Vasteland                         |        1,690 |         1,690 |           157 |            280 |
| Witte de Withstraat westbound                      |          292 |           292 |            35 |             66 |
| Same pins eastbound                                |          772 |           772 |            86 |            140 |
| From Schuttevaerweg to west gate on Schuttevaerweg |        2,371 |         2,399 |           186 |            318 |
| Same approach to east gate on Vlaardingweg         |        1,911 |         1,911 |           149 |            267 |

Both covered 6/6. Local geometry crossed the Nieuwe Maas on the Erasmusbrug in both
directions. The short westbound route stayed on the one-way street. The reverse took
Westblaak. The two gate approaches ended on different streets and differed by 460 m
locally. Using a single estate pin would have lost that distinction.

Two extra local checks used 09:00 Dutch time on 30 December. Southbound was still
2,341 m and 203 s. A deliberately out-of-coverage point (52.17, 4.47) returned a
plausible 11,644 m with the [default 35 km search](https://valhalla.github.io/valhalla/api/route/api-reference/).
Limiting that search to 250 m at both ends returned error 171 (no road nearby).
Keep the limit even on bigger maps. A wrong road inside 250 m is still possible.

Five distances matched exactly. The largest difference was 28 m (1.2%). Both services
use OpenStreetMap and Valhalla, so this measures agreement and road constraints.
We have no odometer or stopwatch ground truth. The hosted estimates took 63–89% longer
than the local estimates. Keep elapsed time ahead of routing time in B4 and label any
estimate. Before widening the pilot, compare against independently entered distances
and elapsed times on rural, urban and cross-border visits. Exclude accepted suggestions
from that comparison.

## Cost and operating limits

Budget for 1,000 visits with two separate legs each, no hits or retries. That is
2,000 standard route requests. A day ending at the next customer needs fewer.

- **Self-managed Valhalla.** No per-call fee or vendor quota. For a planning assumption
  of €40/month compute and storage, 1,000 visits/month cost €40 per thousand and
  10,000 cost €4 per thousand, excluding staff and bandwidth. Measure capacity and
  price the host before enabling it. Set a separate ingress cap on the routing service.
  The application allows ten concurrent lookups per tenant per router instance and fails fast
  when busy. Node shares one instance per process. Workers create one per request, so a cancelled
  request cannot leave the next one without capacity. The local extract covers Rotterdam
  only. Build the Netherlands and a border buffer, refresh weekly, and check these
  routes before switching graphs. Missing coverage returns unavailable.
- **FOSSGIS hosted demo.** Planet coverage, free for occasional fair-use checks.
  No reserved capacity, service commitment or production cost assumption. Run the
  fixture by hand only, spaced out, and stop on quota errors. Only public test points
  may go there. The operator can see coordinates and network metadata.
- **Stadia Maps hosted Valhalla.** Commercial alternative evaluated from documentation
  only. [Standard routing](https://docs.stadiamaps.com/routing/standard-routing/) uses
  [20 credits per request](https://stadiamaps.com/pricing/). Starter is $20/month for
  1 million credits. These 40,000 credits consume 4% of that pool ($0.80 allocated
  at full utilization, $20 if this is the only usage). Opt-in overage costs $1.20 per
  additional thousand visits at $0.03 per thousand credits. Otherwise the
  [monthly limit](https://docs.stadiamaps.com/upgrading-subscription/) stops requests.
  [Global routing](https://docs.stadiamaps.com/routing/) has roughly weekly updates.
  [EU endpoints](https://docs.stadiamaps.com/eu-gdpr-endpoints/) still send points to
  another operator. Its [privacy policy](https://stadiamaps.com/privacy/privacy-policy/)
  describes about 7–14 days for server logs. The [terms](https://stadiamaps.com/terms-of-service/)
  prohibit server caching and require written permission for competitive benchmarking.
  Do not benchmark or reuse our server cache there. The demo results above say nothing
  about Stadia performance.

## Integration boundary

Use the [route API](https://valhalla.github.io/valhalla/api/route/api-reference/) from the
server. Both Node and Workers can POST JSON. Run the routing engine separately. The
fixture exercised Node against real hosts. A local workerd check with intercepted HTTP
verified concurrent deduplication within each request. Create one router per Worker
request to avoid sharing in-flight I/O between requests. Node can reuse an instance.

Keep the endpoint behind authenticated private ingress, disable request body logging
and avoid public HTTP caches. Only coordinates, mode, optional Dutch departure minute
and fixed options leave the server. No account IDs, tenant keys, names or order details
go into the request. Do not accept endpoint URLs or business flags from a phone.
The adapter reuses up to 256 successful approved business routes for five minutes per
instance, separated by tenant, direction, mode and departure minute. Private points
bypass both maps. Keep them out of the pilot. Only fixed failure categories may be logged.

A timeout after 2.5 seconds, a ferry, zero length, invalid results, no route or a quota
error leaves the field open. Handle same-site visits explicitly in B4. Never substitute
a straight line. The adapter has no status or save call sites in B2. When wiring B4,
test typing and saving during a slow request and discarding late answers.

## Repeat the check

Use an empty scratch directory for the map and tiles. The original
[BBBike Rotterdam extract](https://download.bbbike.org/osm/bbbike/Rotterdam/) had SHA-256
`f5a79add3b3d1472fa2266bcd6b6da99bfe975ba8b4dd1e06159b5ec87ca2f83`.
The download is rolling. Record the new checksum when measuring again.

```sh
curl -fLO https://download.bbbike.org/osm/bbbike/Rotterdam/Rotterdam.osm.pbf
shasum -a 256 Rotterdam.osm.pbf
mkdir tiles
uv run --python 3.12 --with pyvalhalla==3.9.3 valhalla_build_config \
  --mjolnir-tile-dir "$PWD/tiles" --mjolnir-tile-extract "" \
  | sed 's|tcp://\*:8002|tcp://127.0.0.1:18002|' > valhalla.json
uv run --python 3.12 --with pyvalhalla==3.9.3 valhalla_build_tiles -c valhalla.json -j 3 Rotterdam.osm.pbf
uv run --python 3.12 --with pyvalhalla==3.9.3 valhalla_service valhalla.json 1
```

From the project in another terminal, run `pnpm compare:routes local`. For a single
public comparison run `pnpm compare:routes demo`. The [fixture](../../scripts/compare-road-routes.ts)
accepts only these targets, prints metres and seconds and fails on missing results.
Check directionality and gate separation again if numbers change. Stop the local
service with Ctrl+C. Keep the public demo out of automated tests.

Map data and fixture points © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under the Open Database License. Include attribution on the estimate surface in B4.
