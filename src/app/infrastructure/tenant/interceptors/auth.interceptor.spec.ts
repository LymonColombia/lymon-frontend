import { HttpRequest, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  it.each([
    'https://lymon-prod-lyhost-uploads-1.s3.us-east-1.amazonaws.com/media/a.jpg?X-Amz-Signature=x',
    'https://acc.r2.cloudflarestorage.com/bucket/a.jpg?X-Amz-Signature=x',
  ])('passes non-API requests through without a token: %s', (url) => {
    const req = new HttpRequest('PUT', url, null);
    let forwarded: HttpRequest<unknown> | undefined;

    authInterceptor(req, (r) => {
      forwarded = r;
      return of(new HttpResponse());
    }).subscribe();

    expect(forwarded).toBe(req);
    expect(forwarded?.headers.has('Authorization')).toBe(false);
  });
});
