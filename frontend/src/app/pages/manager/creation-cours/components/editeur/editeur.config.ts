/** Configuration TinyMCE auto-hébergée pour l’édition de texte uniquement. */
export interface EditeurTinyMcePourImage {
  selection: {
    getNode(): Node;
    select(node: Node): void;
  };
  getBody(): HTMLElement | null;
  getDoc(): Document | null;
  undoManager: {
    transact(callback: () => void): void;
    add(): void;
  };
  ui: {
    registry: {
      addButton(
        nom: string,
        options: {
          text: string;
          tooltip: string;
          onAction: () => void;
          onSetup: (api: { setEnabled(enabled: boolean): void }) => () => void;
        },
      ): void;
    };
  };
  on(event: string, callback: () => void): void;
  off(event: string, callback: () => void): void;
  fire(event: 'change'): void;
  nodeChanged(): void;
}

interface DeplacementImage {
  element: HTMLElement;
  pointeurX: number;
  pointeurY: number;
  identifiantPointeur: number;
  commence: boolean;
}

export function creerConfigTinyMce(
  ouvrirRognageImage: (
    image: HTMLImageElement,
    editeur: EditeurTinyMcePourImage,
  ) => void = () => undefined,
) {
  return {
    height: 880,
    min_height: 600,
    menubar: true,
    language: 'fr',
    language_url: '/tinymce/langs/fr_FR.js',
    content_language: 'fr',
    base_url: '/tinymce',
    suffix: '.min',
    plugins: [
      'advlist',
      'autolink',
      'image',
      'codesample',
      'lists',
      'link',
      'charmap',
      'preview',
      'anchor',
      'searchreplace',
      'visualblocks',
      'code',
      'fullscreen',
      'insertdatetime',
      'table',
      'help',
      'wordcount',
    ],
    toolbar:
      'undo redo | blocks | fontfamily fontsize | bold italic forecolor backcolor | ' +
      'image rognerImage habillageGauche habillageDroite habillageAucun | ' +
      'codesample | ' +
      'alignleft aligncenter alignright alignjustify | ' +
      'bullist numlist outdent indent | link | removeformat | help',
    setup: (editeur: EditeurTinyMcePourImage) => {
      let deplacement: DeplacementImage | null = null;
      const trouverImage = (): HTMLImageElement | null => {
        const noeud = editeur.selection.getNode();
        const element = noeud.nodeType === 1
          ? noeud as Element
          : noeud.parentElement;
        if (!element) return null;
        if (element.localName === 'img') return element as HTMLImageElement;
        return element.closest('figure, [data-rognage-image="true"]')?.querySelector('img') ?? null;
      };
      const trouverBlocImage = (image: HTMLImageElement): HTMLElement =>
        image.closest<HTMLElement>('figure') ??
        image.closest<HTMLElement>('[data-rognage-image="true"]') ??
        image;
      const appliquerHabillageImage = (
        element: HTMLElement,
        cote: 'left' | 'right' | 'none',
      ): void => {
        const image = element.matches('img') ? element as HTMLImageElement : element.querySelector('img');
        element.style.position = 'static';
        element.style.left = '';
        element.style.top = '';
        element.style.transform = '';
        element.style.maxWidth = '100%';
        element.style.zIndex = '';
        if (cote === 'none') {
          element.style.float = 'none';
          element.style.display = 'block';
          element.style.margin = '1em auto';
          element.style.shapeOutside = '';
          element.style.shapeMargin = '';
          return;
        }

        element.style.display = '';
        element.style.float = cote;
        element.style.margin = cote === 'left' ? '0 1em 1em 0' : '0 0 1em 1em';
        const source = image?.currentSrc || image?.src;
        element.style.shapeOutside = image && element === image && source
          ? `url("${source.replace(/["\\]/g, '\\$&')}")`
          : 'margin-box';
        element.style.shapeMargin = '8px';
      };
      const preparerImagesDeplacables = (): void => {
        const corps = editeur.getBody();
        if (!corps) return;
        corps.querySelectorAll<HTMLImageElement>('img').forEach((image) => {
          const element = trouverBlocImage(image);
          const position = editeur.getDoc()?.defaultView?.getComputedStyle(element).position;
          if (position === 'absolute' && !element.closest('.pdf-crop-page')) {
            appliquerHabillageImage(element, 'left');
          }
          element.draggable = false;
          image.draggable = false;
        });
      };
      const commencerDeplacement = (event: PointerEvent): void => {
        if (event.button !== 0) return;
        const cible = event.target as HTMLElement | null;
        const image = cible?.closest?.('img') as HTMLImageElement | null;
        const corps = editeur.getBody();
        if (!image || !corps?.contains(image)) return;

        const element = trouverBlocImage(image);
        const documentEditeur = editeur.getDoc();
        if (!documentEditeur) return;

        event.preventDefault();
        event.stopPropagation();
        editeur.selection.select(element);
        editeur.nodeChanged();
        image.setPointerCapture(event.pointerId);
        deplacement = {
          element,
          pointeurX: event.clientX,
          pointeurY: event.clientY,
          identifiantPointeur: event.pointerId,
          commence: false,
        };
      };
      const deplacerImage = (event: PointerEvent): void => {
        if (!deplacement || event.pointerId !== deplacement.identifiantPointeur) return;
        const deltaX = event.clientX - deplacement.pointeurX;
        const deltaY = event.clientY - deplacement.pointeurY;
        if (!deplacement.commence && Math.hypot(deltaX, deltaY) < 3) return;

        event.preventDefault();
        if (!deplacement.commence) {
          deplacement.commence = true;
        }
        deplacement.element.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
        deplacement.element.style.cursor = 'grabbing';
      };
      const terminerDeplacement = (event: PointerEvent): void => {
        if (!deplacement || event.pointerId !== deplacement.identifiantPointeur) return;
        const { element, commence } = deplacement;
        const documentEditeur = editeur.getDoc();
        const image = element.matches('img') ? element : element.querySelector('img');
        if (image?.hasPointerCapture(event.pointerId)) {
          image.releasePointerCapture(event.pointerId);
        }
        deplacement = null;
        if (!commence) return;
        element.style.cursor = '';
        const corps = editeur.getBody();
        if (!corps || !documentEditeur) {
          element.style.transform = '';
          return;
        }

        element.style.pointerEvents = 'none';
        const dessous = documentEditeur.elementFromPoint(event.clientX, event.clientY);
        element.style.pointerEvents = '';
        const bloc = dessous?.closest<HTMLElement>('p, h1, h2, h3, h4, li, td, th') ?? null;
        const ancienParent = element.parentElement;
        const zoneCorps = corps.getBoundingClientRect();
        const cote = event.clientX - zoneCorps.left < zoneCorps.width / 2 ? 'left' : 'right';
        editeur.undoManager.transact(() => {
          element.style.transform = '';
          if (bloc && corps.contains(bloc) && !element.contains(bloc)) {
            if (bloc.matches('p, h1, h2, h3, h4') && bloc.parentElement) {
              bloc.parentElement.insertBefore(element, bloc);
            } else {
              bloc.insertBefore(element, bloc.firstChild);
            }
          }
          appliquerHabillageImage(element, cote);
          if (
            ancienParent?.matches('p') &&
            ancienParent !== bloc &&
            !ancienParent.textContent?.trim() &&
            !ancienParent.querySelector('img')
          ) {
            ancienParent.remove();
          }
        });
        editeur.nodeChanged();
        editeur.fire('change');
      };
      let documentEcoute: Document | null = null;
      const retirerEcouteurs = (): void => {
        if (!documentEcoute) return;
        documentEcoute.removeEventListener('pointerdown', commencerDeplacement, true);
        documentEcoute.removeEventListener('pointermove', deplacerImage, true);
        documentEcoute.removeEventListener('pointerup', terminerDeplacement, true);
        documentEcoute.removeEventListener('pointercancel', terminerDeplacement, true);
        documentEcoute = null;
      };
      editeur.on('init', () => {
        documentEcoute = editeur.getDoc();
        if (!documentEcoute) return;
        documentEcoute.addEventListener('pointerdown', commencerDeplacement, true);
        documentEcoute.addEventListener('pointermove', deplacerImage, true);
        documentEcoute.addEventListener('pointerup', terminerDeplacement, true);
        documentEcoute.addEventListener('pointercancel', terminerDeplacement, true);
        preparerImagesDeplacables();
      });
      editeur.on('remove', retirerEcouteurs);
      editeur.on('SetContent', preparerImagesDeplacables);
      const definirHabillage = (cote: 'left' | 'right' | 'none'): void => {
        const image = trouverImage();
        if (!image) return;
        const element = trouverBlocImage(image);
        editeur.undoManager.transact(() => appliquerHabillageImage(element, cote));
        editeur.nodeChanged();
        editeur.fire('change');
      };
      const ajouterBoutonHabillage = (
        nom: string,
        text: string,
        tooltip: string,
        cote: 'left' | 'right' | 'none',
      ): void => {
        editeur.ui.registry.addButton(nom, {
          text,
          tooltip,
          onAction: () => definirHabillage(cote),
          onSetup: (api) => {
            const actualiser = (): void => api.setEnabled(trouverImage() !== null);
            editeur.on('NodeChange', actualiser);
            actualiser();
            return () => editeur.off('NodeChange', actualiser);
          },
        });
      };
      ajouterBoutonHabillage('habillageGauche', 'Image à gauche', 'Texte autour, image à gauche', 'left');
      ajouterBoutonHabillage('habillageDroite', 'Image à droite', 'Texte autour, image à droite', 'right');
      ajouterBoutonHabillage('habillageAucun', 'Sans habillage', 'Image seule, centrée', 'none');
      editeur.ui.registry.addButton('rognerImage', {
        text: 'Rogner',
        tooltip: 'Rogner l’image sélectionnée',
        onAction: () => {
          const image = trouverImage();
          if (image) ouvrirRognageImage(image, editeur);
        },
        onSetup: (api) => {
          const actualiser = (): void => {
            preparerImagesDeplacables();
            api.setEnabled(trouverImage() !== null);
          };
          editeur.on('NodeChange', actualiser);
          actualiser();
          return () => editeur.off('NodeChange', actualiser);
        },
      });
    },
    file_picker_types: 'image',
    file_picker_callback: (
      callback: (url: string, meta?: Record<string, any>) => void,
      _value: string,
      meta: Record<string, any>,
    ) => {
      if (meta['filetype'] !== 'image') return;
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file?.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.addEventListener('load', () => {
          if (typeof reader.result === 'string') {
            callback(reader.result, { alt: file.name });
          }
        });
        reader.readAsDataURL(file);
      });
      input.click();
    },
    extended_valid_elements:
      'div[class|id|style|data-rognage-id],figure[class|style],figcaption[class|style],p[style],span[class|style|draggable|data-rognage-image|data-rognage-x|data-rognage-y|data-rognage-largeur|data-rognage-hauteur|data-image-largeur|data-image-hauteur],table[style],thead,tbody,tfoot,tr,th[colspan|rowspan|style],td[colspan|rowspan|style]',
    valid_styles: {
      '*': 'color,font-size,font-family,font-weight,font-style,text-decoration,text-align,line-height,' +
        'text-decoration-style,text-transform,font-variant,text-indent,position,left,top,width,height,' +
        'box-sizing,overflow,margin,background,background-color,padding,border,border-width,border-style,' +
        'border-color,display,transform,float,shape-outside,shape-margin,vertical-align,max-width,z-index,cursor',
    },
    font_size_formats: '0.75rem 0.875rem 1rem 1.125rem 1.25rem 1.5rem 2rem 3rem',
    content_security_policy:
      "default-src 'self'; img-src 'self' data: blob: http: https:; media-src 'self' data: blob: http://localhost:8000 http://192.168.12.170; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;",
    content_style:
      'html { min-height:100%; background:#fff; } ' +
      '@font-face { font-family:Poppins; font-style:normal; font-weight:400; font-display:swap; ' +
        'src:url("/assets/fonts/poppins/poppins-latin-400-normal.woff2") format("woff2"); } ' +
      '@font-face { font-family:Poppins; font-style:normal; font-weight:500; font-display:swap; ' +
        'src:url("/assets/fonts/poppins/poppins-latin-500-normal.woff2") format("woff2"); } ' +
      '@font-face { font-family:Poppins; font-style:normal; font-weight:600; font-display:swap; ' +
        'src:url("/assets/fonts/poppins/poppins-latin-600-normal.woff2") format("woff2"); } ' +
      'body { position:relative; box-sizing:border-box; min-height:100%; max-width:1100px; margin:0 auto; padding:24px 32px; ' +
        'background:#fff; color:#252a27; font-family:Poppins,sans-serif; font-size:1rem; line-height:1.6; } ' +
      'h2,h3,h4 { color:#202622; font-family:inherit; font-weight:600; } ' +
      'h2 { margin:1.8em 0 .6em; padding-bottom:.3em; border-bottom:1px solid #dfe9e1; font-size:1.5rem; line-height:1.3; } ' +
      'h3 { margin:1.6em 0 .5em; font-size:1.25rem; line-height:1.3; } ' +
      'h4 { margin:1.4em 0 .4em; font-size:1.125rem; line-height:1.4; font-weight:500; } ' +
      'p,ul,ol { margin:0 0 1em; } ul,ol { padding-left:1.6em; } li { margin-bottom:.3em; } ' +
      'pre { margin:1em 0; padding:12px 16px; border-radius:6px; background:#202622; color:#f4f7f4; ' +
        'font-family:Consolas,ui-monospace,monospace; font-size:.875rem; line-height:1.5; ' +
        'white-space:pre-wrap; overflow-wrap:anywhere; } ' +
      '.token.comment,.token.prolog,.token.doctype,.token.cdata { color:#8b949e; } ' +
      '.token.punctuation { color:#c9d1d9; } .token.property,.token.tag,.token.boolean,.token.number,' +
        '.token.constant,.token.symbol,.token.deleted { color:#79c0ff; } ' +
      '.token.selector,.token.attr-name,.token.string,.token.char,.token.builtin,.token.inserted { color:#a5d6ff; } ' +
      '.token.operator,.token.entity,.token.url,.language-css .token.string,.style .token.string { color:#d2a8ff; } ' +
      '.token.atrule,.token.attr-value,.token.keyword { color:#ff7b72; } ' +
      '.token.function,.token.class-name { color:#d2a8ff; } .token.regex,.token.important,.token.variable { color:#ffa657; } ' +
      'code { padding:.1em .35em; border-radius:3px; background:#edf2ee; ' +
        'font-family:Consolas,ui-monospace,monospace; font-size:.875rem; } pre code { padding:0; background:none; } ' +
      'table { width:100%; max-width:100%; margin:1.25em 0; border:1px solid #cbd5ce; ' +
        'border-collapse:separate; border-spacing:0; table-layout:auto; } ' +
      'th,td { min-width:7rem; padding:10px 12px; border-right:1px solid #cbd5ce; ' +
        'border-bottom:1px solid #cbd5ce; text-align:left; vertical-align:top; ' +
        'font-size:0.875rem; line-height:1.5; white-space:normal; overflow-wrap:anywhere; } ' +
      'tr > :last-child { border-right:0; } tbody tr:last-child > * { border-bottom:0; } ' +
      'th { background:#edf5ef; font-weight:bold; } ' +
      'td p,th p { margin:0 0 0.65em; line-height:inherit; } ' +
      'td p:last-child,th p:last-child { margin-bottom:0; } ' +
      'td ul,td ol,th ul,th ol { margin:0.35em 0; padding-left:1.4em; } ' +
      'figure { max-width:100%; margin:1em 0; } figcaption { margin-top:.4em; color:#59645e; font-size:.75rem; line-height:1.4; } ' +
      'img { max-width:100%; height:auto; cursor:grab; touch-action:none; } ' +
      'span[data-rognage-image="true"] { display:inline-block; overflow:hidden; line-height:0; cursor:grab; touch-action:none; } ' +
      'span[data-rognage-image="true"] img { max-width:none; }',
  };
}
