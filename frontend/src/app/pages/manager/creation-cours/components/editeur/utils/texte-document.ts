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
