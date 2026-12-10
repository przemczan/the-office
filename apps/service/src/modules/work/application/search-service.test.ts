import { describe, expect, it } from "vitest";
import { SEARCH_RESULT_LIMIT } from "../domain/search.js";
import { aTask } from "../domain/work.fixtures.js";
import type { FilesSpaceEntryFound } from "../ports/files-space-entries-found.js";
import type { IdeaRepository } from "../ports/idea-repository.js";
import type { TaskRepository } from "../ports/task-repository.js";
import type { WorkSearch } from "../ports/work-search.js";
import { FilesSpaceEntriesFound } from "./files-space-entries-found.js";
import { SearchService } from "./search-service.js";

const task = aTask({ id: "task-1", title: "The budget report", projectId: "admin-panel" });

function aFileFound(fields: Partial<FilesSpaceEntryFound> = {}): FilesSpaceEntryFound {
  return {
    id: "entry-1",
    filesSpaceId: "space-1",
    filesSpaceName: "Team files",
    kind: "file",
    mediaType: "application/pdf",
    text: false,
    name: "budget.pdf",
    folderPath: "Reports/2026",
    ...fields,
  };
}

function searchService(found: readonly FilesSpaceEntryFound[] | undefined) {
  const asked: string[] = [];
  const search = {
    startingWithId: async () => ({ tasks: [], ideas: [], initiatives: [] }),
    matchingInitiativeIds: async () => new Set<string>(),
    matches: async () => ({ tasks: [task], ideas: [], initiatives: [], documents: [] }),
  } as unknown as WorkSearch;
  const tasks = {
    inInitiatives: async () => [],
    findAll: async () => [],
  } as unknown as TaskRepository;
  const ideas = { list: async () => [] } as unknown as IdeaRepository;
  const filesSpaceEntries = new FilesSpaceEntriesFound();
  if (found !== undefined) {
    filesSpaceEntries.register({
      byName: async (query) => {
        asked.push(query);
        return found;
      },
    });
  }
  return { service: new SearchService(search, tasks, ideas, filesSpaceEntries), asked };
}

describe("SearchService.everything", () => {
  it("finds the Files spaces' files and folders by name alongside the work", async () => {
    const file = aFileFound();
    const folder = aFileFound({
      id: "entry-2",
      kind: "folder",
      mediaType: null,
      text: null,
      name: "Budget",
      folderPath: "",
    });
    const { service, asked } = searchService([file, folder]);

    const found = await service.everything("budget", "all");

    expect(asked).toEqual(["budget"]);
    expect(found.tasks.map(({ record }) => record.id)).toEqual([task.id]);
    expect(found.files).toEqual([file, folder]);
  });

  it("never narrows the files by the Project filter, nor counts them in other Projects", async () => {
    const { service } = searchService([aFileFound()]);

    const found = await service.everything("budget", ["another-project"]);

    expect(found.tasks).toEqual([]);
    expect(found.files).toEqual([aFileFound()]);
    expect(found.inOtherProjects).toEqual({ tasks: 1, ideas: 0, initiatives: 0, documents: 0 });
  });

  it("shows at most the search's limit of files", async () => {
    const many = Array.from({ length: SEARCH_RESULT_LIMIT + 5 }, (_, index) =>
      aFileFound({ id: `entry-${index}` }),
    );
    const { service } = searchService(many);

    expect((await service.everything("budget", "all")).files).toHaveLength(SEARCH_RESULT_LIMIT);
  });

  it("asks the Files spaces nothing for a query with no words", async () => {
    const { service, asked } = searchService([aFileFound()]);

    expect((await service.everything("  ", "all")).files).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("finds no files while no Files space search is registered", async () => {
    const { service } = searchService(undefined);

    expect((await service.everything("budget", "all")).files).toEqual([]);
  });
});
