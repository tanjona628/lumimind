import { Component } from '@angular/core';

@Component({
  selector: 'app-manager-kpis',
  standalone: true,
  templateUrl: './kpis.component.html',
})
export class ManagerKpisComponent {
  readonly items = [
    { label: 'Contenus publiés', value: '24', note: '+3 ce mois-ci' },
    { label: 'Apprenants actifs', value: '386', note: '72 actifs cette semaine' },
    { label: 'Taux de complétion', value: '74%', note: '+6,8% sur les 30 derniers jours' },
    { label: 'Satisfaction moyenne', value: '4,3/5', note: '1 426 réponses collectées' },
  ];
}
