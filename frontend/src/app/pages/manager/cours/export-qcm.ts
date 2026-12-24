import JSZip from 'jszip';

export interface Resultat {
  cours: string;
  qcm: string;
  processus: string;
  matricule: number;
  nom: string;
  dateDebut: string;
  dateFin: string;
  duree: string;
  statut: string;
  noteQcm: number;
  seuil: number;
  total: number;
  questions: number[];
}

const esc = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const colonne = (index: number): string =>
  (index >= 26 ? colonne(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));

const ordre = (first: string, second: string): number =>
  first.length - second.length || (first < second ? -1 : first > second ? 1 : 0);

const CELLULE = /<c r="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;
const COLONNES_CARTE = 'ABCDEFGHIJKLMNOPQRSTU';
const DETAIL_TEMPLATE_PATH = 'xl/worksheets/sheet1.xml';
const SYNTHESE_TEMPLATE_PATH = 'xl/worksheets/sheet2.xml';
const CARTE_TEMPLATE_PATH = 'xl/worksheets/sheet4.xml';
const GRAPHIQUE_TEMPLATE_PATH = 'xl/charts/chart1.xml';

interface LigneXml {
  attrs: string;
  cellules: Map<string, string>;
}

function lireLignes(xml: string): Map<number, LigneXml> {
  const rows = new Map<number, LigneXml>();
  for (const match of xml.matchAll(/<row r="(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cellules = new Map<string, string>();
    for (const cell of (match[3] ?? '').matchAll(CELLULE)) {
      cellules.set(cell[1], cell[0]);
    }
    rows.set(Number(match[1]), {
      attrs: match[2].replace(/ spans="[^"]*"/, ''),
      cellules,
    });
  }
  return rows;
}

function ecrireLignes(xml: string, rows: Map<number, LigneXml>): string {
  const body = [...rows]
    .sort(([first], [second]) => first - second)
    .map(([rowNumber, row]) => {
      const cells = [...row.cellules]
        .sort(([first], [second]) => ordre(first, second))
        .map(([, cell]) => cell)
        .join('');
      return `<row r="${rowNumber}"${row.attrs}>${cells}</row>`;
    })
    .join('');
  if (!/<sheetData>[\s\S]*<\/sheetData>/.test(xml)) {
    throw new Error('Le modèle Excel ne contient pas de zone de données valide.');
  }
  return xml.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${body}</sheetData>`);
}

function recopierFormules(
  xml: string,
  colonnes: string,
  ligneModele: number,
  premiereLigne: number,
  derniereLigne: number,
): string {
  const formulesPartagees = new Map<string, [number, string]>();
  for (const match of xml.matchAll(
    /<c r="[A-Z]+(\d+)"[^>]*><f t="shared"[^>]*? si="(\d+)"[^>]*?>([^<]+)<\/f>/g,
  )) {
    formulesPartagees.set(match[2], [Number(match[1]), match[3]]);
  }

  const rows = lireLignes(xml);
  const source = rows.get(ligneModele);
  if (!source) throw new Error('Le modèle Excel ne contient pas sa ligne de formules.');

  const formules = [...colonnes].map((col) => {
    const cell = source.cellules.get(col) ?? '';
    const style = cell.match(/ s="\d+"/)?.[0] ?? '';
    let origine = ligneModele;
    let formule = cell.match(/<f[^>]*?>([^<]+)<\/f>/)?.[1];
    const sharedId = cell.match(/<f t="shared"[^>]*? si="(\d+)"/)?.[1];
    if (!formule && sharedId) {
      const shared = formulesPartagees.get(sharedId);
      if (!shared) {
        throw new Error('Une formule partagée du modèle Excel est introuvable.');
      }
      [origine, formule] = shared;
    }
    return { col, style, formule, origine };
  });

  const lastRow = Math.max(derniereLigne, ...rows.keys());
  for (let rowNumber = premiereLigne; rowNumber <= lastRow; rowNumber++) {
    const row = rows.get(rowNumber) ?? { attrs: source.attrs, cellules: new Map<string, string>() };
    for (const { col, style, formule, origine } of formules) {
      if (rowNumber > derniereLigne) {
        row.cellules.delete(col);
        continue;
      }
      const shiftedFormula = formule?.replace(
        /(?<![A-Za-z0-9_])(\$?[A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_])/g,
        (_match, column: string, absoluteRow: string, row: string) =>
          `${column}${absoluteRow}${absoluteRow ? row : Number(row) + rowNumber - origine}`,
      );
      row.cellules.set(
        col,
        `<c r="${col}${rowNumber}"${style}>${shiftedFormula ? `<f>${shiftedFormula}</f>` : ''}</c>`,
      );
    }
    rows.set(rowNumber, row);
  }
  return ecrireLignes(xml, rows);
}

function requireFile(zip: JSZip, path: string): JSZip.JSZipObject {
  const file = zip.file(path);
  if (!file) throw new Error(`Le modèle Excel est incomplet : fichier ${path} introuvable.`);
  return file;
}

function setDimension(xml: string, reference: string): string {
  if (!/<dimension\b[^>]*\/>/.test(xml)) {
    throw new Error('Le modèle Excel ne contient pas de dimensions de feuille valides.');
  }
  return xml.replace(/<dimension\b[^>]*\/>/, `<dimension ref="${reference}"/>`);
}

function nettoyerCacheFormules(xml: string): string {
  return xml.replace(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, (cell) =>
    cell.includes('<f') ? cell.replace(/ t="\w+"/, '').replace(/<v>[\s\S]*?<\/v>|<v\/>/, '') : cell,
  );
}

function miseAJourTable(zip: JSZip, index: number, reference: string): Promise<string> {
  return requireFile(zip, `xl/tables/table${index}.xml`)
    .async('string')
    .then((xml) => xml.replace(/ ref="[^"]*"/g, ` ref="${reference}"`));
}

function updateTableColonnes(xml: string, nombreColonnes: number, nombreQuestions: number): string {
  const ajouts = Array.from(
    { length: Math.max(0, nombreColonnes - 22) },
    (_, index) => `<tableColumn id="${23 + index}" name="Q${11 + index}"/>`,
  ).join('');
  let rang = 0;
  const updated = xml
    .replace('</tableColumns>', `${ajouts}</tableColumns>`)
    .replace(/<tableColumn [^>]*?\/>/g, (column) => (rang++ < nombreColonnes ? column : ''))
    .replace(/<tableColumns count="\d+"/, `<tableColumns count="${nombreColonnes}"`);
  if (nombreQuestions < 1) {
    throw new Error('Il faut au moins 1 question pour créer l’export Excel.');
  }
  return updated;
}

export async function remplirModele(
  modele: ArrayBuffer | Uint8Array,
  donnees: Resultat[],
): Promise<Uint8Array> {
  const participantCount = donnees.length;
  const observationCount = donnees.filter((resultat) => resultat.statut !== 'En attente').length;
  if (observationCount < 1) throw new Error('Il faut au moins 1 participant ayant terminé le QCM.');

  const questionCount = donnees[0].questions.length;
  if (questionCount < 1) throw new Error('Il faut au moins 1 question.');
  if (questionCount > 16_384 - 12) {
    throw new Error('Le nombre de questions dépasse la limite maximale d’Excel.');
  }
  if (donnees.some((resultat) => resultat.questions.length !== questionCount)) {
    throw new Error('Tous les participants doivent avoir le même nombre de questions.');
  }

  const nombreColonnes = 12 + questionCount;
  const derniereColonne = colonne(nombreColonnes - 1);
  const zip = await JSZip.loadAsync(modele);

  let detailXml = await requireFile(zip, DETAIL_TEMPLATE_PATH).async('string');
  const lignes = lireLignes(detailXml);
  const entete = lignes.get(1);
  const exemple = lignes.get(2);
  if (!entete || !exemple) {
    throw new Error('Le modèle Excel ne contient pas les lignes de détail attendues.');
  }
  for (const rowNumber of [...lignes.keys()]) {
    if (rowNumber > 1) lignes.delete(rowNumber);
  }

  for (const column of [...entete.cellules.keys()]) {
    if (ordre(column, derniereColonne) > 0) entete.cellules.delete(column);
  }
  const headerStyle = entete.cellules.get('M')?.match(/ s="\d+"/)?.[0] ?? '';
  for (let index = 22; index < nombreColonnes; index++) {
    const column = colonne(index);
    entete.cellules.set(
      column,
      `<c r="${column}1"${headerStyle} t="inlineStr"><is><t>Q${index - 11}</t></is></c>`,
    );
  }

  donnees.forEach((resultat, index) => {
    const rowNumber = index + 2;
    const values: Array<string | number> = [
      resultat.cours,
      resultat.qcm,
      resultat.processus,
      resultat.matricule,
      resultat.nom,
      resultat.dateDebut,
      resultat.dateFin,
      resultat.duree,
      resultat.statut,
      resultat.noteQcm,
      resultat.seuil,
      resultat.total,
      ...resultat.questions,
    ];
    const cells = new Map<string, string>();
    values.forEach((value, columnIndex) => {
      const column = colonne(columnIndex);
      const style =
        exemple.cellules.get(columnIndex < 12 ? column : 'M')?.match(/ s="\d+"/)?.[0] ?? '';
      cells.set(
        column,
        typeof value === 'number'
          ? `<c r="${column}${rowNumber}"${style}><v>${value}</v></c>`
          : `<c r="${column}${rowNumber}"${style} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`,
      );
    });
    lignes.set(rowNumber, { attrs: exemple.attrs, cellules: cells });
  });

  detailXml = setDimension(
    ecrireLignes(detailXml, lignes),
    `A1:${derniereColonne}${participantCount + 1}`,
  );
  zip.file(DETAIL_TEMPLATE_PATH, detailXml);

  let synthesisXml = await requireFile(zip, SYNTHESE_TEMPLATE_PATH).async('string');
  synthesisXml = recopierFormules(synthesisXml, 'ABCDEFG', 2, 2, participantCount + 1);
  synthesisXml = synthesisXml.replace(
    /sqref="(F1:F|G2:G)\d+"/g,
    (_match, range: string) => `sqref="${range}${participantCount + 1}"`,
  );
  zip.file(SYNTHESE_TEMPLATE_PATH, synthesisXml);

  let dataXml = await requireFile(zip, CARTE_TEMPLATE_PATH).async('string');
  dataXml = recopierFormules(dataXml, COLONNES_CARTE, 5, 5, observationCount + 3).replace(
    /(<c r="A1"[^>]*?) t="s"([^>]*)><v>\d+<\/v>/,
    (_match, before: string, after: string) =>
      `${before} t="inlineStr"${after}><is><t xml:space="preserve">${esc(`CARTE DE CONTRÔLE — ${donnees[0].qcm}`)}</t></is>`,
  );
  zip.file(CARTE_TEMPLATE_PATH, dataXml);

  const references: Array<[number, string]> = [
    [1, `A1:${derniereColonne}${participantCount + 1}`],
    [2, `A1:G${participantCount + 1}`],
    [4, `A3:U${observationCount + 3}`],
  ];
  for (const [tableIndex, reference] of references) {
    zip.file(`xl/tables/table${tableIndex}.xml`, await miseAJourTable(zip, tableIndex, reference));
  }
  const table1Path = 'xl/tables/table1.xml';
  const table1 = await requireFile(zip, table1Path).async('string');
  zip.file(table1Path, updateTableColonnes(table1, nombreColonnes, questionCount));

  const chart = await requireFile(zip, GRAPHIQUE_TEMPLATE_PATH).async('string');
  let updatedChart = chart
    .replace(/(Données!\$[A-Z]{1,3}\$4:\$[A-Z]{1,3}\$)\d+/g, `$1${observationCount + 3}`)
    .replace(/<c:(num|str)Cache>[\s\S]*?<\/c:\1Cache>/g, '');
  updatedChart = updatedChart.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (series) => {
    const labels = series.match(/<c:dLbl>[\s\S]*?<\/c:dLbl>/g);
    if (!labels?.length) return series;
    const setIndex = (label: string, index: number) =>
      label.replace(/<c:idx val="\d+"\/>/, `<c:idx val="${index}"/>`);
    const first = labels[0];
    const last = labels[labels.length - 1];
    const expanded =
      labels.length > 2
        ? Array.from({ length: observationCount }, (_, index) =>
            setIndex(index === observationCount - 1 ? last : first, index),
          )
        : [first, setIndex(last, observationCount - 1)];
    return series.replace(labels.join(''), expanded.join(''));
  });
  zip.file(GRAPHIQUE_TEMPLATE_PATH, updatedChart);

  for (const index of [2, 3, 4]) {
    const path = `xl/worksheets/sheet${index}.xml`;
    const worksheet = await requireFile(zip, path).async('string');
    zip.file(path, nettoyerCacheFormules(worksheet));
  }

  const workbookPath = 'xl/workbook.xml';
  let workbook = await requireFile(zip, workbookPath).async('string');
  if (/<calcPr\b/.test(workbook)) {
    workbook = workbook.replace(/<calcPr\b([^>]*)\/>/, (_match, attrs: string) => {
      const existing = attrs
        .replace(/\sfullCalcOnLoad="[^"]*"/, '')
        .replace(/\sforceFullCalc="[^"]*"/, '');
      return `<calcPr${existing} fullCalcOnLoad="1" forceFullCalc="1"/>`;
    });
  } else {
    workbook = workbook.replace(
      '</workbook>',
      '<calcPr calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>',
    );
  }
  zip.file(workbookPath, workbook);

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
