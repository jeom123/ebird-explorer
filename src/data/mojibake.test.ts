import { describe, it, expect } from 'vitest';
import { fixMojibake } from './mojibake';

describe('fixMojibake', () => {
  it('repairs UTF-8 read as Windows-1252', () => {
    expect(fixMojibake('MalmÃ¶--Ã–resundsparken')).toBe('Malmö--Öresundsparken');
    expect(fixMojibake('KÃ¤rr â€“ Ã…land')).toBe('Kärr – Åland');
  });
  it('leaves correct text alone', () => {
    expect(fixMojibake('Malmö–Öresund, Åland')).toBe('Malmö–Öresund, Åland');
    expect(fixMojibake('Plain ASCII')).toBe('Plain ASCII');
  });
});
