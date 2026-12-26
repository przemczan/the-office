import { Injectable } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";

/** One lock per Experiment, by its id: a change of its set-up or its final check takes it. */
@Injectable()
export class ExperimentLocks extends KeyedLocks {}
