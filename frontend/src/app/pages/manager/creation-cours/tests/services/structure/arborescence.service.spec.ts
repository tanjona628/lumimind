import { beforeEach, describe, expect, it } from 'vitest';

import { ArborescenceService } from '../../../services/structure/arborescence.service';

describe('ArborescenceService', () => {
  let service: ArborescenceService;

  beforeEach(() => {
    service = new ArborescenceService();
  });

  it('ajoute un module avec un titre et une liste vide', () => {
    const modules = service.ajouterModule([], 1);

    expect(modules).toEqual([{ code: '01', titre: 'Cours 1', lecons: [] }]);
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
              complete: true,
              contenu: 'Contenu du parent',
            },
          ],
        },
      ],
      '01.1',
    );

    const sousChapitre = modules[0].lecons[0].sousChapitres?.[0];
    expect(sousChapitre?.titre).toBe('Sous-chapitre 1');
    expect(modules[0].lecons[0]).toMatchObject({ contenu: '', complete: false });

    const renomme = service.mettreAJourTitre(modules, {
      type: 'lecon',
      code: '01.1.1',
      titre: 'Section renommée',
    });
    expect(renomme[0].lecons[0].sousChapitres?.[0].titre).toBe('Section renommée');
  });

  it('remonte un sous-chapitre au niveau chapitre sans perdre son contenu', () => {
    const modules = [
      {
        code: '01',
        titre: 'Module',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre parent',
            complete: false,
            contenu: '',
            sousChapitres: [
              {
                code: '01.1.1',
                titre: 'Chapitre à remonter',
                complete: true,
                contenu: 'Contenu conservé',
                sousChapitres: [],
              },
            ],
          },
        ],
      },
    ];

    const resultat = service.deplacerElement(
      modules,
      '01.1.1',
      { kind: 'lecons', parentCode: '01.1' },
      { kind: 'lecons', parentCode: '01' },
      0,
      1,
    );

    expect(resultat?.[0].lecons[1]).toMatchObject({
      titre: 'Chapitre à remonter',
      contenu: 'Contenu conservé',
    });
    expect(resultat?.[0].lecons[0].sousChapitres).toEqual([]);
  });

  it('descend un chapitre au niveau sous-chapitre sans perdre son contenu', () => {
    const modules = [
      {
        code: '01',
        titre: 'Module',
        lecons: [
          { code: '01.1', titre: 'Chapitre cible', complete: false, contenu: '' },
          { code: '01.2', titre: 'Chapitre à descendre', complete: true, contenu: 'Contenu conservé' },
        ],
      },
    ];

    const resultat = service.deplacerElement(
      modules,
      '01.2',
      { kind: 'lecons', parentCode: '01' },
      { kind: 'lecons', parentCode: '01.1' },
      1,
      0,
    );

    expect(resultat?.[0].lecons).toHaveLength(1);
    expect(resultat?.[0].lecons[0].sousChapitres?.[0]).toMatchObject({
      titre: 'Chapitre à descendre',
      contenu: 'Contenu conservé',
    });
  });

  it('remonte un chapitre au niveau module en conservant toute la leçon', () => {
    const modules = [
      {
        code: '01',
        titre: 'Module source',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre à promouvoir',
            complete: true,
            contenu: 'Contenu conservé',
            sousChapitres: [
              { code: '01.1.1', titre: 'Sous-chapitre', complete: false, contenu: '' },
            ],
          },
        ],
      },
    ];

    const resultat = service.deplacerElement(
      modules,
      '01.1',
      { kind: 'lecons', parentCode: '01' },
      { kind: 'modules' },
      0,
      1,
    );

    expect(resultat?.[1].lecons[0]).toMatchObject({
      titre: 'Chapitre à promouvoir',
      contenu: 'Contenu conservé',
      sousChapitres: [{ titre: 'Sous-chapitre' }],
    });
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
    expect(service.premiereLecon([{
      code: '03',
      titre: 'Module 3',
      lecons: [{
        code: '03.1',
        titre: 'Chapitre parent',
        complete: true,
        contenu: 'Texte parent ignoré',
        sousChapitres: [{
          code: '03.1.1',
          titre: 'Sous-chapitre',
          complete: false,
          contenu: '',
        }],
      }],
    }])).toBe('03.1.1');
    expect(service.premiereLecon([{ code: '01', titre: 'Module 1', lecons: [] }])).toBe('');
  });
});
