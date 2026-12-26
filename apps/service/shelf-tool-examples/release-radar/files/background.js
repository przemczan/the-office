import { taskEnded } from "./store.js";

office.on("task.done", ({ record }) => taskEnded(record, true));
office.on("task.dropped", ({ record }) => taskEnded(record, false));
