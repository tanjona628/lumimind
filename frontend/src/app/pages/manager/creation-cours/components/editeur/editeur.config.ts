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

/** Convertit les URL média de l’API en URL relative pour qu’elles suivent l’origine du front-end. */
export function normaliserUrlMedia(url: string, apiUrl: string): string {
  if (!url || !apiUrl) return url;

  try {
    const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
    const apiBaseUrl = new URL(apiUrl, origin);
    if (url.startsWith('/api/ged/media/')) return url;

    const mediaUrl = new URL(url, apiBaseUrl);
    const isMediaEndpoint = mediaUrl.pathname.startsWith('/api/ged/media/');
    const isApiHost =
      mediaUrl.origin === apiBaseUrl.origin ||
      ['localhost', '127.0.0.1', '192.168.12.170'].includes(mediaUrl.hostname);
    return isMediaEndpoint && isApiHost
      ? `${mediaUrl.pathname}${mediaUrl.search}${mediaUrl.hash}`
      : url;
  } catch {
    return url;
  }
}

/** Normalise les sources média de contenus enregistrés sans modifier les sources externes. */
export function normaliserUrlsMedia(contenu: string, apiUrl: string): string {
  if (!contenu || !apiUrl) return contenu;

  return contenu.replace(/(\bsrc\s*=\s*)(['"])([^'"]+)\2/gi, (match, prefix, quote, url) => {
    const sourceNormalisee = normaliserUrlMedia(url, apiUrl);
    return sourceNormalisee === url ? match : `${prefix}${quote}${sourceNormalisee}${quote}`;
  });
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
      "default-src 'self'; img-src 'self' data: blob: http: https:; media-src 'self' data: blob: http://localhost:8000 http://192.168.12.170; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;",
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

