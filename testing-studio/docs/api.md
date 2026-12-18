# Local API contract

Base: http://127.0.0.1:5187/api. JSON; no cross-origin browser CORS.
Mutation requests must include X-Testing-Studio: local.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Engine availability |
| GET | /config | Engine path, approved models |
| GET | /runs | Up to 200 recent completed summary artifacts |
| GET | /runs/{timestamp-id} | Full summary and spec availability |
| GET | /runs/{timestamp-id}/spec | Exported source as plain text |
| GET | /jobs/current | Current/latest managed job snapshot |
| POST | /jobs | Start one allowed operation |
| POST | /jobs/{id}/cancel | Best-effort cancel |

POST /jobs body examples:
- {"operation":"generate","model":"provider/model"}
- {"operation":"self-test"}
- {"operation":"replay","runId":"2025-01-01T00-00-00-000Z","headed":true,"slowMo":600}
- {"operation":"export","runId":"2025-01-01T00-00-00-000Z"}

SignalR endpoint /hubs/jobs broadcasts JobUpdated snapshots with IDs and revisions.
States: queued, running, cancelling, completed, failed, cancelled, blocked.
No client-to-server hub execution method is exposed.
