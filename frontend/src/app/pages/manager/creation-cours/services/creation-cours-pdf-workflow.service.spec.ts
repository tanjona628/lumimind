import { describe, expect, it } from 'vitest';
import { CreationCoursPdfWorkflowService } from './creation-cours-pdf-workflow.service';
import { CreationCoursRognageService } from './creation-cours-rognage.service';

describe('CreationCoursPdfWorkflowService', () => {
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

  it('ajoute uniquement le texte extrait, en paragraphes, sans références de page ni HTML actif', () => {
    const workflow = new CreationCoursPdfWorkflowService(new CreationCoursRognageService());
    const modules = [{
      code: '01',
      titre: 'Module validé',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '<p>Existant</p>' }],
    }];

    const result = workflow.ajouterTexteExtrait(modules, {
      cibleCode: '01.1',
      pageDebut: 2,
      pageFin: 4,
      pages: [{
        numero: 2,
        html: '<p>Texte &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;<br>Suite</p>',
      }],
    });

    expect(result[0].lecons[0].contenu).toBe(
      '<p>Existant</p>\n<p>Texte &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;<br>Suite</p>',
    );
    expect(result[0].lecons[0].contenu).not.toContain('Page 2');
    expect(result[0].lecons[0].contenu).not.toContain('Texte extrait du PDF');
    expect(result[0].lecons[0].contenu).not.toContain('<script>');
    expect(modules[0].lecons[0].contenu).toBe('<p>Existant</p>');
  });

  it('n’ajoute pas une seconde fois une plage déjà extraite', () => {
    const workflow = new CreationCoursPdfWorkflowService(new CreationCoursRognageService());
    const page = { numero: 2, html: '<p>Paragraphe extrait</p>' };
    const extrait = {
      cibleCode: '01.1',
      pageDebut: 2,
      pageFin: 2,
      pages: [page],
    };
    const modules = [{
      code: '01',
      titre: 'Module validé',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }];

    const premiereExtraction = workflow.ajouterTexteExtrait(modules, extrait);
    const secondeExtraction = workflow.ajouterTexteExtrait(premiereExtraction, extrait);

    expect(secondeExtraction[0].lecons[0].contenu).toBe('<p>Paragraphe extrait</p>');
  });

  it('évite de dupliquer les paragraphes déjà présents dans le contenu', () => {
    const workflow = new CreationCoursPdfWorkflowService(new CreationCoursRognageService());
    const modules = [{
      code: '01',
      titre: 'Module validé',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre',
        complete: false,
        contenu: '<p>Paragraphe déjà présent</p>',
      }],
    }];

    const result = workflow.ajouterTexteExtrait(modules, {
      cibleCode: '01.1',
      pageDebut: 2,
      pageFin: 2,
      pages: [{
        numero: 2,
        html: '<p>Paragraphe déjà présent</p><p>Nouveau paragraphe</p><p>Nouveau paragraphe</p>',
      }],
    });

    expect(result[0].lecons[0].contenu).toBe(
      '<p>Paragraphe déjà présent</p>\n<p>Nouveau paragraphe</p>',
    );
  });
});
