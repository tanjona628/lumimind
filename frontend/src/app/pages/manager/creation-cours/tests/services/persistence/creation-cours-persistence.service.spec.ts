import { describe, expect, it } from 'vitest';
import { CreationCoursHelpersService } from '../../../services/structure/creation-cours-helpers.service';
import {
  CreationCoursSauvegardeContext,
  CreationCoursPersistenceService,
} from '../../../services/persistence/creation-cours-persistence.service';

const creerContexte = (
  modifications: Partial<CreationCoursSauvegardeContext> = {},
): CreationCoursSauvegardeContext => ({
  processus: 'processus-1',
  ligneProduction: '',
  plan: '',
  fonction: '',
  titre: 'Formation test',
  description: '',
  objectifs: 'Objectif test',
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
  ...modifications,
});

describe('CreationCoursPersistenceService', () => {
  const service = new CreationCoursPersistenceService();

  it('refuse la sauvegarde sans module ou chapitre, même avec un PDF', () => {
    expect(service.verifierAvantSauvegarde(creerContexte({ pdfUrl: '/cours.pdf' }))).toBe(
      'Ajoutez au moins un module et un chapitre avant de sauvegarder.',
    );
    expect(
      service.verifierAvantSauvegarde(
        creerContexte({
          documentSelectionPeutExtraire: true,
          modulesGestion: [{ code: '01', titre: 'Module', lecons: [] }],
        }),
      ),
    ).toBe('Ajoutez au moins un module et un chapitre avant de sauvegarder.');
  });

  it('ne considère pas les modules sources importés comme une structure déposée', () => {
    expect(
      service.verifierAvantSauvegarde(
        creerContexte({
          documentSelectionPeutExtraire: true,
          modules: [
            {
              code: '01',
              titre: 'Module importé',
              lecons: [
                { code: '01.1', titre: 'Chapitre importé', contenu: 'Texte', complete: true },
              ],
            },
          ],
        }),
      ),
    ).toBe('Ajoutez au moins un module et un chapitre avant de sauvegarder.');
  });

  it('conserve le plan extrait pour un PDF enregistré directement sans rognage', () => {
    const ctx = creerContexte({
      documentSelectionPeutExtraire: true,
      pdfEnregistrementDirect: true,
      modules: [
        {
          code: '01',
          titre: 'Module PDF',
          lecons: [{ code: '01.1', titre: 'Chapitre PDF', contenu: '', complete: false }],
        },
      ],
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBeNull();
    expect(
      service.construireCoursePayload(ctx, new CreationCoursHelpersService()).modules,
    ).toMatchObject([
      {
        titre: 'Module PDF',
        lecons: [{ titre: 'Chapitre PDF', contenu_texte: '' }],
      },
    ]);
  });

  it('autorise un PDF sans structure lors de son enregistrement direct en lecture seule', () => {
    const ctx = creerContexte({
      documentSelectionPeutExtraire: true,
      pdfEnregistrementDirect: true,
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBeNull();
    expect(
      service.construireCoursePayload(ctx, new CreationCoursHelpersService()).modules,
    ).toEqual([]);
  });

  it('exige du contenu pour une création manuelle sans PDF', () => {
    const ctx = creerContexte({
      modulesGestion: [
        {
          code: '01',
          titre: 'Module',
          lecons: [{ code: '01.1', titre: 'Chapitre', contenu: '', complete: false }],
        },
      ],
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBe(
      'Ajoutez un document associé ou complétez les leçons avant l’enregistrement.',
    );
  });

  it('autorise un module terminal manuel avec son propre contenu', () => {
    const ctx = creerContexte({
      modeCreationManuelle: true,
      modulesGestion: [{
        code: '01',
        titre: 'Module 1',
        contenu: '<p>Contenu du module</p>',
        lecons: [],
      }],
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBeNull();
    expect(
      service.construireCoursePayload(ctx, new CreationCoursHelpersService()).modules,
    ).toMatchObject([
      { titre: 'Module 1', contenu_texte: '<p>Contenu du module</p>', lecons: [] },
    ]);
  });

  it('conserve la structure extraite lors de l’enregistrement direct d’un document', () => {
    const ctx = creerContexte({
      documentSelectionPeutExtraire: true,
      documentEnregistrementDirect: true,
      modules: [
        {
          code: '01',
          titre: 'Module DOCX',
          lecons: [{ code: '01.1', titre: 'Chapitre DOCX', contenu: '', complete: false }],
        },
      ],
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBeNull();
    expect(
      service.construireCoursePayload(ctx, new CreationCoursHelpersService()).modules,
    ).toMatchObject([
      {
        titre: 'Module DOCX',
        lecons: [{ titre: 'Chapitre DOCX', contenu_texte: '' }],
      },
    ]);
  });

  it('valide le contenu des sous-chapitres et ignore le contenu du parent', () => {
    const contexte = creerContexte({
      modulesGestion: [
        {
          code: '01',
          titre: 'Module',
          lecons: [
            {
              code: '01.1',
              titre: 'Chapitre parent',
              contenu: 'Contenu à ignorer',
              complete: true,
              sousChapitres: [
                {
                  code: '01.1.1',
                  titre: 'Sous-chapitre',
                  contenu: '',
                  complete: false,
                },
              ],
            },
          ],
        },
      ],
    });

    expect(service.verifierAvantSauvegarde(contexte)).toBe(
      'Ajoutez un document associé ou complétez les leçons avant l’enregistrement.',
    );
    contexte.modulesGestion[0].lecons[0].sousChapitres![0].contenu = '<p>Texte</p>';
    expect(service.verifierAvantSauvegarde(contexte)).toBeNull();
  });

  it('retire le contenu sauvegardé d’un chapitre parent qui possède des sous-chapitres', () => {
    const payload = new CreationCoursHelpersService().versPayloadLecon({
      code: '01.1',
      titre: 'Chapitre parent',
      contenu: '<p>Contenu parent à ignorer</p>',
      complete: true,
      sousChapitres: [
        {
          code: '01.1.1',
          titre: 'Sous-chapitre',
          contenu: '<p>Contenu enfant</p>',
          complete: true,
        },
      ],
    });

    expect(payload.contenu_texte).toBe('');
    expect(payload.sous_chapitres?.[0].contenu_texte).toBe('<p>Contenu enfant</p>');
  });

  it('autorise une structure PDF validée dont les leçons n’ont pas encore de texte', () => {
    const ctx = creerContexte({
      documentSelectionPeutExtraire: true,
      modulesGestion: [
        {
          code: '01',
          titre: 'Module PDF',
          lecons: [{ code: '01.1', titre: 'Chapitre PDF', contenu: '', complete: false }],
        },
      ],
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBeNull();
  });

  it('conserve les chapitres vides associés à un document XLSX ou PPTX', () => {
    const modules = [
      {
        code: '01',
        titre: 'Feuille 1',
        lecons: [{ code: '01.1', titre: 'Diapositive 1', contenu: '', complete: false }],
      },
    ];
    const ctx = creerContexte({ modules, documentSourceOffice: true });

    expect(service.verifierAvantSauvegarde(ctx)).toBeNull();
    expect(
      service.construireCoursePayload(ctx, new CreationCoursHelpersService()).modules,
    ).toMatchObject([
      { titre: 'Feuille 1', lecons: [{ titre: 'Diapositive 1', contenu_texte: '' }] },
    ]);
  });

  it('exige une ligne pour Administration sans exiger de plan ni de fonction', () => {
    const contexteAdministration = creerContexte({
      processusEstAdministration: true,
    });

    expect(service.verifierAvantSauvegarde(contexteAdministration)).toBe(
      'Veuillez compléter les paramètres PLPF requis avant de sauvegarder.',
    );
    expect(
      service.verifierAvantSauvegarde({
        ...contexteAdministration,
        ligneProduction: 'ligne-administration',
        modulesGestion: [
          {
            code: '01',
            titre: 'Module',
            lecons: [{ code: '01.1', titre: 'Chapitre', contenu: '', complete: false }],
          },
        ],
      }),
    ).toBe('Ajoutez un document associé ou complétez les leçons avant l’enregistrement.');
  });

  it('exige Ligne et Plan pour Production mais autorise une Fonction vide', () => {
    const contexteProduction = creerContexte({
      processusEstProduction: true,
      ligneProduction: 'ligne-production',
      plan: 'plan-production',
      documentSourceOffice: true,
      modules: [
        {
          code: '01',
          titre: 'Module',
          lecons: [{ code: '01.1', titre: 'Chapitre', contenu: '', complete: false }],
        },
      ],
    });

    expect(service.verifierAvantSauvegarde(contexteProduction)).toBeNull();
    expect(
      service.construireCoursePayload(
        contexteProduction,
        new CreationCoursHelpersService(),
      ).fonction_id,
    ).toBeNull();
    expect(
      service.verifierAvantSauvegarde({ ...contexteProduction, plan: '' }),
    ).toBe('Veuillez compléter les paramètres PLPF requis avant de sauvegarder.');
    expect(
      service.verifierAvantSauvegarde({ ...contexteProduction, ligneProduction: '' }),
    ).toBe('Veuillez compléter les paramètres PLPF requis avant de sauvegarder.');
  });

  it('préserve le HTML du crop dans le module éditable et garde les modules source séparés', () => {
    const modules = [{ code: '01', titre: 'Structure source', pagePdf: 2, lecons: [] }];
    const modulesGestion = [
      {
        code: '01',
        titre: 'Module édité',
        contenu: '<figure><img src="/api/image.png"></figure>',
        lecons: [{ code: '01.1', titre: 'Chapitre', contenu: 'Texte', complete: true }],
      },
    ];
    const payload = service.construireCoursePayload(
      creerContexte({ modules, modulesGestion }),
      new CreationCoursHelpersService(),
    );

    expect(payload.modules?.[0].contenu_texte).toContain('<img src="/api/image.png">');
    expect(payload.modules?.[0].titre).toBe('Module édité');
    expect(payload.source_modules?.[0].titre).toBe('Structure source');
    expect(payload.modules?.[0].lecons[0].contenu_texte).toBe('Texte');
  });

  it('sauvegarde les bornes de pages des modules et sous-chapitres', () => {
    const payload = service.construireCoursePayload(
      creerContexte({
        modulesGestion: [
          {
            code: '01',
            titre: 'Module',
            pagePdf: 3,
            pagePdfFin: 9,
            lecons: [
              {
                code: '01.1',
                titre: 'Chapitre',
                contenu: 'Texte',
                complete: true,
                pagePdf: 4,
                pagePdfFin: 6,
                sousChapitres: [
                  {
                    code: '01.1.1',
                    titre: 'Sous-chapitre',
                    contenu: 'Texte enfant',
                    complete: true,
                    pagePdf: 5,
                    pagePdfFin: 5,
                  },
                ],
              },
            ],
          },
        ],
      }),
      new CreationCoursHelpersService(),
    );

    expect(payload.modules?.[0].page_pdf_fin).toBe(9);
    expect(payload.modules?.[0].lecons[0].page_pdf_fin).toBe(6);
    expect(payload.modules?.[0].lecons[0].sous_chapitres?.[0].page_pdf_fin).toBe(5);
  });

  it('retire les éléments vides tout en conservant les parents qui ont du contenu enfant', () => {
    const analyse = service.analyserStructure([
      {
        code: '01',
        titre: 'Module principal',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre à garder',
            contenu: '',
            complete: false,
            sousChapitres: [
              {
                code: '01.1.1',
                titre: 'Sous-chapitre avec tableau',
                contenu: '<figure><img src="/tableau.png"></figure>',
                complete: true,
              },
            ],
          },
          {
            code: '01.2',
            titre: 'Chapitre vide',
            contenu: '',
            complete: false,
          },
          {
            code: '01.3',
            titre: 'Chapitre avec balises vides',
            contenu: '<p><br></p>',
            complete: false,
          },
        ],
      },
      {
        code: '02',
        titre: 'Module importé vide',
        lecons: [],
      },
    ]);

    expect(analyse.modules.map((module) => module.titre)).toEqual(['Module principal']);
    expect(analyse.modules[0].lecons.map((lecon) => lecon.titre)).toEqual(['Chapitre à garder']);
    expect(analyse.elementsSupprimes).toEqual([
      'Module principal > Chapitre vide',
      'Module principal > Chapitre avec balises vides',
      'Module importé vide',
    ]);
  });

  it('conserve un élément qui contient une image même sans texte associé', () => {
    const analyse = service.analyserStructure([
      {
        code: '01',
        titre: 'Module avec figure',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre avec figure',
            contenu: '<figure><img src="/tableau.png"></figure>',
            complete: true,
          },
        ],
      },
    ]);

    expect(analyse.modules).toHaveLength(1);
    expect(analyse.modules[0].lecons).toHaveLength(1);
    expect(analyse.elementsSupprimes).toEqual([]);
  });

  it('construit le payload sans les éléments vides de la structure finale', () => {
    const payload = service.construireCoursePayload(
      creerContexte({
        modulesGestion: [
          {
            code: '01',
            titre: 'Module',
            lecons: [
              { code: '01.1', titre: 'Chapitre rempli', contenu: '<p>Texte</p>', complete: true },
              { code: '01.2', titre: 'Chapitre vide', contenu: '', complete: false },
            ],
          },
        ],
      }),
      new CreationCoursHelpersService(),
    );

    expect(payload.modules?.[0].lecons.map((lecon) => lecon.titre)).toEqual(['Chapitre rempli']);
  });

  it('retire aussi les éléments confirmés de la structure source sauvegardée', () => {
    const modules = [
      {
        code: '01',
        titre: 'Module',
        lecons: [
          { code: '01.1', titre: 'Chapitre rempli', contenu: '<p>Texte</p>', complete: true },
          { code: '01.2', titre: 'Chapitre vide', contenu: '', complete: false },
        ],
      },
    ];
    const payload = service.construireCoursePayload(
      creerContexte({
        modules,
        modulesGestion: structuredClone(modules),
        documentSelectionEstPdf: true,
      }),
      new CreationCoursHelpersService(),
    );

    expect(payload.modules?.[0].lecons.map((lecon) => lecon.titre)).toEqual(['Chapitre rempli']);
    expect(payload.source_modules?.[0].lecons.map((lecon) => lecon.titre)).toEqual([
      'Chapitre rempli',
    ]);
  });

  it('conserve les pages DOCX sans contenu sans appliquer le nettoyage PDF', () => {
    const modules = [
      {
        code: '01',
        titre: 'Document',
        lecons: [
          {
            code: '01.1',
            titre: 'Page 1',
            pagePdf: 1,
            contenu: '<p>Contenu sélectionné</p>',
            complete: true,
          },
          {
            code: '01.2',
            titre: 'Page 2',
            pagePdf: 2,
            contenu: '',
            complete: false,
          },
        ],
      },
    ];
    const modulesGestion = [
      {
        code: '01',
        titre: 'Document',
        lecons: [
          {
            code: '01.1',
            titre: 'Page 1',
            pagePdf: 1,
            contenu: '<p>Contenu sélectionné</p>',
            complete: true,
          },
        ],
      },
    ];

    const payload = service.construireCoursePayload(
      creerContexte({
        documentSelectionPeutExtraire: true,
        documentSelectionEstPdf: false,
        modules,
        modulesGestion,
      }),
      new CreationCoursHelpersService(),
    );

    expect(payload.modules?.[0].lecons.map((lecon) => lecon.titre)).toEqual(['Page 1']);
    expect(payload.modules?.[0].lecons[0].contenu_texte).toBe('<p>Contenu sélectionné</p>');
    expect(payload.source_modules?.[0].lecons.map((lecon) => lecon.titre)).toEqual([
      'Page 1',
      'Page 2',
    ]);
  });
});
