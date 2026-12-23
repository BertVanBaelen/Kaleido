# Kaleido

Personal daily journal, installed on your phone as an app (PWA). This add-on serves both the app and its API.

> Development preview: logging works offline and on several devices, with a reminder per category. Export, account deletion and Kaleido's own daily backups come later.

## Installation

1. In Home Assistant, open **Settings → Add-ons → Add-on store → ⋮ → Repositories** and add `https://github.com/BertVanBaelen/Kaleido`.
2. Install **Kaleido** and start it.

## Network and Cloudflare Tunnel

The add-on listens on container port `8099`. Change the published host port in the add-on's **Network** tab if `8099` is taken.

In Cloudflare Zero Trust, add a public hostname (for example `kaleido.example.com`) to your existing tunnel with service `http://<haos-host>:<host-port>`. The connector must be able to reach that address. If you change the host port, update only the tunnel service; the public URL stays the same.

Do not forward the port on your router or route the Home Assistant UI through this hostname. If your network permits, restrict access to the mapped port to the tunnel connector. The app checks the browser origin, not whether a connection passed through the tunnel. In Cloudflare, bypass caching for `/api/*`. Cloudflare Access is not required.

## Options

Set these in the add-on **Configuration** tab, then save and restart the add-on.

| Option          | Meaning                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| `public_url`    | The exact public HTTPS origin, for example `https://kaleido.example.com` (no path).                        |
| `owner_email`   | The only email address that can sign in. Kaleido has no registration; the journal belongs to this account. |
| `smtp_host`     | Your mail provider's SMTP server, for example `smtp.example.com`.                                          |
| `smtp_port`     | Usually `587` for STARTTLS or `465` for TLS.                                                               |
| `smtp_security` | `starttls` (default), `tls` or `none`. Use `none` only for a relay on your own network.                    |
| `smtp_username` | SMTP login, if your provider requires one.                                                                 |
| `smtp_password` | SMTP password or app password, if your provider requires one.                                              |
| `smtp_from`     | Sender address for sign-in emails, for example `Kaleido <kaleido@example.com>`.                            |

Set `smtp_host`, `smtp_port` and `smtp_from` together; the add-on refuses to start with only some of them. `smtp_security`, `smtp_username` and `smtp_password` are silently ignored unless all three are set. Sign-in codes are sent by email to `owner_email`.

Sign-in works only when `public_url`, `owner_email` and the SMTP options (at least `smtp_host`, `smtp_port` and `smtp_from`) are all set. Until then the sign-in screen shows that sign-in is not configured. Changing `owner_email` signs out all devices; the new address keeps the same journal.

Any SMTP provider works. Send from a domain you control and publish SPF and DKIM records for it as your provider describes, so sign-in emails are not marked as spam. Use an app password or a sending-only credential where your provider supports one.

## Reminders

Turn on notifications on each device under **Settings → Reminders**. On an iPhone or iPad this needs iOS 16.4 or later and Kaleido on the home screen. The add-on sends reminders itself, through the push service of the phone's browser, so Home Assistant must be running and have internet access at that time. A reminder that could not be sent within half an hour is dropped.

## Data and backups

All data lives in the add-on's `/data` folder and is included in Home Assistant backups.
