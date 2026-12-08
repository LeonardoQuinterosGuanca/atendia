import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = { title: 'Ingresar' };

export default function SignInPage() {
  return <AuthForm mode="ingresar" />;
}
