'use client';

import { useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Badge, Button, Card, ErrorText, Field, Input, PageHeader, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session-context';
import type { User } from '@/lib/types';

export default function TeamPage() {
  const session = useSession();
  const me = session?.user;
  const isOwner = session?.isOwner ?? false;
  const { data: members, mutate } = useSWR<User[]>('/members');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setError(undefined);
    try {
      await api('/members', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      form.reset();
      await mutate();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo agregar');
    } finally {
      setSaving(false);
    }
  }

  async function remove(member: User) {
    if (!confirm(`¿Sacar a ${member.name} del equipo? Se cierran sus sesiones.`)) return;
    await api(`/members/${member.id}`, { method: 'DELETE' });
    await mutate();
  }

  return (
    <>
      <PageHeader title="Equipo" description="Quiénes pueden entrar al panel. El equipo puede ver todo y probar el asistente; solo el dueño cambia documentos y widget." />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card className="p-0">
          {!members ? (
            <div className="p-5"><Skeleton className="h-24" /></div>
          ) : (
            <ul className="divide-y divide-line">
              {members.map((m) => (
                <li key={m.id} className="flex items-center gap-4 px-5 py-4">
                  <span aria-hidden className="grid size-10 place-items-center rounded-full bg-gradient-to-br from-violet/40 to-cyan/30 font-semibold">
                    {m.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {m.name} {m.id === me?.id && <span className="text-xs text-muted">(vos)</span>}
                    </p>
                    <p className="truncate text-xs text-muted">{m.email}</p>
                  </div>
                  <Badge tone={m.role === 'owner' ? 'violet' : 'neutral'}>{m.role === 'owner' ? 'Dueño' : 'Equipo'}</Badge>
                  {isOwner && m.id !== me?.id && (
                    <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => void remove(m)}>
                      Sacar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {isOwner && (
          <Card>
            <h2 className="font-semibold">Sumar a alguien</h2>
            <form onSubmit={add} className="mt-4 space-y-4">
              <Field label="Nombre"><Input name="name" required minLength={2} maxLength={80} /></Field>
              <Field label="Email"><Input name="email" type="email" required /></Field>
              <Field label="Contraseña inicial" hint="Pasásela a la persona; al menos 10 caracteres.">
                <Input name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
              </Field>
              <ErrorText>{error}</ErrorText>
              <Button type="submit" loading={saving} className="w-full">Agregar</Button>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
