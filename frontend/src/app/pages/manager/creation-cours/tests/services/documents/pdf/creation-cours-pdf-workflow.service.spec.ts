import { describe, expect, it } from 'vitest';
import { CreationCoursPdfWorkflowService } from '../../../../services/documents/pdf/creation-cours-pdf-workflow.service';
import { CreationCoursRognageService } from '../../../../services/documents/pdf/creation-cours-rognage.service';

describe('CreationCoursPdfWorkflowService', () => {
  it('insère une figure détectée dans le contenu du cours comme image', () => {
    const workflow = new CreationCoursPdfWorkflowService(
      new CreationCoursRognageService(),
    );
    const image = 'data:image/png;base64,aW1hZ2U=';

    const result = workflow.finaliserRognages([{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }], [{
      id: 'figure-1',
      type: 'image',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 2,
      apercu: image,
      contenuHtml: `<figure><img src="${image}" alt="Figure de la page 2" /></figure>`,
    }]);

    expect(result.modules[0].lecons[0].contenu).toContain(
      `<figure><img src="${image}" alt="Figure de la page 2" /></figure>`,
    );
  });

  it('insère un tableau détecté comme tableau HTML et non comme image', () => {
    const workflow = new CreationCoursPdfWorkflowService(
      new CreationCoursRognageService(),
    );
    const contenuHtml = '<table><caption>Banque</caption><tbody><tr><td>Actif</td><td>Passif</td></tr></tbody></table>';

    const result = workflow.finaliserRognages([{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }], [{
      id: 'tableau-1',
      type: 'tableau',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre',
      page: 2,
      contenuHtml,
    }]);

    expect(result.modules[0].lecons[0].contenu).toContain(contenuHtml);
    expect(result.modules[0].lecons[0].contenu).not.toContain('<img');
  });

  it('insère les rognages sur leur élément cible et le sélectionne', () => {
    const workflow = new CreationCoursPdfWorkflowService(
      new CreationCoursRognageService(),
    );
    const modules = [{
      code: '01',
      titre: 'Module',
      lecons: [{ code: '01.1', titre: 'Chapitre <A>', complete: false, contenu: '' }],
    }];

    const result = workflow.finaliserRognages(modules, [{
      id: 'crop-1',
      cibleCode: '01.1',
      cibleTitre: 'Chapitre <A>',
      page: 3,
      zone: { x: 0.1, y: 0.1, largeur: 0.5, hauteur: 0.4 },
      apercu: 'data:image/png;base64,image',
    }]);

    expect(result.selectionCode).toBe('01.1');
    expect(result.modules[0].contenu).toBe('');
    expect(result.modules[0].lecons[0].contenu).toContain('Chapitre &lt;A&gt; · page 3');
    expect(result.modules[0].lecons[0].contenu).toContain('data:image/png;base64,image');
  });

});
