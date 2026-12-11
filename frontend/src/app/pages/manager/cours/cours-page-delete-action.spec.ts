import '@angular/compiler';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoursPage } from './cours.page';

describe('CoursPage deletion action', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const creerPage = (deleteCourse: ReturnType<typeof vi.fn>) => {
    const api = {
      deleteCourse,
    };
    const changeDetectorRef = { markForCheck: vi.fn() };
    return new CoursPage(
      api as never,
      changeDetectorRef as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  };

  it('returns the delete button to idle after successful deletion', () => {
    const page = creerPage(vi.fn(() => of({ message: 'Cours supprimé' })));
    page.cours.set([{ id: 'c1', titre: 'Cours' } as never]);
    page.demanderSuppression({ id: 'c1', titre: 'Cours' } as never);

    page.confirmerSuppression();

    expect(page.suppressionEnCours).toBe(false);
    expect(page.coursASupprimer).toBeNull();
    expect(page.cours()).toHaveLength(0);
  });

  it('returns the delete button to idle and displays an error on failure', () => {
    const page = creerPage(vi.fn(() => throwError(() => new Error('delete failed'))));
    page.demanderSuppression({ id: 'c1', titre: 'Cours' } as never);

    page.confirmerSuppression();

    expect(page.suppressionEnCours).toBe(false);
    expect(page.coursASupprimer).not.toBeNull();
    expect(page.erreurAction).toBe('Impossible de supprimer cette consigne. Réessayez plus tard.');
  });

  it('clears the loading state and reports a timeout for a stalled request', async () => {
    vi.useFakeTimers();
    const page = creerPage(vi.fn(() => NEVER));
    page.demanderSuppression({ id: 'c1', titre: 'Cours' } as never);

    page.confirmerSuppression();
    expect(page.suppressionEnCours).toBe(true);

    await vi.advanceTimersByTimeAsync(20_001);

    expect(page.suppressionEnCours).toBe(false);
    expect(page.erreurAction).toContain('La suppression prend trop de temps');
  });
});
