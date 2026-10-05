import { ModuleCours } from '../creation-cours.models';

/**
 * Plan de cours de démonstration, utilisé tant que la génération de plan
 * par l'IA n'est pas branchée.
 */
export const MODULES_DEMO: ModuleCours[] = [
  {
    code: '01',
    titre: 'Comprendre les risques machine',
    lecons: [
      {
        code: '1.1',
        titre: 'Identifier les zones dangereuses',
        complete: true,
        contenu:
          'Une zone dangereuse est toute portion de la ligne de production où un opérateur s’expose à un risque mécanique, électrique ou thermique.\n\nAvant toute intervention, vérifier le balisage et l’arrêt effectif des organes mobiles.',
      },
      {
        code: '1.2',
        titre: 'Typologie des accidents recensés',
        complete: true,
        contenu:
          'Les accidents recensés se répartissent en trois catégories principales : happement, projection et contact électrique.',
      },
    ],
  },
  {
    code: '02',
    titre: 'Procédures d’habilitation CE',
    lecons: [
      {
        code: '2.1',
        titre: 'Vérifications avant mise en route',
        complete: true,
        contenu:
          'Contrôler les protecteurs, les arrêts d’urgence et l’absence d’intervention en cours.',
      },
      { code: '2.2', titre: 'Rôles et responsabilités', complete: false, contenu: '' },
    ],
  },
  {
    code: '03',
    titre: 'Cas pratiques et mise en situation',
    lecons: [
      { code: '3.1', titre: 'Étude de cas - arrêt d’urgence', complete: false, contenu: '' },
      { code: '3.2', titre: 'Synthèse avant évaluation', complete: false, contenu: '' },
    ],
  },
];

/** Contenu injecté par `genererLecon()` tant que l'IA n'est pas branchée. */
export const CONTENU_GENERE_PROVISOIRE =
  '<p>Contenu généré à partir des sources sélectionnées.</p>' +
  '<p>Relisez et ajustez cette leçon avant validation N1.</p>';

/** Durée estimée retenue pour une leçon lorsqu'aucune durée n'est saisie. */
export const DUREE_LECON_DEFAUT_MINUTES = 15;
