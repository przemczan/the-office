import { expect } from "vitest";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { DomainEvent } from "../../../platform/events/domain-event.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import type { MadeBy } from "../domain/files-space-events.js";
import {
  FileKindsForTests,
  FilesSpaceIndexRepositoryForTests,
  FilesSpaceRepositoryForTests,
  FilesSpaceSettingsStoreForTests,
  ProjectFoldersForTests,
  StorageAdaptersForTests,
} from "../ports/files-ports.fixtures.js";
import {
  FilesSpaceBinRepositoryForTests,
  FilesSpaceHistoryRepositoryForTests,
} from "../ports/files-space-bin-and-history.fixtures.js";
import {
  ProjectNamesForTests,
  ProjectSpaceRepositoryForTests,
  ToolsFolderRepositoryForTests,
} from "../ports/project-spaces.fixtures.js";
import { FilesSpaceUploadRepositoryForTests } from "../ports/files-space-uploads.fixtures.js";
import { FilesSpaceCopyRepositoryForTests } from "../ports/files-space-copies.fixtures.js";
import { AttachmentContentsForTests, WorkPlacesForTests } from "../ports/work-places.fixtures.js";
import { ConnectionCheck } from "./connection-check.js";
import { FilesSpaceAttachmentSaves } from "./files-space-attachment-saves.js";
import { FilesSpaceBin } from "./files-space-bin.js";
import { FilesSpaceChangeNotices } from "./files-space-change-notices.js";
import { FilesSpaceCopies } from "./files-space-copies.js";
import { FilesSpaceCopyGate } from "./files-space-copy-gate.js";
import { FilesSpaceCredentialMasks } from "./files-space-credential-masks.js";
import { FilesSpaceFileReads } from "./files-space-file-reads.js";
import { FilesSpaceFiles } from "./files-space-files.js";
import { FilesSpaceIndex } from "./files-space-index.js";
import { FilesSpaceLocalRoots } from "./files-space-local-roots.js";
import { FilesSpaceLinkStates } from "./files-space-link-states.js";
import { FilesSpaceOfficeSettings } from "./files-space-office-settings.js";
import { FilesSpaceSearch } from "./files-space-search.js";
import { FilesSpaceStorages } from "./files-space-storages.js";
import { FilesSpaceTransfers } from "./files-space-transfers.js";
import { FilesSpaceUploads } from "./files-space-uploads.js";
import { FilesSpaceWhereabouts } from "./files-space-whereabouts.js";
import { FilesSpaceWorksPlaces } from "./files-space-works-places.js";
import { FilesSpaceWorktrees } from "./files-space-worktrees.js";
import { FilesSpaceWrites } from "./files-space-writes.js";
import { FilesSpaces } from "./files-spaces.js";
import { KeptFolderHolders } from "./kept-folder-holders.js";
import { KeptFolderMoves } from "./kept-folder-moves.js";
import { KeptFolderPaths } from "./kept-folder-paths.js";
import { KeptFolders } from "./kept-folders.js";
import { ProjectSpaces } from "./project-spaces.js";
import { ToolsFolderGuard } from "./tools-folder-guard.js";
import { ToolsFolder } from "./tools-folder.js";

/** A user's own change. */
export const ANN: MadeBy = {
  author: { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } },
  askedBy: null,
};

/**
 * The Files module's application services on its ports' stand-ins in memory, as a test instance of
 * The Office or not.
 */
export function filesTestbed(
  projectFolders: { name: string; path: string }[] = [],
  testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
) {
  const officeDataPath = "/srv/office-data";
  const schedule = new ManualSchedule();
  schedule.setTime(new Date("2003-04-05T10:00:00Z"));
  const events = new EventBus();
  const published: DomainEvent[] = [];
  events.subscribeToEveryEvent((event) => {
    published.push(event);
  });
  const index = new FilesSpaceIndexRepositoryForTests();
  const projectSpaceRepository = new ProjectSpaceRepositoryForTests(index);
  const repository = new FilesSpaceRepositoryForTests(index, projectSpaceRepository);
  const adapters = new StorageAdaptersForTests(officeDataPath);
  const fileKinds = new FileKindsForTests();
  const settingsStore = new FilesSpaceSettingsStoreForTests();
  const storages = new FilesSpaceStorages(adapters, repository, schedule, events);
  const connectionCheck = new ConnectionCheck();
  const filesSpaceIndex = new FilesSpaceIndex(index, repository, storages, fileKinds, events);
  const bin = new FilesSpaceBinRepositoryForTests();
  const history = new FilesSpaceHistoryRepositoryForTests();
  const notices = new FilesSpaceChangeNotices();
  const copyGate = new FilesSpaceCopyGate();
  const credentialMasks = new FilesSpaceCredentialMasks(repository);
  const writes = new FilesSpaceWrites(
    repository,
    index,
    filesSpaceIndex,
    storages,
    bin,
    history,
    settingsStore,
    schedule,
    events,
    notices,
    copyGate,
  );
  const files = new FilesSpaceFiles(writes);
  const projectNames = new ProjectNamesForTests();
  const toolsFolderRepository = new ToolsFolderRepositoryForTests(projectSpaceRepository, index);
  const keptFolderHolders = new KeptFolderHolders();
  const guard = new ToolsFolderGuard(
    toolsFolderRepository,
    projectSpaceRepository,
    projectNames,
    index,
    keptFolderHolders,
  );
  const transfers = new FilesSpaceTransfers(writes, filesSpaceIndex, events, guard);
  const binService = new FilesSpaceBin(
    writes,
    bin,
    index,
    filesSpaceIndex,
    schedule,
    copyGate,
    projectSpaceRepository,
    projectNames,
    guard,
  );
  const projectSpaces = new ProjectSpaces(
    projectSpaceRepository,
    repository,
    index,
    bin,
    files,
    projectNames,
    toolsFolderRepository,
    schedule,
    events,
  );
  projectSpaces.onModuleInit();
  const toolsFolder = new ToolsFolder(
    toolsFolderRepository,
    projectSpaceRepository,
    repository,
    index,
    projectNames,
    schedule,
    events,
  );
  toolsFolder.onModuleInit();
  const workPlaces = new WorkPlacesForTests();
  const uploadRepository = new FilesSpaceUploadRepositoryForTests();
  const uploads = new FilesSpaceUploads(
    writes,
    storages,
    uploadRepository,
    settingsStore,
    schedule,
  );
  const copies = new FilesSpaceCopyRepositoryForTests(repository, index, history);
  const localRoots = new FilesSpaceLocalRoots(
    repository,
    adapters,
    new OfficeDataDirectory(officeDataPath),
    events,
    copies,
  );
  const copiesService = new FilesSpaceCopies(
    copies,
    repository,
    index,
    storages,
    adapters,
    copyGate,
    uploads,
    credentialMasks,
    localRoots,
    schedule,
    events,
  );
  const filesSpaces = new FilesSpaces(
    repository,
    adapters,
    storages,
    filesSpaceIndex,
    connectionCheck,
    new ProjectFoldersForTests(projectFolders),
    new OfficeDataDirectory(officeDataPath),
    schedule,
    events,
    history,
    credentialMasks,
    copyGate,
    copiesService,
    testInstance,
  );
  const keptPaths = new KeptFolderPaths(repository, index, filesSpaceIndex);
  const keptMoves = new KeptFolderMoves(
    writes,
    storages,
    index,
    filesSpaceIndex,
    keptPaths,
    transfers,
    binService,
    guard,
  );
  const keptFolders = new KeptFolders(
    keptPaths,
    keptMoves,
    writes,
    storages,
    index,
    filesSpaceIndex,
    files,
    transfers,
    binService,
    bin,
    settingsStore,
    filesSpaces,
  );
  const attachments = new AttachmentContentsForTests();
  const whereabouts = new FilesSpaceWhereabouts(index, bin);
  return {
    workPlaces,
    attachments,
    attachmentSaves: new FilesSpaceAttachmentSaves(attachments, uploads),
    whereabouts,
    linkStates: new FilesSpaceLinkStates(repository, index, bin, whereabouts),
    worksPlaces: new FilesSpaceWorksPlaces(workPlaces, projectSpaceRepository, index, bin),
    uploads,
    uploadRepository,
    copies,
    copiesService,
    localRoots,
    worktrees: new FilesSpaceWorktrees(writes, storages, uploads, files, settingsStore),
    fileReads: new FilesSpaceFileReads(writes, storages, filesSpaceIndex, fileKinds),
    projectSpaces,
    projectSpaceRepository,
    toolsFolder,
    keptFolders,
    keptFolderHolders,
    projectNames,
    files,
    transfers,
    binService,
    schedule,
    events,
    bin,
    history,
    notices,
    copyGate,
    writes,
    published,
    index,
    repository,
    adapters,
    fileKinds,
    settingsStore,
    storages,
    filesSpaceIndex,
    filesSpaces,
    credentialMasks,
    search: new FilesSpaceSearch(index, repository),
    settings: new FilesSpaceOfficeSettings(settingsStore, events),
    /** Adds a local-disk Files space on a named folder, its storage filled by `fill` first. */
    async addLocal(
      name: string,
      folder: string,
      fill: (storage: ReturnType<StorageAdaptersForTests["storageAt"]>) => void = () => undefined,
    ) {
      const storage = adapters.storageAt(folder);
      fill(storage);
      const filesSpace = await filesSpaces.add(
        { name, settings: { kind: "local-disk" }, rootFolder: folder, credentials: {} },
        ANN,
      );
      return { filesSpace, storage };
    },
  };
}

export type FilesTestbed = ReturnType<typeof filesTestbed>;

/** An event as published, whenever it occurred. */
export function eventLike<Event extends DomainEvent>(event: Event): Event {
  return Object.assign(Object.create(Object.getPrototypeOf(event) as object) as Event, {
    ...event,
    occurredAt: expect.any(Date) as unknown as Date,
  });
}
