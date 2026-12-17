# Kaleido

Personal daily journal, installed on your phone as an app (PWA). This add-on serves both the app and its API.

> Development preview: the app can be installed and tested on phones, but it has no journal or owner account yet.

## Installation

1. In Home Assistant, open **Settings → Add-ons → Add-on store → ⋮ → Repositories** and add `https://github.com/BertVanBaelen/Kaleido`.
2. Install **Kaleido** and start it.

## Network and Cloudflare Tunnel

The add-on listens on container port `8099`. Change the published host port in the add-on's **Network** tab if `8099` is taken.

In Cloudflare Zero Trust, add a public hostname (for example `kaleido.example.com`) to your existing tunnel with service `http://<haos-host>:<host-port>`. The connector must be able to reach that address. If you change the host port, update only the tunnel service; the public URL stays the same.

Do not forward the port on your router or route the Home Assistant UI through this hostname. If your network permits, restrict access to the mapped port to the tunnel connector. The app checks the browser origin and test key, not whether a connection passed through the tunnel. In Cloudflare, bypass caching for `/api/*`. Cloudflare Access is not required; the preview's device test is disabled unless you enable it with a temporary key.

## Phase 0 device checklist

1. After the release image is published to GHCR, make sure the package is public, then install or update the add-on. In the add-on **Configuration** tab set `public_url` to the exact public HTTPS origin (for example `https://kaleido.example.com`, no path). Generate a temporary test key with `node -p "require('node:crypto').randomBytes(32).toString('base64url')"` on your development machine and set `device_test_token` to that value. Keep it private. Save and restart the add-on.
2. On cellular data, open the public URL and confirm it shows only Kaleido. Change the add-on's host port in **Network**, then update only the tunnel's target port. Confirm that the same public URL still works.
3. On the latest iOS (Safari) and Android (Chrome), add Kaleido to the Home Screen, close the browser page and open the installed app from its icon. Record the phone model, OS and browser version.
4. From the installed app, open **Device test**, enter the key and tap **Send a test notification**. Allow notifications when prompted. Record the time at which the push service accepted the request and when the notification actually arrived; acceptance is not delivery. Close the app, then tap the notification and check that it opens **Device test** with the notification status. Repeat on both phones and record any delay or missed delivery.
5. On each phone, select **Enroll a preview passkey**, complete the device prompt, then select **Test passkey sign-in**. Test one phone at a time; the add-on holds one preview passkey and discards it on restart. Note failures by platform; they do not remove the future email-code fallback.
6. Clear `device_test_token` and restart the add-on. The test endpoints are now unavailable. Remove the **Kaleido device preview** passkey from each phone's credential manager.

Device-test requests are limited to 30 per minute per connection peer. Phones using the same tunnel share that limit. Only the preview is installable in Phase 0; offline journaling, scheduled reminders and email sign-in are not available yet.

## Data and backups

All data lives in the add-on's `/data` folder and is included in Home Assistant backups.
