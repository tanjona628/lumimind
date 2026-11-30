import { Injectable } from '@angular/core';
import { strFromU8, unzipSync } from 'fflate';
import { ModuleCours } from '../../creation-cours.models';
const NS_PRESENTATION = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_OFFICE_RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PACKAGE_RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const NS_DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_SPREADSHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

@Injectable({ providedIn: 'root' })
export class CreationCoursDocumentService {
  async extrairePlanPowerPoint(file: File): Promise<ModuleCours[]> {
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
    return this.structureCours(file.name, this.titresDiapositives(archive));
  }

  async extrairePlanExcel(file: File): Promise<ModuleCours[]> {
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
    return this.structureCours(file.name, this.titresFeuilles(archive));
  }

  private parserXml(xml: string): Document {
    const documentXml = new DOMParser().parseFromString(xml, 'application/xml');
    if (documentXml.getElementsByTagName('parsererror').length) {
      throw new Error('Le document contient une structure XML invalide.');
    }
    return documentXml;
  }

  private titresDiapositives(archive: Record<string, Uint8Array>): string[] {
    const presentationContent = archive['ppt/presentation.xml'];
    if (!presentationContent) {
      throw new Error('Le fichier PPTX ne contient pas de présentation lisible.');
    }

    const presentation = this.parserXml(strFromU8(presentationContent));
    const relationsContent = archive['ppt/_rels/presentation.xml.rels'];
    const relations = new Map<string, string>();
    if (relationsContent) {
      const relationsXml = this.parserXml(strFromU8(relationsContent));
      for (const relation of Array.from(
        relationsXml.getElementsByTagNameNS(NS_PACKAGE_RELATIONSHIPS, 'Relationship'),
      )) {
        const id = relation.getAttribute('Id');
        const target = relation.getAttribute('Target');
        if (id && target) relations.set(id, target);
      }
    }

    return Array.from(presentation.getElementsByTagNameNS(NS_PRESENTATION, 'sldId')).map(
      (slide, index) => {
        const relationId = slide.getAttributeNS(NS_OFFICE_RELATIONSHIPS, 'id');
        const target = relationId ? relations.get(relationId) : undefined;
        const slidePath = target ? this.cheminArchiveDiapositive(target) : null;
        const slideContent = slidePath ? archive[slidePath] : undefined;
        const titre = slideContent ? this.titreDiapositive(slideContent) : '';
        return titre || `Diapositive ${index + 1}`;
      },
    );
  }

  private cheminArchiveDiapositive(target: string): string {
    const segments = target.startsWith('/') ? [] : ['ppt'];
    for (const segment of target.replace(/^\/+/, '').split('/')) {
      if (!segment || segment === '.') continue;
      if (segment === '..') {
        segments.pop();
      } else {
        segments.push(segment);
      }
    }
    return segments.join('/');
  }

  private titreDiapositive(contenu: Uint8Array): string {
    const diapositive = this.parserXml(strFromU8(contenu));
    const formes = Array.from(diapositive.getElementsByTagNameNS(NS_PRESENTATION, 'sp'));
    const titres = formes.map((forme) => this.texteDeForme(forme));
    const indexTitre = formes.findIndex((forme) => {
      const espaceReserve = forme.getElementsByTagNameNS(NS_PRESENTATION, 'ph')[0];
      const type = espaceReserve?.getAttribute('type');
      return type === 'title' || type === 'ctrTitle';
    });
    return (indexTitre >= 0 ? titres[indexTitre] : '') || titres.find(Boolean) || '';
  }

  private texteDeForme(forme: Element): string {
    return Array.from(forme.getElementsByTagNameNS(NS_DRAWING, 't'))
      .map((texte) => texte.textContent ?? '')
      .join('')
      .trim();
  }

  private titresFeuilles(archive: Record<string, Uint8Array>): string[] {
    const contenu = archive['xl/workbook.xml'];
    if (!contenu) throw new Error('Le fichier XLSX ne contient pas de classeur lisible.');

    const documentXml = this.parserXml(strFromU8(contenu));
    return Array.from(documentXml.getElementsByTagNameNS(NS_SPREADSHEET, 'sheet'))
      .filter(
        (feuille) => !feuille.getAttribute('state') || feuille.getAttribute('state') === 'visible',
      )
      .map((feuille) => feuille.getAttribute('name')?.trim() ?? '')
      .filter(Boolean);
  }

  private structureCours(titre: string, lecons: string[]): ModuleCours[] {
    if (!lecons.length) throw new Error('Aucun titre exploitable n’a été trouvé dans le document.');
    return [
      {
        code: '01',
        titre: titre.replace(/\.[^.]+$/, '').trim() || 'Document',
        lecons: lecons.map((nom, index) => ({
          code: `01.${index + 1}`,
          titre: nom,
          complete: false,
          contenu: '',
        })),
      },
    ];
  }
}
