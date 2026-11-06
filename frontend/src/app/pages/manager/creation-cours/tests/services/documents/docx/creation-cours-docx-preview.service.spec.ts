import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CreationCoursHelpersService } from '../../../../services/structure/creation-cours-helpers.service';
import { CreationCoursDocxPreviewService } from '../../../../services/documents/docx/creation-cours-docx-preview.service';
import { CoursSavingService } from '../../../../services/persistence/cours-saving.service';

describe('CreationCoursDocxPreviewService', () => {
  it('adapte le plan DOCX et conserve le fichier pour l’aperçu navigateur', () => {
    const saving = {
      previsualiserDocx: vi.fn(() => of({
        mode: 'headings' as const,
        estimated_page_count: 2,
        page_number_source: 'table_of_contents' as const,
        modules: [{
          code: '01',
          titre: 'Module DOCX',
          lecons: [{
            code: '01.1', titre: 'Chapitre DOCX', complete: true, contenu: 'Texte DOCX',
            sousChapitres: [],
          }],
        }],
      })),
    } as unknown as CoursSavingService;
    const service = new CreationCoursDocxPreviewService(saving, new CreationCoursHelpersService());
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const file = new File(['docx'], 'formation.docx');

    service.preparerApercu(file, onSuccess, onError);

    expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({
      modeExtractionDocx: 'headings',
      nombrePagesDocx: 2,
      sourceNumerosPagesDocx: 'table_of_contents',
      documentApercu: file,
      planPdfExtrait: [expect.objectContaining({
        titre: 'Module DOCX',
        lecons: [expect.objectContaining({ contenu: 'Texte DOCX', complete: true })],
      })],
    }));
    expect(onError).not.toHaveBeenCalled();
  });

  it('remonte l’erreur de prévisualisation DOCX au formulaire', () => {
    const saving = {
      previsualiserDocx: vi.fn(() => throwError(() => ({ error: { detail: 'DOCX invalide' } }))),
    } as unknown as CoursSavingService;
    const service = new CreationCoursDocxPreviewService(saving, new CreationCoursHelpersService());
    const onError = vi.fn();

    service.preparerApercu(new File(['docx'], 'formation.docx'), vi.fn(), onError);

    expect(onError).toHaveBeenCalledWith('DOCX invalide');
  });
});
