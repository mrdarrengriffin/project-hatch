/**
 * Every pop-up opens at its top, whatever was scrolled in it last time (one dialog is often reused for different items).
 * Done as it opens, before the browser paints it, so nothing jumps: a closed dialog can't be scrolled, and browsers
 * remember where it was.
 */
new MutationObserver((changes) => {
  for (const { target } of changes) {
    if (!(target instanceof HTMLDialogElement) || !target.open) continue;
    for (const el of [target, ...target.querySelectorAll('*')]) if (el.scrollTop) el.scrollTop = 0;
  }
}).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });

export {};
