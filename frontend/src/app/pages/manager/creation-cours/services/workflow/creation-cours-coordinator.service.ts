import { Injectable } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { CoursApiService } from '../../../../../core/api/cours-api.service';
import { Course } from '../../../../../core/models/cours.model';
import { ModuleCours } from '../../creation-cours.models';
import { CreationCoursHelpersService } from '../structure/creation-cours-helpers.service';
import {
  AnalyseStructureCours,
  CreationCoursPersistenceService,
  CreationCoursSauvegardeContext,
} from '../persistence/creation-cours-persistence.service';
import { CoursSavingService } from '../persistence/cours-saving.service';

export type DocumentCoursTeleverse = 'pdf' | 'docx' | null;

export interface CoursCoordonne {
  cours: Course;
  modules: ModuleCours[];
  modulesGestion: ModuleCours[];
  documentSource: File | null;
}

export interface ResultatSauvegardeCours extends CoursCoordonne {
  documentTeleverse: DocumentCoursTeleverse;
}

export class CreationCoursCoordinatorError extends Error {
  constructor(
    readonly courseId?: string,
    readonly causeErreur?: unknown,
    readonly documentType?: Exclude<DocumentCoursTeleverse, null>,
  ) {
    super('Échec du téléversement du document associé au cours.');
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
        if (!cours.docx_url) {
          return of(this.assemblerCours(cours, helpers));
        }
        return this.coursSaving.chargerDocx(courseId).pipe(
          map((document) => ({
            ...this.assemblerCours(cours, helpers),
            documentSource: new File(
              [document],
              `${cours.titre}.docx`,
              { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
            ),
          })),
        );
      }),
    );
  }

  verifierAvantSauvegarde(ctx: CreationCoursSauvegardeContext): string | null {
    return this.persistence.verifierAvantSauvegarde(ctx);
  }

  extrairePagePdfCommeContenu(file: File, pageNumber: number) {
    return this.api.extractCoursePdfCropHtml(file, pageNumber, {
      x: 0,
      y: 0,
      largeur: 1,
      hauteur: 1,
    });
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
  ): Observable<ResultatSauvegardeCours> {
    const payload = this.persistence.construireCoursePayload(ctx, helpers);
    const sauvegarde = courseId
      ? this.coursSaving.sauvegarder(payload, courseId)
      : this.coursSaving.sauvegarder(payload);
    return sauvegarde.pipe(
      switchMap(({ cours }) => {
        const documentTeleverse = this.documentAteleverser(
          documentSelection,
          ctx.documentSelectionPeutExtraire,
          pdfLocalEnregistre,
          docxLocalEnregistre,
        );
        const televersement = documentTeleverse === 'docx' && documentSelection
          ? this.coursSaving.sauvegarderDocx(cours.id, documentSelection)
          : documentTeleverse === 'pdf' && documentSelection
            ? this.coursSaving.sauvegarderPdf(cours.id, documentSelection)
            : of(cours);

        return televersement.pipe(
          catchError((error: unknown) => throwError(() => new CreationCoursCoordinatorError(
            cours.id,
            error,
            documentTeleverse ?? undefined,
          ))),
          map((coursFinal) => ({
            ...this.assemblerCours(coursFinal, helpers),
            documentTeleverse,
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
    };
  }

  private documentAteleverser(
    document: File | null,
    documentSelectionPeutExtraire: boolean,
    pdfLocalEnregistre: boolean,
    docxLocalEnregistre: boolean,
  ): DocumentCoursTeleverse {
    if (!document) return null;
    if (document.name.toLowerCase().endsWith('.docx') && !docxLocalEnregistre) {
      return 'docx';
    }
    const estPdf = document.type.toLowerCase() === 'application/pdf' ||
      document.name.toLowerCase().endsWith('.pdf');
    return estPdf && documentSelectionPeutExtraire && !pdfLocalEnregistre ? 'pdf' : null;
  }

}
