/**
 * JSON to embed in a page's `<script type="application/json">`. `<` is escaped, so text typed by people (a dish name, a
 * translation) can't close the tag early with `</script>` (#47, B3).
 */
export const jsonForScript = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
