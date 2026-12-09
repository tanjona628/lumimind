import { firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Course } from '../../../../../../core/models/cours.model';
import { CreationCoursHelpersService } from '../../../services/structure/creation-cours-helpers.service';
import {
  CreationCoursCoordinatorError,
  CreationCoursCoordinatorService,
} from '../../../services/workflow/creation-cours-coordinator.service';
import {
  CreationCoursPersistenceService,
  CreationCoursSauvegardeContext,
} from '../../../services/persistence/creation-cours-persistence.service';

const contexte: CreationCoursSauvegardeContext = {
  processus: 'processus-1',
  ligneProduction: '',
  plan: '',
  fonction: '',
  titre: 'Cours test',
  description: '',
  objectifs: '',
  publicCible: '',
  niveau: 'Intermédiaire',
  ton: 'Pédagogique',
  pdfUrl: '',
  modules: [],
  modulesGestion: [],
  documentSelectionPeutExtraire: false,
  documentSourceOffice: false,
  processusEstProduction: false,
  processusEstAdministration: false,
};

const creerCoordinateur = (api: unknown, saving: unknown) =>
  new CreationCoursCoordinatorService(
    api as any,
    saving as any,
    new CreationCoursPersistenceService(),
  );

describe('CreationCoursCoordinatorService', () => {
  it('charge le cours et prépare ses structures pour la page', async () => {
    const cours = { id: 'course-1', modules: [], source_modules: [] } as Course;
    const coordinateur = creerCoordinateur({ getCourse: vi.fn(() => of(cours)) }, {});

    await expect(
      firstValueFrom(coordinateur.chargerCours('course-1', new CreationCoursHelpersService())),
    ).resolves.toEqual({
      cours,
      modules: [],
      modulesGestion: [],
      documentSource: null,
      documents: [],
    });
  });

  it('continue à charger un cours si son ancien PDF associé est introuvable', async () => {
    const cours = {
      id: 'course-1',
      titre: 'Cours sans PDF disponible',
      pdf_url: '/api/courses/course-1/pdf',
      modules: [],
      source_modules: [],
    } as Course;
    const coordinateur = creerCoordinateur(
      { getCourse: vi.fn(() => of(cours)) },
      { chargerPdf: vi.fn(() => throwError(() => ({ status: 404 }))) },
    );

    const resultat = await firstValueFrom(
      coordinateur.chargerCours('course-1', new CreationCoursHelpersService()),
    );

    expect(resultat.cours.pdf_url).toBeNull();
    expect(resultat.documentSource).toBeNull();
    expect(resultat.documents).toEqual([]);
  });

  it('recharge chaque document enregistré avec sa structure source', async () => {
    const cours = {
      id: 'course-1',
      titre: 'Cours multi-document',
      modules: [],
      documents: [
        {
          id: 'document-1',
          nom: 'support-a.pdf',
          format: 'pdf',
          source_modules: [
            {
              titre: 'Module A',
              ordre: 1,
              lecons: [{ titre: 'Chapitre A', ordre: 1, contenu_texte: 'Contenu A' }],
            },
          ],
        },
        {
          id: 'document-2',
          nom: 'support-b.pdf',
          format: 'pdf',
          source_modules: [
            {
              titre: 'Module B',
              ordre: 1,
              lecons: [{ titre: 'Chapitre B', ordre: 1, contenu_texte: 'Contenu B' }],
            },
          ],
        },
      ],
    } as Course;
    const chargerDocument = vi.fn((_: string, documentId: string) =>
      of(new Blob([documentId])),
    );
    const coordinateur = creerCoordinateur(
      { getCourse: vi.fn(() => of(cours)) },
      { chargerDocument },
    );

    const resultat = await firstValueFrom(
      coordinateur.chargerCours('course-1', new CreationCoursHelpersService()),
    );

    expect(chargerDocument).toHaveBeenCalledTimes(2);
    expect(resultat.documents.map(({ fichier, modules }) => ({
      nom: fichier.name,
      type: fichier.type,
      contenu: modules[0]?.titre,
    }))).toEqual([
      { nom: 'support-a.pdf', type: 'application/pdf', contenu: 'Module A' },
      { nom: 'support-b.pdf', type: 'application/pdf', contenu: 'Module B' },
    ]);
  });

  it('recharge le fichier PowerPoint conservé sur le cours', async () => {
    const cours = {
      id: 'course-1',
      titre: 'Support',
      pptx_url: '/api/courses/course-1/pptx',
      modules: [],
      source_modules: [],
    } as Course;
    const chargerPptx = vi.fn(() => of(new Blob(['pptx'])));
    const coordinateur = creerCoordinateur({ getCourse: vi.fn(() => of(cours)) }, { chargerPptx });

    const resultat = await firstValueFrom(
      coordinateur.chargerCours('course-1', new CreationCoursHelpersService()),
    );

    expect(chargerPptx).toHaveBeenCalledWith('course-1');
    expect(resultat.documentSource?.name).toBe('Support.pptx');
  });

  it('recharge le fichier Excel conservé sur le cours', async () => {
    const cours = {
      id: 'course-1',
      titre: 'Support',
      xlsx_url: '/api/courses/course-1/xlsx',
      modules: [],
      source_modules: [],
    } as Course;
    const chargerXlsx = vi.fn(() => of(new Blob(['xlsx'])));
    const coordinateur = creerCoordinateur({ getCourse: vi.fn(() => of(cours)) }, { chargerXlsx });

    const resultat = await firstValueFrom(
      coordinateur.chargerCours('course-1', new CreationCoursHelpersService()),
    );

    expect(chargerXlsx).toHaveBeenCalledWith('course-1');
    expect(resultat.documentSource?.name).toBe('Support.xlsx');
  });

  it('sauvegarde les métadonnées et téléverse le PDF local après la création', async () => {
    const cours: Course = { id: 'course-1', modules: [] } as Course;
    const fichierPdf = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderPdf = vi.fn(() => of({ ...cours, pdf_url: '/api/course-1/pdf' }));
    const coordinateur = creerCoordinateur({}, { sauvegarder, sauvegarderPdf });
    const resultat = await firstValueFrom(
      coordinateur.sauvegarderCours(
        { ...contexte, documentSelectionPeutExtraire: true },
        new CreationCoursHelpersService(),
        null,
        fichierPdf,
        false,
        false,
      ),
    );

    expect(sauvegarder).toHaveBeenCalledOnce();
    expect(sauvegarder).toHaveBeenCalledWith(expect.objectContaining({ titre: 'Cours test' }));
    expect(sauvegarderPdf).toHaveBeenCalledWith('course-1', fichierPdf);
    expect(resultat).toMatchObject({
      cours: { id: 'course-1', pdf_url: '/api/course-1/pdf' },
      documentTeleverse: 'pdf',
      modules: [],
      modulesGestion: [],
    });
  });

  it('expose le cours créé si le téléversement échoue pour permettre une nouvelle tentative', async () => {
    const cours: Course = { id: 'course-1', modules: [] } as Course;
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderDocx = vi.fn(() => throwError(() => new Error('écriture impossible')));
    const coordinateur = creerCoordinateur({}, { sauvegarder, sauvegarderDocx });
    const fichierDocx = new File(['docx'], 'cours.docx');

    await expect(
      firstValueFrom(
        coordinateur.sauvegarderCours(
          { ...contexte, documentSelectionPeutExtraire: true },
          new CreationCoursHelpersService(),
          null,
          fichierDocx,
          false,
          false,
        ),
      ),
    ).rejects.toMatchObject({
      name: 'CreationCoursCoordinatorError',
      courseId: 'course-1',
      documentType: 'docx',
    } satisfies Partial<CreationCoursCoordinatorError>);
  });

  it('met à jour un cours existant sans déclencher un second téléversement déjà effectué', async () => {
    const cours: Course = { id: 'course-1', modules: [] } as Course;
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderPdf = vi.fn();
    const coordinateur = creerCoordinateur({}, { sauvegarder, sauvegarderPdf });
    const fichierPdf = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });

    const resultat = await firstValueFrom(
      coordinateur.sauvegarderCours(
        { ...contexte, documentSelectionPeutExtraire: true },
        new CreationCoursHelpersService(),
        'course-1',
        fichierPdf,
        true,
        false,
      ),
    );

    expect(sauvegarder).toHaveBeenCalledWith(expect.any(Object), 'course-1');
    expect(sauvegarderPdf).not.toHaveBeenCalled();
    expect(resultat.documentTeleverse).toBeNull();
  });

  it('téléverse un fichier XLSX local après la création du cours', async () => {
    const cours: Course = { id: 'course-1', modules: [] } as Course;
    const fichier = new File(['xlsx'], 'cours.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const sauvegarder = vi.fn(() => of({ cours, lecons: [] }));
    const sauvegarderXlsx = vi.fn(() => of({ ...cours, xlsx_url: '/api/courses/course-1/xlsx' }));
    const coordinateur = creerCoordinateur({}, { sauvegarder, sauvegarderXlsx });

    const resultat = await firstValueFrom(
      coordinateur.sauvegarderCours(
        { ...contexte, documentSourceOffice: true },
        new CreationCoursHelpersService(),
        null,
        fichier,
        false,
        false,
      ),
    );

    expect(sauvegarderXlsx).toHaveBeenCalledWith('course-1', fichier);
    expect(resultat.documentTeleverse).toBe('xlsx');
    expect(resultat.cours.xlsx_url).toBe('/api/courses/course-1/xlsx');
  });

  it('téléverse les documents séparément sans remplacer le fichier unique historique', async () => {
    const cours: Course = { id: 'course-1', modules: [] } as Course;
    const fichiers = [
      new File(['pdf-a'], 'cours-a.pdf', { type: 'application/pdf' }),
      new File(['pdf-b'], 'cours-b.pdf', { type: 'application/pdf' }),
    ];
    const sauvegarderDocument = vi.fn((_courseId: string, file: File) =>
      of({ id: file.name, nom: file.name }),
    );
    const sauvegarderPdf = vi.fn();
    const coordinateur = creerCoordinateur(
      {},
      {
        sauvegarder: vi.fn(() => of({ cours, lecons: [] })),
        sauvegarderDocument,
        sauvegarderPdf,
      },
    );

    const resultat = await firstValueFrom(
      coordinateur.sauvegarderCours(
        { ...contexte, documentSelectionPeutExtraire: true },
        new CreationCoursHelpersService(),
        null,
        fichiers[0],
        false,
        false,
        false,
        false,
        fichiers.map((file) => ({ file, sourceModules: [] })),
        true,
      ),
    );

    expect(sauvegarderDocument.mock.calls.map(([, file]) => file.name)).toEqual([
      'cours-a.pdf',
      'cours-b.pdf',
    ]);
    expect(sauvegarderPdf).not.toHaveBeenCalled();
    expect(resultat.documentTeleverse).toBeNull();
  });
});
