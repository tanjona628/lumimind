import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import DOMPurify from 'dompurify';
import {
  CoursePdfVisualCandidate,
  CoursApiService,
} from '../../../../../core/api/cours-api.service';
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
  LeconCours,
  ModuleCours,
  RognagePdfValide,
} from '../../creation-cours.models';
import { CreationCoursPdfPageRangeService } from '../../services/documents/pdf/creation-cours-pdf-page-range.service';
import { CreationCoursPdfWorkflowService } from '../../services/documents/pdf/creation-cours-pdf-workflow.service';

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
  private readonly pdfWorkflowService = inject(CreationCoursPdfWorkflowService);
  @Input({ required: true }) fichier!: File;
  @Input() cibleCode = '';
  @Input() cibleTitre = '';
  @Input() nombreRognagesAssocies = 0;
  @Input() codeNavigationPdf = '';
  @Input() idSourceNavigationPdf = '';
  @Input() titreNavigationPdf = '';
  @Input() pageNavigationDemandee: { code: string; page: number; version: number } | null = null;
  @Input() modules: ModuleCours[] = [];
  @Input() modulesTableDesMatieres: ModuleCours[] = [];
  @Input() plagesSourceFigees = false;
  @Output() rognageValide = new EventEmitter<RognagePdfValide>();
  @Output() plagePagesChange = new EventEmitter<{
    cibleCode: string;
    idSource?: string;
    pageDebut: number;
    pageFin: number;
  }>();
  @Output() plagesSourceCalculees = new EventEmitter<ModuleCours[]>();
  @ViewChild('documentViewport') private documentViewport?: ElementRef<HTMLElement>;
  @ViewChildren('pageSurface') private pageSurfaces!: QueryList<ElementRef<HTMLElement>>;

  pages: number[] = [];
  nombrePages = 0;
  pageAfficheeUnique: number | null = null;
  get plagePagesValide(): boolean {
    return this.pageDebutExtraction !== null &&
      this.pageFinExtraction !== null &&
      this.pageDebutExtraction >= 1 &&
      this.pageFinExtraction >= this.pageDebutExtraction &&
      this.pageFinExtraction <= this.nombrePages;
  }
  chargement = false;
  extractionEnCours = false;
  detectionVisuelleEnCours = false;
  detectionVisuelleTerminee = false;
  candidatsVisuels: CoursePdfVisualCandidate[] = [];
  readonly candidatsVisuelsAjoutes = new Set<string>();
  erreur = '';
  pageDebutExtraction: number | null = null;
  pageFinExtraction: number | null = null;
  selection: { page: number; zone: { x: number; y: number; largeur: number; hauteur: number } } | null = null;

  private pdfTask: { promise: Promise<any>; destroy(): Promise<void> } | null = null;
  private pdf: any;
  private observer?: IntersectionObserver;
  private pointInitial: { page: number; x: number; y: number } | null = null;
  private readonly pagesRendues = new Set<number>();
  private readonly pagesEnRendu = new Map<number, number>();
  private readonly tachesRendu = new Map<number, {
    cancel(): void;
    promise: Promise<unknown>;
  }>();
  private readonly plagesPagesModifiees = new Map<string, { pageDebut: number; pageFin: number }>();
  private generationRendu = 0;
  private pageNavigationEnAttente: number | null = null;

  constructor(private readonly coursApi: CoursApiService) {}

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes['fichier'] && this.fichier) {
      this.plagesPagesModifiees.clear();
      await this.chargerPdf();
    }
    if (changes['cibleCode']) {
      this.selection = null;
    }
    if (changes['pageNavigationDemandee'] && this.pageNavigationDemandee) {
      this.pageNavigationEnAttente = this.pageNavigationDemandee.page;
    } else if (changes['pageNavigationDemandee']) {
      this.pageNavigationEnAttente = null;
      this.pageAfficheeUnique = null;
    }
    if (
      changes['codeNavigationPdf'] ||
      changes['idSourceNavigationPdf'] ||
      changes['modulesTableDesMatieres'] ||
      changes['plagesSourceFigees'] ||
      (changes['pageNavigationDemandee'] && !this.pageNavigationDemandee)
    ) {
      this.initialiserPlageCible();
    }
    if (changes['pageNavigationDemandee']) {
      queueMicrotask(() => this.naviguerVersPageEnAttente());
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
    this.agrandirSelection();
  }

  private agrandirSelection(): void {
    if (!this.selection) return;
    const marge = 0.005;
    const { x, y, largeur, hauteur } = this.selection.zone;
    const gauche = Math.max(0, x - marge);
    const haut = Math.max(0, y - marge);
    const droite = Math.min(1, x + largeur + marge);
    const bas = Math.min(1, y + hauteur + marge);
    this.selection = {
      ...this.selection,
      zone: {
        x: gauche,
        y: haut,
        largeur: droite - gauche,
        hauteur: bas - haut,
      },
    };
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

  async analyserElementsVisuels(): Promise<void> {
    if (!this.fichier || this.detectionVisuelleEnCours || !this.pdf) return;

    const pageUnique = this.selection?.page ?? this.pageAfficheeUnique;
    const pageStart = pageUnique ?? this.pageDebutExtraction;
    const pageEnd = pageUnique ?? this.pageFinExtraction;
    if (pageStart === null || pageEnd === null) {
      this.erreur = 'Aucune page n’est définie pour cet élément.';
      return;
    }

    this.detectionVisuelleEnCours = true;
    this.detectionVisuelleTerminee = false;
    this.candidatsVisuels = [];
    this.candidatsVisuelsAjoutes.clear();
    this.erreur = '';
    try {
      const resultat = await firstValueFrom(
        this.coursApi.detectCoursePdfVisualCandidates(this.fichier, pageStart, pageEnd),
      );
      this.candidatsVisuels = resultat.candidates;
      this.detectionVisuelleTerminee = true;
    } catch (error) {
      this.erreur = error instanceof Error
        ? error.message
        : 'Impossible d’analyser les tableaux et figures de ce PDF.';
    } finally {
      this.detectionVisuelleEnCours = false;
      this.changeDetectorRef.markForCheck();
    }
  }

  get libelleAnalyseVisuelle(): string {
    return this.selection || this.pageAfficheeUnique
      ? 'Analyser cette page'
      : 'Analyser les pages de l’élément';
  }

  ajouterCandidatVisuel(candidat: CoursePdfVisualCandidate): void {
    if (!this.cibleCode || this.candidatsVisuelsAjoutes.has(candidat.id)) return;
    const image = `data:image/png;base64,${candidat.image_base64}`;
    const type: RognagePdfValide['type'] = candidat.type === 'tableau' ? 'tableau' : 'image';
    const echapperHtml = (texte: string): string => texte.replace(
      /[&<>"']/g,
      (caractere) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[caractere] ?? caractere,
    );
    const contenuHtml = candidat.type === 'tableau'
      ? DOMPurify.sanitize(candidat.contenu_html ?? '', {
        ALLOWED_TAGS: ['table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td', 'br'],
        ALLOWED_ATTR: ['colspan', 'rowspan'],
      })
      : DOMPurify.sanitize(
        `<figure><img src="${image}" alt="${echapperHtml(candidat.legende || `Illustration de la page ${candidat.page}`)}" />` +
        `${candidat.legende ? `<figcaption>${echapperHtml(candidat.legende)}</figcaption>` : ''}` +
        `${candidat.texte ? `<p>${echapperHtml(candidat.texte)}</p>` : ''}</figure>`,
        {
          ALLOWED_TAGS: ['figure', 'img', 'figcaption', 'p'],
          ALLOWED_ATTR: ['src', 'alt'],
        },
      );
    if (candidat.type === 'tableau' && !contenuHtml.includes('<table')) {
      this.erreur = 'Le tableau détecté ne peut pas être converti en tableau éditable.';
      return;
    }

    this.rognageValide.emit({
      id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      type,
      ordre: this.pdfWorkflowService.prochainOrdreContenu(),
      cibleCode: this.cibleCode,
      cibleTitre: this.cibleTitre,
      page: candidat.page,
      zone: {
        x: candidat.x,
        y: candidat.y,
        largeur: candidat.width,
        hauteur: candidat.height,
      },
      apercu: image,
      contenuHtml,
    });
    this.candidatsVisuelsAjoutes.add(candidat.id);
  }

  async validerRognage(): Promise<void> {
    const selection = this.selection;
    if (
      !selection || !this.cibleCode || this.extractionEnCours ||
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
    const ordre = this.pdfWorkflowService.prochainOrdreContenu();
    try {
      const { html } = await firstValueFrom(
        this.coursApi.extractCoursePdfCropHtml(this.fichier, selection.page, selection.zone),
      );
      const contenuHtml = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: [
          'h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'pre', 'code',
          'figure', 'img', 'figcaption',
        ],
        ALLOWED_ATTR: ['src', 'alt'],
      });
      if (!contenuHtml.trim() || !DOMPurify.sanitize(html, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }).trim()) {
        throw new Error('Aucun texte sélectionnable dans cette zone. Une zone numérisée nécessite une étape OCR.');
      }
      this.rognageValide.emit({
        id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
        type: 'rognage',
        ordre,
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
    this.detectionVisuelleTerminee = false;
    this.candidatsVisuels = [];
    this.candidatsVisuelsAjoutes.clear();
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
      if (!this.plagesSourceFigees && this.modulesTableDesMatieres.length) {
        this.plagesSourceCalculees.emit(
          this.pageRangeService.figerPlagesSource(this.modulesTableDesMatieres, this.nombrePages),
        );
      }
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
    const identifiantCible = this.idSourceNavigationPdf || this.codeNavigationPdf;
    const plageModifiee = this.plagesPagesModifiees.get(identifiantCible);
    const plage = plageModifiee ?? (this.plagesSourceFigees
      ? this.plageSourceFigee(this.idSourceNavigationPdf)
      : this.codeNavigationPdf
        ? this.pageRangeService.plagePourCible(
            this.modules,
            this.codeNavigationPdf,
            this.nombrePages,
            this.modulesTableDesMatieres,
          )
        : null);
    this.pageDebutExtraction = plage?.pageDebut ?? null;
    this.pageFinExtraction = plage?.pageFin ?? null;
    this.appliquerPlage();
  }

  private plageSourceFigee(idSource: string): { pageDebut: number; pageFin: number } | null {
    if (!idSource) return null;
    const trouverDansLecons: (
      lecons: ModuleCours['lecons'],
    ) => LeconCours | undefined = (lecons) => {
      for (const lecon of lecons) {
        if (lecon.idSource === idSource) return lecon;
        const enfant = trouverDansLecons(lecon.sousChapitres ?? []);
        if (enfant) return enfant;
      }
      return undefined;
    };
    for (const module of this.modulesTableDesMatieres) {
      const noeud = module.idSource === idSource
        ? module
        : trouverDansLecons(module.lecons);
      if (
        noeud &&
        noeud.pagePdf !== undefined &&
        noeud.pagePdfFin !== undefined
      ) {
        return { pageDebut: noeud.pagePdf, pageFin: noeud.pagePdfFin };
      }
      if (noeud) return null;
    }
    return null;
  }

  private appliquerPlage(enregistrer = false): void {
    this.pageAfficheeUnique = null;
    this.pageNavigationEnAttente = null;
    const pageDebut = this.pageDebutExtraction;
    const pageFin = this.pageFinExtraction;
    const pages = this.plagePagesValide && pageDebut !== null && pageFin !== null
      ? Array.from(
        { length: pageFin - pageDebut + 1 },
        (_, index) => pageDebut + index,
      )
      : [];
    this.definirPagesAffichees(pages);
    if (enregistrer && this.codeNavigationPdf) {
      const identifiantCible = this.idSourceNavigationPdf || this.codeNavigationPdf;
      if (this.plagePagesValide && pageDebut !== null && pageFin !== null) {
        this.plagesPagesModifiees.set(identifiantCible, { pageDebut, pageFin });
      } else {
        this.plagesPagesModifiees.delete(identifiantCible);
      }
      this.plagePagesChange.emit({
        cibleCode: this.codeNavigationPdf,
        ...(this.idSourceNavigationPdf ? { idSource: this.idSourceNavigationPdf } : {}),
        pageDebut: this.pageDebutExtraction ?? 0,
        pageFin: this.pageFinExtraction ?? 0,
      });
    }
    queueMicrotask(() => this.naviguerVersPageEnAttente());
  }

  private naviguerVersPageEnAttente(): void {
    const page = this.pageNavigationEnAttente;
    if (page === null || page < 1 || page > this.nombrePages) return;
    this.pageNavigationEnAttente = null;
    this.pageAfficheeUnique = page;
    this.definirPagesAffichees([page]);
  }

  afficherPlageComplete(): void {
    this.pageNavigationEnAttente = null;
    this.appliquerPlage();
  }

  private definirPagesAffichees(pages: number[]): void {
    this.generationRendu++;
    for (const tache of this.tachesRendu.values()) tache.cancel();
    this.tachesRendu.clear();
    this.observer?.disconnect();
    this.pagesRendues.clear();
    this.pagesEnRendu.clear();
    this.pages = pages;
    if (this.documentViewport) this.documentViewport.nativeElement.scrollTop = 0;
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
    this.pagesEnRendu.set(pageNumber, generation);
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
      }
      if (this.pagesEnRendu.get(pageNumber) === generation) {
        this.pagesEnRendu.delete(pageNumber);
      }
      this.changeDetectorRef.markForCheck();
    }
  }
}
