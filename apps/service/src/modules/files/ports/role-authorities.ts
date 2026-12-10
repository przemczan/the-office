/** One value of an Authority row: Allowed, Consult a person, Ask me, Proposal or Never, by its kind. */
export interface AuthorityValueKind {
  readonly kind: string;
}

/**
 * Read files' setting on a Role card: one value, or (for a row that has them) its values on own
 * work and others', or in the work's places and elsewhere.
 */
export interface ReadFilesSetting extends AuthorityValueKind {
  readonly others?: AuthorityValueKind;
  readonly elsewhere?: AuthorityValueKind;
}

/**
 * The Authority each Role's person has in effect now, as a session's calls are ruled by it (spec 6,
 * "Authority"): Files reads only Read files, to tell whether an Agent reads a folder through a link
 * (spec §2.17, "Folder links"). People keeps the Role cards; the composition root binds it.
 */
export abstract class RoleAuthorities {
  /** The Role's Authority in effect; undefined when nobody fills it. */
  abstract find(
    roleKey: string,
  ): Promise<{ readonly authority: { readonly readFiles: ReadFilesSetting } } | undefined>;
}
