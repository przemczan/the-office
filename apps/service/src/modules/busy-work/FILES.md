# Files of `apps/service/src/modules/busy-work`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `busy-work.module.ts`: BusyWorkModule

## application/

- `busy-work.ts`: EndBusyWork, BusyWork
- `scheduled-exit-hold.ts`: OFFICE_UPDATE_SCHEDULED, OFFICE_RESTART_SCHEDULED, ScheduledExitWait, ScheduledExitHold
- Tests: busy-work.test.ts

## domain/

- `busy-item.ts`: BusyKind, BusyItem
- `busy-work-events.ts`: BusyWorkChanged
- `scheduled-exit.ts`: ScheduledExit, ScheduledExitKind
