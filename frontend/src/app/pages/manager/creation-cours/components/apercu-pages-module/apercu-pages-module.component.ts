import { Component, Input } from '@angular/core';

import { ApercuPagesModule } from '../../creation-cours.models';

@Component({
  selector: 'app-apercu-pages-module',
  standalone: true,
  templateUrl: './apercu-pages-module.component.html',
  styleUrl: './apercu-pages-module.component.css',
})
export class ApercuPagesModuleComponent {
  @Input() apercu: ApercuPagesModule | null = null;
  @Input() chargement = false;
  @Input() erreur = '';
}
