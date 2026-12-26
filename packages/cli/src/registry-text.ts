/**
 * A text of a registry (a deprecation message, an error) for a Markdown table cell of a report: one line, at most
 * 500 characters, and no HTML, link, image, code span or mention, so it can neither break the table nor hide what follows it, nor
 * notify anybody (plan 10i; the reports end up in a GitHub issue and a pull request).
 */
export function registryText(text: string | undefined): string {
  const line = (text ?? '').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/ {2,}/g, ' ').trim();
  const short = line.length > 500 ? `${line.slice(0, 499).trimEnd()}…` : line;
  return short.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\[/g, '&#91;').replace(/`/g, "'").replace(/@(?=[A-Za-z0-9])/g, '@\u200b');
}
