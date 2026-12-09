import { Injectable } from '@angular/core';
import { Observable, forkJoin, from, of, throwError } from 'rxjs';
import { catchError, concatMap, map, switchMap, toArray } from 'rxjs/operators';
import { CoursApiService } from '../../../../../core/api/cours-api.service';
import {
  Course,
  CourseDocument,
  CourseDocumentFormat,
  CourseModuleCreate,
} from '../../../../../core/models/cours.model';
import { ModuleCours } from '../../creation-cours.models';
import { CreationCoursHelpersService } from '../structure/creation-cours-helpers.service';
import {
  AnalyseStructureCours,
  CreationCoursPersistenceService,
  CreationCoursSauvegardeContext,
} from '../persistence/creation-cours-persistence.service';
import { CoursSavingService } from '../persistence/cours-saving.service';

export type DocumentCoursTeleverse = 'pdf' | 'docx' | 'pptx' | 'xlsx' | null;

export interface CoursCoordonne {
  cours: Course;
  modules: ModuleCours[];
  modulesGestion: ModuleCours[];
  documentSource: File | null;
  documents: Array<{ fichier: File; modules: ModuleCours[]; documentId?: string }>;
}

export interface ResultatSauvegardeCours extends CoursCoordonne {
  documentTeleverse: DocumentCoursTeleverse;
  documentsTeleverses?: Array<{ fichier: File; documentId: string }>;
}

export class CreationCoursCoordinatorError extends Error {
  constructor(
    readonly courseId?: string,
    readonly causeErreur?: unknown,
    readonly documentType?: Exclude<DocumentCoursTeleverse, null>,
  ) {
    super('Échec du téléversement du document associé aux consignes.');
    this.name = 'CreationCoursCoordinatorError';
  }
}

@Injectable({ providedIn: 'root' })
export class CreationCoursCoordinatorService {
  constructor(
    private readonly api: CoursApiService,
    private readonly coursSaving: CoursSavingService,
    private readonly persistence: CreationCoursPersistenceService,
  ) {}

  chargerCours(courseId: string, helpers: CreationCoursHelpersService): Observable<CoursCoordonne> {
    return this.api.getCourse(courseId).pipe(
      switchMap((cours) => {
        const documentPrincipal = this.chargerDocumentPrincipal(cours, helpers);
        const documentsEnregistres = cours.documents?.length
          ? forkJoin(
              cours.documents.map((document) =>
              this.coursSaving.chargerDocument(cours.id, document.id).pipe(
                map((blob) => ({
                  fichier: this.creerFichierDocument(document.nom, document.format, blob),
                  modules: document.source_modules.map((module, index) =>
                    helpers.adapterSourceModuleCours(module, index),
                  ),
                  documentId: document.id,
                })),
              ),
              ),
            )
          : of([]);
        if (documentPrincipal || cours.documents?.length) {
          return forkJoin({
            documents: documentsEnregistres,
            documentPrincipal: documentPrincipal ?? of(null),
          }).pipe(
            map(({ documents, documentPrincipal }) => ({
              ...this.assemblerCours(
                !documentPrincipal && cours.pdf_url ? { ...cours, pdf_url: null } : cours,
                helpers,
              ),
              documents: documentPrincipal
                ? [documentPrincipal, ...documents]
                : documents,
            })),
          );
        }
        if (cours.docx_url) {
          return this.coursSaving.chargerDocx(courseId).pipe(
            map((document) => ({
              ...this.assemblerCours(cours, helpers),
              documentSource: this.creerFichierSource(cours.titre, 'docx', document),
            })),
          );
        }
        if (cours.pptx_url) {
          return this.coursSaving.chargerPptx(courseId).pipe(
            map((document) => ({
              ...this.assemblerCours(cours, helpers),
              documentSource: this.creerFichierSource(cours.titre, 'pptx', document),
            })),
          );
        }
        if (cours.xlsx_url) {
          return this.coursSaving.chargerXlsx(courseId).pipe(
            map((document) => ({
              ...this.assemblerCours(cours, helpers),
              documentSource: this.creerFichierSource(cours.titre, 'xlsx', document),
            })),
          );
        }
        return of(this.assemblerCours(cours, helpers));
      }),
    );
  }

  private chargerDocumentPrincipal(
    cours: Course,
    helpers: CreationCoursHelpersService,
  ): Observable<{ fichier: File; modules: ModuleCours[]; documentId: string } | null> | null {
    const format: CourseDocumentFormat | null = cours.pdf_url
      ? 'pdf'
      : cours.docx_url
        ? 'docx'
        : cours.pptx_url
          ? 'pptx'
          : cours.xlsx_url
            ? 'xlsx'
            : null;
    if (!format) return null;

    const modulesSource = this.assemblerCours(cours, helpers).modules;
    const chargement = {
      pdf: () => this.coursSaving.chargerPdf(cours.id),
      docx: () => this.coursSaving.chargerDocx(cours.id),
      pptx: () => this.coursSaving.chargerPptx(cours.id),
      xlsx: () => this.coursSaving.chargerXlsx(cours.id),
    }[format]();
    return chargement.pipe(
      map((blob) => ({
        fichier: this.creerFichierDocument(`${cours.titre}.${format}`, format, blob),
        modules: modulesSource,
        documentId: `legacy:${format}`,
      })),
      catchError((error) =>
        format === 'pdf' && error?.status === 404
          ? of(null)
          : throwError(() => error),
      ),
    );
  }

  verifierAvantSauvegarde(ctx: CreationCoursSauvegardeContext): string | null {
    return this.persistence.verifierAvantSauvegarde(ctx);
  }

  extrairePagesPdfCommeContenu(file: File, pageNumbers: number[]) {
    return this.api.extractCoursePdfPagesHtml(file, pageNumbers);
  }

  supprimerDocumentCours(courseId: string, documentId: string) {
    return this.coursSaving.supprimerDocumentCours(courseId, documentId);
  }

  analyserStructure(modules: ModuleCours[]): AnalyseStructureCours {
    return this.persistence.analyserStructure(modules);
  }

  sauvegarderCours(
    ctx: CreationCoursSauvegardeContext,
    helpers: CreationCoursHelpersService,
    courseId: string | null,
    documentSelection: File | null,
    pdfLocalEnregistre: boolean,
    docxLocalEnregistre: boolean,
    pptxLocalEnregistre = false,
    xlsxLocalEnregistre = false,
    documents: Array<{ file: File; sourceModules: CourseModuleCreate[] }> = [],
    modeDocumentsMultiples = false,
  ): Observable<ResultatSauvegardeCours> {
    const payload = this.persistence.construireCoursePayload(ctx, helpers);
    const sauvegarde = courseId
      ? this.coursSaving.sauvegarder(payload, courseId)
      : this.coursSaving.sauvegarder(payload);
    return sauvegarde.pipe(
      switchMap(({ cours }) => {
        const documentTeleverse = modeDocumentsMultiples
          ? null
          : this.documentAteleverser(
              documentSelection,
              ctx.documentSelectionPeutExtraire,
              pdfLocalEnregistre,
              docxLocalEnregistre,
              pptxLocalEnregistre,
              xlsxLocalEnregistre,
            );
        let televersement: Observable<Course> = of(cours);
        if (documentSelection) {
          switch (documentTeleverse) {
            case 'pdf':
              televersement = this.coursSaving.sauvegarderPdf(cours.id, documentSelection);
              break;
            case 'docx':
              televersement = this.coursSaving.sauvegarderDocx(cours.id, documentSelection);
              break;
            case 'pptx':
              televersement = this.coursSaving.sauvegarderPptx(cours.id, documentSelection);
              break;
            case 'xlsx':
              televersement = this.coursSaving.sauvegarderXlsx(cours.id, documentSelection);
              break;
          }
        }

        return televersement.pipe(
          catchError((error: unknown) => throwError(() => new CreationCoursCoordinatorError(
            cours.id,
            error,
            documentTeleverse ?? undefined,
          ))),
          switchMap((coursFinal) =>
            from(documents).pipe(
              concatMap(({ file, sourceModules }) =>
                this.coursSaving.sauvegarderDocument(cours.id, file, sourceModules).pipe(
                  map((document) => ({ file, document })),
                  catchError((error: unknown) =>
                    throwError(() => new CreationCoursCoordinatorError(cours.id, error)),
                  ),
                ),
              ),
              toArray(),
              map((documentsTeleverses) => ({
                cours: {
                  ...coursFinal,
                  documents: [
                    ...(coursFinal.documents ?? []),
                    ...documentsTeleverses.map(({ document }) => document),
                  ],
                },
                documentsTeleverses,
              })),
            ),
          ),
          map(({ cours: coursFinal, documentsTeleverses }) => ({
            ...this.assemblerCours(coursFinal, helpers),
            documentTeleverse,
            documentsTeleverses: documentsTeleverses.map(({ file, document }) => ({
              fichier: file,
              documentId: document.id,
            })),
          })),
        );
      }),
    );
  }

  private assemblerCours(cours: Course, helpers: CreationCoursHelpersService): CoursCoordonne {
    return {
      cours,
      ...this.persistence.recupererModulesDepuisCours(cours, helpers),
      documentSource: null,
      documents: [],
    };
  }

  private creerFichierDocument(
    nom: string,
    format: CourseDocumentFormat,
    contenu: Blob,
  ): File {
    const types: Record<CourseDocumentFormat, string> = {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
    return new File([contenu], nom, { type: types[format] });
  }

  private creerFichierSource(
    titre: string,
    extension: 'docx' | 'pptx' | 'xlsx',
    contenu: Blob,
  ): File {
    const types = {
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
    return new File([contenu], `${titre}.${extension}`, { type: types[extension] });
  }

  private documentAteleverser(
    document: File | null,
    documentSelectionPeutExtraire: boolean,
    pdfLocalEnregistre: boolean,
    docxLocalEnregistre: boolean,
    pptxLocalEnregistre: boolean,
    xlsxLocalEnregistre: boolean,
  ): DocumentCoursTeleverse {
    if (!document) return null;
    const extension = document.name.toLowerCase();
    if (extension.endsWith('.docx') && !docxLocalEnregistre) {
      return 'docx';
    }
    if (extension.endsWith('.pptx') && !pptxLocalEnregistre) return 'pptx';
    if (extension.endsWith('.xlsx') && !xlsxLocalEnregistre) return 'xlsx';
    const estPdf = document.type.toLowerCase() === 'application/pdf' ||
      document.name.toLowerCase().endsWith('.pdf');
    return estPdf && documentSelectionPeutExtraire && !pdfLocalEnregistre ? 'pdf' : null;
  }

}
