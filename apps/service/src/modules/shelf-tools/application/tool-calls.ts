import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { RECEIVED_BYTES } from "../domain/internet-limits.js";
import {
  convertsData,
  refuseBadName,
  refusePastLimits,
  refuseUnlessReadable,
  storedValue,
} from "../domain/saved-data.js";
import { ShelfToolDataChanged } from "../domain/shelf-tool-events.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import {
  ToolCallRefused,
  type ToolCall,
  type ToolRequest,
  type ToolRequestAnswer,
} from "../domain/tool-call.js";
import { Internet } from "../ports/internet.js";
import {
  SavedDataRepository,
  type DataOfCall,
  type ValuesReader,
  type ValuesWriter,
} from "../ports/saved-data-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { RequestLimits } from "./request-limits.js";

/** Which tool calls, in The Office's own words: nothing a tool sends names a tool. */
export interface OpenedTool {
  readonly toolId: string;
  /** The version open. */
  readonly version: number;
  /** This opening of it, which its own changes of the data aren't told back to. */
  readonly page: string;
}

type CallOf<Name extends ToolCall["call"]> = Extract<ToolCall, { readonly call: Name }>;

/**
 * The one way in from a tool to The Office (spec §2.19, "The way in"): checks as each call comes that
 * the tool is on, its access and the limits, does it, and answers it or throws `ToolCallRefused`.
 */
@Injectable()
export class ToolCalls {
  private readonly requestLimits: RequestLimits;

  constructor(
    private readonly tools: ShelfToolRepository,
    private readonly data: SavedDataRepository,
    private readonly internet: Internet,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {
    this.requestLimits = new RequestLimits(() => schedule.now());
  }

  async answer(opened: OpenedTool, call: ToolCall): Promise<unknown> {
    switch (call.call) {
      case "data.get":
        return this.get(opened, call);
      case "data.list":
        return this.list(opened, call);
      case "data.set":
        return { saved: await this.set(opened, call) };
      case "data.delete":
        return { saved: await this.delete(opened, call) };
      case "data.read-to-convert":
        return this.readToConvert(opened);
      case "data.convert":
        return { saved: await this.convert(opened, call) };
      case "fetch":
        return this.fetch(opened, call.request);
    }
  }

  private get(opened: OpenedTool, { name }: CallOf<"data.get">): Promise<unknown> {
    refuseBadName(name);
    return this.read(opened, async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      const saved = await values.value(name);
      return saved
        ? { value: JSON.parse(saved.json) as unknown, revision: saved.revision }
        : { revision: 0 };
    });
  }

  private list(opened: OpenedTool, { startsWith }: CallOf<"data.list">): Promise<unknown> {
    if (startsWith !== "") refuseBadName(startsWith);
    return this.read(opened, async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      return { names: await values.names(startsWith) };
    });
  }

  private set(
    opened: OpenedTool,
    { name, value, ifRevision }: CallOf<"data.set">,
  ): Promise<boolean> {
    const stored = storedValue(name, value);
    return this.change(opened, [name], async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      if (await hasChanged(values, name, ifRevision)) return false;
      await values.save(stored);
      refusePastLimits(await values.size());
      return true;
    });
  }

  private delete(
    opened: OpenedTool,
    { name, ifRevision }: CallOf<"data.delete">,
  ): Promise<boolean> {
    refuseBadName(name);
    return this.change(opened, [name], async ({ formats }, values) => {
      refuseUnlessReadable(formats);
      if (await hasChanged(values, name, ifRevision)) return false;
      await values.delete(name);
      return true;
    });
  }

  private readToConvert(opened: OpenedTool): Promise<unknown> {
    return this.read(opened, async ({ formats, revision }, values) => {
      if (!convertsData(formats)) return { needed: false };
      const all = await values.all();
      return {
        needed: true,
        from: formats.data,
        revision,
        values: Object.fromEntries(
          all.map(({ name, json }) => [name, JSON.parse(json) as unknown]),
        ),
      };
    });
  }

  /** Saves the values whole in the version's shape; false when they changed or were converted since. */
  private convert(
    opened: OpenedTool,
    { revision, values: given }: CallOf<"data.convert">,
  ): Promise<boolean> {
    const converted = Object.entries(given).map(([name, value]) => storedValue(name, value));
    refusePastLimits({
      values: converted.length,
      bytes: converted.reduce((sum, { bytes }) => sum + bytes, 0),
    });
    return this.change(opened, null, async ({ formats, revision: now }, values) => {
      if (!convertsData(formats) || revision !== now) return false;
      await values.replaceAll(converted, formats.inUse);
      return true;
    });
  }

  private async fetch({ toolId }: OpenedTool, request: ToolRequest): Promise<ToolRequestAnswer> {
    const tool = switchedOn(await this.tools.find(toolId));
    return this.requestLimits.within(toolId, () =>
      this.internet.send(request, {
        homeNetwork: tool.access["reach-home-network"] === "allowed",
        receivedBytes: RECEIVED_BYTES,
      }),
    );
  }

  private async read<Answer extends object>(
    { toolId, version }: OpenedTool,
    work: (data: DataOfCall, values: ValuesReader) => Promise<Answer>,
  ): Promise<Answer> {
    const answer = await this.data.read(toolId, version, (data, values) => {
      switchedOn(data.tool);
      return work(data, values);
    });
    return answer ?? refuseGone();
  }

  /** Runs `work`, and tells of the change of `names`, or of any value with null, when it made one. */
  private async change(
    { toolId, version, page }: OpenedTool,
    names: readonly string[] | null,
    work: (data: DataOfCall, values: ValuesWriter) => Promise<boolean>,
  ): Promise<boolean> {
    const saved = await this.data.change(
      toolId,
      version,
      (data, values) => {
        switchedOn(data.tool);
        return work(data, values);
      },
      this.schedule.now(),
    );
    if (saved === undefined) return refuseGone();
    if (saved) await this.events.publish(new ShelfToolDataChanged(toolId, page, names));
    return saved;
  }
}

async function hasChanged(
  values: ValuesReader,
  name: string,
  ifRevision: number | undefined,
): Promise<boolean> {
  if (ifRevision === undefined) return false;
  return ((await values.value(name))?.revision ?? 0) !== ifRevision;
}

/** The tool, refused unless it is on the shelf and switched on. */
function switchedOn(tool: ShelfTool | undefined): ShelfTool {
  if (!tool || tool.removed) return refuseGone();
  if (tool.switchedOff) throw new ToolCallRefused("switched-off", `${tool.name} is switched off.`);
  return tool;
}

function refuseGone(): never {
  throw new ToolCallRefused("switched-off", "This tool isn't on the shelf any more.");
}
