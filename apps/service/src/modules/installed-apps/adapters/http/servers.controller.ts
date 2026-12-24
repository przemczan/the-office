import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseFilters,
} from "@nestjs/common";
import {
  serverGivenSchema,
  serverHostKeyConfirmationSchema,
  serverIdSchema,
  type Server,
  type ServerGiven,
  type ServerHostKeyConfirmation,
  type ServerId,
  type ServerList,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { Servers } from "../../application/servers.js";
import { ServerRefusalsFilter } from "./server-refusals.filter.js";
import { toServerResponse } from "./server-responses.js";

/** The Servers, all of it the users' alone (spec §2.18, "Who may do what"). */
@Controller("servers")
@UseFilters(ServerRefusalsFilter)
export class ServersController {
  constructor(private readonly servers: Servers) {}

  @Get()
  async list(): Promise<ServerList> {
    return (await this.servers.list()).map(toServerResponse);
  }

  /** Tests every Server whose last connection test is too old, as the list opens. */
  @Post("connection-tests")
  @HttpCode(HttpStatus.OK)
  async testStale(): Promise<ServerList> {
    return (await this.servers.testStale()).map(toServerResponse);
  }

  /** Adds a Server and answers it with the host key it read, or why it couldn't. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async add(
    @Body(new ContractPipe(serverGivenSchema)) given: ServerGiven,
    @SignedIn() signedIn: SignedIn,
  ): Promise<Server> {
    return toServerResponse(await this.servers.add(given, userOf(signedIn)));
  }

  @Put(":id")
  async change(
    @Param(new ContractPipe(serverIdSchema)) { id }: ServerId,
    @Body(new ContractPipe(serverGivenSchema)) given: ServerGiven,
  ): Promise<Server> {
    return toServerResponse(await this.servers.change(id, given));
  }

  @Post(":id/host-key-confirmation")
  @HttpCode(HttpStatus.OK)
  async confirmHostKey(
    @Param(new ContractPipe(serverIdSchema)) { id }: ServerId,
    @Body(new ContractPipe(serverHostKeyConfirmationSchema))
    { fingerprint }: ServerHostKeyConfirmation,
    @SignedIn() signedIn: SignedIn,
  ): Promise<Server> {
    return toServerResponse(await this.servers.confirmHostKey(id, fingerprint, userOf(signedIn)));
  }

  /** Test the connection. */
  @Post(":id/connection-test")
  @HttpCode(HttpStatus.OK)
  async test(@Param(new ContractPipe(serverIdSchema)) { id }: ServerId): Promise<Server> {
    return toServerResponse(await this.servers.test(id));
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param(new ContractPipe(serverIdSchema)) { id }: ServerId): Promise<void> {
    await this.servers.remove(id);
  }
}
