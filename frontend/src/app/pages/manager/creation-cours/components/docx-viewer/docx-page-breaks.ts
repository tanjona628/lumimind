import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const NAMESPACE_WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const VALEURS_SAUT_DE_SECTION = new Set(['nextPage', 'evenPage', 'oddPage']);

export async function ajouterSautsDePageAuxSections(document: File): Promise<File> {
  const archive = unzipSync(new Uint8Array(await document.arrayBuffer()));
  const contenuXml = archive['word/document.xml'];
  if (!contenuXml) throw new Error('Le fichier DOCX ne contient pas de document Word lisible.');

  const xml = new DOMParser().parseFromString(strFromU8(contenuXml), 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) {
    throw new Error('Le fichier DOCX contient une structure XML invalide.');
  }

  let modifie = false;
  for (const paragraphe of Array.from(xml.getElementsByTagNameNS(NAMESPACE_WORD, 'p'))) {
    const propriete = paragraphe.getElementsByTagNameNS(NAMESPACE_WORD, 'pPr')[0];
    const section = propriete?.getElementsByTagNameNS(NAMESPACE_WORD, 'sectPr')[0];
    if (!section) continue;

    const type = section.getElementsByTagNameNS(NAMESPACE_WORD, 'type')[0];
    const valeur = type?.getAttributeNS(NAMESPACE_WORD, 'val');
    if (valeur === 'continuous' || (valeur && !VALEURS_SAUT_DE_SECTION.has(valeur))) continue;

    if (type) {
      type.setAttributeNS(NAMESPACE_WORD, 'w:val', 'continuous');
    } else {
      const typeSection = xml.createElementNS(NAMESPACE_WORD, 'w:type');
      typeSection.setAttributeNS(NAMESPACE_WORD, 'w:val', 'continuous');
      section.appendChild(typeSection);
    }

    const run = xml.createElementNS(NAMESPACE_WORD, 'w:r');
    const saut = xml.createElementNS(NAMESPACE_WORD, 'w:br');
    saut.setAttributeNS(NAMESPACE_WORD, 'w:type', 'page');
    run.appendChild(saut);
    paragraphe.appendChild(run);
    modifie = true;
  }

  if (!modifie) return document;

  archive['word/document.xml'] = strToU8(new XMLSerializer().serializeToString(xml));
  const bytes = zipSync(archive);
  return new File([bytes], document.name, {
    type: document.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    lastModified: document.lastModified,
  });
}
