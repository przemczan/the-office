import { Injectable } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";

/**
 * One lock per Project, keyed by its id: a change of its Routines and a run being recorded take it,
 * so a run starts from a Routine nobody is changing.
 */
@Injectable()
export class RoutineLocks extends KeyedLocks {}
