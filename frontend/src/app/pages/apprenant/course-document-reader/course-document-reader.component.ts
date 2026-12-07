import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { NgxExtendedPdfViewerModule } from 'ngx-extended-pdf-viewer';
import { finalize, take } from 'rxjs';

import {
  ApiService,
  Course,
  CourseDocument,
  CourseModule,
  CourseModuleCreate,
  CourseLessonCreate,
  Lesson,
} from '../../../services/api/api.services';
import { DocxViewerComponent } from '../../manager/creation-cours/components/docx-viewer/docx-viewer.component';
import { XlsxViewerComponent } from '../../manager/creation-cours/components/xlsx-viewer/xlsx-viewer.component';
import { PptxViewerHostComponent } from '../../../shared/pptx-viewer-host.component';
import { PptxViewerLoaderService } from '../../../shared/pptx-viewer-loader.service';

type DocumentFormat = 'pdf' | 'docx' | 'pptx' | 'xlsx';

interface CourseNavigationItem {
  id: string;
  titre: string;
  type: 'module' | 'lecon';
  niveau: number;
  page: number | null;
  contenu: string | null;
}

@Component({
  selector: 'app-course-document-reader',
  standalone: true,
  imports: [
    CommonModule,
    DocxViewerComponent,
    NgxExtendedPdfViewerModule,
    PptxViewerHostComponent,
    XlsxViewerComponent,
  ],
  templateUrl: './course-document-reader.component.html',
  styleUrl: './course-document-reader.component.css',
})
export class CourseDocumentReaderComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) course!: Course;
  @ViewChild(DocxViewerComponent)
  private docxViewer?: DocxViewerComponent;

  format: DocumentFormat | null = null;
  documentSelectionne: CourseDocument | null = null;
  document: File | null = null;
  contenuPptx: ArrayBuffer | null = null;
  contenuPdf: Blob | null = null;
  pptxInitialSlide = 0;
  pptxViewerVisible = true;
  chargement = false;
  erreur = '';
  pagePdf = 1;
  elementSelectionneId = '';
  sectionSelectionnee: CourseNavigationItem | null = null;

  private versionChargement = 0;
  private versionNavigationPptx = 0;

  constructor(
    private readonly api: ApiService,
    private readonly cdr: ChangeDetectorRef,
    private readonly pptxViewerLoader: PptxViewerLoaderService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['course']) this.chargerDocument();
  }

  ngOnDestroy(): void {
    this.versionChargement++;
    this.versionNavigationPptx++;
  }

  private chargerDocument(): void {
    const version = ++this.versionChargement;
    this.document = null;
    this.contenuPdf = null;
    this.contenuPptx = null;
    this.erreur = '';
    this.pagePdf = 1;
    this.pptxInitialSlide = 0;
    this.sectionSelectionnee = null;
    this.elementSelectionneId = '';
    const documents = this.course.documents ?? [];
    if (!documents.some((document) => document.id === this.documentSelectionne?.id)) {
      this.documentSelectionne = documents[0] ?? null;
    }
    this.format = this.determinerFormat(this.course, this.documentSelectionne);
    const format = this.format;
    if (!format) return;
    if (format === 'pptx') this.pptxViewerLoader.preload();

    const modules = this.documentSelectionne
      ? this.modulesDocument(this.documentSelectionne)
      : this.course.modules ?? [];
    const premierModule = modules[0];
    if (premierModule) {
      this.selectionnerModule(premierModule);
      if (!premierModule.page_pdf) {
        const premiereLecon = this.lecons(premierModule)[0];
        if (premiereLecon) this.selectionnerLecon(premiereLecon);
      }
    }
    else {
      const premiereLecon = this.leconsSansModule()[0];
      if (premiereLecon) this.selectionnerLecon(premiereLecon);
    }

    this.chargement = true;
    const requete = this.documentSelectionne
      ? this.api.getCourseDocumentById(this.course.id, this.documentSelectionne.id)
      : format === 'pdf'
        ? this.api.getCoursePdf(this.course.id)
        : this.api.getCourseDocument(this.course.id, format);

    requete
      .pipe(
        take(1),
        finalize(() => {
          if (version === this.versionChargement) {
            this.chargement = false;
            this.cdr.markForCheck();
          }
        }),
      )
      .subscribe({
        next: (blob) => {
          if (version !== this.versionChargement) return;
          if (format === 'pdf') {
            this.contenuPdf = blob;
          } else if (format === 'pptx') {
            void blob
              .arrayBuffer()
              .then((content) => {
                if (version !== this.versionChargement) return;
                this.contenuPptx = content;
                this.cdr.markForCheck();
              })
              .catch((error: unknown) => {
                if (version !== this.versionChargement) return;
                this.erreur =
                  error instanceof Error
                    ? `Impossible de lire la présentation PowerPoint : ${error.message}`
                    : 'Impossible de lire la présentation PowerPoint.';
                this.cdr.markForCheck();
              });
          } else {
            this.document = new File(
              [blob],
              this.documentSelectionne?.nom ?? `${this.course.titre}.${format}`,
              {
              type: blob.type,
              },
            );
          }
          this.cdr.markForCheck();
        },
        error: (error) => {
          if (version !== this.versionChargement) return;
          this.erreur =
            error.error?.detail ??
            'Impossible de charger le document des consignes. Vérifiez votre connexion puis réessayez.';
          this.cdr.markForCheck();
        },
      });
  }

  private determinerFormat(
    course: Course | null,
    document: CourseDocument | null = null,
  ): DocumentFormat | null {
    if (document) return document.format;
    if (course?.docx_url) return 'docx';
    if (course?.pptx_url) return 'pptx';
    if (course?.xlsx_url) return 'xlsx';
    if (course?.pdf_url) return 'pdf';
    return null;
  }

  selectionnerDocument(document: CourseDocument): void {
    if (document.id === this.documentSelectionne?.id) return;
    this.documentSelectionne = document;
    this.chargerDocument();
  }

  selectionnerDocumentParId(documentId: string): void {
    const document = this.course.documents?.find((item) => item.id === documentId);
    if (document) this.selectionnerDocument(document);
  }

  modulesDocument(document: CourseDocument): CourseModule[] {
    return (document.source_modules ?? []).map((module, index) => ({
      id: module.id ?? `${document.id}-module-${index + 1}`,
      cours_id: this.course.id,
      titre: module.titre,
      ordre: module.ordre,
      page_pdf: module.page_pdf,
      page_pdf_fin: module.page_pdf_fin,
      contenu_texte: module.contenu_texte,
      lecons: this.materialiserLecons(module.lecons ?? [], `${document.id}-module-${index + 1}`),
    }));
  }

  private materialiserLecons(lecons: CourseLessonCreate[], prefix: string): Lesson[] {
    return lecons.map((lecon, index) => ({
      id: lecon.id ?? `${prefix}-lesson-${index + 1}`,
      cours_id: this.course.id,
      titre: lecon.titre,
      ordre: index + 1,
      page_pdf: lecon.page_pdf,
      page_pdf_fin: lecon.page_pdf_fin,
      contenu_texte: lecon.contenu_texte ?? undefined,
      duree_estimee: lecon.duree_estimee ?? undefined,
      statut: 'BROUILLON',
      sous_chapitres: this.materialiserLecons(
        lecon.sous_chapitres ?? [],
        `${prefix}-lesson-${index + 1}`,
      ),
    }));
  }

  actualiser(): void {
    this.chargerDocument();
  }

  lecons(module: CourseModule | CourseModuleCreate): CourseNavigationItem[] {
    return this.aplatirLecons(module.lecons ?? [], 1);
  }

  leconsSansModule(): CourseNavigationItem[] {
    return this.aplatirLecons(this.course.lecons ?? [], 0);
  }

  selectionnerModule(
    module: CourseModule | CourseModuleCreate,
    document?: CourseDocument,
  ): void {
    this.activerDocumentPourNavigation(document);
    this.selectionnerElement({
      id: module.id ?? `${this.documentSelectionne?.id ?? 'course'}-module-${module.ordre}`,
      titre: module.titre,
      type: 'module',
      niveau: 0,
      page: module.page_pdf ?? null,
      contenu: module.contenu_texte ?? null,
    });
  }

  selectionnerLecon(lecon: CourseNavigationItem, document?: CourseDocument): void {
    this.activerDocumentPourNavigation(document);
    this.selectionnerElement(lecon);
  }

  private activerDocumentPourNavigation(document?: CourseDocument): void {
    if (!document || document.id === this.documentSelectionne?.id) return;
    this.documentSelectionne = document;
    this.chargerDocument();
  }

  private selectionnerElement(item: CourseNavigationItem): void {
    this.sectionSelectionnee = item;
    this.elementSelectionneId = item.id;
    if (item.page) {
      if (this.format === 'pdf') {
        this.pagePdf = item.page;
      } else if (this.format === 'pptx') {
        this.pptxInitialSlide = item.page - 1;
        if (this.contenuPptx) {
          this.ouvrirDiapositivePptx();
        }
      } else if (this.format === 'docx') {
        this.docxViewer?.naviguerVersPage(item.page);
      }
    }
  }

  private aplatirLecons(
    lecons: Array<Lesson | CourseLessonCreate>,
    niveau: number,
  ): CourseNavigationItem[] {
    return lecons.flatMap((lecon, index) => {
      const titreDiapositive =
        this.format === 'pptx' ? this.numeroDiapositive(lecon.titre) : null;
      const ordreLecon = 'ordre' in lecon ? lecon.ordre : index + 1;
      const page =
        lecon.page_pdf ??
        titreDiapositive ??
        (this.format === 'pptx' && !lecon.sous_chapitres?.length ? ordreLecon : null);
      return [
        {
          id: lecon.id ?? `${this.documentSelectionne?.id ?? 'course'}-lesson-${index + 1}`,
          titre: lecon.titre,
          type: 'lecon' as const,
          niveau,
          page,
          contenu: lecon.contenu_texte ?? null,
        },
        ...this.aplatirLecons(lecon.sous_chapitres ?? [], niveau + 1),
      ];
    });
  }

  private numeroDiapositive(titre: string): number | null {
    const match = titre.match(/(?:diapositive|slide)\s*(\d+)/i);
    if (!match) return null;
    const number = Number(match[1]);
    return Number.isInteger(number) && number > 0 ? number : null;
  }

  private ouvrirDiapositivePptx(): void {
    const version = ++this.versionNavigationPptx;
    this.pptxViewerVisible = false;
    this.cdr.markForCheck();
    window.setTimeout(() => {
      if (version !== this.versionNavigationPptx) return;
      this.pptxViewerVisible = true;
      this.cdr.markForCheck();
    }, 0);
  }

}
