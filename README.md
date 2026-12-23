# Kaleido

Kaleido is an installable daily journal for iPhone and Android. The owner records how each category went, then looks back through a calendar where difficult days stand out. The journal is stored per user and each user reaches only their own records; only the owner and the addresses listed in the add-on options can sign in. The application runs on Home Assistant OS as an add-on. A Cloudflare Tunnel routes a dedicated HTTPS subdomain to the add-on's configurable HAOS host port.

| Document                                            | Purpose                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [Product and mobile UX](docs/product-and-ux.md)     | Scope, twelve reference screens, mobile behavior and accessibility                          |
| [Business rules](docs/business-rules.md)            | Domain model, recording rules, calendar, reminders and test examples                        |
| [Architecture and technology](docs/architecture.md) | Stack comparison, HAOS deployment, account security, offline synchronization and operations |
| [Development phases](docs/development-phases.md)    | Dependencies, release boundaries, exit criteria and outstanding decisions                   |

**Status:** the add-on provides the installable app shell with email-code sign-in, one light look (Whimsy, without dark mode or palettes), Dutch and English, and the online journal: first-run templates, categories and statuses, logging with category and day notes, and the category calendar. Logging works offline and on several devices, and each category can have a reminder and shows insights once there are enough logs. Several people can each have their own journal, sign in with a passkey, export it and erase it. Application features follow the [development phases](docs/development-phases.md). The analysis documents distinguish supplied requirements and confirmed choices from proposed rules.

| Repository file                    | Purpose                                                       |
| ---------------------------------- | ------------------------------------------------------------- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Local setup, pull request workflow, checks and release flow   |
| [kaleido/DOCS.md](kaleido/DOCS.md) | Add-on installation, port and Cloudflare Tunnel configuration |
| [SECURITY.md](SECURITY.md)         | Reporting vulnerabilities privately                           |

## Local development

Build, then start the server with a local options file and data directory:

```powershell
npx -y pnpm@12.29.0 install
npx -y pnpm@12.29.0 build
New-Item -ItemType Directory -Force data | Out-Null
'{"owner_email":"owner@example.com"}' | Set-Content data\options.json
$env:KALEIDO_OPTIONS_FILE = "$PWD\data\options.json"
$env:KALEIDO_DATA_DIR = "$PWD\data"
$env:PORT = "8099"
$env:KALEIDO_DEV_MAILER = "log"
node app\server\dist\main.js
```

| Variable               | Meaning                                                                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `KALEIDO_OPTIONS_FILE` | JSON file with the add-on options (default `/data/options.json`)                                                                                |
| `KALEIDO_DATA_DIR`     | Directory for the SQLite database `kaleido.db`, created if missing (default `/data`)                                                            |
| `KALEIDO_BACKUP_DIR`   | Directory for the daily copies and `restore.db` (default `backups` in the data directory; `/config` in the add-on)                              |
| `PORT`                 | HTTP port (default `8099`)                                                                                                                      |
| `KALEIDO_DEV_MAILER`   | `log` prints sign-in codes to the console instead of emailing them and defaults `public_url` to `http://localhost:PORT`. Ignored in production. |

Open `http://localhost:8099` and sign in with the owner address; the code appears in the server output.

**Reference material:** the supplied analysis and final HTML mockup. The mockup is a visual reference, not an executable specification. It sometimes exposes exploratory controls or example behavior that the written analysis explicitly rejects. The source artifacts and their example journal notes are not included in this public documentation.
