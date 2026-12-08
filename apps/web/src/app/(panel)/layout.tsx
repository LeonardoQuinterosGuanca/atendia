import { PanelShell } from '@/components/panel-shell';

export default function PanelLayout({ children }: LayoutProps<'/'>) {
  return <PanelShell>{children}</PanelShell>;
}
