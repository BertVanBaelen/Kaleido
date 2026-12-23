# Kaleido

Personal daily journal, installed on your phone as an app (PWA). This add-on serves both the app and its API.

> Development preview: logging works offline and on several devices, with a reminder per category.

## Installation

1. In Home Assistant, open **Settings → Add-ons → Add-on store → ⋮ → Repositories** and add `https://github.com/BertVanBaelen/Kaleido`.
2. Install **Kaleido** and start it.

## Network and Cloudflare Tunnel

The add-on listens on container port `8099`. Change the published host port in the add-on's **Network** tab if `8099` is taken.

In Cloudflare Zero Trust, add a public hostname (for example `kaleido.example.com`) to your existing tunnel with service `http://<haos-host>:<host-port>`. The connector must be able to reach that address. If you change the host port, update only the tunnel service; the public URL stays the same.

Do not forward the port on your router or route the Home Assistant UI through this hostname. If your network permits, restrict access to the mapped port to the tunnel connector. The app checks the browser origin, not whether a connection passed through the tunnel. In Cloudflare, bypass caching for `/api/*`. Cloudflare Access is not required.

## Options

Set these in the add-on **Configuration** tab, then save and restart the add-on.

| Option          | Meaning                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------- |
| `public_url`    | The exact public HTTPS origin, for example `https://kaleido.example.com` (no path).                |
| `owner_email`   | Your email address. Kaleido has no registration: only this address and `other_emails` can sign in. |
| `other_emails`  | Optional: addresses of other people who may use this Kaleido. Each gets a journal of their own.    |
| `smtp_host`     | Your mail provider's SMTP server, for example `smtp.example.com`.                                  |
| `smtp_port`     | Usually `587` for STARTTLS or `465` for TLS.                                                       |
| `smtp_security` | `starttls` (default), `tls` or `none`. Use `none` only for a relay on your own network.            |
| `smtp_username` | SMTP login, if your provider requires one.                                                         |
| `smtp_password` | SMTP password or app password, if your provider requires one.                                      |
| `smtp_from`     | Sender address for sign-in emails, for example `Kaleido <kaleido@example.com>`.                    |

Set `smtp_host`, `smtp_port` and `smtp_from` together; the add-on refuses to start with only some of them. `smtp_security`, `smtp_username` and `smtp_password` are silently ignored unless all three are set. Sign-in codes are sent by email to the address that signs in.

Sign-in works only when `public_url`, `owner_email` and the SMTP options (at least `smtp_host`, `smtp_port` and `smtp_from`) are all set. Until then the sign-in screen shows that sign-in is not configured. Changing `owner_email` signs out all your devices; the new address keeps the same journal.

### Other people

Add an address to `other_emails` and restart the add-on. That person opens the same public URL, signs in with a code and starts with an empty journal. People cannot see each other's journal in the app.

Tell them that **you can technically read everything**: whoever manages this Home Assistant has access to the database and its backups. If you remove an address, that person is signed out everywhere after the restart and changes that were not sent yet are lost. The rest of the journal stays in the database and comes back when you add the address again.

Any SMTP provider works. Send from a domain you control and publish SPF and DKIM records for it as your provider describes, so sign-in emails are not marked as spam. Use an app password or a sending-only credential where your provider supports one.

## Passkeys

Under **Settings → Add a passkey** you can sign in with your face, finger or PIN instead of an email code. The code always keeps working. A passkey belongs to the host name in `public_url`: after changing that, or `owner_email`, add new ones.

## Reminders

Turn on notifications on each device under **Settings → Reminders**. On an iPhone or iPad this needs iOS 16.4 or later and Kaleido on the home screen. The add-on sends reminders itself, through the push service of the phone's browser, so Home Assistant must be running and have internet access at that time. A reminder that could not be sent within half an hour is dropped.

## Insights

**View insights** under a month in the calendar shows how a category went over the last weeks, whether one weekday stands out, and what it often goes together with. Each part appears once there are enough logs: comparing months takes about 6 to 8 weeks, weekdays about 8 weeks, and links often 3 months or more. Filling in earlier days counts too. Kaleido stays silent about differences that are probably chance.

## Data and backups

All data lives in the add-on's `/data` folder and is included in Home Assistant backups. Home Assistant stops Kaleido for a few seconds while it makes one, so the copy is always whole. Logging on your phone keeps working meanwhile.

Kaleido also makes a copy of its database every day and keeps the last 14, as `kaleido-2026-12-23.db`. They are in the add-on's own folder, which you can open with the Samba share add-on: share `app_configs` (`addon_configs` on older versions), folder ending in `_kaleido`.

- **They are on the same disk.** If that disk fails, they are lost too. Add a location elsewhere (a NAS or a cloud service) under **Settings → System → Backups** in Home Assistant, or copy the files away yourself.
- **They are readable.** A copy holds everyone's journal, unencrypted. Whoever can open that share can read it.

### Go back to an earlier day

1. In that folder, make a copy of the day you want and name it `restore.db`.
2. Restart the Kaleido add-on. Its log says whether it worked. If the file cannot be used, nothing changes.
3. Sign in again on every device. It then downloads the restored journal, sends what it had not sent yet and gets reminders again.

This goes back for **everyone** who uses this Kaleido. What was logged after that day is gone from the journal, but kept next to it as `before-restore-….db`; name that file `restore.db` to undo. A journal that was erased or a passkey that was removed since comes back too, so check your passkeys afterwards. Files named `restore-…` and `before-restore-…` stay until you delete them.

Restoring the Kaleido add-on from a Home Assistant backup also works. That replaces the daily copies by those in the backup.

### Export and erase

Everyone can export their own journal under **Settings → Export data**: a table (CSV) for Excel, or everything (JSON). An export cannot be loaded back into Kaleido.

**Erase journal** in the same screen removes everything one person logged, after an email code, and signs them out everywhere. Kaleido's daily copies still contain it for 14 days, and older Home Assistant backups until you delete them.
