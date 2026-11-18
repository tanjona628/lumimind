import { Injectable } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { strFromU8, unzipSync } from 'fflate';
import { firstValueFrom, timeout } from 'rxjs';
import { ModuleCours } from '../../creation-cours.models';
import { ApiService } from '../../../../../services/api/api.services';

export type FormatDocumentGed = 'pdf' | 'docx' | 'pptx' | 'xlsx';

export interface DocumentGedCharge {
  file: File;
  format: FormatDocumentGed;
}

const TAILLE_MAX_DOCUMENT = 50 * 1024 * 1024;
const NS_PRESENTATION = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_SPREADSHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

@Injectable({ providedIn: 'root' })
export class CreationCoursLienGedService {
  constructor(private readonly api: ApiService) {}

  async chargerDocument(url: string): Promise<DocumentGedCharge> {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url.trim());
    } catch {
      throw new Error('Saisissez un lien HTTP(S) direct vers le document.');
    }

    if (
      !['http:', 'https:'].includes(parsedUrl.protocol) ||
      parsedUrl.username ||
      parsedUrl.password
    ) {
      throw new Error('Le lien doit utiliser HTTP ou HTTPS et ne pas contenir d’identifiants.');
    }

    let response: Blob;
    try {
      response = await firstValueFrom(
        this.api.getGedDocument(parsedUrl.href).pipe(timeout({ first: 35_000 })),
      );
    } catch (error) {
      throw new Error(await this.messageErreur(error));
    }

    if (response.size > TAILLE_MAX_DOCUMENT) {
      throw new Error('Le document dépasse la taille maximale autorisée de 50 Mo.');
    }
    const format = this.detecterFormat(parsedUrl, response.type);
    if (!format) {
      throw new Error('Format non pris en charge. Utilisez un fichier PDF, DOCX, PPTX ou XLSX.');
    }
    const nom = this.nomFichier(parsedUrl, format);
    return {
      file: new File([response], nom, { type: this.typeMime(format) }),
      format,
    };
  }

  async obtenirApercuPdf(url: string): Promise<File> {
    let response: Blob;
    try {
      response = await firstValueFrom(
        this.api.getGedDocumentPdf(url).pipe(timeout({ first: 150_000 })),
      );
    } catch (error) {
      throw new Error(await this.messageErreur(error));
    }

    const signature = new Uint8Array(await response.slice(0, 5).arrayBuffer());
    if (new TextDecoder().decode(signature) !== '%PDF-') {
      throw new Error('Le serveur n’a pas renvoyé un PDF valide pour cet aperçu.');
    }
    return new File([response], 'document.pdf', { type: 'application/pdf' });
  }

  async extrairePlanPowerPoint(file: File): Promise<ModuleCours[]> {
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
    return this.structureCours(file.name, this.numerosDiapositives(archive));
  }

  async extrairePlanExcel(file: File): Promise<ModuleCours[]> {
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
    return this.structureCours(file.name, this.titresFeuilles(archive));
  }

  private detecterFormat(url: URL, contentType: string | null): FormatDocumentGed | null {
    const extension = url.pathname.toLocaleLowerCase('fr').split('.').pop();
    const parExtension: Record<string, FormatDocumentGed> = {
      pdf: 'pdf',
      docx: 'docx',
      pptx: 'pptx',
      xlsx: 'xlsx',
    };
    if (extension && parExtension[extension]) return parExtension[extension];

    const mime = contentType?.split(';', 1)[0].trim().toLocaleLowerCase('fr');
    const parMime: Record<string, FormatDocumentGed> = {
      'application/pdf': 'pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    };
    return mime ? (parMime[mime] ?? null) : null;
  }

  private nomFichier(url: URL, format: FormatDocumentGed): string {
    const chemin = url.pathname.split('/').filter(Boolean).pop();
    let nom = 'document';
    if (chemin) {
      try {
        nom = decodeURIComponent(chemin).split('/').filter(Boolean).pop() || 'document';
      } catch {
        nom = chemin;
      }
    }
    if (!nom.toLocaleLowerCase('fr').endsWith(`.${format}`)) {
      nom = `${nom.replace(/\.[^.]+$/, '')}.${format}`;
    }
    return nom;
  }

  private typeMime(format: FormatDocumentGed): string {
    const types: Record<FormatDocumentGed, string> = {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
    return types[format];
  }

  private async messageErreur(error: unknown): Promise<string> {
    if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
      const body = await error.error.text();
      try {
        const detail: unknown = JSON.parse(body)?.detail;
        if (typeof detail === 'string') return detail;
      } catch {
        if (body.trim()) return body;
      }
    }
    if (error instanceof HttpErrorResponse && error.status === 0) {
      return 'Impossible de joindre le relais GED de l’API.';
    }
    if (error instanceof Error && error.name === 'TimeoutError') {
      return 'Le téléchargement du document a dépassé le délai autorisé.';
    }
    return error instanceof Error
      ? error.message
      : 'Impossible de récupérer le document auprès de la GED.';
  }

  private parserXml(xml: string): Document {
    const documentXml = new DOMParser().parseFromString(xml, 'application/xml');
    if (documentXml.getElementsByTagName('parsererror').length) {
      throw new Error('Le document contient une structure XML invalide.');
    }
    return documentXml;
  }

  private numerosDiapositives(archive: Record<string, Uint8Array>): string[] {
    const presentationContent = archive['ppt/presentation.xml'];
    if (!presentationContent) {
      throw new Error('Le fichier PPTX ne contient pas de présentation lisible.');
    }

    const presentation = this.parserXml(strFromU8(presentationContent));
    return Array.from(presentation.getElementsByTagNameNS(NS_PRESENTATION, 'sldId')).map(
      (_, index) => `Diapositive ${index + 1}`,
    );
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
