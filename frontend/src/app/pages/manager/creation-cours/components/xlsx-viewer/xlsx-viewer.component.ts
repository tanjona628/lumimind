import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  PLATFORM_ID,
  SimpleChanges,
  inject,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import DOMPurify from 'dompurify';
import { XlsxParser, type Workbook } from 'xlsx-to-js';
import {
  MAX_COLONNES_APERCU,
  MAX_LIGNES_APERCU,
  normaliserDimensionsXlsx,
} from './xlsx-preview-normalizer';

@Component({
  selector: 'app-xlsx-viewer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './xlsx-viewer.component.html',
  styleUrl: './xlsx-viewer.component.css',
})
export class XlsxViewerComponent implements OnChanges, OnDestroy {
  @Input() document: File | null = null;

  sheetNames: string[] = [];
  currentSheet = 0;
  contenuHtml: SafeHtml | null = null;
  chargement = false;
  erreur = '';
  apercuTronque = false;
  readonly maxLignesApercu = MAX_LIGNES_APERCU;
  readonly maxColonnesApercu = MAX_COLONNES_APERCU;

  private readonly platformId = inject(PLATFORM_ID);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly parser = new XlsxParser();
  private workbook: Workbook | null = null;
  private versionRendu = 0;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['document']) void this.chargerDocument();
  }

  ngOnDestroy(): void {
    this.versionRendu++;
  }

  private async chargerDocument(): Promise<void> {
    const version = ++this.versionRendu;
    this.workbook = null;
    this.sheetNames = [];
    this.currentSheet = 0;
    this.contenuHtml = null;
    this.apercuTronque = false;
    this.feuillesTronquees = [];
    this.erreur = '';

    if (!isPlatformBrowser(this.platformId)) return;
    if (!this.document) {
      this.chargement = false;
      this.changeDetectorRef.markForCheck();
      return;
    }

    this.chargement = true;
    this.changeDetectorRef.markForCheck();
    try {
      const fichierNormalise = normaliserDimensionsXlsx(await this.document.arrayBuffer());
      const workbook = await this.parser.readFile(fichierNormalise.contenu, {
        dense: true,
        styles: true,
        drawings: true,
        skipHiddenRows: true,
      });
      if (version !== this.versionRendu) return;
      if (!workbook.workSheets.length) {
        throw new Error('Ce classeur ne contient aucune feuille lisible.');
      }

      this.workbook = workbook;
      this.sheetNames = workbook.workSheets.map((sheet) => sheet.name);
      this.feuillesTronquees = fichierNormalise.feuillesTronquees;
      this.afficherFeuille(0);
    } catch (error) {
      if (version !== this.versionRendu) return;
      this.erreur = error instanceof Error
        ? `Impossible de lire ce fichier Excel : ${error.message}`
        : 'Impossible de lire ce fichier Excel.';
      this.changeDetectorRef.markForCheck();
    } finally {
      if (version === this.versionRendu) {
        this.chargement = false;
        this.changeDetectorRef.markForCheck();
      }
    }
  }

  afficherFeuille(index: number): void {
    if (!this.workbook || !Number.isInteger(index) ||
      index < 0 || index >= this.workbook.workSheets.length) return;

    try {
      this.currentSheet = index;
      this.apercuTronque = this.feuillesTronquees[index] ?? false;
      const html = this.parser.toHTMLSheet(this.workbook, index);
      this.contenuHtml = this.sanitizer.bypassSecurityTrustHtml(DOMPurify.sanitize(html));
      this.erreur = '';
      this.changeDetectorRef.markForCheck();
    } catch (error) {
      this.contenuHtml = null;
      this.erreur = error instanceof Error
        ? `Impossible d’afficher cette feuille Excel : ${error.message}`
        : 'Impossible d’afficher cette feuille Excel.';
      this.changeDetectorRef.markForCheck();
    }
  }

  private feuillesTronquees: boolean[] = [];
}
