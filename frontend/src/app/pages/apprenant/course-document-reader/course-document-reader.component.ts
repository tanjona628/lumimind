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
import { PowerPointViewerComponent } from 'pptx-angular-viewer';
import { finalize, take } from 'rxjs';

import { ApiService, Course, CourseModule, Lesson } from '../../../services/api/api.services';
import { DocxViewerComponent } from '../../manager/creation-cours/components/docx-viewer/docx-viewer.component';
import { XlsxViewerComponent } from '../../manager/creation-cours/components/xlsx-viewer/xlsx-viewer.component';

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
    PowerPointViewerComponent,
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
    this.format = this.determinerFormat(this.course);
    const format = this.format;
    if (!format) return;
    const premierModule = this.course.modules?.[0];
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
    const requete =
      format === 'pdf'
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
            this.document = new File([blob], `${this.course.titre}.${format}`, {
              type: blob.type,
            });
          }
          this.cdr.markForCheck();
        },
        error: (error) => {
          if (version !== this.versionChargement) return;
          this.erreur =
            error.error?.detail ??
            'Impossible de charger le document du cours. Vérifiez votre connexion puis réessayez.';
          this.cdr.markForCheck();
        },
      });
  }

  private determinerFormat(course: Course | null): DocumentFormat | null {
    if (course?.docx_url) return 'docx';
    if (course?.pptx_url) return 'pptx';
    if (course?.xlsx_url) return 'xlsx';
    if (course?.pdf_url) return 'pdf';
    return null;
  }

  actualiser(): void {
    this.chargerDocument();
  }

  lecons(module: CourseModule): CourseNavigationItem[] {
    return this.aplatirLecons(module.lecons ?? [], 1);
  }

  leconsSansModule(): CourseNavigationItem[] {
    return this.aplatirLecons(this.course.lecons ?? [], 0);
  }

  selectionnerModule(module: CourseModule): void {
    this.selectionnerElement({
      id: module.id,
      titre: module.titre,
      type: 'module',
      niveau: 0,
      page: module.page_pdf ?? null,
      contenu: module.contenu_texte ?? null,
    });
  }

  selectionnerLecon(lecon: CourseNavigationItem): void {
    this.selectionnerElement(lecon);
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

  private aplatirLecons(lecons: Lesson[], niveau: number): CourseNavigationItem[] {
    return lecons.flatMap((lecon) => {
      const titreDiapositive =
        this.format === 'pptx' ? this.numeroDiapositive(lecon.titre) : null;
      const page =
        lecon.page_pdf ??
        titreDiapositive ??
        (this.format === 'pptx' && !lecon.sous_chapitres?.length ? lecon.ordre : null);
      return [
        {
          id: lecon.id,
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
