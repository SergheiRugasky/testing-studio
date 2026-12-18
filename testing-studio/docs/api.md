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

## Approved output destinations (IMP-01)

GET /api/config additionally returns outputRoots.
GET /api/runs/{id}/project returns a bounded map of permitted canonical project
filename to text for accepted runs. The browser-native directory picker grants
local access in the frontend; the API does not launch a picker or receive the
selected absolute path. Manual typed-path export continues using approved roots.
POST /api/output/validate accepts {destination, runId} and returns
{directory, output}; paths must already exist and be under an approved root.
For generation/self-test, supply plannedRunId (UTC timestamp in the engine's
run-ID format) and optional destination. For export, use the existing runId
and optional destination. Destination and legacy outputFolder are mutually
exclusive. Replay does not accept a destination. The API revalidates the
path when queuing; the engine checks again before external publication.
Job snapshots include destination/outputPath when supplied. Completed manual
delivery receipts are read as latestDelivery on run details. Original summary
delivery records remain immutable. A delivery failure returns a nonzero job
exit status even if the canonical tests were accepted.
