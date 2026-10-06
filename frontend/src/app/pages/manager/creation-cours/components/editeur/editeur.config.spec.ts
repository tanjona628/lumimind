import { describe, expect, it } from 'vitest';
import { normaliserUrlsMedia } from './editeur.config';

describe('normaliserUrlsMedia', () => {
  it('convertit les images relatives de l’API en URL absolue', () => {
    expect(
      normaliserUrlsMedia(
        '<img src="/api/ged/media/abc123"><img src="http://localhost:8000/api/ged/media/def456">',
        'http://localhost:8000/api',
      ),
    ).toBe(
      '<img src="http://localhost:8000/api/ged/media/abc123"><img src="http://localhost:8000/api/ged/media/def456">',
    );
  });

  it('laisse intactes les URL externes et les données locales', () => {
    const contenu = '<img src="https://cdn.example.com/image.jpg"><img src="data:image/png;base64,aaa">';

    expect(normaliserUrlsMedia(contenu, 'http://localhost:8000/api')).toBe(contenu);
  });
});
