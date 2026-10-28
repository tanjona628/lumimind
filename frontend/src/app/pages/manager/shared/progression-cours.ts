export interface EtapeProgressionCours {
  label: string;
  detail: string;
  complete: boolean;
  active: boolean;
}

export interface ProgressionCoursValues {
  titre: string;
  description: string;
  objectifs: string;
  supportComplete: boolean;
  supportDetail: string;
  structureComplete: boolean;
  structureDetail: string;
  contenuComplete: boolean;
  contenuDetail: string;
  coursEnregistre: boolean;
}

export function creerEtapesProgressionCours(
  values: ProgressionCoursValues,
  activeIndex?: number,
): EtapeProgressionCours[] {
  const titre = values.titre.trim();
  const description = values.description.trim();
  const objectifs = values.objectifs.trim();
  const etapes: Omit<EtapeProgressionCours, 'active'>[] = [
    {
      label: 'Titre',
      detail: titre || 'À renseigner',
      complete: !!titre,
    },
    {
      label: 'Description et objectifs',
      detail:
        description && objectifs
          ? 'Description et objectifs renseignés'
          : `Description ${description ? 'ajoutée' : 'à ajouter'} · objectifs ${objectifs ? 'ajoutés' : 'à ajouter'}`,
      complete: !!description && !!objectifs,
    },
    {
      label: 'Support',
      detail: values.supportDetail,
      complete: values.supportComplete,
    },
    {
      label: 'Structure',
      detail: values.structureDetail,
      complete: values.structureComplete,
    },
    {
      label: 'Contenu',
      detail: values.contenuDetail,
      complete: values.contenuComplete,
    },
    {
      label: 'Enregistrement',
      detail: values.coursEnregistre ? 'Cours enregistré' : 'Cours pas encore enregistré',
      complete: values.coursEnregistre,
    },
  ];
  const prochaineEtape =
    activeIndex !== undefined && activeIndex >= 0 && activeIndex < etapes.length
      ? activeIndex
      : etapes.findIndex((etape) => !etape.complete);

  return etapes.map((etape, index) => ({
    ...etape,
    active: index === prochaineEtape,
  }));
}
