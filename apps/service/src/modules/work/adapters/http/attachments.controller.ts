import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UseFilters,
} from "@nestjs/common";
import {
  attachmentUploadQuerySchema,
  isHtmlFile,
  isPlainTextFile,
  newFilesSpaceAttachmentsSchema,
  newLinkSchema,
  removeAttachmentsSchema,
  type Attachment as AttachmentResponse,
  type AttachmentUploadQuery,
  type NewFilesSpaceAttachments,
  type NewLink,
  type RemoveAttachments,
} from "@the-office/contracts";
import type { Response } from "express";
import { dispositionOf } from "../../../../platform/http/content-disposition.js";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SANDBOXED_HTML_CONTENT_SECURITY_POLICY } from "../../../../platform/http/sandboxed-html.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { uploadedBytes } from "../../../../platform/http/upload-body.js";
import { AttachmentService } from "../../application/attachment-service.js";
import { FilesSpaceLinkService } from "../../application/files-space-link-service.js";
import type { Attachment, AttachmentOwner } from "../../domain/attachment.js";
import type { Author } from "../../domain/author.js";
import { toAttachmentResponse } from "./work-responses.js";
import { authorOf } from "./signed-in-author.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";

/** The routes the upload body is read on; WorkModule applies `uploadBody` to them. */
export const ATTACHMENT_UPLOAD_ROUTES = [
  "ideas/:id/attachments/files",
  "initiatives/:id/attachments/files",
  "tasks/:id/attachments/files",
] as const;

@Controller()
@UseFilters(WorkRefusalsFilter)
export class AttachmentsController {
  constructor(
    private readonly attachments: AttachmentService,
    private readonly filesSpaceLinks: FilesSpaceLinkService,
  ) {}

  @Get("ideas/:id/attachments")
  async listOfIdea(@Param("id", ParseUUIDPipe) id: string): Promise<AttachmentResponse[]> {
    return this.listOf({ kind: "idea", ideaId: id });
  }

  @Get("initiatives/:id/attachments")
  async listOfInitiative(@Param("id", ParseUUIDPipe) id: string): Promise<AttachmentResponse[]> {
    return this.listOf({ kind: "initiative", initiativeId: id });
  }

  @Get("tasks/:id/attachments")
  async listOfTask(@Param("id", ParseUUIDPipe) id: string): Promise<AttachmentResponse[]> {
    return this.listOf({ kind: "task", taskId: id });
  }

  @Post("ideas/:id/attachments/links")
  async addLinkToIdea(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(newLinkSchema)) link: NewLink,
    @SignedIn() signedIn: SignedIn,
  ): Promise<AttachmentResponse> {
    return this.addLink({ kind: "idea", ideaId: id }, link, authorOf(signedIn));
  }

  @Post("initiatives/:id/attachments/links")
  async addLinkToInitiative(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(newLinkSchema)) link: NewLink,
    @SignedIn() signedIn: SignedIn,
  ): Promise<AttachmentResponse> {
    return this.addLink({ kind: "initiative", initiativeId: id }, link, authorOf(signedIn));
  }

  @Post(ATTACHMENT_UPLOAD_ROUTES[0])
  async addFileToIdea(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ContractPipe(attachmentUploadQuerySchema)) query: AttachmentUploadQuery,
    @Body() body: unknown,
    @SignedIn() signedIn: SignedIn,
  ): Promise<AttachmentResponse> {
    return this.addFile({ kind: "idea", ideaId: id }, query, body, authorOf(signedIn));
  }

  @Post(ATTACHMENT_UPLOAD_ROUTES[1])
  async addFileToInitiative(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ContractPipe(attachmentUploadQuerySchema)) query: AttachmentUploadQuery,
    @Body() body: unknown,
    @SignedIn() signedIn: SignedIn,
  ): Promise<AttachmentResponse> {
    return this.addFile({ kind: "initiative", initiativeId: id }, query, body, authorOf(signedIn));
  }

  @Post(ATTACHMENT_UPLOAD_ROUTES[2])
  async addFileToTask(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ContractPipe(attachmentUploadQuerySchema)) query: AttachmentUploadQuery,
    @Body() body: unknown,
    @SignedIn() signedIn: SignedIn,
  ): Promise<AttachmentResponse> {
    return this.addFile({ kind: "task", taskId: id }, query, body, authorOf(signedIn));
  }

  /** Files space links on a Task (spec §2.1.2); Agents link with attach_file. */
  @Post("tasks/:id/attachments/files-space-links")
  async addFilesSpaceLinksToTask(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(newFilesSpaceAttachmentsSchema)) { entries }: NewFilesSpaceAttachments,
    @SignedIn() signedIn: SignedIn,
  ): Promise<AttachmentResponse[]> {
    const { added } = await this.filesSpaceLinks.addLinks(
      { kind: "task", taskId: id },
      entries,
      authorOf(signedIn),
    );
    return added.map(toAttachmentResponse);
  }

  /** Attach a copy on a Task (spec §2.1.2, "Attach a copy"). */
  @Post("tasks/:id/attachments/files-space-copies")
  async addFilesSpaceCopiesToTask(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(newFilesSpaceAttachmentsSchema)) { entries }: NewFilesSpaceAttachments,
    @SignedIn() signedIn: SignedIn,
  ): Promise<AttachmentResponse[]> {
    const copies = await this.filesSpaceLinks.addCopies(
      { kind: "task", taskId: id },
      entries,
      authorOf(signedIn),
    );
    return copies.map(toAttachmentResponse);
  }

  /**
   * A file's bytes, typed by its kind rather than by the media type it was uploaded with, since it
   * is opened on The Office's own origin: only images, Markdown, other text files as plain text
   * and sandboxed HTML show in the browser. Never kept by the browser unasked, as an Agent's new
   * copy keeps the address (spec §2.1).
   */
  @Get("attachments/:id/content")
  async content(
    @Param("id", ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { attachment, content } = await this.attachments.open(id);
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (isHtmlFile(attachment)) {
      response.setHeader("Content-Security-Policy", SANDBOXED_HTML_CONTENT_SECURITY_POLICY);
    }
    return new StreamableFile(content, servingOf(attachment));
  }

  /** Only the Attachments the signed-in user added, all or none (spec §2.1.2). */
  @Post("attachments/remove")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Body(new ContractPipe(removeAttachmentsSchema)) { attachmentIds }: RemoveAttachments,
    @SignedIn() signedIn: SignedIn,
  ): Promise<void> {
    await this.attachments.removeAll(attachmentIds, userOf(signedIn));
  }

  private async listOf(owner: AttachmentOwner): Promise<AttachmentResponse[]> {
    return (await this.filesSpaceLinks.listOf(owner)).map(toAttachmentResponse);
  }

  private async addLink(
    owner: AttachmentOwner,
    link: NewLink,
    addedBy: Author,
  ): Promise<AttachmentResponse> {
    return toAttachmentResponse(await this.attachments.addLink(owner, link, addedBy));
  }

  private async addFile(
    owner: AttachmentOwner,
    { fileName, mediaType }: AttachmentUploadQuery,
    body: unknown,
    addedBy: Author,
  ): Promise<AttachmentResponse> {
    const file = { name: fileName, mediaType, content: uploadedBytes(body) };
    return toAttachmentResponse(await this.attachments.addFile(owner, file, addedBy));
  }
}

function servingOf(attachment: Attachment): { type: string; disposition: string } {
  switch (attachment.kind) {
    case "image":
      return { type: attachment.mediaType, disposition: dispositionOf("inline", attachment.name) };
    case "document":
      return {
        type: "text/markdown; charset=utf-8",
        disposition: dispositionOf("inline", attachment.name),
      };
    default:
      if (isHtmlFile(attachment)) {
        return {
          type: "text/html; charset=utf-8",
          disposition: dispositionOf("inline", attachment.name),
        };
      }
      // A text file shows as plain text whatever it was uploaded as, so the browser runs nothing.
      if (isPlainTextFile(attachment)) {
        return {
          type: "text/plain; charset=utf-8",
          disposition: dispositionOf("inline", attachment.name),
        };
      }
      return {
        type: "application/octet-stream",
        disposition: dispositionOf("attachment", attachment.name),
      };
  }
}
