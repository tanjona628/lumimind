import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export const MAX_LIGNES_APERCU = 300;
export const MAX_COLONNES_APERCU = 40;

const NAMESPACE_SPREADSHEET =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

export interface XlsxNormalise {
  contenu: ArrayBuffer;
  feuillesTronquees: boolean[];
}

export function normaliserDimensionsXlsx(contenu: ArrayBuffer): XlsxNormalise {
  const archive = unzipSync(new Uint8Array(contenu));
  const fichiersFeuilles = Object.keys(archive)
    .filter((chemin) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(chemin))
    .sort((a, b) => numeroFeuille(a) - numeroFeuille(b));
  const feuillesTronquees: boolean[] = [];
  let modifie = false;

  for (const chemin of fichiersFeuilles) {
    const xml = new DOMParser().parseFromString(strFromU8(archive[chemin]), 'application/xml');
    if (xml.getElementsByTagName('parsererror').length) {
      throw new Error('Une feuille Excel contient une structure XML invalide.');
    }

    let dimension = xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'dimension')[0];
    const reference = dimension?.getAttribute('ref');
    const finReference = reference?.split(':').pop() ?? '';
    const fin = lireCellule(finReference);
    let derniereLigneSource = fin?.ligne ?? 1;
    let derniereColonneSource = fin?.colonne ?? 1;
    for (const cellule of Array.from(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'c'))) {
      const position = lireCellule(cellule.getAttribute('r') ?? '');
      if (!position) continue;
      derniereLigneSource = Math.max(derniereLigneSource, position.ligne);
      derniereColonneSource = Math.max(derniereColonneSource, position.colonne);
    }
    for (const ligne of Array.from(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'row'))) {
      const numeroLigne = Number(ligne.getAttribute('r'));
      if (numeroLigne > 0) {
        derniereLigneSource = Math.max(derniereLigneSource, numeroLigne);
      }
    }
    const dimensionSousEstimee =
      fin !== null &&
      (derniereLigneSource > fin.ligne || derniereColonneSource > fin.colonne);
    if (
      derniereLigneSource <= MAX_LIGNES_APERCU &&
      derniereColonneSource <= MAX_COLONNES_APERCU &&
      !dimensionSousEstimee
    ) {
      feuillesTronquees.push(false);
      continue;
    }
    if (!dimension) {
      const worksheet = xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'worksheet')[0];
      if (!worksheet) throw new Error('Une feuille Excel ne contient pas de racine valide.');
      dimension = xml.createElementNS(NAMESPACE_SPREADSHEET, 'dimension');
      worksheet.insertBefore(dimension, worksheet.firstChild);
    }

    let tronquee = false;
    let derniereLigne = 1;
    let derniereColonne = 1;
    for (const ligne of Array.from(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'row'))) {
      const numeroLigne = Number(ligne.getAttribute('r'));
      if (numeroLigne > MAX_LIGNES_APERCU) {
        tronquee = true;
        ligne.remove();
        continue;
      }

      derniereLigne = Math.max(derniereLigne, numeroLigne || 1);
      for (const cellule of Array.from(ligne.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'c'))) {
        const position = lireCellule(cellule.getAttribute('r') ?? '');
        if (!position || position.colonne <= MAX_COLONNES_APERCU) {
          if (position) derniereColonne = Math.max(derniereColonne, position.colonne);
          continue;
        }

        tronquee = true;
        cellule.remove();
      }
    }

    const cellulesFusionnees = Array.from(
      xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'mergeCell'),
    );
    for (const fusion of cellulesFusionnees) {
      const [debut, finFusion] = (fusion.getAttribute('ref') ?? '').split(':');
      const positionDebut = lireCellule(debut ?? '');
      const positionFin = lireCellule(finFusion ?? debut ?? '');
      if (!positionDebut || !positionFin) continue;
      if (
        positionFin.ligne > MAX_LIGNES_APERCU ||
        positionFin.colonne > MAX_COLONNES_APERCU
      ) {
        tronquee = true;
        fusion.remove();
      } else {
        derniereLigne = Math.max(derniereLigne, positionFin.ligne);
        derniereColonne = Math.max(derniereColonne, positionFin.colonne);
      }
    }

    dimension.setAttribute(
      'ref',
      `A1:${nomColonne(Math.min(derniereColonne, MAX_COLONNES_APERCU))}${Math.min(derniereLigne, MAX_LIGNES_APERCU)}`,
    );
    archive[chemin] = strToU8(new XMLSerializer().serializeToString(xml));
    feuillesTronquees.push(tronquee);
    modifie = true;
  }

  if (!modifie) return { contenu, feuillesTronquees };
  const archiveNormalisee = zipSync(archive, { level: 0 });
  const buffer = new ArrayBuffer(archiveNormalisee.length);
  new Uint8Array(buffer).set(archiveNormalisee);
  return { contenu: buffer, feuillesTronquees };
}

function lireCellule(reference: string): { ligne: number; colonne: number } | null {
  const correspondance = /^([A-Z]+)(\d+)$/i.exec(reference);
  if (!correspondance) return null;

  let colonne = 0;
  for (const lettre of correspondance[1].toUpperCase()) {
    colonne = colonne * 26 + lettre.charCodeAt(0) - 64;
  }
  return { ligne: Number(correspondance[2]), colonne };
}

function nomColonne(numero: number): string {
  let nom = '';
  while (numero > 0) {
    const reste = (numero - 1) % 26;
    nom = String.fromCharCode(65 + reste) + nom;
    numero = Math.floor((numero - 1) / 26);
  }
  return nom;
}

function numeroFeuille(chemin: string): number {
  return Number(/sheet(\d+)\.xml$/i.exec(chemin)?.[1] ?? 0);
}
