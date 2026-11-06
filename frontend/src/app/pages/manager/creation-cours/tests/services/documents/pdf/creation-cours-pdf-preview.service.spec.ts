import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApercuPagesModule, ModuleCours } from '../../../../creation-cours.models';
import { CreationCoursPdfPreviewService } from '../../../../services/documents/pdf/creation-cours-pdf-preview.service';

describe('CreationCoursPdfPreviewService', () => {
  it('met en cache l’aperçu d’un module et l’invalide explicitement', async () => {
    const service = new CreationCoursPdfPreviewService({
      getCoursePdf: vi.fn(() => of(new Blob(['pdf']))),
    } as any);
    const module: ModuleCours = {
      code: '01',
      titre: 'Module',
      pagePdf: 2,
      lecons: [],
    };
    const apercu: ApercuPagesModule = {
      code: '01',
      titre: 'Module',
      pageDebut: 2,
      pageFin: 3,
      pages: [],
    };
    const generer = vi.spyOn(service, 'genererApercuPagesModule').mockResolvedValue(apercu);
    const fichier = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });

    await expect(service.chargerApercuModule('01', [module], fichier, '')).resolves.toBe(apercu);
    await expect(service.chargerApercuModule('01', [module], fichier, '')).resolves.toBe(apercu);
    expect(generer).toHaveBeenCalledOnce();

    service.invaliderApercus('01');
    await service.chargerApercuModule('01', [module], fichier, '');
    expect(generer).toHaveBeenCalledTimes(2);
  });

  it('charge le PDF du cours pour un lien interne et le convertit en fichier local', async () => {
    const pdf = new Blob(['pdf']);
    const getCoursePdf = vi.fn(() => of(pdf));
    const service = new CreationCoursPdfPreviewService({ getCoursePdf } as any);

    const fichier = await service.obtenirFichierPdf(
      null,
      '/api/courses/123e4567-e89b-12d3-a456-426614174000/pdf',
    );

    expect(getCoursePdf).toHaveBeenCalledWith('123e4567-e89b-12d3-a456-426614174000');
    expect(fichier).toBeInstanceOf(File);
    expect(fichier?.type).toBe('application/pdf');
  });

  it('refuse un module sans page de début connue', async () => {
    const service = new CreationCoursPdfPreviewService({} as any);
    const module: ModuleCours = { code: '01', titre: 'Module', lecons: [] };

    await expect(service.chargerApercuModule('01', [module], null, ''))
      .rejects.toThrow('La page de début de ce module est inconnue.');
  });
});
