'use client';

import { useEffect, useRef, useState } from 'react';

const DURATION = 700;

/**
 * Muestra un número contando desde 0 (o desde el valor anterior) hasta el
 * actual. Acepta "67%" y anima solo la parte numérica. Usa
 * requestAnimationFrame (un cuadro por refresco de pantalla, se pausa solo si
 * la pestaña no se ve) y respeta "reducir movimiento".
 */
export function CountUp({ value }: { value: number | string }) {
  const match = /^(\d+)(.*)$/.exec(String(value));
  const target = match ? Number(match[1]) : null;
  const suffix = match ? match[2] : '';
  const [shown, setShown] = useState(0);
  // El último número dibujado, para seguir desde ahí si el valor cambia.
  const last = useRef(0);

  useEffect(() => {
    if (target === null) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      last.current = target;
      const frame = requestAnimationFrame(() => setShown(target));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const from = last.current;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      const eased = 1 - (1 - t) ** 3; // arranca rápido y frena suave
      last.current = Math.round(from + (target - from) * eased);
      setShown(last.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  if (target === null) return <>{value}</>;
  return (
    <>
      {shown}
      {suffix}
    </>
  );
}
