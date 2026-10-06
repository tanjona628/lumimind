export type FilePickerCallback = (
  url: string,
  meta?: Record<string, any>,
) => void;

/** Signature attendue par TinyMCE pour son sélecteur de fichiers. */
export type FilePickerHandler = (
  callback: FilePickerCallback,
  value: string,
  meta: Record<string, any>,
) => void;

/**
 * Remplace les URL internes de l’API par une URL absolue compatible avec le domaine courant.
 * Les autres sources (HTTPS, blob, data) sont conservées inchangées.
 */
export function normaliserUrlsMedia(contenu: string, apiUrl: string): string {
  if (!contenu || !apiUrl) return contenu;

  try {
    const apiBaseUrl = new URL(apiUrl, window.location.origin).toString().replace(/\/$/, '');
    return contenu.replace(/(src=)(['"])(\/\/?api\/[^'\"]+)(\2)/gi, (match, prefix, quote, url) => {
      const chemin = url.replace(/^\/?api/, '');
      return `${prefix}${quote}${apiBaseUrl}${chemin}${quote}`;
    });
  } catch {
    return contenu;
  }
}

/**
 * Configuration TinyMCE auto-hébergée (`base_url: /tinymce`).
 *
 * L'insertion réelle des fichiers est déléguée au composant via `filePickerHandler`.
 */
export function creerConfigTinyMce(filePickerHandler: FilePickerHandler) {
  return {
    height: 880,
    min_height: 600,
    menubar: true,
    base_url: '/tinymce',
    suffix: '.min',
    plugins: [
      'advlist',
      'autolink',
      'lists',
      'link',
      'image',
      'media',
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
      'undo redo | blocks | bold italic backcolor | ' +
      'alignleft aligncenter alignright alignjustify | ' +
      'bullist numlist outdent indent | link image media | removeformat | help',
    file_picker_types: 'image media',
    file_picker_callback: filePickerHandler,
    object_resizing: 'img',
    image_dimensions: true,
    image_advtab: true,
    image_toolbar: 'alignleft aligncenter alignright | imageoptions',
    content_security_policy:
      "default-src 'self'; img-src 'self' data: blob: http: https:; media-src 'self' data: blob: http: https:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;",
    content_style:
      'body { font-family:Helvetica,Arial,sans-serif; font-size:14px } img { max-width:100%; height:auto; }',
  };
}

/** Ouvre le sélecteur de fichiers du navigateur et renvoie le fichier choisi. */
export function choisirFichier(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;

    input.onchange = () => {
      resolve(input.files?.[0] ?? null);
      input.remove();
    };

    input.click();
  });
}

/** Encode un fichier en data-URL (utilisé pour les vidéos, encore sans stockage serveur). */
export function lireEnDataUrl(fichier: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(fichier);
  });
}
