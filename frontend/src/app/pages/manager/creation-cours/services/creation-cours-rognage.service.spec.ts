import { describe, expect, it } from 'vitest';
import { RognagePdfValide } from '../creation-cours.models';
import { CreationCoursRognageService } from './creation-cours-rognage.service';

describe('CreationCoursRognageService', () => {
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
    expect(cours.contenu).not.toContain('data:image/png;base64');
    expect(cours.lecons[0].contenu).toContain('<span style="color:#ff0000">Texte du chapitre</span>');
    expect(cours.lecons[0].contenu).not.toContain('data:image/png;base64');
    expect(cours.lecons[0].sousChapitres?.[0].contenu).toContain('<em>Texte du sous-chapitre</em>');
    expect(cours.lecons[1].contenu).toBe('');
  });
});
