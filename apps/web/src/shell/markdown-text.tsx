import { useNavigate } from "@tanstack/react-router";
import { endsInsideDrawnBlock, filesSpaceEntryLinkOf, recordLinkOf } from "@the-office/contracts";
import {
  createContext,
  useContext,
  type ClipboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import Markdown, { type Components, type ExtraProps } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { FilesSpaceMention } from "./files-space-mention.tsx";
import { DrawnBlock, isDrawnBlock } from "./drawn-parts/drawn-block.tsx";
import { CopyableCodeBlock, CopyableQuote, type BlockProps } from "./markdown-copy-blocks.tsx";
import { selectionAsMarkdown } from "./markdown-copy.ts";
import "./markdown-text.css";
import { RecordMention } from "./record-mention.tsx";
import { repositoryPathOf } from "./repository-files/repository-link.ts";

/**
 * Where a Markdown file of a repository is read, so its relative links and images lead to the
 * repository's own files rather than to addresses of the app.
 */
export interface RepositoryFilePlace {
  /** The file's path in its repository, which its relative links start from. */
  readonly path: string;
  /** The app address that shows a file or folder of the repository. */
  readonly addressOf: (path: string) => string;
  /** Shows a file or folder of the repository in place; without it a link opens in a new tab. */
  readonly open?: (path: string) => void;
  /** The address a file of the repository loads from, as an image does. */
  readonly imageOf: (path: string) => string;
}

const RepositoryFilePlaceContext = createContext<RepositoryFilePlace | undefined>(undefined);

/**
 * An Agent's "# Title" stays inside its message, out of the page's heading order; its level stays
 * on it, so copying writes it back as its heading.
 */
function MarkdownHeading({
  children,
  node,
}: { readonly children?: ReactNode } & ExtraProps): ReactNode {
  return (
    <p className="markdown-heading" data-heading={node?.tagName.slice(1)}>
      {children}
    </p>
  );
}

/**
 * Copying a selection of the view puts it on the clipboard as Markdown, and as the HTML selected,
 * so a message box it is pasted into keeps its formatting. A selection the browser copies as well
 * is left to it.
 */
function copiedAsMarkdown(event: ClipboardEvent<HTMLElement>): void {
  const selection = event.currentTarget.ownerDocument.getSelection();
  if (selection === null || event.clipboardData === null) return;
  let copied;
  try {
    copied = selectionAsMarkdown(event.currentTarget, selection);
  } catch {
    return;
  }
  if (copied === undefined) return;
  event.clipboardData.setData("text/plain", copied.markdown);
  event.clipboardData.setData("text/html", copied.html);
  event.preventDefault();
}

/**
 * A link to a Task, Initiative, Decision, Idea, Server or Installed app, or to a file or folder of
 * a Files space, shows as its chip; in a repository's file, one to another of its files opens that
 * file; one to another page of the app opens it here; any other opens in a new tab.
 */
function MarkdownLink({
  href,
  children,
}: {
  readonly href?: string;
  readonly children?: ReactNode;
}): ReactNode {
  const place = useContext(RepositoryFilePlaceContext);
  const record = href === undefined ? undefined : recordLinkOf(href);
  if (record) return <RecordMention link={record} written={children} />;
  const entry = href === undefined ? undefined : filesSpaceEntryLinkOf(href);
  if (entry) return <FilesSpaceMention link={entry} written={children} />;
  const repositoryPath =
    href === undefined || place === undefined ? undefined : repositoryPathOf(href, place.path);
  if (place !== undefined && repositoryPath !== undefined) {
    return (
      <RepositoryFileLink place={place} path={repositoryPath}>
        {children}
      </RepositoryFileLink>
    );
  }
  if (href !== undefined && isAppPath(href))
    return <AppPageLink href={href}>{children}</AppPageLink>;
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  );
}

/** A path on the app's own origin; `//host` is another site. */
function isAppPath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//");
}

function AppPageLink({
  href,
  children,
}: {
  readonly href: string;
  readonly children?: ReactNode;
}): ReactNode {
  const navigate = useNavigate();
  const opened = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (isBrowsersOwnClick(event)) return;
    event.preventDefault();
    void navigate({ href });
  };
  return (
    <a href={href} onClick={opened}>
      {children}
    </a>
  );
}

/** A modified or middle click keeps the browser's own way, such as a new tab. */
function isBrowsersOwnClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

/** A link to another file of the repository: shown in place where the place can, else in a tab. */
function RepositoryFileLink({
  place,
  path,
  children,
}: {
  readonly place: RepositoryFilePlace;
  readonly path: string;
  readonly children?: ReactNode;
}): ReactNode {
  const href = place.addressOf(path);
  const { open } = place;
  if (open === undefined) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    );
  }
  const opened = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (isBrowsersOwnClick(event)) return;
    event.preventDefault();
    open(path);
  };
  return (
    <a href={href} onClick={opened}>
      {children}
    </a>
  );
}

/**
 * An image from The Office itself, or a `data:` or `blob:` one, which load from nowhere else;
 * any other shows as a link to it, by its alt text, so opening a text never has the browser reach
 * another site. In a repository's file, a relative one loads from the repository.
 */
function MarkdownImage({ src, alt }: { readonly src?: string; readonly alt?: string }): ReactNode {
  const place = useContext(RepositoryFilePlaceContext);
  if (src === undefined || src === "") return alt ?? null;
  const repositoryPath = place === undefined ? undefined : repositoryPathOf(src, place.path);
  if (place !== undefined && repositoryPath !== undefined) {
    return <img src={place.imageOf(repositoryPath)} alt={alt ?? ""} />;
  }
  if (isShownImage(src, document.baseURI)) return <img src={src} alt={alt ?? ""} />;
  return (
    <a href={src} target="_blank" rel="noreferrer noopener">
      {alt === undefined || alt === "" ? src : alt}
    </a>
  );
}

/** Whether an image's address loads from the app's own origin, or from no address at all. */
function isShownImage(src: string, base: string): boolean {
  let url;
  try {
    url = new URL(src, base);
  } catch {
    return false;
  }
  return (
    url.protocol === "data:" || url.protocol === "blob:" || url.origin === new URL(base).origin
  );
}

const MESSAGE_PLUGINS = [remarkGfm, remarkBreaks];

const MESSAGE_COMPONENTS: Components = {
  h1: MarkdownHeading,
  h2: MarkdownHeading,
  h3: MarkdownHeading,
  h4: MarkdownHeading,
  h5: MarkdownHeading,
  h6: MarkdownHeading,
  a: MarkdownLink,
  img: MarkdownImage,
  pre: CopyableCodeBlock,
  blockquote: CopyableQuote,
};

/** Where the block still arriving ends in the answer's text; undefined once the answer is whole. */
const ArrivingBlockEndContext = createContext<number | undefined>(undefined);

/** A part that can't be drawn, in words, under the message's own rules for links and images. */
function UndrawnText({ text }: { readonly text: string }): ReactNode {
  return (
    <Markdown remarkPlugins={MESSAGE_PLUGINS} components={MESSAGE_COMPONENTS}>
      {text}
    </Markdown>
  );
}

/** A code block of a person's answer, drawn when it holds a drawn part (spec §2.4.4). */
function AnswerBlock(props: BlockProps): ReactNode {
  const { node } = props;
  const arrivingEnd = useContext(ArrivingBlockEndContext);
  if (node === undefined || !isDrawnBlock(node)) return <CopyableCodeBlock {...props} />;
  const end = node.position?.end.offset ?? 0;
  return (
    <DrawnBlock
      node={node}
      arriving={arrivingEnd !== undefined && end >= arrivingEnd}
      asCode={<CopyableCodeBlock {...props} />}
      Text={UndrawnText}
    />
  );
}

const ANSWER_COMPONENTS: Components = { ...MESSAGE_COMPONENTS, pre: AnswerBlock };

const DOCUMENT_PLUGINS = [remarkGfm];

const DOCUMENT_COMPONENTS: Components = {
  a: MarkdownLink,
  img: MarkdownImage,
  pre: CopyableCodeBlock,
  blockquote: CopyableQuote,
};

/**
 * Text written by people and The Office, in Markdown. Raw HTML shows as text (there is no raw HTML
 * plugin) and unsafe link targets are dropped by the renderer's URL check. An image shows only
 * from The Office itself, any other as a link (`MarkdownImage`). A link to a Task, Initiative,
 * Decision or Idea, or to a file or folder of a Files space, shows as a chip for it, one to another page of the app opens it in place, and
 * any other opens in a new tab. A code block or a quote has Copy, and copying a
 * selection copies it as Markdown. An inline one holds no blocks, for a line inside a row. A
 * single line break stays a break, as typed in a message.
 */
export function MarkdownText({
  text,
  inline = false,
}: {
  readonly text: string;
  readonly inline?: boolean;
}): ReactNode {
  const markdown = (
    <Markdown
      remarkPlugins={MESSAGE_PLUGINS}
      components={MESSAGE_COMPONENTS}
      disallowedElements={inline ? INLINE_ONLY : undefined}
      unwrapDisallowed={inline}
    >
      {text}
    </Markdown>
  );
  return inline ? (
    <span className="markdown-text" onCopy={copiedAsMarkdown}>
      {markdown}
    </span>
  ) : (
    <div className="markdown-text" onCopy={copiedAsMarkdown}>
      {markdown}
    </div>
  );
}

/**
 * A person's answer: `MarkdownText` with its drawn parts drawn. While it is `arriving`, a drawn
 * block it stops inside shows as being drawn.
 */
export function AnswerText({
  text,
  arriving,
}: {
  readonly text: string;
  readonly arriving: boolean;
}): ReactNode {
  const arrivingEnd = arriving && endsInsideDrawnBlock(text) ? text.trimEnd().length : undefined;
  return (
    <div className="markdown-text" onCopy={copiedAsMarkdown}>
      <ArrivingBlockEndContext value={arrivingEnd}>
        <Markdown remarkPlugins={MESSAGE_PLUGINS} components={ANSWER_COMPONENTS}>
          {text}
        </Markdown>
      </ArrivingBlockEndContext>
    </div>
  );
}

/**
 * A whole Markdown file, such as a document Attachment, with the safety rules and links of
 * `MarkdownText`. Its headings stay headings, and line breaks follow Markdown, so a paragraph
 * wrapped in the file reads as one. A file of a repository, read at its place, has its relative
 * links and images lead to the repository's files.
 */
export function MarkdownDocument({
  text,
  place,
}: {
  readonly text: string;
  readonly place?: RepositoryFilePlace;
}): ReactNode {
  return (
    <div className="markdown-text markdown-document" onCopy={copiedAsMarkdown}>
      <RepositoryFilePlaceContext value={place}>
        <Markdown remarkPlugins={DOCUMENT_PLUGINS} components={DOCUMENT_COMPONENTS}>
          {text}
        </Markdown>
      </RepositoryFilePlaceContext>
    </div>
  );
}

/** Blocks unwrapped to their words when the text sits inside one line. */
// prettier-ignore
const INLINE_ONLY = [
  "p", "ul", "ol", "li", "blockquote", "pre", "table", "hr",
  "h1", "h2", "h3", "h4", "h5", "h6",
];
