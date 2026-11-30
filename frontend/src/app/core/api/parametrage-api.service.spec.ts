import { HttpClient } from '@angular/common/http';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ParametrageApiService } from './parametrage-api.service';

describe('ParametrageApiService', () => {
  it('shares and caches the process catalogue response', () => {
    const options = [{ id: 'production', label: 'Production' }];
    const response = new Subject<typeof options>();
    const get = vi.fn(() => response.asObservable());
    const service = new ParametrageApiService({ get } as unknown as HttpClient);
    const firstResponse = vi.fn();
    const secondResponse = vi.fn();
    const cachedResponse = vi.fn();

    service.getProcessus().subscribe(firstResponse);
    service.getProcessus().subscribe(secondResponse);
    expect(get).toHaveBeenCalledOnce();

    response.next(options);
    response.complete();
    service.getProcessus().subscribe(cachedResponse);

    expect(firstResponse).toHaveBeenCalledWith(options);
    expect(secondResponse).toHaveBeenCalledWith(options);
    expect(cachedResponse).toHaveBeenCalledWith(options);
    expect(get).toHaveBeenCalledOnce();
  });
});
