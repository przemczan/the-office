/** The machine The Office runs on, as far as updating it goes (spec §5.1 Defaults). */
export abstract class UpdateSystem {
  /** The CPU, in Node's words (`x64`, `arm64`), which picks a release's tarball. */
  abstract readonly architecture: string;
}
