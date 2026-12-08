import { strFromU8, unzipSync } from 'fflate';

const NAMESPACE_CHART =
  'http://schemas.openxmlformats.org/drawingml/2006/chart';
const NAMESPACE_DRAWING =
  'http://schemas.openxmlformats.org/drawingml/2006/main';
const NAMESPACE_RELATIONSHIPS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NAMESPACE_PACKAGE_RELATIONSHIPS =
  'http://schemas.openxmlformats.org/package/2006/relationships';
const NAMESPACE_SPREADSHEET =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

export type XlsxChartType = 'bar' | 'line' | 'pie' | 'doughnut';

export interface XlsxChartSeries {
  label: string;
  values: Array<number | null>;
  type: XlsxChartType;
  filled?: boolean;
  fillTarget?: number | 'origin';
  color?: string;
  borderDash?: number[];
  pointRadius?: number;
}

export interface XlsxChart {
  id: string;
  title: string;
  type: XlsxChartType;
  labels: string[];
  series: XlsxChartSeries[];
  horizontal: boolean;
}

export interface XlsxChartParseResult {
  bySheet: Record<string, XlsxChart[]>;
  unsupportedBySheet: Record<string, number>;
}

interface CellAddress {
  row: number;
  column: number;
}

type RelationshipMap = Map<string, string>;

export function extraireGraphiquesXlsx(buffer: ArrayBuffer): XlsxChartParseResult {
  const archive = unzipSync(new Uint8Array(buffer));
  const workbookXml = lireXml(archive, 'xl/workbook.xml');
  const relationshipsXml = lireXml(archive, 'xl/_rels/workbook.xml.rels');
  const sharedStrings = lireTextesPartages(archive);
  const couleursTheme = lireCouleursTheme(archive);
  const workbookRelationships = relationshipsXml
    ? lireRelations(relationshipsXml)
    : new Map<string, string>();
  const bySheet: Record<string, XlsxChart[]> = {};
  const unsupportedBySheet: Record<string, number> = {};

  if (!workbookXml) return { bySheet, unsupportedBySheet };

  const sheets = Array.from(
    workbookXml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'sheet'),
  );
  sheets.forEach((sheet, index) => {
    const sheetName = sheet.getAttribute('name') || `Feuille ${index + 1}`;
    const relationshipId =
      sheet.getAttributeNS(NAMESPACE_RELATIONSHIPS, 'id') ||
      sheet.getAttribute('r:id') ||
      '';
    const sheetTarget = workbookRelationships.get(relationshipId);
    if (!sheetTarget) return;

    const sheetPath = resoudreCheminPaquet('xl', sheetTarget);
    const sheetXml = lireXml(archive, sheetPath);
    if (!sheetXml) return;
    const cellules = lireCellulesFeuille(sheetXml, sharedStrings);
    const sheetRelationshipsPath = cheminRelations(sheetPath);
    const sheetRelationshipsXml = lireXml(archive, sheetRelationshipsPath);
    if (!sheetRelationshipsXml) return;

    const sheetRelationships = lireRelations(sheetRelationshipsXml);
    const drawingId = feuilleDessinId(sheetXml);
    const drawingTarget = drawingId ? sheetRelationships.get(drawingId) : null;
    if (!drawingTarget) return;

    const drawingPath = resoudreCheminPaquet(
      cheminDossier(sheetPath),
      drawingTarget,
    );
    const drawingXml = lireXml(archive, drawingPath);
    const drawingRelationshipsXml = lireXml(archive, cheminRelations(drawingPath));
    if (!drawingXml || !drawingRelationshipsXml) return;

    const drawingRelationships = lireRelations(drawingRelationshipsXml);
    const chartReferences = Array.from(
      drawingXml.getElementsByTagNameNS(NAMESPACE_CHART, 'chart'),
    );
    for (const [chartIndex, chartReference] of chartReferences.entries()) {
      const chartId =
        chartReference.getAttributeNS(NAMESPACE_RELATIONSHIPS, 'id') ||
        chartReference.getAttribute('r:id') ||
        '';
      const chartTarget = drawingRelationships.get(chartId);
      if (!chartTarget) continue;

      const chartPath = resoudreCheminPaquet(
        cheminDossier(drawingPath),
        chartTarget,
      );
      const chartXml = lireXml(archive, chartPath);
      const chart = chartXml
        ? lireGraphique(
            chartXml,
            sheetName,
            cellules,
            `${sheetName}-${chartIndex + 1}`,
            couleursTheme,
          )
        : null;

      if (chart) {
        (bySheet[sheetName] ??= []).push(chart);
      } else {
        unsupportedBySheet[sheetName] = (unsupportedBySheet[sheetName] ?? 0) + 1;
      }
    }
  });

  return { bySheet, unsupportedBySheet };
}

function lireGraphique(
  xml: Document,
  sheetName: string,
  cellules: Map<string, string>,
  id: string,
  couleursTheme: Map<string, string>,
): XlsxChart | null {
  const plotArea = premierElement(xml, NAMESPACE_CHART, 'plotArea');
  if (!plotArea) return null;

  const typesSupportes: Record<string, XlsxChartType> = {
    barChart: 'bar',
    lineChart: 'line',
    areaChart: 'line',
    pieChart: 'pie',
    doughnutChart: 'doughnut',
  };
  const groupesGraphiques = Array.from(plotArea.children).filter(
    (element) =>
      element.namespaceURI === NAMESPACE_CHART &&
      element.localName.endsWith('Chart'),
  );
  if (
    !groupesGraphiques.length ||
    groupesGraphiques.some((groupe) => !Object.hasOwn(typesSupportes, groupe.localName))
  ) {
    return null;
  }
  const groupes = groupesGraphiques as Element[];
  const types = groupes.map((groupe) => typesSupportes[groupe.localName]);
  const circulaire = types.some((type) => type === 'pie' || type === 'doughnut');
  if (circulaire && groupes.length > 1) return null;

  const type = types.length === 1
    ? types[0]
    : types.includes('bar')
      ? 'bar'
      : 'line';
  const series: XlsxChartSeries[] = [];
  let labels: string[] = [];

  for (const groupe of groupes) {
    const typeSerie = typesSupportes[groupe.localName];
    const areaEmpilee =
      groupe.localName === 'areaChart' &&
      premierElement(groupe, NAMESPACE_CHART, 'grouping')?.getAttribute('val') ===
        'stacked';
    let valeursCumulees: Array<number | null> = [];
    let serieRemplissagePrecedente: number | 'origin' = 'origin';
    const seriesXml = Array.from(groupe.getElementsByTagNameNS(NAMESPACE_CHART, 'ser'));
    for (const serieXml of seriesXml) {
      const categoriesXml = premierElement(serieXml, NAMESPACE_CHART, 'cat');
      const valuesXml = premierElement(serieXml, NAMESPACE_CHART, 'val');
      const categories = categoriesXml
        ? lireSource(categoriesXml, sheetName, cellules, 'texte')
        : [];
      const values = valuesXml
        ? lireSource(valuesXml, sheetName, cellules, 'nombre')
        : [];
      if (!values.length) continue;

      if (!labels.length) {
        labels = categories.map((value, categoryIndex) =>
          value || `Catégorie ${categoryIndex + 1}`,
        );
      }
      const color = lireCouleurSerie(serieXml, couleursTheme);
      const borderDash = typeSerie === 'line' && groupe.localName !== 'areaChart'
        ? lireTiretsSerie(serieXml)
        : undefined;
      const pointRadius = typeSerie === 'line' && groupe.localName !== 'areaChart'
        ? lireRayonPointSerie(serieXml)
        : undefined;
      const valeursLues = values.map((value) => nombreOuNull(value));
      const valeursSerie = areaEmpilee
        ? valeursLues.map((value, valueIndex) =>
            value === null
              ? valeursCumulees[valueIndex] ?? null
              : value + (valeursCumulees[valueIndex] ?? 0),
          )
        : valeursLues;
      const indexSerie = series.length;
      series.push({
        label: lireTitreSerie(serieXml) || `Série ${series.length + 1}`,
        values: valeursSerie,
        type: typeSerie,
        ...(groupe.localName === 'areaChart' ? { filled: true } : {}),
        ...(groupe.localName === 'areaChart'
          ? { fillTarget: serieRemplissagePrecedente }
          : {}),
        ...(color ? { color } : {}),
        ...(borderDash ? { borderDash } : {}),
        ...(pointRadius !== undefined ? { pointRadius } : {}),
      });
      if (areaEmpilee) {
        valeursCumulees = valeursSerie;
        serieRemplissagePrecedente = indexSerie;
      }
    }
  }

  if (!series.length) return null;
  const nombreEtiquettes = Math.max(
    labels.length,
    ...series.map((serie) => serie.values.length),
  );
  while (labels.length < nombreEtiquettes) {
    labels.push(`Catégorie ${labels.length + 1}`);
  }

  const titreXml = premierElement(xml, NAMESPACE_CHART, 'title');
  const title = titreXml
    ? Array.from(titreXml.getElementsByTagNameNS(NAMESPACE_DRAWING, 't'))
        .map((element) => element.textContent ?? '')
        .join('')
        .trim()
    : '';
  const barDirection = groupes
    .filter((groupe) => groupe.localName === 'barChart')
    .map((groupe) => premierElement(groupe, NAMESPACE_CHART, 'barDir')?.getAttribute('val'))
    .find(Boolean);

  return {
    id,
    title,
    type,
    labels,
    series: circulaire ? series.slice(0, 1) : series,
    horizontal: type === 'bar' && barDirection === 'bar',
  };
}

function lireCouleursTheme(
  archive: Record<string, Uint8Array>,
): Map<string, string> {
  const xml = lireXml(archive, 'xl/theme/theme1.xml');
  const colorScheme = xml
    ? premierElement(xml, NAMESPACE_DRAWING, 'clrScheme')
    : null;
  if (!colorScheme) return new Map();

  const colors = new Map<string, string>();
  for (const colorGroup of Array.from(colorScheme.children)) {
    const color = colorGroup.firstElementChild;
    const value = color?.getAttribute('lastClr') ?? color?.getAttribute('val');
    if (value && /^[\da-f]{6,8}$/i.test(value)) {
      colors.set(colorGroup.localName, `#${value.slice(-6)}`);
    }
  }
  for (const [alias, themeColor] of [
    ['tx1', 'dk1'],
    ['tx2', 'dk2'],
    ['bg1', 'lt1'],
    ['bg2', 'lt2'],
  ]) {
    const color = colors.get(themeColor);
    if (color) colors.set(alias, color);
  }
  return colors;
}

function lireCouleurSerie(
  serie: Element,
  couleursTheme: Map<string, string>,
): string | undefined {
  const shapeProperties = premierElement(serie, NAMESPACE_CHART, 'spPr');
  const solidFill = shapeProperties
    ? premierElement(shapeProperties, NAMESPACE_DRAWING, 'solidFill')
    : null;
  const color = solidFill?.firstElementChild;
  if (!color) return undefined;

  const value = color.localName === 'sysClr'
    ? color.getAttribute('lastClr')
    : color.getAttribute('val');
  if (!value) return undefined;
  if (color.localName === 'schemeClr') return couleursTheme.get(value);
  if (color.localName !== 'srgbClr' && color.localName !== 'sysClr') return undefined;
  return /^[\da-f]{6,8}$/i.test(value) ? `#${value.slice(-6)}` : undefined;
}

function lireTiretsSerie(serie: Element): number[] | undefined {
  const type = premierElement(serie, NAMESPACE_DRAWING, 'prstDash')?.getAttribute('val');
  const tirets: Record<string, number[]> = {
    dash: [6, 4],
    dot: [2, 3],
    lgDash: [10, 4],
    dashDot: [6, 3, 2, 3],
    lgDashDot: [10, 3, 2, 3],
    lgDashDotDot: [10, 3, 2, 3, 2, 3],
    sysDash: [6, 4],
    sysDot: [2, 3],
    sysDashDot: [6, 3, 2, 3],
    sysDashDotDot: [6, 3, 2, 3, 2, 3],
  };
  return type ? tirets[type] : undefined;
}

function lireRayonPointSerie(serie: Element): number | undefined {
  const marker = premierElement(serie, NAMESPACE_CHART, 'marker');
  if (!marker) return undefined;
  const symbol = premierElement(marker, NAMESPACE_CHART, 'symbol')?.getAttribute('val');
  return symbol === 'none' ? 0 : 3;
}

function lireSource(
  source: Element,
  sheetName: string,
  cellules: Map<string, string>,
  type: 'texte' | 'nombre',
): string[] {
  const nomsCache = type === 'texte' ? ['strCache', 'numCache'] : ['numCache'];
  for (const nomCache of nomsCache) {
    const cache = premierElement(source, NAMESPACE_CHART, nomCache);
    if (!cache) continue;
    const valeurs = Array.from(cache.getElementsByTagNameNS(NAMESPACE_CHART, 'pt'))
      .map((point, index) => ({
        index: Number(point.getAttribute('idx') ?? index),
        valeur: premierElement(point, NAMESPACE_CHART, 'v')?.textContent ?? '',
      }))
      .sort((a, b) => a.index - b.index);
    if (valeurs.length) {
      const taille = valeurs[valeurs.length - 1].index + 1;
      const resultat = Array.from({ length: taille }, () => '');
      for (const valeur of valeurs) resultat[valeur.index] = valeur.valeur;
      return resultat;
    }
  }

  const reference = premierElement(source, NAMESPACE_CHART, 'f')?.textContent;
  return reference ? lirePlage(reference, sheetName, cellules) : [];
}

function lirePlage(
  formule: string,
  nomFeuilleCourante: string,
  cellules: Map<string, string>,
): string[] {
  const separateur = formule.lastIndexOf('!');
  if (separateur < 0) return [];
  const nomFeuille =
    formule
      .slice(0, separateur)
      .replace(/^.*\]/, '')
      .replace(/^'|'$/g, '')
      .replace(/''/g, "'") || nomFeuilleCourante;
  const feuilleCorrespond = nomFeuille.localeCompare(nomFeuilleCourante, undefined, {
    sensitivity: 'accent',
  }) === 0;
  if (!feuilleCorrespond) return [];

  const plages = formule
    .slice(separateur + 1)
    .replace(/\$/g, '')
    .split(':');
  const debut = lireAdresse(plages[0] ?? '');
  const fin = lireAdresse(plages[1] ?? plages[0] ?? '');
  if (!debut || !fin) return [];

  const adresses: string[] = [];
  if (debut.row === fin.row) {
    for (let column = debut.column; column <= fin.column; column++) {
      adresses.push(`${nomColonne(column)}${debut.row}`);
    }
  } else if (debut.column === fin.column) {
    for (let row = debut.row; row <= fin.row; row++) {
      adresses.push(`${nomColonne(debut.column)}${row}`);
    }
  } else {
    for (let row = debut.row; row <= fin.row; row++) {
      for (let column = debut.column; column <= fin.column; column++) {
        adresses.push(`${nomColonne(column)}${row}`);
      }
    }
  }

  return adresses.map((adresse) => cellules.get(adresse) ?? '');
}

function lireTitreSerie(serie: Element): string {
  const titre = premierElement(serie, NAMESPACE_CHART, 'tx');
  if (!titre) return '';
  const cache = premierElement(titre, NAMESPACE_CHART, 'strCache');
  const valeurCache = cache
    ? premierElement(cache, NAMESPACE_CHART, 'v')?.textContent
    : null;
  return (
    valeurCache ??
    premierElement(titre, NAMESPACE_CHART, 'v')?.textContent ??
    ''
  ).trim();
}

function lireCellulesFeuille(
  xml: Document,
  textesPartages: string[],
): Map<string, string> {
  const cellules = new Map<string, string>();
  for (const cellule of Array.from(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'c'))) {
    const reference = cellule.getAttribute('r');
    if (!reference) continue;
    const type = cellule.getAttribute('t');
    const valeur =
      premierElement(cellule, NAMESPACE_SPREADSHEET, 'v')?.textContent ??
      Array.from(cellule.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 't'))
        .map((element) => element.textContent ?? '')
        .join('');
    if (type === 's') {
      cellules.set(reference, textesPartages[Number(valeur)] ?? '');
    } else {
      cellules.set(reference, valeur);
    }
  }
  return cellules;
}

function lireTextesPartages(archive: Record<string, Uint8Array>): string[] {
  const xml = lireXml(archive, 'xl/sharedStrings.xml');
  if (!xml) return [];
  return Array.from(xml.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 'si')).map((item) =>
    Array.from(item.getElementsByTagNameNS(NAMESPACE_SPREADSHEET, 't'))
      .map((element) => element.textContent ?? '')
      .join(''),
  );
}

function lireRelations(xml: Document): RelationshipMap {
  return new Map(
    Array.from(
      xml.getElementsByTagNameNS(NAMESPACE_PACKAGE_RELATIONSHIPS, 'Relationship'),
    )
      .map((relationship): [string, string] => [
        relationship.getAttribute('Id') ?? '',
        relationship.getAttribute('Target') ?? '',
      ])
      .filter(([id, target]) => !!id && !!target),
  );
}

function feuilleDessinId(xml: Document): string {
  const dessin = premierElement(xml, NAMESPACE_SPREADSHEET, 'drawing');
  return (
    dessin?.getAttributeNS(NAMESPACE_RELATIONSHIPS, 'id') ??
    dessin?.getAttribute('r:id') ??
    ''
  );
}

function lireXml(
  archive: Record<string, Uint8Array>,
  chemin: string,
): Document | null {
  const contenu = archive[chemin];
  if (!contenu) return null;
  const xml = new DOMParser().parseFromString(strFromU8(contenu), 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) {
    throw new Error(`Le fichier Excel contient un élément graphique invalide (${chemin}).`);
  }
  return xml;
}

function premierElement(
  parent: Document | Element,
  namespace: string,
  nom: string,
): Element | null {
  return parent.getElementsByTagNameNS(namespace, nom)[0] ?? null;
}

function cheminRelations(chemin: string): string {
  const dossier = cheminDossier(chemin);
  const nom = chemin.split('/').pop() ?? '';
  return `${dossier}/_rels/${nom}.rels`;
}

function cheminDossier(chemin: string): string {
  const position = chemin.lastIndexOf('/');
  return position < 0 ? '' : chemin.slice(0, position);
}

function resoudreCheminPaquet(dossierSource: string, cible: string): string {
  const segments = cible.startsWith('/')
    ? []
    : dossierSource.split('/').filter(Boolean);
  for (const segment of cible.replace(/^\/+/, '').split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.join('/');
}

function lireAdresse(reference: string): CellAddress | null {
  const match = /^([A-Z]+)(\d+)$/i.exec(reference);
  if (!match) return null;
  let column = 0;
  for (const letter of match[1].toUpperCase()) {
    column = column * 26 + letter.charCodeAt(0) - 64;
  }
  return { column, row: Number(match[2]) };
}

function nomColonne(numeroInitial: number): string {
  let numero = numeroInitial;
  let nom = '';
  while (numero > 0) {
    const reste = (numero - 1) % 26;
    nom = String.fromCharCode(65 + reste) + nom;
    numero = Math.floor((numero - 1) / 26);
  }
  return nom;
}

function nombreOuNull(valeur: string): number | null {
  if (!valeur.trim()) return null;
  const nombre = Number(valeur);
  return Number.isFinite(nombre) ? nombre : null;
}
