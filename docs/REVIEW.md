# Code review log

AI-assisted review and testing during development (Claude Code). Each finding below was reproduced or observed, then fixed.

| Finding | How it was found | Fix |
|---|---|---|
| Every open event stream kept a database session; about 20 browser tabs exhausted the connection pool | review of the streaming endpoint | the stream authorises with its own short session; checked with 60 open streams |
| Events published from worker threads touched asyncio queues directly | review and a reproduction | `call_soon_threadsafe`, covered by a test |
| A notification with a link crashed the page (rendered outside the router) | browser end-to-end run | notifications moved inside the router |
| After a restart or a full replay cycle the chart showed stale windows as the latest | visual check of a screenshot | the replay resumes from stored history and clears newer points; two tests added |

Known and not fixed: an administrator can create an operator account and then use keys (no two-person approval); several dependencies have published advisories (see SECURITY.md).
