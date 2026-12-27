/** The Installed apps picked for their status, by their Project's id, each as it runs now. */
export async function readAppsByProject() {
  const apps = (await office.installedApps.list()).filter(({ status }) => status);
  const read = await Promise.all(
    apps.map(async ({ id, name, mark, projectId }) => {
      try {
        const { version, readAt } = await office.installedApps.status(id);
        return { name, mark, projectId, version, readAt };
      } catch (error) {
        return { name, mark, projectId, problem: error.message };
      }
    }),
  );
  return Map.groupBy(read, ({ projectId }) => projectId);
}
