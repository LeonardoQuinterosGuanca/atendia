/**
 * Idioma probable de una pregunta, para lo que el sistema dice sin pasar por
 * el modelo (el "no encontré"). El modelo ya responde en el idioma de la
 * pregunta; esto es solo para cuando ni se lo llama. Cuenta palabras muy
 * comunes de cada idioma; ante la duda, español.
 */
export type Language = 'es' | 'en' | 'pt';

const WORDS: Record<Language, Set<string>> = {
  es: new Set(
    'qué cuál cuáles cuánto cuánta dónde cuándo cómo tienen hay el la los las es son del un una hacen incluye excursión precio horario hora abren usted ustedes y o'.split(
      ' ',
    ),
  ),
  en: new Set(
    'what which how is are do does you your can where when much many the an of to tour price hours open include included there have is it and or'.split(
      ' ',
    ),
  ),
  pt: new Set(
    'qual quais quanto quanta onde quando você vocês tem têm é são não do da dos das um uma passeio preço horário abrem inclui está e ou'.split(
      ' ',
    ),
  ),
};

export function guessLanguage(text: string): Language {
  const words = text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  const score = (language: Language) =>
    words.filter((word) => WORDS[language].has(word)).length;
  const en = score('en');
  const pt = score('pt');
  const es = score('es');
  if (en > es && en >= pt) return 'en';
  if (pt > es && pt > en) return 'pt';
  return 'es';
}
