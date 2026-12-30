# Why pages answer slowly

Most of The Office's endpoints take 700 ms to 1.12 s in the user's browser. This note says why, proposes a long-term solution and splits it into Tasks. Measured on 2026-12-30, on the live Office (read-only) and on a copy with made-up data. **Tasks 1 to 5 are built**, and [What was built](#what-was-built-and-what-it-gained) has their results; Tasks 6 to 8 wait for the user. The sections before it describe The Office as it was before them.

## Summary

- **What is slow.** On a copy about the size of the live Office, opening one page sends 40 to 140 requests, which need 360 to 960 database queries, and takes 0.5 to 1.5 s until its data is there. On the live Office a page load of 31 to 60 requests takes about 1.4 s.
- **Why.**
  - **Too much is read for each answer.** To say which Projects an Initiative spans and how many Tasks it has, the service reads every Task of every Initiative whole, plans and archived Tasks included. This is the largest cause found: about 40 % of the time of the Task, Initiative and Project pages, and perhaps 18 % on Now and the Work board.
  - **Too many requests are sent for each page.** The browser runs six at a time, so 60 to 90 % of a request's time on the copy is spent waiting in the browser for its turn.
  - **It all runs on one processor thread.** One page load costs the service 1 to 2 s of processor time on the copy, so requests delay each other. The queue for database connections is mostly a result of this: tripling the pool made no measurable difference.
- **What to do.** First, a set of quick fixes: let the database sum up each Initiative's Tasks, read Initiatives together, answer the Work board's readiness once, connect to the event stream before reading, and record fewer traces. Then the lasting part, **bounded reads**: no page reads or sends a whole list, so its cost stops growing with the Office.
- **What it gains.** The quick fixes together, measured on the copy: pages 28 to 53 % faster, 38 to 71 % fewer queries, and no request over 700 ms. Over a slow network (80 ms) the gain is 0 to 59 %. The Work board's figures are the highest and will be lower on the live Office, whose board asks for less. Bounded reads are what keeps this at 10 times the data; the quick fixes alone don't.
- **What stays uncertain.** Nobody has measured the user's own browser. The copy reaches the user's times only on the Work board, and there it sends more requests than live does; on the other pages it explains them in part ([below](#compared-with-what-the-user-sees)). One [Network capture](#one-network-capture) would settle it.

## How it was measured

| Name used below | What it is |
| --- | --- |
| **Live** | The bundled Grafana, read only. Prometheus: 7 days for the routes, 16 days for the trend. Tempo: 2,055 requests in 11 minutes of 30 December, as it returned no older traces. |
| **Small copy** | The built service in the run environment, its own Postgres and Chromium, with 236 Tasks, 86 Initiatives, 12 Projects, 116 Ideas, 818 Stage runs. Also at 3 and 10 times that. |
| **Live-like copy** | The small copy plus 2,400 archived Tasks with 20 kB plans and 150 chat Threads of 200 messages each. The number and size of archived Tasks are chosen, not read from live: they were raised until the heaviest query came close to its live time (84 ms against 122 ms). |

- **Page time** is from opening the page until every different request it sends has answered once. The browser's cache is warm unless said.
- **Figures** are medians of two rounds with the variants taking turns, 4 loads a round. A page's two rounds often differ by 10 to 30 %, because the workstation was busy with other work. **A difference under about 20 % in page time is not proof.** Query counts hardly vary.
- **"Today"** differs between tables for the same reason. Compare within a table only.
- **Traces were being recorded** in all runs of the live-like copy quoted here, as on live. Their own cost is [listed apart](#3-recording-a-trace-of-every-request).

## Where a page's time goes

### One load of each page

Live-like copy, no network delay.

| | Now | Work board | Task page | Initiative page | Project page |
| --- | --: | --: | --: | --: | --: |
| Requests sent | 39 | 141 | 59 | 56 | 45 |
| Of them, the same address again | 7 | 10 | 16 | 14 | 9 |
| Database queries | 521 | 962 | 740 | 650 | 360 |
| Page time | 870 ms | 1,278 ms | 1,030 ms | 1,219 ms | 492 ms |
| Service's processor time | 1.4 s | 1.9 s | 1.5 s | 2.0 s | 1.0 s |

Each request, how often it is sent and how long it takes is in [the table at the end](#requests-of-each-page). What stands out:

- **The Work board asks readiness once per Task**: 104 of its 141 requests. Live page loads sent 0 to 24, so **the copy overstates the Work board's times and what fixing them gains today**. The number grows with every Task in Planning or Backlog.
- **22 addresses are read on every page**, some of them twice, most of them by the shell. The rail's counts read the lists of Tasks, Ideas, Initiatives, Experiments, Roadmaps, pull requests and CI runs whole, just to show numbers.
- **Now, the Work board, the Task page and the Initiative page read every archived Task** (`useEveryTask`), to name a Task that may be archived and to count each Initiative's progress in the browser. The paged read of archived Tasks exists, but only the Archived page uses it.

### Why some reads repeat

The planning lead was that every page reads its data twice, because the event stream refetches everything once it subscribes. **That is mostly wrong.** With that refetch switched off, a load sent only 3 to 5 fewer requests. The other repeats:

- **Parts of a page that appear later** read again what answered milliseconds before (`/now`, `/projects`, `/roles`, `/tasks`), because data counts as stale at once.
- **Readiness and about 10 of the Project page's reads** are cancelled and sent again. The cause wasn't found; a part of the page being mounted twice is likely. These cancelled requests aren't in the table above.
- **`/office-update`** is read again on an event, and `/workstation/load` on its timer. Neither holds the page up.

### The time of one request

Average per request, live-like copy, today's version.

| Page | Network | Waits in the browser | Network (to and from) | Service | Download | Total |
| --- | --- | --: | --: | --: | --: | --: |
| Now | no delay | 150 | 5 | 97 | 0 | 252 ms |
| | 80 ms | 226 | 6 | 78 | 30 | 340 ms |
| Work board | no delay | 374 | 8 | 34 | 2 | 418 ms |
| | 80 ms | 726 | 6 | 22 | 62 | 815 ms |
| Task page | no delay | 181 | 9 | 87 | 0 | 278 ms |
| | 80 ms | 184 | 8 | 61 | 32 | 286 ms |
| Initiative page | no delay | 190 | 10 | 118 | 0 | 318 ms |
| | 80 ms | 230 | 10 | 101 | 24 | 366 ms |
| Project page | no delay | 130 | 6 | 52 | 0 | 189 ms |
| | 80 ms | 187 | 6 | 36 | 46 | 276 ms |

- Chromium's network emulation books the delay under Download, so at 80 ms read Network and Download as one.
- **Waiting in the browser is the largest part on every page.** The service speaks HTTP/1.1, for which a browser opens six connections. A slow answer holds one of the six, so slow service time makes this wait longer too.

### Compared with what the user sees

The user sees most endpoints at 700 ms to 1.12 s. On the live-like copy (the 30 ms figures come from a single round):

| | Now | Work board | Task page | Initiative page | Project page |
| --- | --: | --: | --: | --: | --: |
| Requests of 700 ms or more, no delay | 0 % | 8 % | 1 % | 6 % | 0 % |
| The same, 30 ms delay | 5 % | 40 % | 6 % | 22 % | 0 % |
| The same, 80 ms delay | 1 % | 54 % | 0 % | 9 % | 0 % |
| Average request, 30 ms delay | 367 ms | 648 ms | 380 ms | 463 ms | 298 ms |

- **The Work board reaches the user's range, but only with its 104 readiness requests.** With a 30 ms delay its average request takes 648 ms, and its slowest twentieth 1,171 ms or more. Of the 648 ms, 571 ms is waiting in the browser. The live board sent at most 24 readiness requests, so its queue is shorter, and part of the user's time stays unexplained here too. How much wasn't measured.
- **The other pages are explained in part.** Their average request takes 300 to 460 ms, so **240 to 820 ms of the user's 700 to 1,120 ms stays unexplained** there. Only their slowest requests reach the range.
- **What may fill the gap**, none of it proven: the live service is slower than the copy (a request in a live page load takes 157 ms in the service on average, against 34 to 118 ms), several open tabs, the real network, and moments when the workstation is busy.
- **Whole page loads agree better.** The middle live load of 31 to 60 requests took 1,383 ms in the service's traces, against 0.5 to 1.5 s on the copy. For 38 % of the time in live bursts of 25 or more requests, the service had nothing to do and was waiting for the browser or the network.

## The causes

Each was measured by changing that one thing. **The shares overlap and don't add up to 100 %**: a request saved also shortens the queue for the others.

| Cause | Its share | Measured on |
| --- | --- | --- |
| 1. Whole Tasks read to sum up Initiatives | 40, 36 and 43 % of page time on Task, Initiative and Project; 18 % on Now and the Work board, which is within the noise; 21 to 47 % of the processor time | Live-like copy |
| 2. Too many requests for a page | 60 to 89 % of a request's time is waiting in the browser. One readiness answer in place of 104: Work board 724 to 502 ms, but at different loads of the workstation | Live-like copy; small copy |
| 3. A trace of every request | 13 to 18 % of page time, from one pair of runs, so an indication only | Small copy, workstation quiet |
| 4. Initiatives read one by one | 26 to 48 % of the queries on Now, Task, Initiative and Project; page time within the noise | Live-like copy |
| 5. Two sign-in reads for each request | Making them one saves 7 to 14 % of the queries; page time within the noise | Live-like copy |
| 6. Refetch when the event stream subscribes | 3 to 5 requests a page; page time within the noise | Live-like copy |
| 7. Answers not compressed | First visit only: 12 % on Now, 5 % on the Work board, both within the noise | Live-like copy, 30 ms and 50 Mbit/s |

### 1. Whole Tasks read to sum up Initiatives

- `InitiativeService.tasksByInitiative()` reads every Task that has an Initiative, with its plan and description, archived ones too. Its callers need only a few short fields: each Task's Project and state, for the shelf tools its id, and whether the Publishing Task has started.
- **Live:** this query takes 122 ms at the median and 182 ms at p95, the slowest common query. `/api/initiatives` and `/api/now` run it.
- **Copy:** 84 ms for the whole rows, 2.1 ms when the database counts them. Finding the rows is quick; sending and parsing the texts is what costs, on the thread every other request needs.
- **With only this changed,** page time went from 846 to 690 ms (Now), 1,297 to 1,067 (Work board), 1,223 to 733 (Task), 1,503 to 963 (Initiative) and 687 to 393 (Project). This was an earlier run than the one for [all quick fixes together](#what-the-quick-fixes-gain), at another load of the workstation. That is why the Project page shows 43 % here and 28 % there: don't set the two against each other.

### 2. Too many requests for a page

- See [One load of each page](#one-load-of-each-page). It costs most when the network is slow: on the Work board 80 ms of delay doubled the page time.

### 3. Recording a trace of every request

- The service sends a trace of each request, with every query in it.
- Switching it off on the small copy: 318 to 271, 531 to 463, 391 to 342, 292 to 252 and 263 to 215 ms.
- Recording 5 % of the traces gave back roughly half of that on the small copy. On the live-like copy the difference drowned in the workstation's other load, so its share there isn't known.

### 4. Initiatives read one by one

- `GET /api/tasks` made 45 queries on average on live, of only 4.3 kinds. The rest is one read per Initiative.
- Both places the Caretaker found ask for the same Initiatives (`task-responses.ts:60`, `auto-modes.ts:31`). Within one request the second gets the first's answers, so the 84 reads are 84 different Initiatives, once each. Both places must change, or the reads just move to the other.

### 5. Two sign-in reads for each request

- `cookie-signed-in-requests.ts` reads the device, then its user, one after the other. On live the two were done 28 ms into a request on average, waits included.

### 6 and 7. The refetch and compression

- The refetch exists for a reason: an event sent before the page subscribed would be lost. Any fix must keep that promise.
- Compression cut a first visit's answers from 3.8 MB to 0.22 MB, with no measurable processor cost. On later visits nearly all answers are "not changed" and tiny. No compression was found in the service's code; the live answers' headers weren't checked.

### Ruled out as main causes

- **The size of the connection pool.** With 30 connections instead of 10, page time on the live-like copy moved by +27, 0, -21, -4 and -17 %, which is noise. Requests waited less for a connection and longer for the processor.
- **How long idle connections are kept.** No difference beyond the noise.
- **Background reads.** The live rate of `ci_workflow_standings` and `github_sign_in` reads, added to the copy, made no difference beyond the noise.
- **Missing indexes.** The slow queries are slow for what they send. The one index worth adding is on `archived_at`, for paging archived Tasks at 10 times the data (9.8 ms without it).
- **The event loop, since 27 December.** Its longest pauses were 10 to 15 s until 26 December, once 285 s, and 0.17 to 1.0 s since. A fix on 25 December is the likely reason.

## The open questions

- **Does heavy Stage work slow the service? Yes, at times, but it isn't the everyday cause.** At equal traffic, minutes with the workstation's processors over 60 % busy had requests 1.6 to 2 times slower than minutes under 20 % (209 against 114 ms, 314 against 161, 194 against 121). Only 39 of 712 busy-enough minutes were like that, about 4 % of requests. Averaged by the hour, no link shows (correlation 0.06). Gradle builds weren't looked at apart.
- **Why are connections often new?** The pool sets no idle time, so `pg`'s default closes a connection after 10 quiet seconds. 3 % of requests opened a new one, taking 15 ms at the median and 121 ms at p95. That can delay the first requests after a quiet spell, not a whole page.
- **What reads `ci_workflow_standings` so often?** `keepPasses` in `ci-failure-watch.ts` reads the standing once for each passed CI run, every 30 s, whether or not anything changed. It went from about 2,000 to 63,000 reads per 6 hours on 29 December, about 87 a round. That fits about three Projects with 30 runs each; the setting being switched on for more Projects then is a guess.
- **What reads `github_sign_in` so often?** `GitHubAccess` reads the row for every token and every "is anyone signed in?", and the watches of pull requests (60 s), CI runs (15 s), CI failures (30 s) and issues (5 min) ask for each Project. That is a steady 20,000 per 6 hours. How it divides between the watches wasn't measured.
- **Another heavy reader:** `engines`, `engine_settings` and `model_prices` made 32 % of the week's 10.3 million queries, most of them in a burst on 26 December. What caused the burst wasn't found.

## The Caretaker's figures

| Figure | Result |
| --- | --- |
| The pool has `pg`'s default of 10 connections | **Confirmed**, in the code and on live |
| Up to 440 queries waited at once in two days | **Confirmed**; 471 on 26 December, and 136 to 471 every day |
| 34 to 46 requests start in the busiest seconds | **Not checked** by the second; live page loads were bursts of 31 to 60 requests |
| Slow requests: 56 % waiting for a connection, 42 % running a query | **Corrected**: over all requests 46 % and 46 %. From 100 to 500 ms, where two thirds of the time is, 58 % and 42 %. Over 500 ms, 31 % and 15 %, from only 28 requests, many of them the Stats page |
| A 1,115 ms `changes` request waited 627 ms | **Not checked**; that route averages 320 ms, p95 731 ms |
| `GET /api/tasks`: 87 queries, 84 the same Initiative read | **Confirmed**, and which place makes them is [answered](#4-initiatives-read-one-by-one) |
| `GET /api/now`: 41 queries, some twice | **Confirmed**: 40 on average, of 32 kinds |
| `GET /api/projects`: 19 queries | **Corrected**: 15 on average, of 8 kinds |
| The sign-in reads run one after the other | **Confirmed** |
| 180,000 queries and 6,400 requests in 3 hours | **Not checked** for those hours; the week had 10.3 million queries and 209,000 requests |
| 32,000 `ci_workflow_standings` and 11,500 `github_sign_in` reads in 3 hours | **Confirmed** |
| `GET /api/tasks` rose from 195 to 260-280 ms | **Confirmed**: 170 to 207 ms a day until 25 December (850 on one day), 227 to 287 since. Why wasn't found |
| Requests over 500 ms rose from 1.9 to 2.9 % | **Corrected**: it moves between 1.2 and 4.2 % a day, with no trend |
| p95 of 420 to 480 ms a day, no clear rise | **Confirmed**: 427 to 485 ms |
| About 720 ms in the latest hour | **Not checked** |
| Memory and disk waits looked fine | **Not checked** |
| The event loop is fine since 27 December | **Confirmed** |

System health's query times leave out the wait for a connection (`database-pool.ts`), so they look better than what a request feels.

## The proposal: bounded reads

**The rule: the work behind a page depends on what the page shows, not on how much the Office holds.**

- **Lists come in pages**, searched, filtered and ordered by the service.
- **Numbers are counted by the database**, never by reading rows and counting them.
- **Related records are read together**, by explicit methods that take a set of ids. No hidden loader that batches behind the scenes.
- **Modules keep their boundaries.** A module asks another through its application service or a port, even for a count.
- **Events still make a list read again**, as an event can change what is in it, its order or its counts. The read is now small, and a burst of events causes one read, not many.

### What the quick fixes gain

Tasks 2 to 5 below together, in the variant recommended here: Initiatives summed up from Tasks without their long texts, Initiatives read together, one readiness answer, one joined sign-in read, subscribing before reading, and 5 % of traces. Live-like copy.

| | Now | Work board | Task page | Initiative page | Project page |
| --- | --: | --: | --: | --: | --: |
| Page time | 870 to 544 ms | 1,278 to 599 ms | 1,030 to 536 ms | 1,219 to 790 ms | 492 to 354 ms |
| | -37 % | -53 % | -48 % | -35 % | -28 % |
| Queries | 521 to 307 | 962 to 280 | 740 to 316 | 650 to 254 | 360 to 224 |
| Requests over 700 ms | 0 to 0 % | 8 to 0 % | 1 to 0 % | 6 to 0 % | 0 to 0 % |
| Page time, 80 ms delay | 1,303 to 1,046 ms | 2,550 to 1,058 ms | 1,421 to 1,220 ms | 1,680 to 1,380 ms | 1,051 to 1,052 ms |

The Work board's gain comes with 104 readiness requests becoming one. Live page loads sent at most 24, so expect less there today.

The Project page gains nothing at 80 ms: its time there is round trips, which only fewer requests can cut.

### How it holds at 10 times the data

- **Today's version doesn't hold.** On the small copy at 10 times its size, the Work board took 4.3 s and sent over 1,000 requests. On the live-like copy at 10 times, the loads didn't finish within the measuring limits, so there is no page time to give.
- **The quick fixes alone don't hold either.** With them, the live-like copy at 10 times took 1.8 to 5.4 s a page, and the Initiative page received 73 MB of answers, archived Tasks above all. That run used an earlier variant (the sign-in kept in memory, compression on, no rail counts), so it isn't a measurement of the recommended one.
- **Bounded reads hold, as far as their queries show.** The pages weren't built, so this is reasoning from query times:

| Read | Live-like copy | 10 times that |
| --- | --: | --: |
| Today: every Initiative's Tasks, whole | 84 ms | 922 ms |
| All Initiatives' Tasks, counted by Project and state | 2.1 ms | 24.4 ms |
| The same for the 50 Initiatives shown | 1.3 ms | 2.5 ms |
| Today: Initiatives one by one | 13.5 ms (86) | 93 ms (842) |
| The same in one read | 0.5 ms | 3.7 ms |
| Today: every board Task, whole | 3.4 ms | 37 ms |
| 50 board Tasks, without their long texts | 0.2 ms | 0.7 ms |
| 50 newest archived Tasks | 1.6 ms | 9.8 ms (an index would help) |

### The alternatives

| Direction | For | Against | Verdict |
| --- | --- | --- | --- |
| **Bounded reads** | Cost stops growing; one source of truth; keeps today's modules | Changes what some lists show; search and filters move to the service | **Recommended** |
| Batched reads alone | Small, safe, far fewer queries | Whole lists are still read and sent, so it doesn't hold at 10 times | Included, as a first step |
| Read models kept up to date by events | Fastest reads, even for heavy sums | A second copy of the data that can drift, must be rebuilt and is work for every new event | Only for one named page that still misses its target at 10 times after its reads are bounded, and for that page only |
| Keeping answers in the service's memory | Quick to add; fast when nothing changes | Data changes all the time during Stage work; every write must clear the right answers; a forgotten one shows old data | Not now |
| Keeping signed-in devices in memory | Saves both sign-in reads | `npm run set-password` signs devices out from its own process, so the service wouldn't know, and a device signed out while recovering an account would keep working. Needs a spec change | Rejected; reopen only if the joined read still costs a real share |
| Fewer and smaller requests from the web | The only thing that helps on a slow network | Alone, it leaves the heavy reads in place | Included |
| HTTP/2 in front of the service | Lifts the six-at-a-time limit | Moves the queue from the browser to the one busy thread; another part to run | Not now |
| A larger pool | One line | No measured gain; shares the same Postgres and the same thread | Last, and only if measured |

### The CTO's advice

The CTO was consulted on 2026-12-30 and **supports bounded reads after the quick fixes**, as it changes no architecture. The user still decides. The advice, all of it taken up here:

- **Events:** subscribe first, then read, with a short time limit after which the page reads anyway and refetches once subscribed. A reconnect still refetches everything. Numbered events are a later step, only if reconnects prove costly.
- **Sign-in:** no cache in memory; read the device and its user in one query.
- **Boundaries:** Notifications' port `office-initiatives.ts` is narrowed to what Now shows, and Work answers it with counts. Every caller of `tasksByInitiative()` moves, then the version that reads whole Tasks is removed so it can't come back.
- **Order:** guardrails first, pool size last.
- **Conditions:** paging changes screens, so it is [listed for the user](#choices-for-the-user); a read model needs the reason in the table above; and what is lost with fewer traces is said plainly.

## Targets

Page time as measured here: warm, no network delay, on the live-like copy. These are proposed, not measured.

| Page | Today | After Task 5 | After its bounded reads | At 10 times the data |
| --- | --: | --: | --: | --: |
| Now | 870 ms | 600 ms | 500 ms | 700 ms |
| Work board | 1,278 ms | 650 ms | 500 ms | 700 ms |
| Task page | 1,030 ms | 600 ms | 500 ms | 700 ms |
| Initiative page | 1,219 ms | 800 ms | 600 ms | 800 ms |
| Project page | 492 ms | 400 ms | 400 ms | 600 ms |

- **With an 80 ms network delay:** no page over 1.5 s, and no request over 700 ms.
- **On live, all reads together:** p95 at most 300 ms (462 ms this week).
- **Queries for one request:** at most 15, and the same number at 10 times the data. Today `/tasks` (46 to 89), `/usage-estimates` (77), `/now` and `/tasks/:id/threads` (38 each), `/threads/:id` (28) and `/activity` (up to 19) are over it.

### How a regression is noticed

- **In tests.**
  - Each list route is tested with few and with many records and must make the same number of queries. This catches a read per record on the day it is written.
  - Each route has a query limit, and each of the five pages a limit on requests per load. Limits start at today's numbers and go down with each Task.
  - Page times aren't tested: they vary too much with the machine.
- **In the running Office.**
  - System health shows queries per request for each route, from a counter rather than from traces, and query times that include the wait for a connection.
  - It marks a route amber when its p95 is over 500 ms. A Notification was proposed too; the user chose the mark alone.

## What was built, and what it gained

Tasks 1 to 5, built and measured on 2026-12-30.

### The user's choices

- **Traces:** 5 % of page requests' traces are kept, and every Task's. Settings › Telemetry sets it back to all, from the next start.
- **Slow pages:** only the amber mark in System health, no Notification. A route is amber when its p95 is over 500 ms.
- **Targets:** as proposed in [Targets](#targets).

### Before and after

A new live-like copy, made with the sizes in [How it was measured](#how-it-was-measured), as the first one was gone. Its records differ in detail, so compare within this table, not with the ones above. The two built versions took turns: 4 rounds of 4 loads with no delay, 2 rounds of 4 at 80 ms. Medians.

| | Now | Work board | Task page | Initiative page | Project page |
| --- | --: | --: | --: | --: | --: |
| Page time | 853 to 544 ms | 818 to 582 ms | 753 to 424 ms | 716 to 406 ms | 403 to 237 ms |
| | -36 % | -29 % | -44 % | -43 % | -41 % |
| Target | 600 ms | 650 ms | 600 ms | 800 ms | 400 ms |
| Requests sent | 53 to 52 | 219 to 37 | 60 to 59 | 51 to 51 | 54 to 45 |
| Of them, cancelled | 0 to 0 | 78 to 0 | 0 to 0 | 0 to 0 | 9 to 0 |
| Database queries | 864 to 681 | 1,182 to 455 | 832 to 554 | 737 to 428 | 490 to 404 |
| Service's processor time | 1.2 to 0.7 s | 1.3 to 0.5 s | 1.0 to 0.5 s | 1.2 to 0.4 s | 0.6 to 0.3 s |
| Page time, 80 ms delay | 1,492 to 1,372 ms | 2,591 to 1,063 ms | 1,515 to 1,338 ms | 1,406 to 1,232 ms | 1,148 to 1,076 ms |

- **Every page meets its target**, with no delay and at 80 ms (no page over 1.5 s, no request over 700 ms).
- **At 80 ms the gain is 6 to 12 %, except on the Work board (59 %)**: what is left there is round trips, which only fewer requests can cut.
- **The Work board's gain is the least certain on live**, which asks for readiness less often than the copy's 104 Tasks.
- **The live Office hasn't been measured with this version.** System health's routes show it once the update runs. On a range that starts before the update, queries per request read too low.
- The 80 ms delay came from a proxy that delays every byte, WebSockets' too, so the wait for the subscription is in these times.

### Why requests were cancelled and sent again

Parts of the page were mounted twice. A part taken off the page while it loads cancels its request, and mounting it again sends a new one.

- **Work board:** each card showed on its own until the Initiatives were read, then moved into its Initiative's block. The board itself now holds the one readiness answer.
- **Project page:** the first render couldn't measure the page's width, so its tiles went from one column to three. The tiles now wait until the width is known.
- **The refetch at the first subscription** cancelled reads that already had data. It is gone when the subscription is confirmed in time.
- **Still seen now and then:** `/usage-estimates` on the Work board, from cards mounted twice.

### What is left

- **Requests over the target of 15 queries**, on the copy: `/now` (95), `/activity` (85), `/usage-estimates` (80), `/threads/:id` and `/tasks/:id/threads` (28 each), the Planner's Brief (22) and `/tasks/:id/ways-back` (20).
- **Six routes still read once per record:** `/now`, `/activity`, `/usage-estimates`, `/tasks/:id/threads`, `/initiatives/:id/threads` and `/experiments`. `request-queries.test.ts` lists them with their growth and stops it getting worse. They belong to Task 6.
- **Addresses read twice in one load**, 7 to 14 a page: `/account`, `/first-run-setup` and `/health` go out before the subscription; the others come from parts that mount later. A short time during which data counts as fresh was tried and left out: a part mounted after a change but before its event showed old data.
- **Background reads per hour on live**, the check of Task 5, can only be read once the update runs.
- **The queries counter's name in the bundled Grafana** (`office_http_server_request_db_queries_total`) wasn't checked against a real one.

## The Tasks

Tasks 1 to 5 are [built](#what-was-built-and-what-it-gained). In this order. Each lowers the limits Task 1 sets, which is the first proof of its gain; the page measurement at the end of this note is the second.

| | Task | Expected gain | Needs |
| --- | --- | --- | --- |
| 1 | System health shows queries per request, and tests limit them | None itself; proves the others | |
| 2 | The database sums up each Initiative's Tasks | Task, Initiative and Project pages about 40 % faster on the copy; Now and the Work board up to 18 % | 1 |
| 3 | Initiatives are read together, and the Work board asks readiness once | 26 to 48 % fewer queries; Work board from 141 to 38 requests on the copy, up to 23 fewer on live today | 1 |
| 4 | A page subscribes to events first, then reads | 3 to 5 fewer requests a page, more if later parts stop re-reading | 1 |
| 5 | Three small savings: sign-in in one read, fewer traces, quieter background reads | 7 to 14 % fewer queries; part of the traces' 13 to 18 % | 1 |
| 6 | Bounded reads, one page per Task | Holds at 10 times the data | 2, 3 |
| 7 | Answers are compressed | First visit: 3.8 to 0.22 MB | 6 |
| 8 | The pool's size and a limit on background work | None proven | 2 to 6 |

**1. System health shows queries per request, and tests limit them**
- Scope: a counter of queries per request by route; the wait for a connection in the recorded query time; the limits in tests; the amber mark (the user chose no Notification).
- Check: the limits hold at today's numbers, and a read per record added on purpose fails a test.

**2. The database sums up each Initiative's Tasks**
- Scope: a read in Work that gives, for each Initiative and Project, the number of Tasks in each state and when the first was added, as Projects show in the order their Tasks came. Two callers need a little more, each from a narrow read of its own: the shelf tools the Tasks' ids, `withPipelines()` whether the Publishing Task has started. Move all callers of `tasksByInitiative()`: `now-service.ts`, `initiatives.controller.ts`, `initiative-response.ts`, `withPipelines()` in `initiative-service.ts` and shelf-tools' `work-office-work.ts`. Narrow Notifications' port. Remove the whole-Task version.
- Check: the query is gone from System health's slowest; `/api/initiatives` and `/api/now` drop on live. The copy measured Tasks without their long texts rather than counts, so counting should gain at least as much.

**3. Initiatives are read together, and the Work board asks readiness once**
- Scope: a read by ids for Initiatives, used in `task-responses.ts` and `auto-modes.ts`; the same pattern in `test-instances.ts`, `stage-result-words.ts` and `chat-thread-deletions.ts`; one readiness answer for all the Tasks shown; why readiness is cancelled and sent again.
- Check: `/api/tasks` makes the same number of queries with 3 and with 30 Initiatives; the Work board sends about 38 requests.

**4. A page subscribes to events first, then reads**
- Scope: reads wait for the subscription, 500 ms at most, then read anyway and refetch once subscribed. A reconnect refetches everything. Check `notification-channels.ts` and `use-tool-channel.ts`, which count on a refetch at each subscription, and that every event is published after its write is committed.
- Cost: the first read waits 14 to 24 ms with no delay, about 40 ms at 30 ms and about 115 ms at 80 ms. Page time stayed within the noise, and the limit was never reached.
- Also try a short time during which data counts as fresh, for parts of a page that appear later. This is **not tested**.
- Check: requests per page load; a test in which an event arrives between subscribing and reading.

**5. Three small savings** (independent, may be split)
- Scope: the device and its user in one joined read; the share of traces recorded; the standings of a Project's Workflows read together, only when its CI runs changed; `github_sign_in` read once per round of a watch.
- Check: queries per request; `ci_workflow_standings` and `github_sign_in` reads per hour in Prometheus.

**6. Bounded reads, one page per Task**, the worst at 10 times the data first:
1. The shell and lookups: the rail's counts from the database, and an end to reading every archived Task: Tasks are named by their ids, and an Initiative's progress comes with the Initiative, from Task 2's read. This helps every page.
2. Work board. 3. Initiative page. 4. Now. 5. Task page. 6. Project page.
- Scope of each: its lists in pages, its reads that make more than 15 queries ([Targets](#targets)), its spec and screen pages, bursts of events merged into one read, an index where paging needs one.
- Check: the page's target at today's size and at 10 times. A page that misses it there may get a read model.

**7. Answers are compressed**
- Check: the size of a first visit, and the service's processor time, which is the scarce thing. May come sooner if the Network capture shows large downloads.

**8. The pool's size and a limit on background work**
- Scope: the pool's `max` and idle time set in the config, even if they stay at 10 and 10 s; at most a few connections for background work, so it can't hold up a page.
- Check: the longest wait for a connection in System health.

## Choices for the user

1, for Tasks 1 to 5, and 3 to 5 are [answered](#the-users-choices), 5 for the targets after Task 5. 2 is open, and is needed before Task 6.

1. **Go ahead with this proposal**, and as one Initiative? Recommended: yes, with Tasks 1 to 5 first and a new measurement before Task 6.
2. **What may paging change on each screen?** Each is a spec change. Recommended:

| Screen | What changes |
| --- | --- |
| Work board | Each column shows its first 50 Tasks, with "Show more". Search, filters, order and Group by Initiative come from the service. |
| Initiatives tab | The first 50, with "Show more"; search and filters from the service. |
| Initiative page | Its Tasks in pages above 50; its progress still counts all of them. |
| Ideas | The first 50, with "Show more"; search and filters from the service. |
| Now | Each section shows its first items and the full number. |
| Task page | Nothing visible: linked Tasks are read by id. Pickers of Tasks search as you type. |
| Project page | Nothing visible: tiles show their first items and a count. |
| The rail | Nothing visible: the same counts, from the database. |

3. **How many traces to keep?** Recording fewer saves time on every request, but **this investigation relied on traces, and at 5 % most slow requests would have none**. Metrics and System health aren't affected. Options: all, as now; 25 %; 5 %, as measured. Recommended: 5 %, set back to all while something is investigated.
4. **Is a Notification wanted when pages get slow**, at the limit proposed above, or is the amber mark in System health enough?
5. **Are the targets right**, above all the 700 ms at 10 times the data?

### One Network capture

This would close the gap in [Compared with what the user sees](#compared-with-what-the-user-sees):

1. Open the page that feels slow, then the browser's developer tools (F12), **Network** tab.
2. Right-click the column heads and switch on **Protocol**. Type `/api/` in the filter.
3. Reload the page and wait until it is still.
4. Take a screenshot of the list with its Waterfall column and the line at the bottom.
5. Click one request of 700 ms or more, open **Timing**, and take a second screenshot.
6. Note how many tabs of The Office are open, and whether the browser runs on the workstation or elsewhere.

Send the two screenshots rather than a saved HAR file, which would hold the answers' contents. "Queueing" or "Stalled" is waiting in the browser, "Waiting for server response" the network and the service. Protocol `h2` would mean something in front of the service lifts the six-connection limit.

## Appendix: the measurements

### Requests of each page

Times sent × average ms, small copy, no network delay, no traces, warm cache. Use the times to compare requests; the page totals above are from the live-like copy. Addresses are under `/api`. Fractions mean not every load sent it. On the live-like copy the Initiative page read about 11 more addresses than the rows here; which ones wasn't kept. kB is the size of the answer before compression; most warm answers were "not changed" and sent none of it.

| Request | Now | Work board | Task page | Initiative page | Project page | Queries | kB |
| --- | --: | --: | --: | --: | --: | --: | --: |
| `/tasks` | 2 × 56 | 2 × 57 | 4 × 57 | 4 × 47 | 1.8 × 72 | 46-89 | 143-284 |
| `/roles` | 2 × 54 | 2 × 67 | 3 × 68 | 3 × 43 | 2 × 57 | 7 | 24 |
| `/activity` | 2 × 100 | 3 × 79 | 2 × 91 | 2 × 91 | 2 × 84 | 15-19 | 1 |
| `/now` | 2 × 57 | 2 × 63 | 2 × 59 | 2 × 54 | 2 × 57 | 38 | 3 |
| `/projects` | 2 × 56 | 2 × 69 | 2 × 80 | 2 × 70 | 2 × 51 | 8 | 19 |
| `/account` | 2 × 25 | 2 × 32 | 2 × 34 | 2 × 34 | 2 × 40 | 4 | 0 |
| `/health` | 2 × 22 | 2 × 30 | 2 × 30 | 2 × 31 | 2 × 38 | 0 | 0 |
| `/office-update` | 2 × 22 | 2 × 42 | 2 × 40 | 2 × 37 | 2 × 21 | 2 | 1 |
| `/first-run-setup` | 1.5 × 32 | 1.8 × 35 | 1.8 × 38 | 1.8 × 36 | 2 × 39 | 3 | 0 |
| `/settings/duties` | 1 × 88 | 2 × 68 | 2 × 74 | 1.3 × 70 | 1 × 34 | 4 | 4 |
| `/initiatives` | 1 × 65 | 1 × 27 | 1 × 20 | 2 × 42 | 2 × 66 | 4 | 55 |
| `/roadmaps` | 1 × 84 | 1 × 44 | 1 × 34 | 2 × 29 | 1 × 70 | 5 | 0 |
| `/pull-requests` | 1 × 77 | 1 × 29 | 1 × 31 | 1 × 27 | 2 × 76 | 3 | 1-2 |
| `/ci-runs` | 1 × 77 | 1 × 43 | 1 × 40 | 1 × 43 | 2 × 75 | 2 | 1-2 |
| `/ideas` | 1 × 69 | 1 × 16 | 1 × 20 | 1 × 11 | 2 × 60 | 3 | 51 |
| `/account/notifications/routing` | 1 × 90 | 1 × 81 | 1 × 80 | 1 × 79 | 1 × 78 | 3 | 6 |
| `/decisions/open` | 1 × 86 | 1 × 74 | 1 × 78 | 1 × 70 | 1 × 62 | 5 | 1 |
| `/settings/engines` | 1 × 86 | 1 × 62 | 1 × 57 | 1 × 53 | 1 × 82 | 6 | 1 |
| `/experiments` | 1 × 76 | 1 × 26 | 1 × 31 | 1 × 14 | 1 × 67 | 4 | 0 |
| `/notifications` | 1 × 27 | 1 × 61 | 1 × 64 | 1 × 59 | 1 × 28 | 4 | 0 |
| `/workstation/load` | 1 × 24 | 1 × 59 | 1 × 55 | 1 × 54 | 1 × 22 | 2 | 1 |
| `/chats/activity` | 1 × 12 | 1 × 67 | 1 × 54 | 1 × 54 | 1 × 11 | 3 | 0 |
| `/tasks/:id` | 3 × 88 |  | 1 × 60 |  |  | 3-4 | 2-10 |
| `/project-pipelines` |  |  | 3 × 64 | 1 × 71 |  | 3 | 0 |
| `/usage-estimates` | 1 × 154 | 2 × 84 |  |  |  | 77 | 4 |
| `/tasks/:id/stages` | 1 × 88 |  | 2 × 49 |  |  | 5 | 5-9 |
| `/queue` |  | 1 × 72 | 2 × 65 |  |  | 3 | 1 |
| `/pipelines` |  |  | 2 × 57 | 1 × 62 |  | 3 | 16 |
| `/projects/:id/tasks/:id/changes` | 1 × 25 |  | 1 × 114 |  |  | 4-5 | 0 |
| `/projects/:id` |  |  | 1 × 134 |  | 1 × 65 | 5 | 2 |
| `/initiatives/:id` |  |  | 1 × 125 | 1 × 73 |  | 4 | 1 |
| `/projects/:id/branches` |  |  | 1 × 119 | 1 × 84 |  | 3 | 0 |
| `/tasks/:id/readiness` |  | 104 × 112 |  |  |  | 4 | 0 |
| `/now/since-you-left` | 1 × 72 |  |  |  |  | 8 | 0 |
| `/live-view` | 1 × 64 |  |  |  |  | 9 | 1 |
| `/threads/:id` | 1 × 61 |  |  |  |  | 28 | 1 |
| `/people-working` |  | 1 × 79 |  |  |  | 3 | 0 |
| `/saved-views` |  | 1 × 70 |  |  |  | 3 | 0 |
| `/tasks/:id/threads` |  |  | 1 × 165 |  |  | 38 | 1 |
| `/tasks/:id/conversation` |  |  | 1 × 140 |  |  | 7 | 0 |
| `/tasks/:id/history` |  |  | 1 × 136 |  |  | 13 | 0 |
| `/tasks/:id/check-yourself` |  |  | 1 × 124 |  |  | 4 | 0 |
| `/tasks/:id/attachments` |  |  | 1 × 110 |  |  | 5 | 0 |
| `/ci-failures` |  |  | 1 × 105 |  |  | 3 | 0 |
| `/issue-links` |  |  | 1 × 104 |  |  | 3 | 0 |
| `/tasks/:id/decisions/unanswered` |  |  | 1 × 82 |  |  | 3 | 0 |
| `/tasks/:id/timeline` |  |  | 1 × 73 |  |  | 10 | 3 |
| `/tasks/:id/branch` |  |  | 1 × 70 |  |  | 4 | 0 |
| `/initiatives/:id/history` |  |  |  | 1 × 84 |  | 11 | 0 |
| `/initiatives/:id/threads` |  |  |  | 1 × 83 |  | 3 | 0 |
| `/initiatives/:id/attachments` |  |  |  | 1 × 83 |  | 5 | 0 |
| `/initiatives/:id/test-instances` |  |  |  | 1 × 77 |  | 4 | 0 |
| `/waits` |  |  |  | 1 × 22 |  | 3 | 0 |
| `/projects/:id/environment-check` |  |  |  |  | 1 × 82 | 4 | 0 |
| `/projects/:id/git-state-operations` |  |  |  |  | 1 × 82 | 4 | 0 |
| `/projects/:id/test-instances` |  |  |  |  | 1 × 81 | 5 | 0 |
| `/projects/:id/setting-changes` |  |  |  |  | 1 × 80 | 4 | 0 |
| `/projects/:id/installed-apps` |  |  |  |  | 1 × 80 | 6 | 0 |
| `/projects/:id/routines` |  |  |  |  | 1 × 77 | 4 | 0 |
| `/projects/:id/actions/runs` |  |  |  |  | 1 × 75 | 4 | 0 |
| `/projects/:id/actions` |  |  |  |  | 1 × 74 | 4 | 0 |
| `/projects/:id/off-board-tasks` |  |  |  |  | 1 × 73 | 4 | 0 |
| `/onboardings` |  |  |  |  | 1 × 64 | 3 | 0 |
| `/projects/:id/remote-needs` |  |  |  |  | 1 × 57 | 3 | 0 |

### Live, the busiest routes

7 days, GET, by total time. All reads: average 115 ms, p50 38 ms, p95 462 ms, p99 732 ms; frequent light polling of `/workstation/load` pulls these down.

| Route | Requests | Average | p95 | Share of time |
| --- | --: | --: | --: | --: |
| `/api/tasks` | 10,648 | 218 ms | 548 ms | 11.1 % |
| `/api/activity` | 8,037 | 158 ms | 493 ms | 6.1 % |
| `/api/tasks/:id/readiness` | 6,501 | 163 ms | 488 ms | 5.0 % |
| `/api/projects` | 3,193 | 276 ms | 701 ms | 4.2 % |
| `/api/usage-estimates` | 2,728 | 312 ms | 744 ms | 4.0 % |
| `/api/roles` | 4,638 | 172 ms | 512 ms | 3.8 % |
| `/api/roadmaps` | 2,139 | 372 ms | 766 ms | 3.8 % |
| `/api/now` | 2,430 | 289 ms | 629 ms | 3.3 % |
| `/api/initiatives` | 2,952 | 233 ms | 491 ms | 3.3 % |
| `/api/tasks/:id/target-branches` | 581 | 775 ms | 2,392 ms | 2.1 % |

`target-branches` waited for a git fetch until a fix on 25 December, inside these 7 days. How slow it is since wasn't checked, so look at it again before giving it a Task.

### Live queries

Prometheus, with `S` for `http_route!="",http_route!~".*(health|mcp|stream).*",http_request_method="GET"`:

```promql
# average ms, by route (use [1d] for the trend)
1000 * sum by(http_route)(increase(http_server_request_duration_seconds_sum{S}[7d]))
     / sum by(http_route)(increase(http_server_request_duration_seconds_count{S}[7d]))
# p95 seconds
histogram_quantile(0.95, sum by(le)(increase(http_server_request_duration_seconds_bucket{S}[7d])))
# share over 500 ms
1 - sum(increase(http_server_request_duration_seconds_bucket{S,le="0.5"}[1d]))
  / sum(increase(http_server_request_duration_seconds_count{S}[1d]))
# queries by table
sum by(db_collection_name)(increase(office_db_query_duration_seconds_count[7d]))
# most queries waiting for a connection
max(max_over_time(db_client_connection_pending_requests[1d]))
# longest event loop pause, and the workstation's processors
max(max_over_time(nodejs_eventloop_delay_max_seconds[1d]))
avg(system_cpu_utilization_ratio)
```

Heavy work: the request sums and counts per minute (`[1m]`) over 4 days, without `/workstation`; keep the minutes with 10 or more requests, group them by requests a minute (10-30, 30-80, 80 and more), and compare their averages by processor use.

Tempo:

```
{ kind=server && span.http.request.method="GET" && span.http.route!=nil
  && span.http.route!="/api/workstation/load" && span.http.route!="/api/health" }
```

- Read each trace. `pg-pool.connect` spans are the wait for a connection, `pg.query` a query, `pg.connect` a new connection. Join overlapping spans of a kind before adding them up.
- A page load is a run of requests with less than 400 ms between their starts.

### The copy

1. Build with `npm run build`. Fill a database through the e2e tests' setup, with the scripted engine, so no model is called.
2. Copy its rows up to the sizes in [How it was measured](#how-it-was-measured), with new ids, `initiative_id` and `project_id` spread evenly, and longer plans. For the live-like copy, add the archived Tasks and chat Threads. Run `analyze`.
3. Start the service on it, with trace recording on and sent to a local listener that drops them.
4. In Playwright's Chromium, signed in, load each page once to warm up, then 4 times. Wait until every request is answered or cancelled and no new one came for 700 ms.
5. Read `performance.getEntriesByType("resource")` for `/api/`: waiting in the browser is `requestStart - startTime`, first byte `responseStart - requestStart`, download `responseEnd - responseStart`. Leave out cancelled requests (`requestStart` 0). In the service, record per request its duration, its queries and its waits for a connection.
6. Set the network delay with the DevTools command `Network.emulateNetworkConditions` (30 or 80 ms; 50 Mbit/s for the first visits and at 80 ms). It doesn't delay WebSockets, so for subscribing first put a delaying proxy in front instead.
7. Run the variants in turns, two rounds or more, and note how busy the workstation is. Check that no older server holds the port.

The variants were throwaway edits, each behind a switch, and are gone:

| Variant | The edit |
| --- | --- |
| Initiatives summed up | `tasksByInitiative()` reads Task summaries instead of whole Tasks |
| Initiatives together | `find(id)` calls made at the same moment go out as one `id = any(...)` read. A shortcut for measuring only; Task 3 uses explicit methods |
| One readiness answer | The browser sends the first readiness request and reuses its answer for the others |
| Sign-in | The device read joins `users` |
| Subscribe first | Reads are held until the stream says it is subscribed, 500 ms at most |
| Traces | `OTEL_TRACES_SAMPLER=parentbased_traceidratio`, `OTEL_TRACES_SAMPLER_ARG=0.05` |
| Pool | `max` 30; idle time 10 minutes |

### The query shapes

Median of 9 runs each, on the live-like copy and at 10 times:

```sql
select * from tasks where initiative_id is not null;
select initiative_id, project_id, state, count(*) from tasks
  where initiative_id is not null group by 1, 2, 3;      -- or initiative_id = any($1), for 50
select * from initiatives where id = $1;                 -- once per Initiative
select * from initiatives where id = any($1);
select * from tasks where archived_at is null;
select id, title, state, project_id, initiative_id, order_key from tasks
  where archived_at is null order by order_key collate "C", id limit 50;
select id, title, state from tasks
  where archived_at is not null order by archived_at desc, id limit 50;
```
