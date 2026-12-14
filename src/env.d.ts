/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    tenant: import('./server/tenant').Tenant;
  }
}
