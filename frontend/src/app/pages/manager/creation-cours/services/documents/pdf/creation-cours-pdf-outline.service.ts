import { Injectable } from '@angular/core';
import { LeconCours, ModuleCours } from '../../../creation-cours.models';

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfOutlineService {
  async extrairePlanPdf(file: File): Promise<{ modules: ModuleCours[] | null; erreur: string | null }> {
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'assets/pdf.worker.min.mjs',
        document.baseURI,
      ).toString();
      const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
      const pdf = await task.promise;
      try {
        const signets = await pdf.getOutline();
        if (!signets?.length) {
          return { modules: [], erreur: 'Ce PDF ne contient pas de table des matières intégrée.' };
        }

        type SignetPdf = NonNullable<Awaited<ReturnType<typeof pdf.getOutline>>>[number];
        const pageDuSignet = async (destinationNom: string | any[] | null): Promise<number | undefined> => {
          if (!destinationNom) return undefined;
          const destination = typeof destinationNom === 'string'
            ? await pdf.getDestination(destinationNom)
            : destinationNom;
          const reference = destination?.[0];
          if (reference && typeof reference === 'object') {
            return (await pdf.getPageIndex(reference as Parameters<typeof pdf.getPageIndex>[0])) + 1;
          }
          return typeof reference === 'number' ? reference + 1 : undefined;
        };

        const construireChapitre = async (
          signet: SignetPdf,
          moduleCode: string,
          chemin: number[],
        ): Promise<LeconCours> => ({
          code: `${moduleCode}.${chemin.join('.')}`,
          titre: signet.title.replace(/\s+/g, ' ').trim() || 'Sans titre',
          complete: false,
          contenu: '',
          pagePdf: await pageDuSignet(signet.dest),
          sousChapitres: await Promise.all(
            signet.items.map((enfant, index) =>
              construireChapitre(enfant, moduleCode, [...chemin, index + 1]),
            ),
          ),
        });

        const modules = await Promise.all(signets.map(async (signet, index) => {
          const code = String(index + 1).padStart(2, '0');
          return {
            code,
            titre: signet.title.replace(/\s+/g, ' ').trim() || `Module ${index + 1}`,
            pagePdf: await pageDuSignet(signet.dest),
            lecons: await Promise.all(
              signet.items.map((enfant, enfantIndex) =>
                construireChapitre(enfant, code, [enfantIndex + 1]),
              ),
            ),
          };
        }));
        return { modules, erreur: null };
      } finally {
        await task.destroy();
      }
    } catch {
      return { modules: null, erreur: 'Impossible de lire la table des matières de ce PDF.' };
    }
  }
}
