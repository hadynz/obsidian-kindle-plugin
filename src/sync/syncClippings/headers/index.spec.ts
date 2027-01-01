import { normalizeHeader } from './';

describe('My Clippings header normalization', () => {
  it('handles the labels and timestamp independently', () => {
    expect(
      normalizeHeader('- Meine Notiz auf Seite 3 | Position 8 – 9 | 添加于 2024年1月2日')
    ).toBe('- Meine Note auf page 3 | Location 8-9 |2024-01-02T00:00:00.000Z');
  });

  it('leaves unfamiliar metadata and numeric date separators intact', () => {
    const header = '- Your Highlight on Location 19 | Added on 2024 – 02 – 03';
    expect(normalizeHeader(header)).toBe(header);
  });

  it('does not apply label replacements inside a timestamp', () => {
    expect(normalizeHeader('- Meine Notiz bei Position 7 | Notiz auf Seite 2')).toBe(
      '- Meine Note bei Location 7 | Notiz auf Seite 2'
    );
  });

  it('keeps the labels when a recognized date is invalid', () => {
    expect(normalizeHeader('- 您在位置 #3 的标注 | 添加于 2023年2月29日')).toBe(
      '- 您在Location #3 的标注 |'
    );
  });
});
