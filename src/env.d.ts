/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** The business this address serves. Not set on the Console (`console.<domain>`): its pages never read it. */
    tenant: import('~/modules/tenancy/service').Tenant;
    user: import('~/server/auth/auth').SessionUser | null;
    /** The paired KDS screen making this request (D43), on kitchen paths only. */
    device: import('~/modules/devices/service').Device | null;
  }
  interface SessionData {
    userId: string;
    /** A platform user's support visit (issue #12): the business it is for, and when it started (ms). */
    supportTenantId: string;
    supportSince: number;
  }
}
