import { describe, expect, it } from 'vitest';
import { jsonForScript } from './json-script';

describe('jsonForScript', () => {
  it("can't close the script tag, and reads back the same", () => {
    const v = { name: 'Fries</script><script>alert(1)</script>' };
    const out = jsonForScript(v);
    expect(out).not.toContain('</script>');
    expect(JSON.parse(out)).toEqual(v);
  });
});
