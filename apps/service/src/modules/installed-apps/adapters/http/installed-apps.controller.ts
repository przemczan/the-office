import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  changeOperationOfSchema,
  changeRequestSchema,
  installedAppChangeSchema,
  installedAppCommandChangeSchema,
  installedAppIdSchema,
  installedAppOperationOfSchema,
  installedAppPermissionsChangeSchema,
  installedAppProjectSchema,
  lookOperationOfSchema,
  newInstalledAppSchema,
  newTextToHideSchema,
  notesChangeSchema,
  readingRequestSchema,
  recordEntryOfSchema,
  recordQuerySchema,
  statusFieldsSchema,
  textToHideOfSchema,
  type ChangeOperationOf,
  type ChangeRequest,
  type CommandsChat,
  type InstalledApp,
  type InstalledAppChange,
  type InstalledAppCommandChange,
  type InstalledAppId,
  type InstalledAppOperationOf,
  type InstalledAppPermissionsChange,
  type InstalledAppProject,
  type LookOperationOf,
  type NewestReading,
  type NewInstalledApp,
  type NewTextToHide,
  type NotesChange,
  type NotesChangeAnswer,
  type ProjectInstalledApps,
  type ReadingRequest,
  type RecordEntryOf,
  type RecordPage,
  type RecordQuery,
  type RunWithOutput,
  type ServerInstalledApp,
  type StatusFields,
  type StatusFieldTrial,
  type TextToHideOf,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { pageRequested, toPageResponse } from "../../../../platform/http/page-cursors.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { CommandChats } from "../../application/command-chats.js";
import { FullAccessSwitch } from "../../application/full-access-switch.js";
import { InstalledAppChanges } from "../../application/installed-app-changes.js";
import { InstalledAppReadings } from "../../application/installed-app-readings.js";
import { InstalledApps, type AppOnServer } from "../../application/installed-apps.js";
import { askedByUser } from "../../domain/agent-calls.js";
import { InstalledAppRefusalsFilter } from "./installed-app-refusals.filter.js";
import {
  toInstalledApp,
  toInstalledAppSummary,
  toNewestReading,
  toRecordEntry,
  toRemovedInstalledApp,
  toRunWithOutput,
  toStatusReading,
} from "./installed-app-responses.js";

/** The Installed apps for the users: their settings, readings and records (spec §2.18). */
@Controller()
@UseFilters(InstalledAppRefusalsFilter)
export class InstalledAppsController {
  constructor(
    private readonly apps: InstalledApps,
    private readonly readings: InstalledAppReadings,
    private readonly changes: InstalledAppChanges,
    private readonly fullAccess: FullAccessSwitch,
    private readonly commandChats: CommandChats,
  ) {}

  @Get("installed-apps")
  async listEverywhere(): Promise<ServerInstalledApp[]> {
    const [everywhere, reachedBy] = await Promise.all([
      this.apps.listEverywhere(),
      this.apps.reachedWithFullAccessBy(),
    ]);
    return everywhere.map(({ projectName, ...found }) => ({
      ...toInstalledAppSummary(found, reachedBy),
      projectName,
    }));
  }

  @Get("projects/:projectId/installed-apps")
  async list(
    @Param(new ContractPipe(installedAppProjectSchema)) { projectId }: InstalledAppProject,
  ): Promise<ProjectInstalledApps> {
    const [apps, removed, reachedBy] = await Promise.all([
      this.apps.list(projectId),
      this.apps.removed(projectId),
      this.apps.reachedWithFullAccessBy(),
    ]);
    return {
      apps: apps.map((found) => toInstalledAppSummary(found, reachedBy)),
      removed: removed.map(toRemovedInstalledApp),
    };
  }

  @Post("projects/:projectId/installed-apps")
  @HttpCode(HttpStatus.CREATED)
  async add(
    @Param(new ContractPipe(installedAppProjectSchema)) { projectId }: InstalledAppProject,
    @Body(new ContractPipe(newInstalledAppSchema)) given: NewInstalledApp,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(await this.apps.add(projectId, given, userOf(signedIn)));
  }

  @Get("installed-apps/:id")
  async read(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
  ): Promise<InstalledApp> {
    return this.answer(await this.apps.get(id));
  }

  @Put("installed-apps/:id")
  async change(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @Body(new ContractPipe(installedAppChangeSchema)) given: InstalledAppChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(await this.apps.change(id, given, userOf(signedIn)));
  }

  @Delete("installed-apps/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @SignedIn() signedIn: SignedIn,
  ): Promise<void> {
    await this.apps.remove(id, userOf(signedIn));
  }

  @Put("installed-apps/:id/commands/:operation")
  async changeCommand(
    @Param(new ContractPipe(installedAppOperationOfSchema))
    { id, operation }: InstalledAppOperationOf,
    @Body(new ContractPipe(installedAppCommandChangeSchema))
    { command, statusFields }: InstalledAppCommandChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    if (statusFields !== undefined && operation !== "status") {
      throw new BadRequestException("Only Status has Status fields.");
    }
    const changed = await this.apps.changeCommands(
      id,
      { [operation]: command },
      statusFields,
      userOf(signedIn),
    );
    return this.answer(changed);
  }

  /** Ask <Devops> to propose commands: a chat that may propose this app's, with its first message. */
  @Post("installed-apps/:id/commands-chat")
  @HttpCode(HttpStatus.CREATED)
  openCommandsChat(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
  ): Promise<CommandsChat> {
    return this.commandChats.open(id);
  }

  /** What other Status fields would read from the last status, before they are saved. */
  @Post("installed-apps/:id/status-field-trials")
  @HttpCode(HttpStatus.OK)
  async tryStatusFields(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @Body(new ContractPipe(statusFieldsSchema)) fields: StatusFields,
  ): Promise<StatusFieldTrial> {
    const reading = await this.apps.tryStatusFields(id, fields);
    return { reading: reading === undefined ? null : toStatusReading(reading) };
  }

  @Put("installed-apps/:id/notes")
  async changeNotes(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @Body(new ContractPipe(notesChangeSchema)) given: NotesChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<NotesChangeAnswer> {
    const answer = await this.apps.changeNotes(id, given, userOf(signedIn));
    return "secretOnLine" in answer
      ? { saved: false, secretOnLine: answer.secretOnLine }
      : { saved: true, app: await this.answer(answer) };
  }

  @Put("installed-apps/:id/permissions")
  async changePermissions(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @Body(new ContractPipe(installedAppPermissionsChangeSchema))
    given: InstalledAppPermissionsChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    const { permissions, fullAccessConfirmation } = given;
    const user = userOf(signedIn);
    return this.answer(
      await this.fullAccess.changePermissions(id, permissions, fullAccessConfirmation, user),
    );
  }

  /** Check it: whether Full access is on on the Server too. */
  @Post("installed-apps/:id/full-access/check")
  @HttpCode(HttpStatus.OK)
  async checkFullAccess(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(await this.fullAccess.check(id, userOf(signedIn)));
  }

  /** Turn it off, in The Office at once. */
  @Delete("installed-apps/:id/full-access")
  async turnOffFullAccess(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(await this.fullAccess.turnOff(id, userOf(signedIn)));
  }

  @Post("installed-apps/:id/texts-to-hide")
  @HttpCode(HttpStatus.CREATED)
  async addTextToHide(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @Body(new ContractPipe(newTextToHideSchema)) given: NewTextToHide,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(await this.apps.addTextToHide(id, given, userOf(signedIn)));
  }

  @Delete("installed-apps/:id/texts-to-hide/:textId")
  async removeTextToHide(
    @Param(new ContractPipe(textToHideOfSchema)) { id, textId }: TextToHideOf,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(await this.apps.removeTextToHide(id, textId, userOf(signedIn)));
  }

  /** Make a new key. */
  @Post("installed-apps/:id/key")
  @HttpCode(HttpStatus.OK)
  async replaceKey(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(await this.apps.replaceKey(id, userOf(signedIn)));
  }

  /** Check the setup. */
  @Post("installed-apps/:id/setup-check")
  @HttpCode(HttpStatus.OK)
  async checkSetup(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
  ): Promise<InstalledApp> {
    return this.answer(await this.readings.checkSetup(id));
  }

  @Get("installed-apps/:id/readings/:operation")
  async newestReading(
    @Param(new ContractPipe(lookOperationOfSchema)) { id, operation }: LookOperationOf,
  ): Promise<NewestReading> {
    return toNewestReading(await this.apps.newestReading(id, operation));
  }

  /** Runs Status or Logs, with `onlyIfOld` only when the last one is too old. */
  @Post("installed-apps/:id/readings/:operation")
  @HttpCode(HttpStatus.OK)
  async readOnServer(
    @Param(new ContractPipe(lookOperationOfSchema)) { id, operation }: LookOperationOf,
    @Body(new ContractPipe(readingRequestSchema)) { onlyIfOld }: ReadingRequest,
    @SignedIn() signedIn: SignedIn,
  ): Promise<NewestReading> {
    return toNewestReading(
      onlyIfOld
        ? await this.readings.readIfOld(id, operation)
        : await this.readings.read(id, operation, userOf(signedIn)),
    );
  }

  /** Starts Restart, Back up or Update; what it prints comes in its entry of the record. */
  @Post("installed-apps/:id/changes/:operation")
  @HttpCode(HttpStatus.ACCEPTED)
  async startChange(
    @Param(new ContractPipe(changeOperationOfSchema)) { id, operation }: ChangeOperationOf,
    @Body(new ContractPipe(changeRequestSchema)) request: ChangeRequest,
    @SignedIn() signedIn: SignedIn,
  ): Promise<InstalledApp> {
    return this.answer(
      await this.changes.start(id, { operation, ...request }, askedByUser(userOf(signedIn))),
    );
  }

  @Get("installed-apps/:id/record")
  async record(
    @Param(new ContractPipe(installedAppIdSchema)) { id }: InstalledAppId,
    @Query(new ContractPipe(recordQuerySchema)) { show, after }: RecordQuery,
  ): Promise<RecordPage> {
    return toPageResponse(await this.apps.record(id, show, pageRequested(after)), toRecordEntry);
  }

  @Get("installed-apps/:id/record/:entryId")
  async run(
    @Param(new ContractPipe(recordEntryOfSchema)) { id, entryId }: RecordEntryOf,
  ): Promise<RunWithOutput> {
    const run = await this.apps.run(id, entryId);
    if (run === undefined) throw new NotFoundException(`There is no run "${entryId}".`);
    return toRunWithOutput(run);
  }

  private async answer(found: AppOnServer): Promise<InstalledApp> {
    return toInstalledApp(found, await this.apps.reachedWithFullAccessBy());
  }
}
