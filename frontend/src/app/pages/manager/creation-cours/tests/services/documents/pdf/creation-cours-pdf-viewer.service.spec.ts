import '@angular/compiler';
import { firstValueFrom, of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreationCoursPdfViewerService } from '../../../../services/documents/pdf/creation-cours-pdf-viewer.service';

describe('CreationCoursPdfViewerService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('construit une URL de navigation externe avec la page demandée', () => {
    const sanitizer = {
      bypassSecurityTrustResourceUrl: vi.fn((url: string) => url),
    };
    const service = new CreationCoursPdfViewerService({} as any, sanitizer as any);

    expect(service.urlExterne('https://example.com/cours.pdf#zoom=100', 12))
      .toBe('https://example.com/cours.pdf#zoom=100&page=12');
  });

  it('charge un PDF interne, crée une URL temporaire et la libère au prochain document', async () => {
    const createObjectURL = vi.fn()
      .mockReturnValueOnce('blob:pdf-1')
      .mockReturnValueOnce('blob:pdf-2');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const sanitizer = {
      bypassSecurityTrustResourceUrl: vi.fn((url: string) => url),
    };
    const service = new CreationCoursPdfViewerService(
      { getCoursePdf: vi.fn(() => of(new Blob(['pdf']))) } as any,
      sanitizer as any,
    );

    await expect(firstValueFrom(service.chargerPdfCours('course-1', 4)))
      .resolves.toBe('blob:pdf-1#page=4');
    expect(service.urlFichier(new File(['pdf'], 'cours.pdf'))).toBe('blob:pdf-2');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:pdf-1');

    service.liberer();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:pdf-2');
  });

  it('fournit le PDF interne en Blob pour le lecteur intégré', async () => {
    const pdf = new Blob(['pdf']);
    const service = new CreationCoursPdfViewerService(
      { getCoursePdf: vi.fn(() => of(pdf)) } as any,
      { bypassSecurityTrustResourceUrl: (url: string) => url } as any,
    );

    await expect(firstValueFrom(service.chargerPdfSourceCours('course-1'))).resolves.toBe(pdf);
  });

  it('ignore la réponse d’un ancien chargement PDF après une navigation externe', async () => {
    const response = new Subject<Blob>();
    const service = new CreationCoursPdfViewerService(
      { getCoursePdf: vi.fn(() => response) } as any,
      { bypassSecurityTrustResourceUrl: (url: string) => url } as any,
    );
    const values: unknown[] = [];
    service.chargerPdfCours('course-1').subscribe((value) => values.push(value));
    service.urlExterne('https://example.com/cours.pdf');
    response.next(new Blob(['pdf']));

    expect(values).toEqual([null]);
  });
});
