import { beforeEach, describe, expect, it } from 'vitest';

import { ArborescenceService } from './arborescence.service';

describe('ArborescenceService', () => {
  let service: ArborescenceService;

  beforeEach(() => {
    service = new ArborescenceService();
  });

  it('ajoute un module avec un titre et une liste vide', () => {
    const modules = service.ajouterModule([], 1);

    expect(modules).toEqual([{ code: '01', titre: 'Module 1', lecons: [] }]);
  });

  it('ajoute une leçon dans un module et sélectionne sa nouvelle position', () => {
    const modules = service.ajouterLecon(
      [{ code: '01', titre: 'Module 1', lecons: [] }],
      '01',
    );

    expect(modules[0].lecons).toEqual([
      {
        code: '01.1',
        titre: 'Chapitre 1',
        complete: false,
        contenu: '',
        sousChapitres: [],
      },
    ]);
  });

  it('ajoute et renomme un sous-chapitre', () => {
    const modules = service.ajouterSousChapitre(
      [
        {
          code: '01',
          titre: 'Module 1',
          lecons: [
            {
              code: '01.1',
              titre: 'Chapitre 1',
              complete: false,
              contenu: '',
            },
          ],
        },
      ],
      '01.1',
    );

    const sousChapitre = modules[0].lecons[0].sousChapitres?.[0];
    expect(sousChapitre?.titre).toBe('Sous-chapitre 1');

    const renomme = service.mettreAJourTitre(modules, {
      type: 'lecon',
      code: '01.1.1',
      titre: 'Section renommée',
    });
    expect(renomme[0].lecons[0].sousChapitres?.[0].titre).toBe('Section renommée');
  });

  it('supprime un module et réinitialise la sélection si nécessaire', () => {
    const modules = service.supprimerModule(
      [
        { code: '01', titre: 'Module 1', lecons: [{ code: '01.1', titre: 'Leçon 1', complete: true, contenu: 'ok' }] },
        { code: '02', titre: 'Module 2', lecons: [] },
      ],
      '01',
      '01.1',
    );

    expect(modules).toEqual([
      { code: '02', titre: 'Module 2', lecons: [] },
    ]);
  });

  it('supprime une leçon et conserve la sélection suivante', () => {
    const { modules, selectionCode } = service.supprimerLecon(
      [
        { code: '01', titre: 'Module 1', lecons: [
          { code: '01.1', titre: 'Leçon 1', complete: true, contenu: 'ok' },
          { code: '01.2', titre: 'Leçon 2', complete: false, contenu: '' },
        ] },
      ],
      '01',
      '01.1',
      '01.1',
    );

    expect(modules[0].lecons).toEqual([
      { code: '01.2', titre: 'Leçon 2', complete: false, contenu: '' },
    ]);
    expect(selectionCode).toBe('01.2');
  });

  it('met à jour le titre d’un module ou d’une leçon', () => {
    const modules = service.mettreAJourTitre(
      [
        { code: '01', titre: 'Ancien module', lecons: [{ code: '01.1', titre: 'Ancienne leçon', complete: true, contenu: 'ok' }] },
      ],
      { type: 'module', code: '01', titre: 'Nouveau module' },
    );

    expect(modules[0].titre).toBe('Nouveau module');

    const modulesAvecLecon = service.mettreAJourTitre(modules, {
      type: 'lecon',
      code: '01.1',
      titre: 'Nouvelle leçon',
    });

    expect(modulesAvecLecon[0].lecons[0].titre).toBe('Nouvelle leçon');
  });

  it('retourne la première leçon disponible', () => {
    const modules = [
      { code: '01', titre: 'Module 1', lecons: [] },
      { code: '02', titre: 'Module 2', lecons: [{ code: '02.1', titre: 'Leçon 1', complete: true, contenu: 'ok' }] },
    ];

    expect(service.premiereLecon(modules)).toBe('02.1');
    expect(service.premiereLecon([{ code: '01', titre: 'Module 1', lecons: [] }])).toBe('');
  });
});
