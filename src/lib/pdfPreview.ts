import "server-only";
import { PDFDocument } from "pdf-lib";
import type { DocumentType } from "./types";

/**
 * How many pages an unpurchased student may see. A question paper shows its
 * first page only, so the student recognises it. A marking scheme (the
 * answers) and a single-page document show nothing.
 */
export function previewPageCount(type: DocumentType, totalPages: number): number {
  return type === "QUESTIONS" && totalPages > 1 ? 1 : 0;
}

/** Returns a new PDF containing only the first `pageCount` pages of `bytes`. */
export async function truncatePdf(bytes: ArrayBuffer, pageCount: number): Promise<Uint8Array> {
  const source = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const output = await PDFDocument.create();
  const indices = Array.from({ length: pageCount }, (_, i) => i);
  const pages = await output.copyPages(source, indices);
  pages.forEach((page) => output.addPage(page));
  return output.save();
}

export async function getPdfPageCount(bytes: ArrayBuffer): Promise<number> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}
