/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    tenant: import('~/modules/tenancy/service').Tenant;
    user: import('~/server/auth/auth').SessionUser | null;
    /** The paired KDS screen making this request (D43), on kitchen paths only. */
    device: import('~/modules/devices/service').Device | null;
  }
  interface SessionData {
    userId: string;
  }
}
