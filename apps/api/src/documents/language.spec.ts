import { guessLanguage } from './language.js';

describe('idioma de la pregunta', () => {
  it.each([
    ['¿Cuánto sale la excursión a Cafayate?', 'es'],
    ['¿A qué hora pasan a buscar?', 'es'],
    ['How much is the tour to Cafayate?', 'en'],
    ['What time do you pick us up at the hotel?', 'en'],
    ['Quanto custa o passeio para Cafayate?', 'pt'],
    ['Vocês buscam no hotel? Qual é o horário?', 'pt'],
  ])('"%s" → %s', (question, language) => {
    expect(guessLanguage(question)).toBe(language);
  });

  it('ante la duda (o sin palabras conocidas), español', () => {
    expect(guessLanguage('Cafayate')).toBe('es');
    expect(guessLanguage('')).toBe('es');
  });
});
