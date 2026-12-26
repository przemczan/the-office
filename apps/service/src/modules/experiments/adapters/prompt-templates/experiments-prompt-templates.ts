import { Injectable, type OnModuleInit } from "@nestjs/common";
import { PromptTemplateCatalog } from "../../../prompt-templates/index.js";
import { EXPERIMENT_PROMPT_TEMPLATES } from "../../domain/experiment-prompt-templates.js";

/** Adds Experiments' Prompt templates to the catalog, so Settings › Prompts lists them. */
@Injectable()
export class ExperimentsPromptTemplates implements OnModuleInit {
  constructor(private readonly catalog: PromptTemplateCatalog) {}

  onModuleInit(): void {
    this.catalog.register(EXPERIMENT_PROMPT_TEMPLATES);
  }
}
