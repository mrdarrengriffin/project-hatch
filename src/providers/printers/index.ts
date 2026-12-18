import { starPrinters } from './star';
import type { PrinterData, PrinterProvider, PrinterProviderId } from './types';

/** Every printer provider compiled into Hatch (D33). */
export const PRINTER_PROVIDERS: Record<PrinterProviderId, PrinterProvider> = { star: starPrinters };

/** The provider new printers are set up with until Devices → Add printer picks a make (#10). */
export const DEFAULT_PRINTER_PROVIDER: PrinterProviderId = 'star';

export function printerProvider(id: string): PrinterProvider | null {
  return Object.hasOwn(PRINTER_PROVIDERS, id) ? PRINTER_PROVIDERS[id as PrinterProviderId] : null;
}

/** The provider a printer belongs to; printers from before providers are Star's. */
export function providerOf(data: PrinterData | null | undefined): PrinterProvider {
  return printerProvider(data?.printerProvider ?? '') ?? PRINTER_PROVIDERS[DEFAULT_PRINTER_PROVIDER];
}
