import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import DOMPurify from 'dompurify';
import { CoursApiService } from '../../../../../core/api/cours-api.service';
import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  QueryList,
  SimpleChanges,
  ViewChild,
  ViewChildren,
  inject,
} from '@angular/core';
import {
  ModuleCours,
  RognagePdfValide,
  TexteExtraitPdf,
} from '../../creation-cours.models';
import { CreationCoursPdfPageRangeService } from '../../services/creation-cours-pdf-page-range.service';

@Component({
  selector: 'app-pdf-rognage-workspace',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pdf-rognage-workspace.component.html',
  styleUrl: './pdf-rognage-workspace.component.css',
})
export class PdfRognageWorkspaceComponent implements AfterViewInit, OnChanges, OnDestroy {
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly pageRangeService = inject(CreationCoursPdfPageRangeService);
  @Input({ required: true }) fichier!: File;
  @Input() cibleCode = '';
  @Input() cibleTitre = '';
  @Input() codeNavigationPdf = '';
  @Input() titreNavigationPdf = '';
  @Input() modules: ModuleCours[] = [];
  @Input() modulesTableDesMatieres: ModuleCours[] = [];
  @Output() rognageValide = new EventEmitter<RognagePdfValide>();
  @Output() texteExtrait = new EventEmitter<TexteExtraitPdf>();
  @Output() plagePagesChange = new EventEmitter<{
    cibleCode: string;
    pageDebut: number;
    pageFin: number;
  }>();
  @ViewChild('documentViewport') private documentViewport?: ElementRef<HTMLElement>;
  @ViewChildren('pageSurface') private pageSurfaces!: QueryList<ElementRef<HTMLElement>>;

  pages: number[] = [];
  nombrePages = 0;
  get nombrePagesAffichees(): number {
    return this.pages.length;
  }
  get plagePagesValide(): boolean {
    return this.pageDebutExtraction !== null &&
      this.pageFinExtraction !== null &&
      this.pageDebutExtraction >= 1 &&
      this.pageFinExtraction >= this.pageDebutExtraction &&
      this.pageFinExtraction <= this.nombrePages;
  }
  chargement = false;
  extractionEnCours = false;
  extractionTexteEnCours = false;
  erreur = '';
  pageDebutExtraction: number | null = null;
  pageFinExtraction: number | null = null;
  selection: { page: number; zone: { x: number; y: number; largeur: number; hauteur: number } } | null = null;

  private pdfTask: { promise: Promise<any>; destroy(): Promise<void> } | null = null;
  private pdf: any;
  private observer?: IntersectionObserver;
  private pointInitial: { page: number; x: number; y: number } | null = null;
  private readonly pagesRendues = new Set<number>();
  private readonly pagesEnRendu = new Set<number>();
  private readonly tachesRendu = new Map<number, {
    cancel(): void;
    promise: Promise<unknown>;
  }>();
  private generationRendu = 0;

  constructor(private readonly coursApi: CoursApiService) {}

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes['fichier'] && this.fichier) {
      await this.chargerPdf();
    }
    if (changes['cibleCode']) {
      this.selection = null;
    }
    if (changes['codeNavigationPdf'] || changes['modules'] || changes['modulesTableDesMatieres']) {
      this.initialiserPlageCible();
    }
  }

  ngAfterViewInit(): void {
    this.pageSurfaces.changes.subscribe(() => this.observerPages());
    this.observerPages();
  }

  ngOnDestroy(): void {
    this.generationRendu++;
    this.observer?.disconnect();
    for (const tache of this.tachesRendu.values()) tache.cancel();
    this.tachesRendu.clear();
    if (this.pdfTask) void this.pdfTask.destroy();
  }

  commencerSelection(event: PointerEvent, page: number): void {
    if (!this.cibleCode || event.button !== 0) return;
    const point = this.positionNormalisee(event);
    if (!point) return;
    this.pointInitial = { page, ...point };
    this.selection = { page, zone: { ...point, largeur: 0, hauteur: 0 } };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  deplacerSelection(event: PointerEvent): void {
    if (!this.pointInitial) return;
    const point = this.positionNormalisee(event);
    if (!point) return;
    const gauche = Math.min(this.pointInitial.x, point.x);
    const haut = Math.min(this.pointInitial.y, point.y);
    this.selection = {
      page: this.pointInitial.page,
      zone: {
        x: gauche,
        y: haut,
        largeur: Math.abs(point.x - this.pointInitial.x),
        hauteur: Math.abs(point.y - this.pointInitial.y),
      },
    };
  }

  terminerSelection(event: PointerEvent): void {
    if (!this.pointInitial) return;
    this.deplacerSelection(event);
    this.pointInitial = null;
  }

  changerPageDebut(event: Event): void {
    const saisie = (event.target as HTMLInputElement).value;
    if (!saisie) {
      this.pageDebutExtraction = null;
      this.pageFinExtraction = null;
      this.appliquerPlage(true);
      return;
    }
    const valeur = Number(saisie);
    if (!Number.isFinite(valeur) || !this.nombrePages) return;
    this.pageDebutExtraction = Math.min(this.nombrePages, Math.max(1, Math.trunc(valeur)));
    this.pageFinExtraction = Math.max(this.pageDebutExtraction, this.pageFinExtraction ?? this.pageDebutExtraction);
    this.appliquerPlage(true);
  }

  changerPageFin(event: Event): void {
    const saisie = (event.target as HTMLInputElement).value;
    if (!saisie) {
      this.pageFinExtraction = null;
      this.appliquerPlage(true);
      return;
    }
    const valeur = Number(saisie);
    if (!Number.isFinite(valeur) || !this.nombrePages || this.pageDebutExtraction === null) return;
    this.pageFinExtraction = Math.min(
      this.nombrePages,
      Math.max(this.pageDebutExtraction, Math.trunc(valeur)),
    );
    this.appliquerPlage(true);
  }

  async extraireTextePages(): Promise<void> {
    if (
      !this.pdf || !this.cibleCode || this.extractionEnCours || this.extractionTexteEnCours ||
      this.pageDebutExtraction === null || this.pageFinExtraction === null ||
      this.pageDebutExtraction < 1 || this.pageFinExtraction > this.nombrePages ||
      this.pageFinExtraction < this.pageDebutExtraction
    ) {
      return;
    }

    this.extractionTexteEnCours = true;
    this.erreur = '';
    try {
      const pages: { numero: number; html: string }[] = [];
      const resultat = await firstValueFrom(
        this.coursApi.extractCoursePdfPagesHtml(
          this.fichier,
          this.pageDebutExtraction,
          this.pageFinExtraction,
        ),
      );
      for (const { numero, html } of resultat.pages) {
        const htmlSansTableaux = this.convertirTableauxEnParagraphes(html);
        const htmlSecurise = DOMPurify.sanitize(htmlSansTableaux, {
          ALLOWED_TAGS: [
            'h2', 'p', 'br', 'strong', 'em', 'ul', 'ol', 'li',
          ],
          ALLOWED_ATTR: [],
        });
        if (htmlSecurise.trim()) pages.push({ numero, html: htmlSecurise });
      }

      if (!pages.length) {
        throw new Error('Aucun texte sélectionnable dans cette plage. Les pages numérisées nécessitent une étape OCR.');
      }
      this.texteExtrait.emit({
        cibleCode: this.cibleCode,
        pageDebut: this.pageDebutExtraction,
        pageFin: this.pageFinExtraction,
        pages,
      });
    } catch (error) {
      this.erreur = error instanceof Error
        ? error.message
        : 'Impossible d’extraire le texte de cette plage PDF.';
    } finally {
      this.extractionTexteEnCours = false;
      this.changeDetectorRef.markForCheck();
    }
  }

  private convertirTableauxEnParagraphes(html: string): string {
    const documentHtml = new DOMParser().parseFromString(html, 'text/html');
    for (const tableau of documentHtml.querySelectorAll('table')) {
      const paragraphes = [...tableau.querySelectorAll('th, td')]
        .map((cellule) => {
          const paragraphe = documentHtml.createElement('p');
          paragraphe.innerHTML = cellule.innerHTML;
          return paragraphe;
        })
        .filter((paragraphe) => paragraphe.textContent?.trim());
      tableau.replaceWith(...paragraphes);
    }
    return documentHtml.body.innerHTML;
  }

  async validerRognage(): Promise<void> {
    const selection = this.selection;
    if (
      !selection || !this.cibleCode || this.extractionEnCours || this.extractionTexteEnCours ||
      selection.zone.largeur < 0.01 || selection.zone.hauteur < 0.01
    ) {
      return;
    }
    const surface = this.pageSurfaces.find(
      (item) => Number(item.nativeElement.dataset['page']) === selection.page,
    )?.nativeElement;
    const canvas = surface?.querySelector('canvas');
    if (!canvas) return;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = Math.max(1, Math.round(selection.zone.largeur * canvas.width));
    cropCanvas.height = Math.max(1, Math.round(selection.zone.hauteur * canvas.height));
    const context = cropCanvas.getContext('2d');
    if (!context) return;
    context.drawImage(
      canvas,
      Math.round(selection.zone.x * canvas.width),
      Math.round(selection.zone.y * canvas.height),
      cropCanvas.width,
      cropCanvas.height,
      0,
      0,
      cropCanvas.width,
      cropCanvas.height,
    );
    this.extractionEnCours = true;
    this.erreur = '';
    try {
      const { html } = await firstValueFrom(
        this.coursApi.extractCoursePdfCropHtml(this.fichier, selection.page, selection.zone),
      );
      const contenuHtml = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: [
          'h2', 'p', 'br', 'strong', 'em', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
        ],
        ALLOWED_ATTR: [],
      });
      if (!contenuHtml.trim() || !DOMPurify.sanitize(html, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }).trim()) {
        throw new Error('Aucun texte sélectionnable dans cette zone. Une zone numérisée nécessite une étape OCR.');
      }
      this.rognageValide.emit({
        id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
        cibleCode: this.cibleCode,
        cibleTitre: this.cibleTitre,
        page: selection.page,
        zone: selection.zone,
        apercu: cropCanvas.toDataURL('image/png'),
        contenuHtml,
      });
      this.selection = null;
    } catch (error) {
      this.erreur = error instanceof Error
        ? error.message
        : 'Impossible d’extraire le texte de cette zone PDF.';
    } finally {
      this.extractionEnCours = false;
    }
  }

  private positionNormalisee(event: PointerEvent): { x: number; y: number } | null {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  }

  private async chargerPdf(): Promise<void> {
    this.generationRendu++;
    for (const tache of this.tachesRendu.values()) tache.cancel();
    this.tachesRendu.clear();
    this.pagesEnRendu.clear();
    this.chargement = true;
    this.erreur = '';
    this.pdf = null;
    this.pages = [];
    this.nombrePages = 0;
    this.pagesRendues.clear();
    this.pagesEnRendu.clear();
    if (this.pdfTask) await this.pdfTask.destroy();
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/pdf.worker.min.mjs', document.baseURI).toString();
      const task = pdfjs.getDocument({ data: await this.fichier.arrayBuffer() });
      this.pdfTask = task;
      this.pdf = await task.promise;
      this.nombrePages = this.pdf.numPages;
      this.initialiserPlageCible();
    } catch {
      this.erreur = 'Impossible de lire ce PDF. Vérifiez que le fichier n’est pas endommagé ou protégé.';
    } finally {
      this.chargement = false;
      this.changeDetectorRef.markForCheck();
      queueMicrotask(() => this.observerPages());
    }
  }

  private initialiserPlageCible(): void {
    const plage = this.codeNavigationPdf
      ? this.pageRangeService.plagePourCible(
          this.modules,
          this.codeNavigationPdf,
          this.nombrePages,
          this.modulesTableDesMatieres,
        )
      : null;
    this.pageDebutExtraction = plage?.pageDebut ?? null;
    this.pageFinExtraction = plage?.pageFin ?? null;
    this.appliquerPlage();
  }

  private appliquerPlage(enregistrer = false): void {
    this.generationRendu++;
    for (const tache of this.tachesRendu.values()) tache.cancel();
    this.tachesRendu.clear();
    this.observer?.disconnect();
    this.pagesRendues.clear();
    this.pagesEnRendu.clear();
    if (this.documentViewport) this.documentViewport.nativeElement.scrollTop = 0;
    const pageDebut = this.pageDebutExtraction;
    const pageFin = this.pageFinExtraction;
    if (this.plagePagesValide && pageDebut !== null && pageFin !== null) {
      this.pages = Array.from(
        { length: pageFin - pageDebut + 1 },
        (_, index) => pageDebut + index,
      );
    } else {
      this.pages = [];
    }
    if (enregistrer && this.codeNavigationPdf) {
      this.plagePagesChange.emit({
        cibleCode: this.codeNavigationPdf,
        pageDebut: this.pageDebutExtraction ?? 0,
        pageFin: this.pageFinExtraction ?? 0,
      });
    }
    this.changeDetectorRef.markForCheck();
    queueMicrotask(() => this.observerPages());
  }

  private observerPages(): void {
    if (!this.documentViewport || !this.pageSurfaces) return;
    this.observer?.disconnect();
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const surface = entry.target as HTMLElement;
          void this.rendrePage(Number(surface.dataset['page']), surface.querySelector('canvas'));
        }
      },
      { root: this.documentViewport.nativeElement, rootMargin: '600px 0px' },
    );
    this.pageSurfaces.forEach((surface) => this.observer?.observe(surface.nativeElement));
  }

  private async rendrePage(pageNumber: number, canvas: HTMLCanvasElement | null): Promise<void> {
    if (!this.pdf || !canvas || this.pagesRendues.has(pageNumber) || this.pagesEnRendu.has(pageNumber)) return;
    const generation = this.generationRendu;
    this.pagesEnRendu.add(pageNumber);
    let tache: { cancel(): void; promise: Promise<unknown> } | undefined;
    try {
      const page = await this.pdf.getPage(pageNumber);
      if (generation !== this.generationRendu || !this.pages.includes(pageNumber)) return;
      const initial = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(850 / initial.width, 1.5) });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas indisponible');
      tache = page.render({ canvas, canvasContext: context, viewport }) as {
        cancel(): void;
        promise: Promise<unknown>;
      };
      this.tachesRendu.set(pageNumber, tache);
      await tache.promise;
      if (generation !== this.generationRendu) return;
      this.pagesRendues.add(pageNumber);
    } catch {
      if (generation === this.generationRendu) {
        this.erreur = `Impossible d’afficher la page ${pageNumber}.`;
      }
    } finally {
      if (tache && this.tachesRendu.get(pageNumber) === tache) {
        this.tachesRendu.delete(pageNumber);
        this.pagesEnRendu.delete(pageNumber);
      } else if (generation === this.generationRendu) {
        this.pagesEnRendu.delete(pageNumber);
      }
      this.changeDetectorRef.markForCheck();
    }
  }
}
