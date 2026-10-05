import { Component } from '@angular/core';

import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-superadmin',
  standalone: true,
  templateUrl: './superadmin.html',
  styleUrl: './superadmin.css',
})
export class SuperadminComponent {
  constructor(public readonly authService: AuthService) {}
}
