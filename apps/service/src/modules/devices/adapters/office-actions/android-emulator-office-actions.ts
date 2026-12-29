import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  ANDROID_EMULATOR_OFFICE_ACTIONS,
  SHUT_DOWN_ANDROID_EMULATOR_ACTION,
  START_ANDROID_EMULATOR_ACTION,
  type ConnectedDevice as ConnectedDeviceResponse,
  type OfficeAction,
} from "@the-office/contracts";
import {
  officeActionTool,
  OfficeToolRegistry,
  type OfficeToolCall,
  type OfficeToolResult,
} from "../../../engine/index.js";
import { AwaitedEmulators } from "../../application/awaited-emulators.js";
import { EmulatorLine } from "../../application/emulator-line.js";
import { TaskEmulators } from "../../application/task-emulators.js";
import {
  ConnectedDeviceNotFound,
  ConnectedDeviceRefused,
} from "../../domain/connected-device-refused.js";
import type { ConnectedDevice, DeviceConnector } from "../../domain/connected-device.js";
import { SessionPeople } from "../../ports/session-people.js";
import { deviceResponse } from "../http/devices.controller.js";
import { emulatorStartWords, emulatorShutDownWords } from "./android-emulator-words.js";
import { personInSession } from "./person-in-session.js";

/**
 * Android emulators' Office actions (spec §2.13.1, "The Agent's tools"): starting a Task's and
 * shutting it down, for the user's request and an Agent's call. An Agent's start waits until the
 * emulator is there, the user's answers at once. Neither can be proposed, so a call ruled Proposal
 * is held as Ask me: an emulator is of use only while the Stage goes on.
 */
@Injectable()
export class AndroidEmulatorOfficeActions implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly emulators: TaskEmulators,
    private readonly awaited: AwaitedEmulators,
    private readonly line: EmulatorLine,
    private readonly sessionPeople: SessionPeople,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      officeActionTool(START_ANDROID_EMULATOR_ACTION, ({ taskId }, call) =>
        this.answered(call, async (person) => {
          const device = await this.awaited.startOrJoin(taskId, person);
          const now = (await this.line.nowOf([device])).get(device.id);
          return emulatorStartWords(device, now?.turn);
        }),
      ),
    );
    this.registry.register(
      officeActionTool(SHUT_DOWN_ANDROID_EMULATOR_ACTION, ({ taskId }, call) =>
        this.answered(call, async (person) => {
          await this.emulators.shutDown(taskId, person);
          return emulatorShutDownWords();
        }),
      ),
    );
  }

  /** The route's answer to the action, carried out for the signed-in user. */
  async answer(
    action: OfficeAction,
    input: unknown,
    by: DeviceConnector,
  ): Promise<ConnectedDeviceResponse> {
    const declared = ANDROID_EMULATOR_OFFICE_ACTIONS.find(({ name }) => name === action.name);
    if (declared === undefined) {
      throw new Error(`Devices carries out no Office action ${action.name}.`);
    }
    const { taskId } = declared.input.parse(input);
    return this.response(
      declared.name === START_ANDROID_EMULATOR_ACTION.name
        ? await this.emulators.start(taskId, by)
        : await this.emulators.shutDown(taskId, by),
    );
  }

  private async response(device: ConnectedDevice): Promise<ConnectedDeviceResponse> {
    return deviceResponse(device, (await this.line.nowOf([device])).get(device.id));
  }

  /** Devices' refusals answer the Agent in words it can act on; anything else fails the call. */
  private async answered(
    call: OfficeToolCall,
    carriedOut: (person: DeviceConnector) => Promise<string>,
  ): Promise<OfficeToolResult> {
    try {
      const person = await personInSession(this.sessionPeople, call);
      return { text: await carriedOut(person), isError: false };
    } catch (error) {
      if (error instanceof ConnectedDeviceRefused || error instanceof ConnectedDeviceNotFound) {
        return { text: error.message, isError: true };
      }
      throw error;
    }
  }
}
