# Kaleido

Personal daily journal, installed on your phone as an app (PWA). This add-on serves both the app and its API.

> Development preview: the current image only exposes a health check. The journal arrives in later phases.

## Installation

1. In Home Assistant, open **Settings → Add-ons → Add-on store → ⋮ → Repositories** and add `https://github.com/BertVanBaelen/Kaleido`.
2. Install **Kaleido** and start it.

## Network and Cloudflare Tunnel

The add-on listens on container port `8099`. Change the published host port in the add-on's **Network** tab if `8099` is taken.

In Cloudflare Zero Trust, add a public hostname (for example `kaleido.example.com`) to your existing tunnel with service `http://<haos-host>:<host-port>`. The connector must be able to reach that address. If you change the host port, update only the tunnel service; the public URL stays the same.

Do not forward the port on your router. Kaleido has its own sign-in; Cloudflare Access is not required.

## Data and backups

All data lives in the add-on's `/data` folder and is included in Home Assistant backups.
