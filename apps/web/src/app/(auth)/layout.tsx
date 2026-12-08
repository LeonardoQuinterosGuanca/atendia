import Link from 'next/link';
import { Logo } from '@/components/ui';

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-12">
      <div className="w-full max-w-sm animate-fade-up">
        <Link href="/ingresar" className="mb-8 flex justify-center text-lg">
          <Logo />
        </Link>
        {children}
      </div>
    </main>
  );
}
