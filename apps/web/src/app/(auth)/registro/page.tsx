import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = { title: 'Crear cuenta' };

export default function SignUpPage() {
  return <AuthForm mode="registro" />;
}
