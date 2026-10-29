import { describe, expect, it } from 'vitest';
import { CreationCoursHelpersService } from './creation-cours-helpers.service';
import {
  CreationCoursSauvegardeContext,
  CreationCoursPersistenceService,
} from './creation-cours-persistence.service';

const creerContexte = (
  modifications: Partial<CreationCoursSauvegardeContext> = {},
): CreationCoursSauvegardeContext => ({
  processus: 'processus-1',
  ligneProduction: '',
  plan: '',
  fonction: '',
  assignationIds: [],
  assignationGroupIds: [],
  assignerTousUtilisateurs: false,
  assignationExclueIds: [],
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
    expect(service.verifierAvantSauvegarde(creerContexte({
      documentSelectionPeutExtraire: true,
      modulesGestion: [{ code: '01', titre: 'Module', lecons: [] }],
    }))).toBe('Ajoutez au moins un module et un chapitre avant de sauvegarder.');
  });

  it('ne considère pas les modules sources importés comme une structure déposée', () => {
    expect(service.verifierAvantSauvegarde(creerContexte({
      modules: [{
        code: '01',
        titre: 'Module importé',
        lecons: [{ code: '01.1', titre: 'Chapitre importé', contenu: 'Texte', complete: true }],
      }],
    }))).toBe('Ajoutez au moins un module et un chapitre avant de sauvegarder.');
  });

  it('exige du contenu pour une création manuelle sans PDF', () => {
    const ctx = creerContexte({
      modulesGestion: [{
        code: '01',
        titre: 'Module',
        lecons: [{ code: '01.1', titre: 'Chapitre', contenu: '', complete: false }],
      }],
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBe(
      'Ajoutez un PDF ou complétez les leçons avant l’enregistrement.',
    );
  });

  it('valide le contenu des sous-chapitres et ignore le contenu du parent', () => {
    const contexte = creerContexte({
      modulesGestion: [{
        code: '01',
        titre: 'Module',
        lecons: [{
          code: '01.1',
          titre: 'Chapitre parent',
          contenu: 'Contenu à ignorer',
          complete: true,
          sousChapitres: [{
            code: '01.1.1',
            titre: 'Sous-chapitre',
            contenu: '',
            complete: false,
          }],
        }],
      }],
    });

    expect(service.verifierAvantSauvegarde(contexte)).toBe(
      'Ajoutez un PDF ou complétez les leçons avant l’enregistrement.',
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
      sousChapitres: [{
        code: '01.1.1',
        titre: 'Sous-chapitre',
        contenu: '<p>Contenu enfant</p>',
        complete: true,
      }],
    });

    expect(payload.contenu_texte).toBe('');
    expect(payload.sous_chapitres?.[0].contenu_texte).toBe('<p>Contenu enfant</p>');
  });

  it('autorise une structure PDF validée dont les leçons n’ont pas encore de texte', () => {
    const ctx = creerContexte({
      documentSelectionPeutExtraire: true,
      modulesGestion: [{
        code: '01',
        titre: 'Module PDF',
        lecons: [{ code: '01.1', titre: 'Chapitre PDF', contenu: '', complete: false }],
      }],
    });

    expect(service.verifierAvantSauvegarde(ctx)).toBeNull();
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
        modulesGestion: [{
          code: '01',
          titre: 'Module',
          lecons: [{ code: '01.1', titre: 'Chapitre', contenu: '', complete: false }],
        }],
      }),
    ).toBe('Ajoutez un PDF ou complétez les leçons avant l’enregistrement.');
  });

  it('préserve le HTML du crop dans le module éditable et garde les modules source séparés', () => {
    const modules = [{ code: '01', titre: 'Structure source', pagePdf: 2, lecons: [] }];
    const modulesGestion = [{
      code: '01',
      titre: 'Module édité',
      contenu: '<figure><img src="/api/image.png"></figure>',
      lecons: [{ code: '01.1', titre: 'Chapitre', contenu: 'Texte', complete: true }],
    }];
    const payload = service.construireCoursePayload(
      creerContexte({ modules, modulesGestion }),
      new CreationCoursHelpersService(),
    );

    expect(payload.modules?.[0].contenu_texte).toContain('<img src="/api/image.png">');
    expect(payload.modules?.[0].titre).toBe('Module édité');
    expect(payload.source_modules?.[0].titre).toBe('Structure source');
    expect(payload.modules?.[0].lecons[0].contenu_texte).toBe('Texte');
  });
});
