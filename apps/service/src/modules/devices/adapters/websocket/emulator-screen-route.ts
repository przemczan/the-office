import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EMULATOR_SCREEN_PATH_PATTERN } from "@the-office/contracts";
import { z } from "zod";
import { Schedule } from "../../../../platform/schedule/schedule.js";
import { WebSocketRoutes } from "../../../../platform/websocket/websocket-routes.js";
import { EmulatorScreens } from "../../application/emulator-screens.js";
import { EmulatorScreenLink } from "./emulator-screen-link.js";

const emulatorIdSchema = z.uuid();

/** Serves each emulator's screen to every signed-in user, at `EMULATOR_SCREEN_PATH_PATTERN`. */
@Injectable()
export class EmulatorScreenRoute implements OnModuleInit {
  private readonly logger = new Logger(EmulatorScreenRoute.name);

  constructor(
    private readonly routes: WebSocketRoutes,
    private readonly screens: EmulatorScreens,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.routes.register(EMULATOR_SCREEN_PATH_PATTERN, (client, _signedIn, params) => {
      const link = new EmulatorScreenLink(client, this.schedule);
      const id = emulatorIdSchema.safeParse(params["id"]);
      if (!id.success) {
        link.over("emulator-ended");
        return;
      }
      this.show(id.data, link).catch((error: unknown) => {
        this.logger.error(`The screen of the emulator ${id.data} wasn't shown.`, error);
        link.over("screen-lost");
      });
    });
  }

  private async show(id: string, link: EmulatorScreenLink): Promise<void> {
    const leave = await this.screens.watch(id, link);
    if (leave === undefined) link.over("emulator-ended");
    else link.watchesUntil(leave);
  }
}
