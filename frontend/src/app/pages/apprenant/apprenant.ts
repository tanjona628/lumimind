import { Component } from '@angular/core';

import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-user',
  standalone: true,
  templateUrl: './apprenant.html',
  styleUrl: './apprenant.css',
})
export class UserComponent {
  constructor(public readonly authService: AuthService) {}
}
