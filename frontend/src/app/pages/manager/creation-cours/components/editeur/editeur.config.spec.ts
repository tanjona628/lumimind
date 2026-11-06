import { describe, expect, it, vi } from 'vitest';
import { creerConfigTinyMce, EditeurTinyMcePourImage } from './editeur.config';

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

  it('ajoute un bouton de rognage activé uniquement sur une image sélectionnée', () => {
    const rogner = vi.fn();
    const config = creerConfigTinyMce(rogner);
    const noeudImage = { nodeType: 1, localName: 'img' } as Node;
    const ajouterBouton = vi.fn();
    const editeur = {
      selection: { getNode: () => noeudImage, select: vi.fn() },
      undoManager: { transact: vi.fn() },
      ui: { registry: { addButton: ajouterBouton } },
      on: vi.fn(),
      off: vi.fn(),
      nodeChanged: vi.fn(),
    } as EditeurTinyMcePourImage;

    config.setup(editeur);

    const options = ajouterBouton.mock.calls[0][1] as {
      onAction: () => void;
      onSetup: (api: { setEnabled(enabled: boolean): void }) => () => void;
    };
    const setEnabled = vi.fn();
    const nettoyer = options.onSetup({ setEnabled });
    expect(setEnabled).toHaveBeenLastCalledWith(true);
    options.onAction();
    expect(rogner).toHaveBeenCalledWith(noeudImage, editeur);
    nettoyer();
    expect(editeur.off).toHaveBeenCalledWith('NodeChange', expect.any(Function));
    expect(config.toolbar).toContain('rognerImage');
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

  it('donne plus de largeur au document pour afficher les tableaux détectés', () => {
    const config = creerConfigTinyMce();

    expect(config.content_style).toContain('max-width:1100px');
  });

  it('améliore la lisibilité des tableaux dans TinyMCE', () => {
    const config = creerConfigTinyMce();

    expect(config.content_style).toContain('border-collapse:separate');
    expect(config.content_style).toContain('padding:10px 12px');
    expect(config.content_style).toContain('line-height:1.55');
    expect(config.content_style).toContain('overflow-wrap:anywhere');
  });

  it('définit une hiérarchie visuelle pour les titres et le code', () => {
    const config = creerConfigTinyMce();

    expect(config.content_style).toContain('h3 {');
    expect(config.content_style).toContain('h4 {');
    expect(config.content_style).toContain('pre {');
    expect(config.content_style).toContain('pre code {');
    expect(config.content_style).toContain('padding:24px 32px');
  });
});
