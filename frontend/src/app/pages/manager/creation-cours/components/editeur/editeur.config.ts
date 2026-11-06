/** Configuration TinyMCE auto-hébergée pour l’édition de texte uniquement. */
export interface EditeurTinyMcePourImage {
  selection: {
    getNode(): Node;
    select(node: Node): void;
  };
  undoManager: {
    transact(callback: () => void): void;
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
  nodeChanged(): void;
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
    language: 'fr_FR',
    language_url: '/tinyMCE/langs/fr_FR.js',
    base_url: '/tinymce',
    suffix: '.min',
    plugins: [
      'advlist',
      'autolink',
      'image',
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
      'undo redo | blocks | fontfamily fontsize | bold italic forecolor backcolor | image rognerImage | ' +
      'alignleft aligncenter alignright alignjustify | ' +
      'bullist numlist outdent indent | link | removeformat | help',
    setup: (editeur: EditeurTinyMcePourImage) => {
      const trouverImage = (): HTMLImageElement | null => {
        const noeud = editeur.selection.getNode();
        if (noeud.nodeType !== 1) return null;
        const element = noeud as Element;
        if (element.localName === 'img') return element as HTMLImageElement;
        return element.closest('[data-rognage-image="true"]')?.querySelector('img') ?? null;
      };
      editeur.ui.registry.addButton('rognerImage', {
        text: 'Rogner',
        tooltip: 'Rogner l’image sélectionnée',
        onAction: () => {
          const image = trouverImage();
          if (image) ouvrirRognageImage(image, editeur);
        },
        onSetup: (api) => {
          const actualiser = (): void => api.setEnabled(trouverImage() !== null);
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
      'div[class|id|style|data-rognage-id],p[style],span[class|style|data-rognage-image|data-rognage-x|data-rognage-y|data-rognage-largeur|data-rognage-hauteur|data-image-largeur|data-image-hauteur]',
    valid_styles: {
      '*': 'color,font-size,font-family,font-weight,font-style,text-decoration,text-align,line-height,' +
        'position,left,top,width,height,box-sizing,overflow,margin,background,display,transform,' +
        'vertical-align,max-width',
    },
    font_size_formats: '8pt 9pt 10pt 11pt 12pt 14pt 16pt 18pt 24pt 36pt',
    content_security_policy:
      "default-src 'self'; img-src 'self' data: blob: http: https:; media-src 'self' data: blob: http://localhost:8000 http://192.168.12.170; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;",
    content_style:
      'html { min-height:100%; background:#fff; } ' +
      'body { box-sizing:border-box; min-height:100%; max-width:1100px; margin:0 auto; padding:24px 32px; ' +
        'background:#fff; color:#252a27; font-family:Helvetica,Arial,sans-serif; font-size:12pt; line-height:1.7; } ' +
      'h2,h3,h4 { color:#202622; font-family:inherit; font-weight:700; line-height:1.25; } ' +
      'h2 { margin:1.8em 0 .6em; padding-bottom:.3em; border-bottom:1px solid #dfe9e1; font-size:1.6em; } ' +
      'h3 { margin:1.6em 0 .5em; font-size:1.3em; } ' +
      'h4 { margin:1.4em 0 .4em; font-size:1.1em; } ' +
      'p,ul,ol { margin:0 0 1em; } ul,ol { padding-left:1.6em; } li { margin-bottom:.3em; } ' +
      'pre { margin:1em 0; padding:12px 16px; border-radius:6px; background:#202622; color:#f4f7f4; ' +
        'font-family:Consolas,ui-monospace,monospace; font-size:.9em; line-height:1.5; ' +
        'white-space:pre-wrap; overflow-wrap:anywhere; } ' +
      'code { padding:.1em .35em; border-radius:3px; background:#edf2ee; ' +
        'font-family:Consolas,ui-monospace,monospace; font-size:.9em; } pre code { padding:0; background:none; } ' +
      'table { width:100%; max-width:100%; margin:1.25em 0; border:1px solid #cbd5ce; ' +
        'border-collapse:separate; border-spacing:0; table-layout:auto; } ' +
      'th,td { min-width:7rem; padding:10px 12px; border-right:1px solid #cbd5ce; ' +
        'border-bottom:1px solid #cbd5ce; text-align:left; vertical-align:top; ' +
        'font-size:0.95em; line-height:1.55; white-space:normal; overflow-wrap:anywhere; } ' +
      'tr > :last-child { border-right:0; } tbody tr:last-child > * { border-bottom:0; } ' +
      'th { background:#edf5ef; font-weight:bold; } ' +
      'td p,th p { margin:0 0 0.65em; line-height:inherit; } ' +
      'td p:last-child,th p:last-child { margin-bottom:0; } ' +
      'td ul,td ol,th ul,th ol { margin:0.35em 0; padding-left:1.4em; } ' +
      'img { max-width:100%; height:auto; } ' +
      'span[data-rognage-image="true"] { display:inline-block; overflow:hidden; line-height:0; } ' +
      'span[data-rognage-image="true"] img { max-width:none; }',
  };
}
