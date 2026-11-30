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
    const noeudImage = {
      nodeType: 1,
      localName: 'img',
      closest: () => null,
      style: {},
    } as unknown as Node;
    const ajouterBouton = vi.fn();
    const editeur = {
      selection: { getNode: () => noeudImage, select: vi.fn() },
      getBody: () => ({ querySelectorAll: () => [] }) as unknown as HTMLElement,
      getDoc: () => ({
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as Document,
      undoManager: {
        transact: vi.fn((callback: () => void) => callback()),
        add: vi.fn(),
      },
      ui: { registry: { addButton: ajouterBouton } },
      on: vi.fn(),
      off: vi.fn(),
      nodeChanged: vi.fn(),
    } as EditeurTinyMcePourImage;

    config.setup(editeur);

    const options = ajouterBouton.mock.calls.find(([nom]) => nom === 'rognerImage')?.[1] as {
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
    expect(config.toolbar).toContain('habillageGauche');
  });

  it('ré-ancre les images déplacées dans le bloc survolé et conserve leur habillage', () => {
    const config = creerConfigTinyMce();
    const parentDepose = { insertBefore: vi.fn() };
    const blocDepose = {
      firstChild: {},
      parentElement: parentDepose,
      closest: () => blocDepose,
      matches: (selecteur: string) => selecteur.includes('p'),
      insertBefore: vi.fn(),
    } as unknown as HTMLElement;
    const ancienParagraphe = {
      matches: () => true,
      textContent: 'Texte avant image',
      querySelector: () => null,
      remove: vi.fn(),
    } as unknown as HTMLElement;
    const cadreRogne = { draggable: true } as unknown as HTMLElement;
    const imageSimple = {
      draggable: true,
      closest: () => null,
    } as unknown as HTMLImageElement;
    const imageRognee = {
      draggable: true,
      closest: () => cadreRogne,
    } as unknown as HTMLImageElement;
    const evenements = new Map<string, () => void>();
    const ajouterBouton = vi.fn();
    const ecouteurs = new Map<string, EventListener>();
    let cibleImage!: HTMLImageElement;
    let imageRecadree!: HTMLImageElement;
    const corps = {
      clientWidth: 500,
      contains: (element: Node) =>
        element === cibleImage || element === imageRecadree || element === blocDepose,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 600 }),
      querySelectorAll: () => [imageSimple, imageRognee],
    } as unknown as HTMLElement;
    const documentEditeur = {
      addEventListener: vi.fn((event: string, callback: EventListener) => {
        ecouteurs.set(event, callback);
      }),
      removeEventListener: vi.fn(),
      elementFromPoint: () => blocDepose,
      defaultView: {
        getComputedStyle: () => ({ position: 'static' }),
        scrollX: 0,
        scrollY: 0,
      },
    } as unknown as Document;
    cibleImage = {
      draggable: true,
      style: {} as CSSStyleDeclaration,
      closest: (selecteur: string) => selecteur === 'img' ? cibleImage : null,
      getBoundingClientRect: () => ({ left: 100, top: 100, width: 80, height: 60 }),
      parentElement: ancienParagraphe,
      textContent: '',
      contains: () => false,
      currentSrc: 'data:image/png;base64,abc',
      src: 'data:image/png;base64,abc',
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
      matches: () => true,
      querySelector: () => null,
    } as unknown as HTMLImageElement;
    let cadreImageRognee!: HTMLElement;
    cadreImageRognee = {
      draggable: true,
      style: { position: 'relative' } as CSSStyleDeclaration,
      closest: (selecteur: string) =>
        selecteur === '[data-rognage-image="true"]' ? cadreImageRognee : null,
      getBoundingClientRect: () => ({ left: 220, top: 140, width: 60, height: 45 }),
      parentElement: ancienParagraphe,
      textContent: '',
      contains: () => false,
      matches: () => false,
      querySelector: () => imageRecadree,
    } as unknown as HTMLElement;
    imageRecadree = {
      draggable: true,
      style: { transform: 'translate(-20px, -10px)' } as CSSStyleDeclaration,
      currentSrc: 'data:image/png;base64,def',
      src: 'data:image/png;base64,def',
      closest: (selecteur: string) =>
        selecteur === 'img' ? imageRecadree : cadreImageRognee,
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
    } as unknown as HTMLImageElement;
    const ajouterEvenement = (
      type: string,
      valeurs: Partial<PointerEvent>,
    ): void => {
      ecouteurs.get(type)?.({
        button: 0,
        pointerId: 1,
        target: cibleImage,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        ...valeurs,
      } as PointerEvent);
    };
    const editeur = {
      selection: { getNode: () => imageSimple, select: vi.fn() },
      getBody: () => corps,
      getDoc: () => documentEditeur,
      undoManager: {
        transact: vi.fn((callback: () => void) => callback()),
        add: vi.fn(),
      },
      fire: vi.fn(),
      ui: { registry: { addButton: ajouterBouton } },
      on: vi.fn((event: string, callback: () => void) => evenements.set(event, callback)),
      off: vi.fn(),
      nodeChanged: vi.fn(),
    } as EditeurTinyMcePourImage;

    config.setup(editeur);
    evenements.get('init')?.();
    ajouterEvenement('pointerdown', { clientX: 110, clientY: 120 });
    ajouterEvenement('pointermove', { clientX: 170, clientY: 150 });
    ajouterEvenement('pointerup', { clientX: 120, clientY: 210 });
    ajouterEvenement('pointerdown', {
      target: imageRecadree,
      pointerId: 2,
      clientX: 230,
      clientY: 150,
    });
    ajouterEvenement('pointermove', {
      target: imageRecadree,
      pointerId: 2,
      clientX: 260,
      clientY: 170,
    });
    ajouterEvenement('pointerup', {
      target: imageRecadree,
      pointerId: 2,
      clientX: 400,
      clientY: 230,
    });

    expect(imageSimple.draggable).toBe(false);
    expect(cadreRogne.draggable).toBe(false);
    expect(imageRognee.draggable).toBe(false);
    expect(cibleImage.style.transform).toBe('');
    expect(cibleImage.style.float).toBe('left');
    expect(cibleImage.style.margin).toBe('0 1em 1em 0');
    expect(cibleImage.style.shapeOutside).toContain('data:image/png;base64,abc');
    expect(cadreImageRognee.style.transform).toBe('');
    expect(cadreImageRognee.style.float).toBe('right');
    expect(cadreImageRognee.style.margin).toBe('0 0 1em 1em');
    expect(cadreImageRognee.style.shapeOutside).toBe('margin-box');
    expect(imageRecadree.style.transform).toBe('translate(-20px, -10px)');
    expect(parentDepose.insertBefore).toHaveBeenNthCalledWith(1, cibleImage, blocDepose);
    expect(parentDepose.insertBefore).toHaveBeenNthCalledWith(2, cadreImageRognee, blocDepose);
    expect(blocDepose.insertBefore).not.toHaveBeenCalled();
    expect(editeur.undoManager.transact).toHaveBeenCalledTimes(2);
    expect(editeur.undoManager.add).not.toHaveBeenCalled();
    expect(editeur.fire).toHaveBeenCalledWith('change');
    expect(documentEditeur.addEventListener).toHaveBeenCalledWith(
      'pointermove',
      expect.any(Function),
      true,
    );
    expect(config.valid_styles['*']).toContain('shape-outside');
    expect(config.valid_styles['*']).toContain('float');
    expect(config.extended_valid_elements).toContain('figure[class|style]');
  });

  it('retrouve et habille une image lorsque la légende de son figure est sélectionnée', () => {
    let figure: { style: CSSStyleDeclaration; querySelector: () => HTMLImageElement };
    const image = {
      closest: () => figure,
      currentSrc: '',
      src: '',
    } as unknown as HTMLImageElement;
    figure = {
      style: {} as CSSStyleDeclaration,
      matches: () => false,
      querySelector: () => image,
    } as unknown as typeof figure;
    const legende = {
      nodeType: 1,
      closest: (selecteur: string) => selecteur === 'figure, [data-rognage-image="true"]'
        ? figure
        : null,
    } as unknown as Node;
    const ajouterBouton = vi.fn();
    const editeur = {
      selection: { getNode: () => legende, select: vi.fn() },
      getBody: () => null,
      getDoc: () => null,
      undoManager: {
        transact: vi.fn((callback: () => void) => callback()),
        add: vi.fn(),
      },
      ui: { registry: { addButton: ajouterBouton } },
      on: vi.fn(),
      off: vi.fn(),
      nodeChanged: vi.fn(),
      fire: vi.fn(),
    } as unknown as EditeurTinyMcePourImage;

    creerConfigTinyMce().setup(editeur);

    const options = ajouterBouton.mock.calls.find(([nom]) => nom === 'habillageGauche')?.[1] as {
      onAction: () => void;
    };
    options.onAction();

    expect(figure.style.float).toBe('left');
    expect(figure.style.margin).toBe('0 1em 1em 0');
  });

  it('permet de modifier l’alignement du texte extrait', () => {
    const config = creerConfigTinyMce();

    expect(config.valid_styles['*']).toContain('text-align');
  });

  it('conserve les styles DOCX de paragraphe, de surlignage et de cellule', () => {
    const config = creerConfigTinyMce();

    expect(config.valid_styles['*']).toContain('background-color');
    expect(config.valid_styles['*']).toContain('text-indent');
    expect(config.extended_valid_elements).toContain('td[colspan|rowspan|style]');
  });

  it('utilise 1 rem comme taille par défaut du contenu', () => {
    const config = creerConfigTinyMce();

    expect(config.content_style).toContain('font-size:1rem');
  });

  it('charge la langue TinyMCE depuis le bon dossier auto-hébergé', () => {
    const config = creerConfigTinyMce();

    expect(config.language_url).toBe('/tinymce/langs/fr_FR.js');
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

  it('active la saisie et la coloration des extraits de code', () => {
    const config = creerConfigTinyMce();

    expect(config.plugins).toContain('codesample');
    expect(config.toolbar).toContain('codesample');
    expect(config.content_style).toContain('.token.keyword');
  });
});
