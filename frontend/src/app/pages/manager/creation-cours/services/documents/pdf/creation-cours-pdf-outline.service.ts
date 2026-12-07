import { Injectable } from '@angular/core';
import { LeconCours, ModuleCours } from '../../../creation-cours.models';

export interface CreationCoursPdfOutlineResultat {
  modules: ModuleCours[] | null;
  erreur: string | null;
  lectureSeule: boolean;
  tableDesMatieresDetectee: boolean;
}

@Injectable({ providedIn: 'root' })
export class CreationCoursPdfOutlineService {
  async extrairePlanPdf(file: File): Promise<CreationCoursPdfOutlineResultat> {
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
          const libellesPages = await pdf.getPageLabels();
          const nombrePages = pdf.numPages;
          const tailleModule = 100;
          const nombreModules = Math.ceil(nombrePages / tailleModule);
          if (nombreModules > 100) {
            return {
              modules: null,
              erreur: 'La pagination de ce PDF dépasse la limite de pages importable.',
              lectureSeule: false,
              tableDesMatieresDetectee: false,
            };
          }

          const modules = Array.from({ length: nombreModules }, (_, moduleIndex) => {
            const debut = moduleIndex * tailleModule;
            const fin = Math.min(debut + tailleModule, nombrePages);
            const code = String(moduleIndex + 1).padStart(2, '0');
            return {
              code,
              titre: `Pagination — pages ${debut + 1} à ${fin}`,
              pagePdf: debut + 1,
              pagePdfFin: fin,
              lecons: Array.from({ length: fin - debut }, (_, pageIndex) => {
                const indexPage = debut + pageIndex;
                const numeroPage = indexPage + 1;
                const libelle = libellesPages?.[indexPage]?.trim() || String(numeroPage);
                return {
                  code: `${code}.${pageIndex + 1}`,
                  titre: `Page ${libelle}`,
                  complete: false,
                  contenu: '',
                  pagePdf: numeroPage,
                  pagePdfFin: numeroPage,
                  sousChapitres: [],
                };
              }),
            };
          });
          return {
            modules,
            erreur: null,
            lectureSeule: false,
            tableDesMatieresDetectee: false,
          };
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

        const pagesDesSignets = await Promise.all(
          signets.map((signet) => pageDuSignet(signet.dest)),
        );
        const libellesPages = signets.some((signet) => !signet.items.length)
          ? await pdf.getPageLabels()
          : null;
        const modules = await Promise.all(signets.map(async (signet, index) => {
          const code = String(index + 1).padStart(2, '0');
          const pageDebut = pagesDesSignets[index];
          const pageSuivante = pagesDesSignets
            .slice(index + 1)
            .find((page): page is number => page !== undefined && (pageDebut === undefined || page > pageDebut));
          const pageFin = pageDebut === undefined
            ? undefined
            : pageSuivante
              ? pageSuivante - 1
              : pdf.numPages;
          const lecons = signet.items.length
            ? await Promise.all(
                signet.items.map((enfant, enfantIndex) =>
                  construireChapitre(enfant, code, [enfantIndex + 1]),
                ),
              )
            : pageDebut !== undefined && pageFin !== undefined
              ? Array.from({ length: pageFin - pageDebut + 1 }, (_, pageIndex) => {
                  const numeroPage = pageDebut + pageIndex;
                  const libelle = libellesPages?.[numeroPage - 1]?.trim() || String(numeroPage);
                  return {
                    code: `${code}.${pageIndex + 1}`,
                    titre: `Page ${libelle}`,
                    complete: false,
                    contenu: '',
                    pagePdf: numeroPage,
                    pagePdfFin: numeroPage,
                    sousChapitres: [],
                  };
                })
              : [{
                  code: `${code}.1`,
                  titre: 'Contenu',
                  complete: false,
                  contenu: '',
                  pagePdf: pageDebut,
                  sousChapitres: [],
                }];
          return {
            code,
            titre: signet.title.replace(/\s+/g, ' ').trim() || `Module ${index + 1}`,
            pagePdf: pageDebut,
            pagePdfFin: pageFin,
            lecons,
          };
        }));
        return {
          modules,
          erreur: null,
          lectureSeule: false,
          tableDesMatieresDetectee: true,
        };
      } finally {
        await task.destroy();
      }
    } catch {
      return {
        modules: null,
        erreur: 'Impossible de lire la table des matières ou la pagination de ce PDF.',
        lectureSeule: false,
        tableDesMatieresDetectee: false,
      };
    }
  }
}
