import { describe, expect, it } from 'vitest';
import { ModuleCours } from '../../../../creation-cours.models';
import { CreationCoursPdfPageRangeService } from '../../../../services/documents/pdf/creation-cours-pdf-page-range.service';

describe('CreationCoursPdfPageRangeService', () => {
  const service = new CreationCoursPdfPageRangeService();

  it('fige les plages dans la table des matières par bornes de frères, sans reprendre une fin obsolète', () => {
    const modules: ModuleCours[] = [
      {
        code: 'TOC.1',
        titre: 'Première partie',
        pagePdf: 22,
        pagePdfFin: 65,
        idSource: 'module-1',
        lecons: [
          {
            code: 'TOC.1.1',
            titre: 'Chapitre 1',
            pagePdf: 24,
            idSource: 'lesson-1',
            complete: false,
            contenu: '',
          },
          {
            code: 'TOC.1.2',
            titre: 'Chapitre 2',
            pagePdf: 64,
            idSource: 'lesson-2',
            complete: false,
            contenu: '',
          },
        ],
      },
      {
        code: 'TOC.2',
        titre: 'Deuxième partie',
        pagePdf: 98,
        idSource: 'module-2',
        lecons: [],
      },
    ];

    const figees = service.figerPlagesSource(modules, 120);

    expect(figees[0].pagePdfFin).toBe(97);
    expect(figees[0].lecons[0].pagePdfFin).toBe(63);
    expect(figees[0].lecons[1].pagePdfFin).toBe(97);
    expect(modules[0].pagePdfFin).toBe(65);
    expect(figees[0].idSource).toBe('module-1');
  });

  it('limite les pages d’un module au début du module suivant', () => {
    const modules: ModuleCours[] = [
      { code: '01', titre: 'Module 1', pagePdf: 3, lecons: [] },
      { code: '02', titre: 'Module 2', pagePdf: 9, lecons: [] },
    ];

    expect(service.plagePourCible(modules, '01', 15)).toEqual({
      pageDebut: 3,
      pageFin: 8,
    });
  });

  it('ignore une fin de module incohérente avec ses chapitres imbriqués', () => {
    const modules: ModuleCours[] = [
      {
        code: '01',
        titre: 'Première partie',
        pagePdf: 22,
        pagePdfFin: 22,
        lecons: [
          { code: '01.1', titre: 'Chapitre 1', pagePdf: 24, complete: false, contenu: '' },
          { code: '01.2', titre: 'Chapitre 2', pagePdf: 64, complete: false, contenu: '' },
        ],
      },
      { code: '02', titre: 'Deuxième partie', pagePdf: 67, lecons: [] },
    ];

    expect(service.plagePourCible(modules, '01', 100)).toEqual({
      pageDebut: 22,
      pageFin: 66,
    });
  });

  it('ne laisse pas une fin obsolète de la structure validée écraser la table des matières', () => {
    const structureValidee: ModuleCours[] = [{
      code: '01',
      titre: 'Première partie',
      pagePdf: 22,
      pagePdfFin: 65,
      lecons: [],
    }];
    const tableDesMatieres: ModuleCours[] = [
      {
        code: 'TOC.1',
        titre: 'Première partie',
        pagePdf: 22,
        pagePdfFin: 65,
        lecons: [
          { code: 'TOC.1.1', titre: 'Chapitre 1', pagePdf: 24, complete: false, contenu: '' },
          { code: 'TOC.1.2', titre: 'Chapitre 2', pagePdf: 64, complete: false, contenu: '' },
        ],
      },
      { code: 'TOC.2', titre: 'Deuxième partie', pagePdf: 98, lecons: [] },
    ];

    expect(
      service.plagePourCible(structureValidee, '01', 100, tableDesMatieres),
    ).toEqual({ pageDebut: 22, pageFin: 97 });
  });

  it('délimite un sous-chapitre entre ses frères et dans la plage de son parent', () => {
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      pagePdf: 2,
      pagePdfFin: 12,
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
        pagePdf: 4,
        sousChapitres: [
          { code: '01.1.1', titre: 'Sous 1', complete: false, contenu: '', pagePdf: 5 },
          { code: '01.1.2', titre: 'Sous 2', complete: false, contenu: '', pagePdf: 8 },
        ],
      }],
    }];

    expect(service.plagePourCible(modules, '01.1.1', 20)).toEqual({
      pageDebut: 5,
      pageFin: 7,
    });
    expect(service.plagePourCible(modules, '01.1.2', 20)).toEqual({
      pageDebut: 8,
      pageFin: 12,
    });
  });

  it('ne prolonge pas un dernier sous-chapitre jusqu’à la dernière page du PDF', () => {
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      pagePdf: 2,
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
        pagePdf: 20,
        sousChapitres: [{
          code: '01.1.1',
          titre: 'Sous-chapitre',
          complete: false,
          contenu: '',
          pagePdf: 24,
        }],
      }],
    }];

    expect(service.plagePourCible(modules, '01.1.1', 642)).toEqual({
      pageDebut: 24,
      pageFin: 24,
    });
  });

  it('borne la plage d’un sous-chapitre à la page précédant le prochain élément', () => {
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      pagePdf: 2,
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
        pagePdf: 20,
        sousChapitres: [
          { code: '01.1.1', titre: 'Sous-chapitre A', complete: false, contenu: '', pagePdf: 24 },
          { code: '01.1.2', titre: 'Sous-chapitre B', complete: false, contenu: '', pagePdf: 31 },
        ],
      }],
    }];

    expect(service.plagePourCible(modules, '01.1.1', 642)).toEqual({
      pageDebut: 24,
      pageFin: 30,
    });
  });

  it('ne propose pas de pages quand la cible n’a aucun repère de page', () => {
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }];

    expect(service.plagePourCible(modules, '01.1', 20)).toBeNull();
  });

  it('utilise les bornes explicites du chapitre', () => {
    const modules: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      pagePdf: 24,
      pagePdfFin: 26,
      lecons: [],
    }];

    expect(service.plagePourCible(modules, '01', 642)).toEqual({
      pageDebut: 24,
      pageFin: 26,
    });
  });

  it('déduit la fin depuis le chapitre suivant de la table des matières', () => {
    const structureValidee: ModuleCours[] = [{
      code: '01',
      titre: 'Module validé',
      pagePdf: 10,
      lecons: [{
        code: '01.1',
        titre: 'Chapitre 3',
        complete: false,
        contenu: '',
        pagePdf: 12,
      }],
    }];
    const tableDesMatieres: ModuleCours[] = [{
      code: 'TOC',
      titre: 'Module source',
      pagePdf: 10,
      lecons: [
        { code: 'TOC.1', titre: 'Chapitre 3', complete: false, contenu: '', pagePdf: 12 },
        { code: 'TOC.2', titre: 'Chapitre 4', complete: false, contenu: '', pagePdf: 24 },
      ],
    }];

    expect(service.plagePourCible(structureValidee, '01.1', 649, tableDesMatieres)).toEqual({
      pageDebut: 12,
      pageFin: 23,
    });
  });

  it('déduit aussi la fin d’un sous-chapitre depuis le suivant du même niveau', () => {
    const structureValidee: ModuleCours[] = [{
      code: '01',
      titre: 'Module',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '',
        pagePdf: 10,
        sousChapitres: [
          { code: '01.1.1', titre: 'Sous-chapitre A', complete: false, contenu: '', pagePdf: 12 },
          { code: '01.1.2', titre: 'Sous-chapitre B', complete: false, contenu: '', pagePdf: 20 },
        ],
      }],
    }];

    expect(service.plagePourCible(structureValidee, '01.1.1', 649)).toEqual({
      pageDebut: 12,
      pageFin: 19,
    });
  });

  it('calcule les bornes selon la cible de redirection choisie', () => {
    const structureValidee: ModuleCours[] = [{
      code: '01',
      titre: 'Module validé',
      lecons: [
        {
          code: '01.1',
          titre: 'Élément destinataire',
          complete: false,
          contenu: '',
          pagePdf: 10,
        },
        {
          code: '01.2',
          titre: 'Cible de redirection',
          complete: false,
          contenu: '',
          pagePdf: 24,
        },
      ],
    }];
    const tableDesMatieres: ModuleCours[] = [{
      code: 'TOC',
      titre: 'Document source',
      lecons: [
        { code: 'TOC.1', titre: 'Élément destinataire', complete: false, contenu: '', pagePdf: 10 },
        { code: 'TOC.2', titre: 'Cible de redirection', complete: false, contenu: '', pagePdf: 24 },
        { code: 'TOC.3', titre: 'Chapitre suivant', complete: false, contenu: '', pagePdf: 31 },
      ],
    }];

    expect(
      service.plagePourCible(structureValidee, '01.2', 649, tableDesMatieres),
    ).toEqual({ pageDebut: 24, pageFin: 30 });
  });
});
