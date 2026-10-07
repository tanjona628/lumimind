import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CoursApiService } from '../../../../core/api/cours-api.service';
import { Course, Lesson } from '../../../../core/models/cours.model';
import { ModuleCours } from '../creation-cours.models';
import { CoursSavingService } from './cours-saving.service';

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
      updateLesson: vi.fn(() => of({} as Lesson)),
      addLesson: vi.fn(() => of({} as Lesson)),
    } as unknown as CoursApiService;
    service = new CoursSavingService(api);
  });

  it('met à jour le cours et ses leçons existantes sans en créer un nouveau', () => {
    const modules: ModuleCours[] = [
      {
        code: '01',
        titre: 'Module 1',
        lecons: [
          {
            id: 'lesson-123',
            code: '01.1',
            titre: 'Ancienne leçon',
            complete: true,
            contenu: 'Nouveau contenu',
          },
        ],
      },
    ];

    service.sauvegarder(course, modules, 'course-123').subscribe();

    expect(api.updateCourse).toHaveBeenCalledWith('course-123', expect.objectContaining({
      titre: 'Cours existant',
    }));
    expect(api.updateLesson).toHaveBeenCalledWith(
      'course-123',
      'lesson-123',
      expect.objectContaining({
        titre: 'Ancienne leçon',
        contenu_texte: 'Nouveau contenu',
      }),
    );
  });

  it('crée uniquement les leçons qui n’ont pas encore d’identifiant', () => {
    const modules: ModuleCours[] = [
      {
        code: '01',
        titre: 'Module 1',
        lecons: [
          { code: '01.1', titre: 'Nouvelle leçon', complete: true, contenu: 'contenu' },
        ],
      },
    ];

    service.sauvegarder(course, modules, 'course-123').subscribe();

    expect(api.addLesson).toHaveBeenCalledWith(
      'course-123',
      expect.objectContaining({
        titre: 'Nouvelle leçon',
        contenu_texte: 'contenu',
      }),
    );
  });
});
