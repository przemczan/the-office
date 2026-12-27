import { Inject, Injectable } from "@nestjs/common";
import { asc, eq, getTableColumns } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { RequestSecret, SetSecret } from "../../domain/tool-secret.js";
import { ToolSecretsRepository } from "../../ports/tool-secrets-repository.js";
import { shelfToolSecrets } from "./shelf-tools.schema.js";
import type { Transaction } from "./stored-data.js";

@Injectable()
export class PostgresToolSecretsRepository extends ToolSecretsRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  set(toolId: string): Promise<readonly SetSecret[]> {
    return secretsSetOf(this.database, toolId);
  }

  forRequest(toolId: string): Promise<readonly RequestSecret[]> {
    const { name, site, header, before, value } = shelfToolSecrets;
    return this.database
      .select({ name, site, header, before, value })
      .from(shelfToolSecrets)
      .where(eq(shelfToolSecrets.toolId, toolId));
  }
}

export function secretsSetOf(
  database: Database | Transaction,
  toolId: string,
): Promise<readonly SetSecret[]> {
  const { toolId: _toolId, value: _value, ...columns } = getTableColumns(shelfToolSecrets);
  return database
    .select(columns)
    .from(shelfToolSecrets)
    .where(eq(shelfToolSecrets.toolId, toolId))
    .orderBy(asc(shelfToolSecrets.name));
}
