import { describe, expect, it } from 'vitest';
import { normaliserUrlMedia, normaliserUrlsMedia } from './editeur.config';

describe('normaliserUrlsMedia', () => {
  it('garde les chemins API relatifs sur la même origine', () => {
    expect(
      normaliserUrlsMedia(
        '<img src="/api/ged/media/abc123"><img src="http://localhost:8000/api/ged/media/def456">',
        'http://localhost:8000/api',
      ),
    ).toBe(
      '<img src="/api/ged/media/abc123"><img src="/api/ged/media/def456">',
    );
  });

  it('laisse intactes les URL externes et les données locales', () => {
    const contenu = '<img src="https://cdn.example.com/image.jpg"><img src="data:image/png;base64,aaa">';

    expect(normaliserUrlsMedia(contenu, 'http://localhost:8000/api')).toBe(contenu);
  });

  it('normalise les URL renvoyées par le téléversement vers un média relatif', () => {
    expect(
      normaliserUrlMedia(
        'http://localhost:8000/api/ged/media/abc123',
        'http://localhost:8000/api',
      ),
    ).toBe('/api/ged/media/abc123');
  });
});
