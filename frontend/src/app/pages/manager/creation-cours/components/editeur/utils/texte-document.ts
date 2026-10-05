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
