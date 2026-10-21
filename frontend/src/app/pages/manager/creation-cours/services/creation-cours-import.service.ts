import { Injectable } from '@angular/core';

import { CoursSavingService } from './cours-saving.service';
import { CreationCoursHelpersService } from './creation-cours-helpers.service';
import { ApercuPagesModule, LeconCours, ModuleCours } from '../creation-cours.models';

@Injectable({ providedIn: 'root' })
export class CreationCoursImportService {
  async genererApercuPagesModule(
    file: File,
    module: ModuleCours,
    prochainDebutModule?: number,
  ): Promise<ApercuPagesModule> {
    if (!module.pagePdf) {
      throw new Error('La page de début du module est inconnue.');
    }

    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'assets/pdf.worker.min.mjs',
      document.baseURI,
    ).toString();

    const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
    const pdf = await loadingTask.promise;

    try {
      const pageDebut = Math.min(Math.max(1, module.pagePdf), pdf.numPages);
      const pageFin = prochainDebutModule
        ? Math.min(pdf.numPages, Math.max(pageDebut, prochainDebutModule - 1))
        : pdf.numPages;
      const pages: ApercuPagesModule['pages'] = [];
      for (let numeroPage = pageDebut; numeroPage <= pageFin; numeroPage++) {
        pages.push({
          numeroPage,
          image: await this.rendrePageA4(pdf, numeroPage),
        });
      }

      return {
        code: module.code,
        titre: module.titre,
        pageDebut,
        pageFin,
        pages,
      };
    } finally {
      await loadingTask.destroy();
    }
  }

  async extrairePlanPdf(file: File): Promise<{ modules: ModuleCours[] | null; erreur: string | null }> {
    try {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'assets/pdf.worker.min.mjs',
        document.baseURI,
      ).toString();

      const chargementPdf = pdfjs.getDocument({ data: await file.arrayBuffer() });
      const documentPdf = await chargementPdf.promise;

      try {
        const signets = await documentPdf.getOutline();
        if (!signets?.length) {
          return {
            modules: [],
            erreur: 'Ce PDF ne contient pas de table des matières intégrée.',
          };
        }

        type SignetPdf = NonNullable<Awaited<ReturnType<typeof documentPdf.getOutline>>>[number];
        const pageDuSignet = async (destinationNom: string | any[] | null): Promise<number | undefined> => {
          if (!destinationNom) {
            return undefined;
          }

          const destination = typeof destinationNom === 'string'
            ? await documentPdf.getDestination(destinationNom)
            : destinationNom;
          const pageReference = destination?.[0];

          if (pageReference && typeof pageReference === 'object') {
            return (
              (await documentPdf.getPageIndex(
                pageReference as Parameters<typeof documentPdf.getPageIndex>[0],
              )) + 1
            );
          }

          return typeof pageReference === 'number' ? pageReference + 1 : undefined;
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

        const modules = await Promise.all(
          signets.map(async (signet, index) => {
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
          }),
        );

        return { modules, erreur: null };
      } finally {
        await chargementPdf.destroy();
      }
    } catch {
      return {
        modules: null,
        erreur: 'Impossible de lire la table des matières de ce PDF.',
      };
    }
  }

  previsualiserDocx(
    file: File,
    coursSavingService: CoursSavingService,
    helpers: CreationCoursHelpersService,
    onSuccess: (preview: {
      planPdfExtrait: ModuleCours[] | null;
      modeExtractionDocx: 'headings' | 'pages' | null;
      nombrePagesDocx: number;
      documentApercu: File | null;
    }) => void,
    onError: (message: string) => void,
  ): void {
    coursSavingService.previsualiserDocx(file).subscribe({
      next: (preview) => {
        const planPdfExtrait = preview.modules.map((module): ModuleCours => ({
          code: module.code,
          titre: module.titre,
          pagePdf: module.pagePdf,
          lecons: module.lecons.map((lecon) => helpers.adapterLeconDocx(lecon)),
        }));

        coursSavingService.chargerApercuDocx(preview.preview_id).subscribe({
          next: (pdf) => {
            onSuccess({
              planPdfExtrait,
              modeExtractionDocx: preview.mode,
              nombrePagesDocx: preview.page_count,
              documentApercu: new File(
                [pdf],
                file.name.replace(/\.docx$/i, '.pdf'),
                { type: 'application/pdf' },
              ),
            });
          },
          error: (error) => {
            onError(error.error?.detail ?? 'Impossible de charger l’aperçu PDF du document.');
          },
        });
      },
      error: (error) => {
        onError(error.error?.detail ?? 'Impossible de convertir ou d’extraire ce fichier DOCX.');
      },
    });
  }

  private async rendrePageA4(pdf: { getPage(pageNumber: number): Promise<any> }, pageNumber: number): Promise<string> {
    const page = await pdf.getPage(pageNumber);
    const viewportInitial = page.getViewport({ scale: 1 });
    const largeurCible = 900;
    const hauteurCible = 1273;
    const scale = Math.min(
      largeurCible / viewportInitial.width,
      hauteurCible / viewportInitial.height,
    );
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Impossible de préparer le rendu de la page PDF.');
    }

    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const image = canvas.toDataURL('image/webp', 0.7);
    canvas.width = 0;
    canvas.height = 0;
    return image;
  }
}
