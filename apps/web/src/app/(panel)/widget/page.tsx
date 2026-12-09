'use client';

import { useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Button, Card, ErrorText, Field, Input, PageHeader, Skeleton } from '@/components/ui';
import { api, publicApiUrl } from '@/lib/api';
import { useSession } from '@/lib/session-context';
import type { WidgetSettings } from '@/lib/types';

export default function WidgetPage() {
  const isOwner = useSession()?.isOwner ?? false;
  const { data: settings, mutate } = useSWR<WidgetSettings>('/widget/settings');
  const [draft, setDraft] = useState<{ greeting?: string; color?: string; contact?: string }>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);

  if (!settings) return <Skeleton className="h-96" />;

  const greeting = draft.greeting ?? settings.greeting;
  const color = draft.color ?? settings.color;
  const contact = draft.contact ?? settings.contact ?? '';
  const snippet = `<script src="${publicApiUrl()}/widget.js" data-key="${settings.key}" defer></script>`;

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await mutate(api<WidgetSettings>('/widget/settings', { method: 'PATCH', body: JSON.stringify({ greeting, color, contact }) }), {
        revalidate: false,
      });
      setDraft({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  }

  async function rotate() {
    if (!confirm('Se genera una clave nueva y el widget con la clave actual deja de funcionar. ¿Seguís?')) return;
    await mutate(api<WidgetSettings>('/widget/settings/rotate-key', { method: 'POST' }), { revalidate: false });
  }

  async function copy() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <PageHeader
        title="Widget"
        description="El chat que aparece en tu web. Pegá esta línea antes de </body> y listo."
        action={
          <a href={`${publicApiUrl()}/demo.html?key=${settings.key}`} target="_blank" rel="noopener" className="text-sm font-medium text-cyan hover:underline">
            Verlo en una web de ejemplo ↗
          </a>
        }
      />

      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Código para tu web</h2>
          <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => void copy()}>
            {copied ? '¡Copiado!' : 'Copiar'}
          </Button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-xl border border-line bg-bg/70 p-4 font-mono text-xs leading-relaxed text-cyan">
          {snippet}
        </pre>
        <p className="mt-3 text-xs text-muted">
          La clave es pública (va en tu web): solo sirve para preguntarle al asistente, con un límite por visitante.
          {isOwner && (
            <>
              {' '}Si la querés cambiar,{' '}
              <button onClick={() => void rotate()} className="text-pink hover:underline">
                generá una nueva
              </button>
              .
            </>
          )}
        </p>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Apariencia</h2>
          <form onSubmit={save} className="mt-4 space-y-4">
            <Field label="Mensaje de bienvenida">
              <Input
                value={greeting}
                onChange={(e) => setDraft((d) => ({ ...d, greeting: e.target.value }))}
                minLength={2}
                maxLength={200}
                disabled={!isOwner}
              />
            </Field>
            <Field label="Contacto para lo que el asistente no sabe">
              <Input
                value={contact}
                onChange={(e) => setDraft((d) => ({ ...d, contact: e.target.value }))}
                maxLength={120}
                placeholder="WhatsApp +54 9 387 000-0000"
                disabled={!isOwner}
              />
              <span className="mt-1 block text-xs text-muted">
                Cuando no encuentra la respuesta en tus documentos, el asistente lo ofrece. Vacío: solo dice que no sabe.
              </span>
            </Field>
            <Field label="Color">
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setDraft((d) => ({ ...d, color: e.target.value }))}
                  disabled={!isOwner}
                  className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-transparent"
                  aria-label="Color del widget"
                />
                <code className="text-sm text-muted">{color}</code>
              </div>
            </Field>
            <ErrorText>{error}</ErrorText>
            {isOwner ? (
              <Button type="submit" loading={saving} disabled={draft.greeting === undefined && draft.color === undefined && draft.contact === undefined}>
                Guardar
              </Button>
            ) : (
              <p className="text-sm text-muted">Solo el dueño puede cambiar la apariencia.</p>
            )}
          </form>
        </Card>

        <Card className="relative min-h-80 overflow-hidden bg-[radial-gradient(circle_at_30%_20%,rgb(255_255_255/0.05),transparent_60%)]">
          <h2 className="font-semibold">Vista previa</h2>
          <div className="absolute right-5 bottom-5 w-64 overflow-hidden rounded-2xl bg-white text-[#1d1d2b] shadow-2xl">
            <div className="px-4 py-3 text-white" style={{ background: color }}>
              <p className="text-sm font-semibold">{settings.businessName}</p>
              <p className="text-[11px] opacity-85">Responde con la información del negocio</p>
            </div>
            <div className="space-y-2 bg-[#f6f6fa] p-3">
              <p className="w-fit max-w-[85%] rounded-xl rounded-bl-sm border border-[#e6e6ef] bg-white px-3 py-2 text-xs">
                {greeting}
              </p>
              <p className="ml-auto w-fit rounded-xl rounded-br-sm px-3 py-2 text-xs text-white" style={{ background: color }}>
                ¿Abren los sábados?
              </p>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
