const INVISIBLE_EDGE_RE =
  /^[\s\p{Cf}\u0000-\u001F\u007F-\u009F\u00AD\u034F\u115F\u1160\u180E\u2800\u3164\uFE00-\uFE0F\uFFA0]+|[\s\p{Cf}\u0000-\u001F\u007F-\u009F\u00AD\u034F\u115F\u1160\u180E\u2800\u3164\uFE00-\uFE0F\uFFA0]+$/gu;
const INVISIBLE_ALL_RE =
  /[\s\p{Cf}\u0000-\u001F\u007F-\u009F\u00AD\u034F\u115F\u1160\u180E\u2800\u3164\uFE00-\uFE0F\uFFA0]+/gu;

export function stripInvisibleEdges(value: string): string {
  return value.replace(INVISIBLE_EDGE_RE, "");
}

export function hasVisibleText(value: string): boolean {
  const visible = value.replace(INVISIBLE_ALL_RE, "");
  return /[^\p{M}]/u.test(visible);
}
