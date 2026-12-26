/**
 * Decode HTML entities to plain text
 * Handles entities created by validator.escape() on the backend
 */
export function decodeHtmlEntities(text) {
  if (!text || typeof text !== 'string') return text;
  
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&#x5C;/g, '\\')
    .replace(/&#96;/g, '`')
    .replace(/&amp;/g, '&'); // last, or text that contains an entity decodes twice
}
