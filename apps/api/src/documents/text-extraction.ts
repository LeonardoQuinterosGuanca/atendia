import { extractText, getDocumentProxy } from 'unpdf';

/** El texto de una página (los .txt y .md cuentan como una sola, sin número). */
export interface PageText {
  page: number | null;
  text: string;
}

export const SUPPORTED_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
};

/** El tipo se decide por la extensión: el navegador no siempre manda bien el mimetype de un .md. */
export function detectMimeType(filename: string): string | undefined {
  const extension = /\.[^.]+$/.exec(filename.toLowerCase())?.[0];
  return extension ? SUPPORTED_TYPES[extension] : undefined;
}

export async function extractPages(
  file: Buffer,
  mimeType: string,
): Promise<PageText[]> {
  if (mimeType === 'application/pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(file));
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map((pageText, i) => ({ page: i + 1, text: pageText }));
  }
  return [{ page: null, text: file.toString('utf8') }];
}
