/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    tenant: import('~/modules/tenancy/service').Tenant;
    user: import('~/server/auth/auth').SessionUser | null;
  }
  interface SessionData {
    userId: string;
  }
}
