'use client';

import { useRef, useState, type DragEvent } from 'react';
import useSWR from 'swr';
import { Badge, Button, Card, ErrorText, PageHeader, Skeleton, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { formatBytes, formatDate } from '@/lib/format';
import { useSession } from '@/lib/session-context';
import type { DocumentItem, DocumentStatus } from '@/lib/types';

const ACCEPT = '.pdf,.txt,.md';

const STATUS: Record<DocumentStatus, { label: string; tone: 'neutral' | 'amber' | 'green' | 'red' }> = {
  pending: { label: 'En cola', tone: 'neutral' },
  processing: { label: 'Procesando', tone: 'amber' },
  ready: { label: 'Listo', tone: 'green' },
  failed: { label: 'Falló', tone: 'red' },
};

export default function DocumentsPage() {
  const session = useSession();
  const isOwner = session?.isOwner ?? false;
  const { data: documents, mutate } = useSWR<DocumentItem[]>('/documents', {
    // Mientras haya documentos procesándose, se consulta cada segundo y medio.
    refreshInterval: (docs) =>
      docs?.some((d) => d.status === 'pending' || d.status === 'processing') ? 1500 : 0,
  });
  const [uploading, setUploading] = useState<string[]>([]);
  const [error, setError] = useState<string>();

  async function upload(files: FileList | File[]) {
    setError(undefined);
    for (const file of Array.from(files)) {
      setUploading((list) => [...list, file.name]);
      try {
        const body = new FormData();
        body.append('file', file);
        await api('/documents', { method: 'POST', body });
        await mutate();
      } catch (err) {
        setError(`${file.name}: ${err instanceof Error ? err.message : 'no se pudo subir'}`);
      } finally {
        setUploading((list) => list.filter((name) => name !== file.name));
      }
    }
  }

  async function remove(document: DocumentItem) {
    if (!confirm(`¿Borrar "${document.name}"? El asistente va a dejar de usarlo.`)) return;
    await mutate(
      async (current) => {
        await api(`/documents/${document.id}`, { method: 'DELETE' });
        return current?.filter((d) => d.id !== document.id);
      },
      { optimisticData: (current) => current?.filter((d) => d.id !== document.id) ?? [], rollbackOnError: true },
    );
  }

  return (
    <>
      <PageHeader
        title="Documentos"
        description="Lo que el asistente sabe de tu negocio. Responde solo con esto, y si algo no está, dice que no sabe."
      />

      {!session ? (
        <Skeleton className="h-56" />
      ) : isOwner ? (
        <DropZone onFiles={upload} uploading={uploading} />
      ) : (
        <Card className="text-sm text-muted">Solo el dueño del negocio puede subir y borrar documentos.</Card>
      )}
      <div className="mt-4">
        <ErrorText>{error}</ErrorText>
      </div>

      <Card className="mt-6 p-0">
        {!documents ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : documents.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">Todavía no subiste documentos.</p>
        ) : (
          <ul className="divide-y divide-line">
            {documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-white/[0.05] text-lg">
                  {doc.mimeType === 'application/pdf' ? '📄' : '📝'}
                </span>
                <div className="min-w-[10rem] flex-1">
                  <p className="truncate font-medium">{doc.name}</p>
                  <p className="text-xs text-muted">
                    {formatBytes(doc.sizeBytes)} · {formatDate(doc.createdAt)}
                    {doc.status === 'ready' && ` · ${doc.chunkCount} fragmentos`}
                  </p>
                  {doc.error && <p className="mt-1 text-xs text-red">{doc.error}</p>}
                </div>
                <Badge tone={STATUS[doc.status].tone}>
                  {(doc.status === 'pending' || doc.status === 'processing') && <Spinner className="size-3" />}
                  {STATUS[doc.status].label}
                </Badge>
                {isOwner && (
                  <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => void remove(doc)}>
                    Borrar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function DropZone({ onFiles, uploading }: { onFiles: (files: FileList) => void; uploading: string[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    if (event.dataTransfer.files.length) onFiles(event.dataTransfer.files);
  };

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={`relative overflow-hidden rounded-2xl border-2 border-dashed p-8 text-center transition ${
        over ? 'border-violet bg-violet/10' : 'border-line bg-surface/50'
      }`}
    >
      <p className="text-3xl" aria-hidden>⇪</p>
      <p className="mt-2 font-medium">Arrastrá tus archivos acá</p>
      <p className="mt-1 text-sm text-muted">PDF, .txt o .md, hasta 5 MB. Se procesan en segundo plano.</p>
      <Button variant="ghost" className="mt-4" onClick={() => input.current?.click()}>
        Elegir archivos
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files?.length) onFiles(event.target.files);
          event.target.value = '';
        }}
      />
      {uploading.length > 0 && (
        <p className="mt-4 flex items-center justify-center gap-2 text-sm text-cyan">
          <Spinner className="size-3.5" /> Subiendo {uploading.join(', ')}…
        </p>
      )}
    </div>
  );
}
