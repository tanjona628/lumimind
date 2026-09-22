// src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { provideRouter } from '@angular/router';

import { App } from './app/app';
import { routes } from './app/app.routes';
import { appConfig } from './app/app.config';

// --------------------------------------------------------------------------
// 1. Intercepteur Fonctionnel compatible SSR
// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// 2. Bootstrap de l'application
// --------------------------------------------------------------------------
bootstrapApplication(App, appConfig).catch((err) => console.error(err));
