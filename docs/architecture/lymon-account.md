# Signing in with the Lymon account

How staff and owners enter the admin with the Lymon account (account.lymon.com.co), the one sign-in for every Lymon
product. The API's side is in
[lymon-backend](https://github.com/LymonColombia/lymon-backend/blob/main/docs/architecture/lymon-account.md).

The guest portal (`/guest/*`) has its own accounts, and nothing here touches them.

## 1. The idea

It works like Gmail and a Google account. The Lymon account signs people in and holds their profile, their workspaces
and their team. LyHost only asks "who is this?" and opens the hotel of the workspace they have open.

The session is a cookie that scripts can't read, called the **pass**. The browser sends it to our API by itself, because
both sites are under `lymon.com.co`. So here there are **no tokens to store or attach**: `localStorage` only keeps a mark
that says this browser entered with the Lymon account, and which hotel it was showing.

## 2. Entering: `/entrar`

The Lymon account sends people here, already signed in. It is also the address to give to customers.

```mermaid
flowchart TD
    enter["/entrar"] --> me["GET /auth/me"]
    me -- 200 --> role{"hasAccess?"}
    role -- yes --> dash["/admin/dashboard"]
    role -- no --> msg["Explains why:<br/>no role yet"]
    me -- "403 or 409 with a code" --> msg2["Explains why:<br/>no product, not linked…"]
    me -- 401 --> renew["Ask the account to renew the pass"]
    renew -- ok --> me2["GET /auth/me again"]
    renew -- 401 --> login["The Lymon account's sign-in"]
    me2 --> role
```

`EnterComponent` **never sends anyone to sign in unless the account itself says the session is over**. Otherwise the two
sites could bounce a person between them forever.

Each code has its own text and button, in `features/auth/i18n/{es,en}.json` under `enter.blocked`:

| Code | What the person sees |
|---|---|
| `WORKSPACE_REQUIRED` | Choose a workspace |
| `PRODUCT_NOT_ENABLED` | This workspace has no access to LyHost, or its demo ended |
| `HOTEL_NOT_READY` | The owner has to enter first |
| `HOTEL_NOT_LINKED` | You already have a hotel: write to us to connect it |
| `NO_ROLE` | Ask whoever manages the hotel for a role |
| `WORKSPACE_CHANGED` | This tab was showing another hotel |

## 3. While they work

`authInterceptor` looks at `TokenService.getProvider()`. When it is `lymon`:

- Requests go without an `Authorization` header.
- On a `401` it renews the pass once and repeats the request. The pass lasts 15 minutes, so this is normal. If the
  account answers `401` too, the person goes to sign in.
- An answer with one of the codes above, in any page, sends them to `/entrar`, which explains it.

**Each tab remembers its own hotel**, in memory, and sends it as `X-Tenant-Id`. Tabs share the cookie, so without this,
changing workspace in one tab would make another one save into the wrong hotel. If they don't match, the API answers
`WORKSPACE_CHANGED`.

Changing hotel is always a full page load (`LymonAccountService.enter`), so nothing from the previous one stays in memory.

## 4. What changes in the screens

| Screen | With the Lymon account |
|---|---|
| Account menu | Name and email from the account, **Mi cuenta Lymon** in a new tab, and **Cambiar espacio** for people with several |
| Sign out | Goes through the account, so every product is signed out |
| Settings (`/admin/settings`) | Closed (`ownProfileGuard`): the hotel's name and the person's profile are changed in the account |
| Team (`/admin/staff`) | People are invited in the account. Here they get a role and properties, and see who is waiting for one |
| New employee (`/admin/staff/new`) | Closed (`ownTeamGuard`) |

## 5. Where the code is

| Part | File, under `src/app/` |
|---|---|
| Entrance | `presentation/tenant/features/auth/pages/enter/` |
| Everything that talks to the account or sends people there | `infrastructure/tenant/services/lymon-account.service.ts` |
| Which sign-in this browser used, and this tab's hotel | `infrastructure/tenant/services/token.service.ts` |
| Renewing, and leaving when blocked | `infrastructure/tenant/interceptors/auth.interceptor.ts` |
| Codes and session states | `domain/tenant/auth/auth.model.ts`, `infrastructure/tenant/auth/auth.mapper.ts` |
| Pages that linked hotels don't have | `infrastructure/tenant/guards/own-profile.guard.ts` |

The account's address is `lymonAccountUrl` in `src/environments/`.

## 6. The older sign-in

Hotels that aren't connected to a workspace still use `/login`: the hosted login, which comes back through
`/auth/callback` (see [data-flows.md](data-flows.md#2-staff-login-and-token-refresh)). "Log in" on the public page still
opens it on purpose. It will be removed, with `/register` and `/select-tenant`, once the last customer has moved.

On your computer, that older sign-in is also the way in.
