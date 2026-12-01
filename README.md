# strapi-cloudflare-purge

A Strapi 5 plugin that clears the frontend's own cache and then the Cloudflare cache when content
changes — automatically on publish, manually from the admin, and from CI after a deploy.

**The order is the point.** If Cloudflare is purged while the frontend still serves a cached
render, the edge re-caches the stale page for the whole edge TTL. The plugin calls the frontend's
purge URL first and purges Cloudflare only after every frontend answered 2xx.

## Requirements

- Strapi 5, Node 20–24.
- `ENCRYPTION_KEY` set (`admin.secrets.encryptionKey` in `config/admin`): tokens are stored
  encrypted with Strapi's own encryption service.
- One Strapi process. The work queue lives in memory.

## Install

```bash
pnpm add strapi-cloudflare-purge
```

`config/plugins.ts`:

```ts
export default () => ({
  'cloudflare-purge': { enabled: true },
});
```

Rebuild the admin (`pnpm build`) and restart Strapi. Everything else is configured in the admin:
**Settings → Global → Cloudflare Purge**.

## Cloudflare token

Create an API token (My Profile → API Tokens → Create Custom Token) with a single permission,
**Zone → Cache Purge → Purge**, limited to the one zone. The zone id is on the zone's Overview
page.

## Settings

| Field | Meaning |
|---|---|
| Zone ID | 32 hexadecimal characters |
| Cloudflare API token | Stored encrypted; shown as `••••` plus the last 4 characters. Leave the field empty to keep the stored token |
| Frontend hostnames | Hosts whose cached pages are dropped on a content change, one per line, no scheme and no path (`example.com`, `www.example.com`). At most 20 |
| Frontend purge URLs | Called with `POST` before Cloudflare, one per line. At most 10. Optional |
| Frontend purge bearer token | Sent as `Authorization: Bearer …` to every purge URL. Stored encrypted. Optional |
| Debounce | 1–60 seconds (default 5). Events inside one window become one purge |
| Purge automatically | Master switch for event-driven purges. Needs a zone id, a token and a hostname |
| Content entries / Media library | Which event groups trigger a purge |

**Test connection** purges a URL that does not exist (`https://<first hostname>/__cloudflare-purge-test`),
which proves the token, the zone and the permission without removing anything.

## What triggers a purge

| Event | Applies to | Purged |
|---|---|---|
| `entry.publish`, `entry.unpublish`, `entry.delete` | `api::` types **with** draft & publish | frontend cache, then the hostnames |
| `entry.create`, `entry.update`, `entry.delete` | `api::` types **without** draft & publish | frontend cache, then the hostnames |
| `media.update`, `media.delete` | Media library | the same, plus the file URL and its format URLs |
| `cloudflare-purge.content-changed` | Another plugin whose output reaches pages (below) | frontend cache, then the hostnames |

Saving a draft does not purge anything. Plugin and admin content types are ignored.

### Requests from other plugins

A plugin whose data reaches rendered pages outside `api::` content types asks for a purge by
emitting an event; this plugin does not need to know it:

```ts
await strapi.eventHub.emit('cloudflare-purge.content-changed', {
  source: 'sequences-video-kit', // shown in the log as <source>:<reason>
  reason: 'sequence.publish',
  slug: 'about',
});
```

It is purged like a content entry change: gated by **Purge automatically** and **Content entries**,
debounced, retried. Without this plugin installed the emit does nothing. `strapi-sequences-video-kit`
uses it when a sequence changes.

A relative media URL (local upload provider) is resolved against `url` in `config/server`; without
an absolute `url` it is skipped.

## Manual purge

The **Purge now** card offers three scopes: *Site pages* (the hostnames), *Specific URLs* (up to
100 absolute URLs, the frontend is not touched) and *Everything in the zone* (asks for
confirmation).

## Purge after a deploy

Create a Strapi API token (Settings → API Tokens) of type **Custom** with only
*Cloudflare-purge → deploy → purge* ticked, then call from CI after the frontend is live:

```bash
curl -fsS -X POST "$STRAPI_URL/api/cloudflare-purge/purge" \
  -H "Authorization: Bearer $STRAPI_PURGE_TOKEN"
```

`200` means the purge went through, `502` that the first attempt failed (a retry may follow),
`409` that the settings are incomplete.

## Making HTML cacheable

The plugin does not create Cloudflare rules. HTML is cached only with a Cache Rule, for example:
hostname equals the frontend host, URI path does not start with `/api/`, **Eligible for cache**,
Edge TTL 1 day, Browser TTL 0.

If the rule expression matches on `http.request.method eq "GET"`, add
`or http.request.method eq "PURGE"`; otherwise single-file purges do not match the rule.

## Verifying

Check with a `GET`, never `curl -I` (some origins answer `DYNAMIC` to `HEAD`):

```bash
curl -s -o /dev/null -D - https://example.com/ | grep -i cf-cache-status
```

A `200` from Cloudflare's purge API only means the request was accepted. After a purge the status
is `MISS` or `EXPIRED` on the next request.

## Log and retries

Every purge is one row in the **Log** card: trigger, scope, status, attempts, and — in the row's
details — each request with its HTTP status and error. Tokens are never logged.

A failed purge is retried after 15 s, 60 s and 300 s when the failure is temporary (network error,
timeout, `408`, `429`, `5xx`). A permanent failure (wrong token or zone, `401` from the frontend)
is not retried and is shown at the top of the page.

## Configuration

Optional, in `config/plugins.ts` under `'cloudflare-purge': { config: { … } }`:

| Key | Default | Purpose |
|---|---|---|
| `apiBaseUrl` | `https://api.cloudflare.com/client/v4` | Override only to point at a stub in tests |
| `requestTimeoutMs` | `10000` | Timeout of every outgoing request |
| `retryDelaysMs` | `[15000, 60000, 300000]` | Delay before attempt 2, 3, 4; `[]` disables retries |
| `maxRuns` | `200` | Log rows kept |

## Permissions

- `plugin::cloudflare-purge.settings` — read and change the settings, test the connection.
- `plugin::cloudflare-purge.purge` — purge manually.
- Either one opens the page and the log. Super Admin has both; grant them to other roles in
  Settings → Roles → Plugins.
- Content API: `plugin::cloudflare-purge.deploy.purge`, for API tokens only.

## Limits

- The queue is in memory: a purge that is pending or waiting for a retry is lost when Strapi
  restarts. Use **Purge now** afterwards.
- One Strapi process is assumed (no cluster mode).
- Cloudflare Free allows 5 hostname purges per minute per account (bucket of 25). The debounce
  keeps normal editing far below that; a `429` is retried.
- A hostname purge also drops that host's static assets; they are cached again on first request.
- If `ENCRYPTION_KEY` changes, the stored tokens can no longer be read and must be entered again.

## Development

```bash
pnpm install
pnpm test            # unit tests
pnpm test:ts:back && pnpm test:ts:front
pnpm build && pnpm verify
node scripts/stub.mjs   # fake Cloudflare + fake frontend on http://127.0.0.1:8788
```

## License

MIT
