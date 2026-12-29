import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@env';
import { LymonAccountService, LymonProfile } from './lymon-account.service';

const API = `${environment.lymonAccountUrl}/api`;

describe('LymonAccountService.profile', () => {
  const membersUrlOf = (memberships: object[], active_org_id: string | null) => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    let profile: LymonProfile | undefined;
    TestBed.inject(LymonAccountService)
      .profile()
      .subscribe((p) => (profile = p));
    TestBed.inject(HttpTestingController)
      .expectOne(`${API}/me`)
      .flush({ email: 'a@b.co', given_name: 'Ana', family_name: null, memberships, active_org_id });
    TestBed.resetTestingModule();
    return profile?.membersUrl;
  };

  it('knows Miembros of the open workspace, only for whoever manages it', () => {
    const memberships = [
      { org_id: 'o1', role: 'admin' },
      { org_id: 'o2', role: 'member' },
    ];

    expect(membersUrlOf(memberships, 'o1')).toBe(
      `${environment.lymonAccountUrl}/account/org/o1/members`,
    );
    expect(membersUrlOf(memberships, 'o2')).toBeNull();
    expect(membersUrlOf(memberships, null)).toBeNull();
  });
});
