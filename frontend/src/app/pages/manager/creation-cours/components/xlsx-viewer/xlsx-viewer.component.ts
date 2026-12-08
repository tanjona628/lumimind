import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AfterViewChecked,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  PLATFORM_ID,
  QueryList,
  SimpleChanges,
  ViewChildren,
  inject,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Chart, registerables, type ChartConfiguration } from 'chart.js';
import DOMPurify from 'dompurify';
import { XlsxParser, type Workbook } from 'xlsx-to-js';
import {
  extraireGraphiquesXlsx,
  type XlsxChart,
  type XlsxChartType,
} from './xlsx-chart-parser';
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
export class XlsxViewerComponent implements AfterViewChecked, OnChanges, OnDestroy {
  @Input() document: File | null = null;

  sheetNames: string[] = [];
  currentSheet = 0;
  contenuHtml: SafeHtml | null = null;
  chargement = false;
  erreur = '';
  apercuTronque = false;
  graphiquesActifs: XlsxChart[] = [];
  nombreGraphiquesNonSupportes = 0;
  erreurGraphiques = '';
  readonly maxLignesApercu = MAX_LIGNES_APERCU;
  readonly maxColonnesApercu = MAX_COLONNES_APERCU;

  private readonly platformId = inject(PLATFORM_ID);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly parser = new XlsxParser();
  private workbook: Workbook | null = null;
  private versionRendu = 0;
  private graphiquesParFeuille: Record<string, XlsxChart[]> = {};
  private graphiquesNonSupportesParFeuille: Record<string, number> = {};
  private graphiquesAActualiser = false;
  private readonly instancesGraphiques: Array<
    Chart<XlsxChartType, Array<number | null>, string>
  > = [];
  private readonly paletteGraphiques = [
    '#2e6d4d',
    '#e29b38',
    '#4584ad',
    '#bb5c5c',
    '#8c6bb1',
    '#4b9b91',
    '#d37b43',
  ];

  @ViewChildren('chartCanvas')
  private chartCanvases?: QueryList<ElementRef<HTMLCanvasElement>>;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['document']) void this.chargerDocument();
  }

  ngOnDestroy(): void {
    this.versionRendu++;
    this.detruireGraphiques();
  }

  ngAfterViewChecked(): void {
    if (!this.graphiquesAActualiser) return;
    this.graphiquesAActualiser = false;
    this.detruireGraphiques();
    for (const [index, graphique] of this.graphiquesActifs.entries()) {
      const canvas = this.chartCanvases?.get(index)?.nativeElement;
      if (!canvas) continue;
      try {
        this.instancesGraphiques.push(
          new Chart(canvas, this.configurationGraphique(graphique)),
        );
      } catch (error) {
        this.erreurGraphiques =
          error instanceof Error
            ? `Impossible d’afficher un graphique Excel : ${error.message}`
            : 'Impossible d’afficher un graphique Excel.';
        this.changeDetectorRef.markForCheck();
      }
    }
  }

  private async chargerDocument(): Promise<void> {
    const version = ++this.versionRendu;
    this.workbook = null;
    this.sheetNames = [];
    this.currentSheet = 0;
    this.contenuHtml = null;
    this.apercuTronque = false;
    this.feuillesTronquees = [];
    this.graphiquesParFeuille = {};
    this.graphiquesNonSupportesParFeuille = {};
    this.graphiquesActifs = [];
    this.nombreGraphiquesNonSupportes = 0;
    this.erreurGraphiques = '';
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
      const contenuOriginal = await this.document.arrayBuffer();
      try {
        const graphiques = extraireGraphiquesXlsx(contenuOriginal);
        this.graphiquesParFeuille = graphiques.bySheet;
        this.graphiquesNonSupportesParFeuille = graphiques.unsupportedBySheet;
      } catch (error) {
        this.erreurGraphiques =
          error instanceof Error
            ? `Impossible de lire les graphiques Excel : ${error.message}`
            : 'Impossible de lire les graphiques Excel.';
      }
      const fichierNormalise = normaliserDimensionsXlsx(contenuOriginal);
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
      const nomFeuille = this.workbook.workSheets[index].name;
      this.graphiquesActifs = this.graphiquesParFeuille[nomFeuille] ?? [];
      this.nombreGraphiquesNonSupportes =
        this.graphiquesNonSupportesParFeuille[nomFeuille] ?? 0;
      this.graphiquesAActualiser = true;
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

  private configurationGraphique(
    graphique: XlsxChart,
  ): ChartConfiguration<XlsxChartType, Array<number | null>, string> {
    const graphiqueCirculaire =
      graphique.type === 'pie' || graphique.type === 'doughnut';
    const datasets = graphique.series.map((serie, index) => {
      const couleur = this.paletteGraphiques[index % this.paletteGraphiques.length];
      const couleurSerie = serie.color ?? couleur;
      return {
        type: serie.type,
        order: serie.filled ? 1 : 0,
        label: serie.label,
        data: serie.values,
        backgroundColor: graphiqueCirculaire
          ? graphique.labels.map(
              (_, couleurIndex) =>
                this.paletteGraphiques[couleurIndex % this.paletteGraphiques.length],
            )
          : couleurSerie,
        borderColor: graphiqueCirculaire ? '#ffffff' : couleurSerie,
        borderWidth: graphiqueCirculaire ? 1 : serie.filled ? 0 : 2,
        ...(serie.filled ? { fill: serie.fillTarget ?? true } : {}),
        ...(serie.borderDash ? { borderDash: serie.borderDash } : {}),
        ...(serie.pointRadius !== undefined ? { pointRadius: serie.pointRadius } : {}),
      };
    });

    return {
      type: graphique.type,
      data: { labels: graphique.labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: graphique.horizontal ? 'y' : 'x',
        plugins: {
          legend: { display: true, position: 'bottom' },
          title: {
            display: !!graphique.title,
            text: graphique.title,
          },
        },
        ...(graphiqueCirculaire
          ? {}
          : { scales: { y: { beginAtZero: true } } }),
      },
    };
  }

  private detruireGraphiques(): void {
    for (const graphique of this.instancesGraphiques) graphique.destroy();
    this.instancesGraphiques.length = 0;
  }

  private feuillesTronquees: boolean[] = [];
}

Chart.register(...registerables);
