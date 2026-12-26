import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { shelfToolDetailsSchema } from "@the-office/contracts";
import type { WrittenFile } from "../../domain/tool-files.js";
import { ExampleTools, type ExampleTool } from "../../ports/example-tools.js";

/** What the example shows itself by, beside the folder `files/` with the tool's own files. */
const DETAILS_FILE = "example.json";

/** The examples from their folder, `<key>/` each, read once: a release never changes them. */
export class FolderExampleTools extends ExampleTools {
  private examples: Promise<readonly ExampleTool[]> | undefined;

  constructor(private readonly folder: string) {
    super();
  }

  all(): Promise<readonly ExampleTool[]> {
    if (this.examples) return this.examples;
    const reading = this.read();
    this.examples = reading;
    // A failed read is tried again at the next request.
    reading.catch(() => (this.examples = undefined));
    return reading;
  }

  async files(key: string): Promise<readonly WrittenFile[]> {
    const folder = join(this.folder, key, "files");
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    return Promise.all(
      entries
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .map(async (path) => ({
          path: path.slice(folder.length + 1),
          text: await readFile(path, "utf8"),
        })),
    );
  }

  private async read(): Promise<readonly ExampleTool[]> {
    const keys = await readdir(this.folder);
    const examples = await Promise.all(
      keys.map(async (key) => {
        const details = await readFile(join(this.folder, key, DETAILS_FILE), "utf8");
        return { ...shelfToolDetailsSchema.parse(JSON.parse(details)), key };
      }),
    );
    return examples.toSorted((one, other) => one.name.localeCompare(other.name));
  }
}
