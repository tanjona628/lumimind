import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../../../../../services/api/api.services';
import { CreationCoursModuleEditorService } from '../../../services/workflow/creation-cours-module-editor.service';

describe('CreationCoursModuleEditorService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('laisse vide un module sans contenu sans générer ni téléverser ses pages PDF', async () => {
    const api = {
      uploadCourseModulePage: vi.fn(),
      getCourseModulePage: vi.fn(),
    } as unknown as ApiService;
    const service = new CreationCoursModuleEditorService(api);

    const contenu = await service.preparerContenu(
      { code: '01', titre: 'Module', contenu: '', lecons: [] },
    );

    expect(contenu.contenuEditeur).toBe('');
    expect(api.uploadCourseModulePage).not.toHaveBeenCalled();
    expect(api.getCourseModulePage).not.toHaveBeenCalled();
  });

  it('hydrate une image enregistrée pour l’éditeur puis garde son URL persistante à la sauvegarde', async () => {
    const createObjectURL = vi.fn(() => 'blob:loaded-image');
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
    const api = {
      uploadCourseModulePage: vi.fn(),
      getCourseModulePage: vi.fn(() => of(new Blob(['image'], { type: 'image/webp' }))),
    } as unknown as ApiService;
    const service = new CreationCoursModuleEditorService(api);
    const persistedUrl = '/api/courses/00000000-0000-0000-0000-000000000001/modules/00000000-0000-0000-0000-000000000002/pages/3';

    const contenu = await service.preparerContenu(
      {
        id: '00000000-0000-0000-0000-000000000002',
        code: '01',
        titre: 'Module',
        contenu: `<p><img src="${persistedUrl}"></p>`,
        lecons: [],
      },
    );

    expect(api.getCourseModulePage).toHaveBeenCalledWith(
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
      3,
    );
    expect(contenu.contenuEditeur).toContain('src="blob:loaded-image"');
    expect(service.rendrePersistant(contenu.contenuEditeur)).toContain(persistedUrl);

    service.libererUrls();
    await service.preparerContenu(
      {
        id: '00000000-0000-0000-0000-000000000002',
        code: '01',
        titre: 'Module',
        contenu: `<p><img src="${persistedUrl}"></p>`,
        lecons: [],
      },
    );
    expect(api.getCourseModulePage).toHaveBeenCalledOnce();
  });
});
