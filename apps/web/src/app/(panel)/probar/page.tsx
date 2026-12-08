'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Card, Input, PageHeader } from '@/components/ui';
import { askStream } from '@/lib/api';
import type { Source } from '@/lib/types';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  sources?: Source[];
  found?: boolean;
  pending?: boolean;
}

const SUGGESTIONS = ['¿Cuánto sale un corte?', '¿Abren los sábados?', '¿Dónde están ubicados?'];

export default function PlaygroundPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const nextId = useRef(0);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);
  useEffect(() => () => abort.current?.abort(), []);

  const update = (id: number, patch: Partial<Message>) =>
    setMessages((all) => all.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  async function ask(text: string) {
    const q = text.trim();
    if (q.length < 3 || busy) return;
    setQuestion('');
    setBusy(true);
    const id = (nextId.current += 2);
    setMessages((all) => [
      ...all,
      { id: id - 1, role: 'user', text: q },
      { id, role: 'assistant', text: '', pending: true },
    ]);
    abort.current = new AbortController();
    let streamed = '';
    try {
      const answer = await askStream(
        q,
        (delta) => {
          streamed += delta;
          update(id, { text: streamed });
        },
        abort.current.signal,
      );
      update(id, { text: answer.answer, sources: answer.sources, found: answer.found, pending: false });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        update(id, { text: err instanceof Error ? err.message : 'No se pudo responder.', pending: false, found: false });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Probar asistente"
        description="Preguntale como lo haría un cliente. La respuesta llega mientras se escribe y muestra de qué documento salió."
      />
      <Card className="flex h-[min(640px,calc(100vh-14rem))] flex-col p-0">
        <div ref={list} className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
          {messages.length === 0 && (
            <div className="grid h-full place-items-center text-center">
              <div>
                <p className="text-4xl" aria-hidden>✦</p>
                <p className="mt-2 text-sm text-muted">Probá con alguna de estas:</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void ask(s)}
                      className="rounded-full border border-line px-3 py-1.5 text-sm text-muted transition hover:border-violet/60 hover:text-ink"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {messages.map((m) => (
            <Bubble key={m.id} message={m} />
          ))}
        </div>
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void ask(question);
          }}
          className="flex gap-2 border-t border-line p-3"
        >
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Escribí una pregunta…"
            maxLength={500}
            aria-label="Pregunta"
          />
          <Button type="submit" loading={busy} disabled={question.trim().length < 3}>
            Enviar
          </Button>
        </form>
      </Card>
    </>
  );
}

function Bubble({ message }: { message: Message }) {
  if (message.role === 'user') {
    return (
      <div className="ml-auto max-w-[80%] animate-fade-up rounded-2xl rounded-br-md bg-gradient-to-br from-violet to-[#6d4aed] px-4 py-2.5 text-sm text-white">
        {message.text}
      </div>
    );
  }
  return (
    <div className="max-w-[85%] animate-fade-up">
      <div
        className={`rounded-2xl rounded-bl-md border px-4 py-2.5 text-sm leading-relaxed ${
          message.found === false ? 'border-amber/30 bg-amber/[0.06]' : 'border-line bg-surface-2'
        }`}
      >
        {message.text || <TypingDots />}
        {message.pending && message.text && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-violet align-middle" />}
      </div>
      {message.sources && message.sources.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {message.sources.map((s) => (
            <span
              key={`${s.documentId}-${s.page}`}
              title={s.excerpt}
              className="rounded-full bg-cyan/10 px-2.5 py-1 text-xs text-cyan"
            >
              📎 {s.documentName}
              {s.page ? ` · pág. ${s.page}` : ''} · {Math.round(s.score * 100)}%
            </span>
          ))}
        </div>
      )}
      {message.found === false && !message.pending && (
        <p className="mt-1.5 text-xs text-muted">
          Quedó registrada en «Sin respuesta» en el inicio.
        </p>
      )}
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex gap-1" aria-label="Escribiendo">
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="size-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </span>
  );
}
