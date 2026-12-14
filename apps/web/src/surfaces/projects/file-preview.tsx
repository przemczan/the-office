import { useQuery } from "@tanstack/react-query";
import { defaultStringifySearch, useNavigate } from "@tanstack/react-router";
import {
  FILE_PREVIEW_BYTES,
  type Project,
  type ProjectBranch,
  type RepositoryFilePreview,
} from "@the-office/contracts";
import { Button, EmptyState, Icon, SegmentedControl } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries, repositoryFileAddress } from "../../api/projects.ts";
import { PlainTextFile } from "../../shell/attachments/plain-text-file.tsx";
import { useCopyText } from "../../shell/copy-text.ts";
import { MarkdownDocument, type RepositoryFilePlace } from "../../shell/markdown-text.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import {
  fileSizeWords,
  isMarkdownPath,
  nameOf,
} from "../../shell/repository-files/repository-files-words.ts";
import "./file-preview.css";

/** One file of a branch: its name and actions, then the file as its kind shows. */
export function FilePreview({
  project,
  branch,
  path,
}: {
  readonly project: Project;
  readonly branch: ProjectBranch;
  readonly path: string;
}): ReactNode {
  const download = repositoryFileAddress(project.id, branch.commit, path, { download: true });
  const navigate = useNavigate({ from: "/projects/$projectId/files" });
  const links: RepositoryFileLinks = {
    addressOf: (linked) => filesAddress(project.id, branch.name, linked),
    // Following a link keeps the file it was in a step back, unlike selecting in the tree.
    open: (linked) => void navigate({ search: (search) => ({ ...search, path: linked }) }),
  };
  return (
    <>
      <FileHead project={project} branch={branch} path={path} download={download} />
      <FileContents projectId={project.id} commit={branch.commit} path={path} links={links} />
    </>
  );
}

/** Where a Markdown file's links to other files of its repository lead. */
export type RepositoryFileLinks = Pick<RepositoryFilePlace, "addressOf" | "open">;

/**
 * The Files section's address of a path on a branch, written as the app's router writes it;
 * `branch` undefined is the base branch.
 */
export function filesAddress(projectId: string, branch: string | undefined, path: string): string {
  const search = defaultStringifySearch({
    ...(branch !== undefined && { branch }),
    ...(path !== "" && { path }),
  });
  return `/projects/${encodeURIComponent(projectId)}/files${search}`;
}

/**
 * One file at a commit as its kind shows, without its head: the preview of the Files section and
 * of the Repository file window alike.
 */
export function FileContents({
  projectId,
  commit,
  path,
  links,
}: {
  readonly projectId: string;
  readonly commit: string;
  readonly path: string;
  readonly links: RepositoryFileLinks;
}): ReactNode {
  const preview = useQuery(projectQueries.filePreview(projectId, commit, path));
  if (preview.error) return <RefusalAlert title="This file can't be read" error={preview.error} />;
  if (!preview.data) return <p className="files-quiet">Reading the file…</p>;
  const place: RepositoryFilePlace = {
    ...links,
    path,
    imageOf: (linked) => repositoryFileAddress(projectId, commit, linked, { download: false }),
  };
  return (
    <PreviewBody
      // A Markdown file opens rendered, whichever way the last one was shown.
      key={path}
      preview={preview.data}
      place={place}
      inline={repositoryFileAddress(projectId, commit, path, { download: false })}
      download={repositoryFileAddress(projectId, commit, path, { download: true })}
    />
  );
}

function FileHead({
  project,
  branch,
  path,
  download,
}: {
  readonly project: Project;
  readonly branch: ProjectBranch;
  readonly path: string;
  readonly download: string;
}): ReactNode {
  const copyText = useCopyText();
  const copyLink = (): void => {
    const url = new URL(filesAddress(project.id, branch.name, path), window.location.origin).href;
    copyText(url, { copied: "Link copied.", notCopied: `The link couldn't be copied: ${url}` });
  };
  return (
    <header className="files-preview-head">
      <h3 className="files-preview-name" title={path}>
        {nameOf(path)}
      </h3>
      <div className="files-preview-actions">
        <DownloadLink href={download} />
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<Icon name="copy" size={14} />}
          onClick={() =>
            copyText(path, {
              copied: "Path copied.",
              notCopied: `The path couldn't be copied: ${path}`,
            })
          }
        >
          Copy path
        </Button>
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<Icon name="link" size={14} />}
          onClick={copyLink}
        >
          Copy link
        </Button>
      </div>
    </header>
  );
}

function DownloadLink({ href }: { readonly href: string }): ReactNode {
  return (
    <a className="link-button" href={href} download>
      <Icon name="download" size={14} />
      Download
    </a>
  );
}

function PreviewBody({
  preview,
  place,
  inline,
  download,
}: {
  readonly preview: RepositoryFilePreview;
  readonly place: RepositoryFilePlace;
  readonly inline: string;
  readonly download: string;
}): ReactNode {
  const { path } = place;
  const [shownAs, setShownAs] = useState<"rendered" | "source">("rendered");
  switch (preview.kind) {
    case "text":
      if (!isMarkdownPath(path)) return <PlainTextFile text={preview.text} />;
      return (
        <div className="files-preview-markdown">
          <SegmentedControl
            size="sm"
            value={shownAs}
            onChange={(value) => setShownAs(value === "source" ? "source" : "rendered")}
            options={[
              { value: "rendered", label: "Rendered" },
              { value: "source", label: "Source" },
            ]}
          />
          {shownAs === "rendered" ? (
            <MarkdownDocument text={preview.text} place={place} />
          ) : (
            <PlainTextFile text={preview.text} />
          )}
        </div>
      );
    case "image":
      return <img className="files-preview-image" src={inline} alt={nameOf(path)} />;
    case "binary":
    case "too-large":
      return (
        <EmptyState
          icon="file-x"
          title="This file can't be previewed"
          description={unpreviewedWords(preview)}
          action={<DownloadLink href={download} />}
        />
      );
  }
}

function unpreviewedWords({ kind, size }: RepositoryFilePreview): string {
  return kind === "too-large"
    ? `It is ${fileSizeWords(size)}, over the ${fileSizeWords(FILE_PREVIEW_BYTES)} a preview shows. Download it to read it.`
    : `It holds binary data (${fileSizeWords(size)}). Download it to open it.`;
}
