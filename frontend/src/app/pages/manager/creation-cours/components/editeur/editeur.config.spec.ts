import { describe, expect, it } from 'vitest';
import { creerConfigTinyMce } from './editeur.config';

describe('creerConfigTinyMce', () => {
  it('permet d’insérer une image locale sans activer les médias', () => {
    const config = creerConfigTinyMce();

    expect(config.plugins).toContain('image');
    expect(config.plugins).not.toContain('media');
    expect(config.toolbar).toContain('image');
    expect(config.toolbar).not.toContain('media');
    expect(config.file_picker_types).toBe('image');
    expect(config.file_picker_callback).toBeTypeOf('function');
  });

  it('permet de modifier l’alignement du texte extrait', () => {
    const config = creerConfigTinyMce();

    expect(config.valid_styles['*']).toContain('text-align');
  });

  it('utilise 12 pt comme taille par défaut du contenu', () => {
    const config = creerConfigTinyMce();

    expect(config.content_style).toContain('font-size:12pt');
  });

  it('conserve la hauteur initiale de TinyMCE', () => {
    const config = creerConfigTinyMce();

    expect(config.height).toBe(880);
    expect(config.min_height).toBe(600);
  });

  it('améliore la lisibilité des tableaux dans TinyMCE', () => {
    const config = creerConfigTinyMce();

    expect(config.content_style).toContain('border-collapse:separate');
    expect(config.content_style).toContain('padding:10px 12px');
    expect(config.content_style).toContain('line-height:1.55');
    expect(config.content_style).toContain('overflow-wrap:anywhere');
  });
});
