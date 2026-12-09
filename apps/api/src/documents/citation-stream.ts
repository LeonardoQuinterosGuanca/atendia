import { NOT_FOUND_MARKER } from '../ai/ai.provider.js';

/**
 * Procesa la respuesta del modelo a medida que llega: saca las citas ("[1]")
 * del texto que ve el cliente y las anota aparte, y detecta la marca de "no
 * encontrado". Una cita puede llegar partida entre dos pedazos ("[" y "1]"),
 * así que lo que podría ser el principio de una se guarda hasta el siguiente.
 */
export class CitationStream {
  readonly citations = new Set<number>();
  private pending = '';
  private started = false;
  private notFound = false;
  private emitted = '';

  /** Agrega un pedazo y devuelve el texto que ya se puede mostrar. */
  push(chunk: string): string {
    if (this.notFound) return '';
    this.pending += chunk;

    // Al principio se espera a tener suficiente texto para saber si es la marca.
    if (!this.started) {
      const head = this.pending.trimStart();
      if (NOT_FOUND_MARKER.startsWith(head)) return '';
      if (head.startsWith(NOT_FOUND_MARKER)) {
        this.notFound = true;
        return '';
      }
      this.started = true;
      this.pending = head;
    }
    return this.drain(false);
  }

  /** Lo que quedaba guardado, al terminar. */
  end(): string {
    if (!this.started && NOT_FOUND_MARKER.startsWith(this.pending.trim())) {
      this.notFound = true; // vacío o la marca incompleta: no hay respuesta
    }
    return this.notFound ? '' : this.drain(true);
  }

  get found() {
    return !this.notFound && this.emitted.trim().length > 0;
  }

  /** El texto completo que se mostró, sin citas. */
  get text() {
    return this.emitted.trim();
  }

  private drain(final: boolean): string {
    let text = this.pending.replace(
      /(?:\s*,)?\s*\[(\d+(?:\s*,\s*\d+)*)\]/g,
      (_, refs: string) => {
        for (const ref of refs.split(',')) this.citations.add(Number(ref));
        return '';
      },
    );
    this.pending = '';
    // Un "[" sin cerrar al final puede ser una cita a medias, y los espacios
    // o una coma finales pueden ir antes de una cita ("[1], [2]"): se guardan
    // hasta el próximo pedazo.
    const open = final ? -1 : text.search(/(\s*,)?\s*(\[[\d,\s]*)?$/);
    if (open !== -1 && open < text.length) {
      this.pending = text.slice(open);
      text = text.slice(0, open);
    }
    this.emitted += text;
    return text;
  }
}
