import { Injectable } from '@angular/core';
import { CoursSavingService } from '../../persistence/cours-saving.service';
import { CreationCoursHelpersService } from '../../structure/creation-cours-helpers.service';
import { ModuleCours } from '../../../creation-cours.models';

@Injectable({ providedIn: 'root' })
export class CreationCoursDocxPreviewService {
  constructor(
    private readonly coursSavingService: CoursSavingService,
    private readonly helpers: CreationCoursHelpersService,
  ) {}

  preparerApercu(
    file: File,
    onSuccess: (preview: {
      planPdfExtrait: ModuleCours[];
      modeExtractionDocx: 'headings' | 'pages' | 'text';
      nombrePagesDocx: number;
      sourceNumerosPagesDocx:
        | 'table_of_contents'
        | 'page_breaks'
        | 'mixed'
        | 'document_properties'
        | 'content_estimate'
        | 'unavailable';
      documentApercu: File;
    }) => void,
    onError: (message: string) => void,
  ): void {
    this.coursSavingService.previsualiserDocx(file).subscribe({
      next: (preview) => {
        const modules = preview.modules.map((module): ModuleCours => ({
          code: module.code,
          titre: module.titre,
          pagePdf: module.pagePdf,
          lecons: module.lecons.map((lecon) => this.helpers.adapterLeconDocx(lecon)),
        }));
        onSuccess({
          planPdfExtrait: modules,
          modeExtractionDocx: preview.mode,
          nombrePagesDocx: preview.estimated_page_count,
          sourceNumerosPagesDocx: preview.page_number_source,
          documentApercu: file,
        });
      },
      error: (error) => onError(error.error?.detail ?? 'Impossible d’extraire la structure de ce fichier DOCX.'),
    });
  }
}
