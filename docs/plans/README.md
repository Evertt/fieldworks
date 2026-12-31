# Plans

What we still want to build, and the plans of built parts that explain a choice the code can't show. How the app works now
is in [the guides](../agents/) and in the wiki.

A plan that's finished is removed: its rules move to the guides, and what's left to wish for to
[the wishes](wishes.md). Git keeps the rest. In December 2026 that was done for 82 files at once.

## Still to build

| Plan                                                             | What's in it                                                                                        |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [wishes.md](wishes.md)                                           | The backlog: every wish that has no plan of its own, and which plans hold the others                |
| [architecture-recommendation.md](architecture-recommendation.md) | Five steps towards the first real company, two of them done, and the bugs the December review found |
| [mobile-ux.md](mobile-ux.md)                                     | The phone apps, from a defect to its repair. Partly built                                           |
| [ui-consistency.md](ui-consistency.md)                           | One look for every page. Partly built                                                               |
| [undo.md](undo.md)                                               | Undo and Recently deleted, how they work, and what they don't cover yet                             |
| [module-dependencies.md](module-dependencies.md)                 | What the module system can't do yet: roles of a module, the engineer portal as a module             |
| [field-assistance-ideas.md](field-assistance-ideas.md)           | Ideas for helping an engineer, voice notes among them                                               |
| [email-to-order.md](email-to-order.md)                           | Orders from email. An idea                                                                          |
| [bug-recorder.md](bug-recorder.md)                               | Recording what happened before a bug                                                                |

## Replacing My24Service

| Document                                   | What's in it                                              |
| ------------------------------------------ | --------------------------------------------------------- |
| [parity.md](my24service/parity.md)         | What My24Service does, and what Fieldworks doesn't do yet |
| [import.md](my24service/import.md)         | Moving a company's data over                              |
| [schema-map.md](my24service/schema-map.md) | Where each of its fields goes                             |
| [offline.md](my24service/offline.md)       | Working without a connection                              |
| [try.md](my24service/try.md)               | Trying the whole loop on your own computer                |

## Built, and kept for the reasons

| Plan                                                             | What's in it                                                         |
| ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| [shltr-domain.md](shltr-domain.md)                               | SHLTR's domain, the decisions, and the open questions for the client |
| [shltr-style.md](shltr-style.md)                                 | How the Lagoon theme follows SHLTR's mockup                          |
| [field-assistance.md](field-assistance.md)                       | Helping an engineer during a visit                                   |
| [field-assistance-routing.md](field-assistance-routing.md)       | Travel times and routes                                              |
| [field-assistance-pilot.md](field-assistance-pilot.md)           | What we decided about it, and the pilot on staging                   |
| [field-assistance-evaluation.md](field-assistance-evaluation.md) | How good its suggestions are                                         |
| [permissions.md](permissions.md)                                 | One way to ask who may read or change a record                       |
| [cloudflare.md](cloudflare.md)                                   | The app on Cloudflare, with its database in one Durable Object       |
| [service-worker-swr.md](service-worker-swr.md)                   | Pages that open at once with the last answer                         |
| [white-label.md](white-label.md)                                 | An app and a server per brand                                        |
| [wiki.md](wiki.md), [wiki-dutch.md](wiki-dutch.md)               | The public wiki, and its Dutch pages                                 |

## Decisions that have no plan any more

- **No `src/features/`.** The core domains depend on each other too much for feature folders to have real boundaries. Each has
  a folder in `src/lib/`, split by feature, and `src/routes` holds route files only.
- **Optional modules are self-contained folders**, and core never imports one.
- **A list's query is a typed object**, made from one definition per list. The URL is only its spelling.
- **Long remote files are split by responsibility**, without re-exports, because a remote function is known by its file.
