import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModuleCours, RognagePdfValide } from '../../../../creation-cours.models';
import { CreationCoursRognageService } from '../../../../services/documents/pdf/creation-cours-rognage.service';

describe('CreationCoursRognageService', () => {
  beforeEach(() => {
    vi.stubGlobal('DOMParser', new JSDOM('').window.DOMParser);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('associe chaque rognage à son module, chapitre ou sous-chapitre cible', () => {
    const service = new CreationCoursRognageService();
    const modules = [{
      code: '01',
      titre: 'Cours 1',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre 1',
        complete: false,
        contenu: '',
        sousChapitres: [{
          code: '01.1.1',
          titre: 'Sous-chapitre 1',
          complete: false,
          contenu: '',
        }],
      }, {
        code: '01.2',
        titre: 'Chapitre 2',
        complete: false,
        contenu: '',
      }],
    }];
    const rognages: RognagePdfValide[] = [
      { id: 'module-crop', cibleCode: '01', cibleTitre: 'Cours 1', page: 1, zone: { x: 0, y: 0, largeur: 1, hauteur: 1 }, apercu: 'data:image/png;base64,module', contenuHtml: '<p><strong>Texte du cours</strong></p>' },
      { id: 'lesson-crop', cibleCode: '01.1', cibleTitre: 'Chapitre 1', page: 2, zone: { x: 0, y: 0, largeur: 1, hauteur: 1 }, apercu: 'data:image/png;base64,lesson', contenuHtml: '<p><span style="color:#ff0000">Texte du chapitre</span></p>' },
      { id: 'child-crop', cibleCode: '01.1.1', cibleTitre: 'Sous-chapitre 1', page: 3, zone: { x: 0, y: 0, largeur: 1, hauteur: 1 }, apercu: 'data:image/png;base64,child', contenuHtml: '<p><em>Texte du sous-chapitre</em></p>' },
    ];

    const resultat = service.ajouterRognagesAuxModules(modules, rognages);
    const cours = resultat[0];

    expect(cours.contenu).toContain('<strong>Texte du cours</strong>');
    expect(cours.contenu).toContain('data-rognage-id="module-crop"');
    expect(cours.contenu).not.toContain('data:image/png;base64');
    expect(cours.lecons[0].contenu).toContain('<span style="color:#ff0000">Texte du chapitre</span>');
    expect(cours.lecons[0].contenu).toContain('data-rognage-id="lesson-crop"');
    expect(cours.lecons[0].contenu).not.toContain('data:image/png;base64');
    expect(cours.lecons[0].sousChapitres?.[0].contenu).toContain('<em>Texte du sous-chapitre</em>');
    expect(cours.lecons[1].contenu).toBe('');
  });

  it('conserve l’ordre entre pages entières et zones rognées', () => {
    const service = new CreationCoursRognageService();
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }];
    const contenus: RognagePdfValide[] = [
      {
        id: 'page-22',
        type: 'page',
        ordre: 3,
        cibleCode: '01.1',
        cibleTitre: 'Chapitre',
        page: 22,
        contenuHtml: '<p>Texte page vingt-deux</p>',
      },
      {
        id: 'zone-21',
        type: 'rognage',
        ordre: 2,
        cibleCode: '01.1',
        cibleTitre: 'Chapitre',
        page: 21,
        zone: { x: 0, y: 0, largeur: 0.5, hauteur: 0.5 },
        apercu: 'data:image/png;base64,crop',
        contenuHtml: '<p>Texte rogné</p>',
      },
      {
        id: 'page-21',
        type: 'page',
        ordre: 1,
        cibleCode: '01.1',
        cibleTitre: 'Chapitre',
        page: 21,
        contenuHtml: '<p>Texte page vingt-et-un</p>',
      },
    ];

    const contenu = service.ajouterRognagesAuxModules(modules, contenus)[0].lecons[0].contenu;

    expect(contenu.indexOf('Page 21')).toBeLessThan(contenu.indexOf('Texte rogné'));
    expect(contenu.indexOf('Texte rogné')).toBeLessThan(contenu.indexOf('Page 22'));
  });

  it('retire le contenu d’un rognage intégré sans supprimer le texte autour', () => {
    const service = new CreationCoursRognageService();
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: true,
        contenu: '<p>Texte manuel</p>\n<div data-rognage-id="crop-1"><p>Texte extrait</p></div>',
      }],
    }];

    const resultat = service.retirerRognageDesModules(modules, {
      id: 'crop-1',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 2,
      zone: { x: 0, y: 0, largeur: 1, hauteur: 1 },
      apercu: 'data:image/png;base64,crop',
    });

    expect(resultat[0].lecons[0].contenu).toBe('<p>Texte manuel</p>\n');
    expect(resultat[0].lecons[0].complete).toBe(true);
    expect(modules[0].lecons[0].contenu).toContain('data-rognage-id="crop-1"');
  });

  it('rend incomplète une leçon si le rognage en était le seul contenu', () => {
    const service = new CreationCoursRognageService();
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: true,
        contenu: '<div data-rognage-id="crop-1"><p>Texte extrait</p></div>',
      }],
    }];

    const resultat = service.retirerRognageDesModules(modules, {
      id: 'crop-1',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 2,
      zone: { x: 0, y: 0, largeur: 1, hauteur: 1 },
      apercu: 'data:image/png;base64,crop',
    });

    expect(resultat[0].lecons[0].contenu).toBe('');
    expect(resultat[0].lecons[0].complete).toBe(false);
  });

  it('retire une page entière intégrée sans retirer les autres contenus', () => {
    const service = new CreationCoursRognageService();
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: true,
        contenu: '<p>Avant</p><div data-rognage-id="page-21"><p>Page 21</p></div><div data-rognage-id="crop-22"><p>Zone 22</p></div>',
      }],
    }];

    const resultat = service.retirerRognageDesModules(modules, {
      id: 'page-21',
      type: 'page',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 21,
    });

    expect(resultat[0].lecons[0].contenu).not.toContain('page-21');
    expect(resultat[0].lecons[0].contenu).toContain('Avant');
    expect(resultat[0].lecons[0].contenu).toContain('data-rognage-id="crop-22"');
    expect(resultat[0].lecons[0].complete).toBe(true);
  });
});
