const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)
export const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()
