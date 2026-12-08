'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { authRequest, session } from '@/lib/api';
import { Button, Card, ErrorText, Field, Input } from './ui';

/** Formulario de ingreso o de registro (crea el negocio y la cuenta del dueño). */
export function AuthForm({ mode }: { mode: 'ingresar' | 'registro' }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const isSignUp = mode === 'registro';

  // Si ya hay sesión, directo al panel.
  useEffect(() => {
    if (session.hasRefreshToken()) router.replace('/');
  }, [router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<
      string,
      string
    >;
    setLoading(true);
    setError(undefined);
    try {
      await authRequest(isSignUp ? '/auth/sign-up' : '/auth/token', data);
      router.replace(isSignUp ? '/documentos' : '/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo salió mal');
      setLoading(false);
    }
  }

  return (
    <Card className="p-7">
      <h1 className="text-xl font-semibold">
        {isSignUp ? 'Creá la cuenta de tu negocio' : 'Entrá a tu panel'}
      </h1>
      <p className="mt-1 text-sm text-muted">
        {isSignUp
          ? 'En dos minutos tenés un asistente respondiendo con tu información.'
          : 'Gestioná los documentos y el widget de tu negocio.'}
      </p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {isSignUp && (
          <>
            <Field label="Nombre del negocio">
              <Input name="businessName" required minLength={2} maxLength={80} placeholder="Peluquería Norte" />
            </Field>
            <Field label="Tu nombre">
              <Input name="name" required minLength={2} maxLength={80} autoComplete="name" placeholder="Ana" />
            </Field>
          </>
        )}
        <Field label="Email">
          <Input name="email" type="email" required autoComplete="email" placeholder="ana@ejemplo.com" />
        </Field>
        <Field label="Contraseña" hint={isSignUp ? 'Al menos 10 caracteres.' : undefined}>
          <Input
            name="password"
            type="password"
            required
            minLength={isSignUp ? 10 : 1}
            maxLength={128}
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" loading={loading} className="w-full">
          {isSignUp ? 'Crear cuenta' : 'Entrar'}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        {isSignUp ? '¿Ya tenés cuenta? ' : '¿Primera vez? '}
        <Link
          href={isSignUp ? '/ingresar' : '/registro'}
          className="font-medium text-cyan hover:underline"
        >
          {isSignUp ? 'Entrá' : 'Creá tu cuenta'}
        </Link>
      </p>
    </Card>
  );
}
