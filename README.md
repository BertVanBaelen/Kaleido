# Kaleido — product analysis

Kaleido is a single-owner, installable daily journal for iPhone and Android. The owner records how each category went, then looks back through a calendar where difficult days stand out. The application runs on Home Assistant OS as an add-on. A Cloudflare Tunnel routes a dedicated HTTPS subdomain to the add-on's configurable HAOS host port.

| Document | Purpose |
| --- | --- |
| [Product and mobile UX](docs/product-and-ux.md) | Scope, twelve reference screens, mobile behavior and accessibility |
| [Business rules](docs/business-rules.md) | Domain model, recording rules, calendar, reminders and test examples |
| [Architecture and technology](docs/architecture.md) | Stack comparison, HAOS deployment, account security, offline synchronization and operations |
| [Development phases](docs/development-phases.md) | Dependencies, release boundaries, exit criteria and outstanding decisions |

**Status:** analysis only. These documents distinguish supplied requirements and confirmed choices from proposed rules. No application, add-on, or infrastructure code is included.

**Reference material:** the supplied analysis and final HTML mockup. The mockup is a visual reference, not an executable specification. It sometimes exposes exploratory controls or example behavior that the written analysis explicitly rejects. The source artifacts and their example journal notes are not included in this public documentation.
