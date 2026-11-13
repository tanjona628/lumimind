const ENTITES_HTML: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Convertit un document texte brut (TXT, MD, CSV) en HTML TinyMCE :
 * échappement des entités, paragraphes séparés par une ligne vide, retours
 * ligne simples en <br>.
 */
export function texteVersHtml(texte: string): string {
  const contenu = texte
    .replace(/[&<>"']/g, (caractere) => ENTITES_HTML[caractere])
    .replace(/\r?\n(?:[ \t]*\r?\n)+/g, '</p><p>')
    .replace(/\r?\n/g, '<br>');

  return `<p>${contenu}</p>`.replace(/<p><\/p>/g, '<p><br></p>');
}

export function normaliserHtmlPdfEditable(contenu: string): string {
  if (!contenu.includes('pdf-crop-page') || typeof DOMParser === 'undefined') return contenu;

  const documentHtml = new DOMParser().parseFromString(contenu, 'text/html');
  const pages = [...documentHtml.querySelectorAll('.pdf-crop-page')];
  for (const page of pages) {
    const paragraphes = [...page.querySelectorAll('p')];
    for (const paragraphe of paragraphes) {
      const elements = [paragraphe, ...paragraphe.querySelectorAll<HTMLElement>('*')];
      for (const element of elements) {
        for (const propriete of ['position', 'left', 'top', 'width', 'height', 'transform']) {
          element.style.removeProperty(propriete);
        }
        if (!element.getAttribute('style')?.trim()) element.removeAttribute('style');
      }
    }
    page.replaceWith(...paragraphes);
  }

  return documentHtml.body.innerHTML;
}

export function normaliserHabillageImages(contenu: string): string {
  if (!contenu || typeof DOMParser === 'undefined') return contenu;

  const documentHtml = new DOMParser().parseFromString(contenu, 'text/html');
  documentHtml.body
    .querySelectorAll<HTMLElement>('img, [data-rognage-image="true"]')
    .forEach((element) => {
      if (element.matches('img') && element.closest('[data-rognage-image="true"]')) return;

      const cote = element.style.float;
      if (cote !== 'left' && cote !== 'right') return;

      element.style.position = 'static';
      element.style.left = '';
      element.style.top = '';
      element.style.transform = '';
      element.style.zIndex = '';
      element.style.shapeOutside = '';
      element.style.shapeMargin = '';
      element.style.margin = cote === 'left' ? '0 1em 1em 0' : '0 0 1em 1em';
    });

  return documentHtml.body.innerHTML;
}
