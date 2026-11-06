import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CoursApiService } from '../../../../../../core/api/cours-api.service';
import { Course, CourseCreate, CourseModuleCreate } from '../../../../../../core/models/cours.model';
import { ModuleCours } from '../../../creation-cours.models';
import { CoursSavingService } from '../../../services/persistence/cours-saving.service';

const course: Course = {
  id: 'course-123',
  titre: 'Cours existant',
  description: 'Description',
  objectifs: 'Objectifs',
  public_cible: 'Opérateurs',
  niveau: 'Intermédiaire',
  ton: 'Pédagogique',
  processus_id: 'processus-1',
  ligne_id: 'ligne-1',
  plan_id: 'plan-1',
  fonction_id: 'fonction-1',
  statut: 'BROUILLON',
  cree_par: 'user-1',
  cree_le: '2026-01-01T00:00:00Z',
};

describe('CoursSavingService', () => {
  let api: CoursApiService;
  let service: CoursSavingService;

  beforeEach(() => {
    api = {
      createCourse: vi.fn(() => of(course)),
      updateCourse: vi.fn(() => of(course)),
      uploadCoursePdf: vi.fn(() => of(course)),
    } as unknown as CoursApiService;
    service = new CoursSavingService(api);
  });

  it('met à jour le cours et envoie sa structure imbriquée dans la même requête', () => {
    const modules: CourseModuleCreate[] = [
      {
        id: 'module-1',
        titre: 'Module 1',
        ordre: 1,
        lecons: [
          {
            id: 'lesson-123',
            titre: 'Chapitre',
            contenu_texte: 'Contenu chapitre',
            sous_chapitres: [
              { id: 'lesson-456', titre: 'Sous-chapitre', contenu_texte: 'Contenu imbriqué' },
            ],
          },
        ],
      },
    ];

    service.sauvegarder({ ...course, modules } as CourseCreate, 'course-123').subscribe();

    expect(api.updateCourse).toHaveBeenCalledWith('course-123', expect.objectContaining({
      titre: 'Cours existant',
      modules,
    }));
  });

  it('crée le cours avec le plan complet dans le payload', () => {
    const modules: CourseModuleCreate[] = [
      {
        titre: 'Module 1',
        ordre: 1,
        lecons: [
          {
            titre: 'Chapitre',
            contenu_texte: 'Contenu',
            sous_chapitres: [{ titre: 'Sous-chapitre' }],
          },
        ],
      },
    ];

    service.sauvegarder({ ...course, modules } as CourseCreate).subscribe();

    expect(api.createCourse).toHaveBeenCalledWith(expect.objectContaining({ modules }));
  });

  it('téléverse le PDF vers le cours concerné', () => {
    const pdf = new File(['%PDF-1.7'], 'formation.pdf', { type: 'application/pdf' });

    service.sauvegarderPdf('course-123', pdf).subscribe();

    expect(api.uploadCoursePdf).toHaveBeenCalledWith('course-123', pdf);
  });
});
