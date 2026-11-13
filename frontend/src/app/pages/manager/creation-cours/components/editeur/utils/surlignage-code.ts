import { common, createLowlight } from 'lowlight';

const lowlight = createLowlight(common);
type NoeudSurligne = ReturnType<typeof lowlight.highlightAuto>['children'][number];

function encoderTexte(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function rendreNoeudSurligne(noeud: NoeudSurligne): string {
  if (noeud.type === 'text') return encoderTexte(noeud.value);
  if (noeud.type !== 'element') return '';

  const classes = noeud.properties.className;
  const classeSurlignage = Array.isArray(classes)
    ? classes.filter((classe): classe is string =>
      typeof classe === 'string' && /^hljs-[\w-]+$/.test(classe))
    : [];
  const attributClasse = classeSurlignage.length
    ? ` class="${classeSurlignage.join(' ')}"`
    : '';
  return `<span${attributClasse}>${noeud.children.map(rendreNoeudSurligne).join('')}</span>`;
}

function langageCode(element: Element): string | undefined {
  const classe = `${element.className} ${element.parentElement?.className ?? ''}`;
  return classe.match(/\b(?:language|lang)-([\w+#.-]+)/i)?.[1]?.toLowerCase();
}

export function surlignerBlocsCode(html: string, parseur?: DOMParser): string {
  if (!parseur && typeof DOMParser === 'undefined') return html;

  const documentHtml = (parseur ?? new DOMParser()).parseFromString(html, 'text/html');
  documentHtml.querySelectorAll('pre').forEach((bloc) => {
    const code = bloc.querySelector('code') ?? bloc;
    const texte = code.textContent ?? '';
    if (!texte.trim()) return;

    const langue = langageCode(code) ?? langageCode(bloc);
    const resultat = langue && lowlight.registered(langue)
      ? lowlight.highlight(langue, texte)
      : lowlight.highlightAuto(texte);
    if (typeof resultat.data?.language !== 'string') return;

    code.innerHTML = resultat.children.map(rendreNoeudSurligne).join('');
  });
  return documentHtml.body.innerHTML;
}
