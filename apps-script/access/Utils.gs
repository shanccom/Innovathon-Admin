// ---------------------------------------------------------------------------
// Pure helpers (ported from module-access.model.ts)
// ---------------------------------------------------------------------------

/**
 * Lowercases, trims, collapses whitespace and strips accents. Additionally
 * unifies dash variants (en/em dash, minus, etc.) so form titles typed with
 * different dashes still match.
 */
function normalizeHeader(value) {
  return String(value === null || value === undefined ? '' : value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‐-―−﹘﹣－]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Strict truthiness for sheet cells: only explicit "yes" values count. */
function isTruthyCell(value) {
  if (value === true) return true;
  if (typeof value === 'number') return value === 1;
  if (typeof value !== 'string') return false;
  return TRUTHY_VALUES.indexOf(normalizeHeader(value)) !== -1;
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function columnIndex(headers, name) {
  var target = normalizeHeader(name);
  for (var i = 0; i < headers.length; i++) {
    if (normalizeHeader(headers[i]) === target) return i;
  }
  return -1;
}

function cellAt(row, index) {
  return index >= 0 && index < row.length ? row[index] : undefined;
}

/** Splits a file-upload cell (comma-separated Drive URLs) into clean URLs. */
function splitFileCell(value) {
  if (value === null || value === undefined) return [];
  var parts = String(value).split(',');
  var urls = [];
  for (var i = 0; i < parts.length; i++) {
    var url = parts[i].trim();
    if (url) urls.push(url);
  }
  return urls;
}

function toIsoString(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? '' : value.toISOString();
  if (value === null || value === undefined || value === '') return '';
  var parsed = new Date(value);
  return isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

// ---------------------------------------------------------------------------
// Cache helpers (cache failures never break a request)
// ---------------------------------------------------------------------------

function cacheGetJson(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function cachePutJson(key, value, seconds) {
  try {
    CacheService.getScriptCache().put(key, JSON.stringify(value), seconds);
  } catch (error) {
    // Values over 100KB or transient cache errors: skip caching.
  }
}

function cacheRemove(key) {
  try {
    CacheService.getScriptCache().remove(key);
  } catch (error) {
    // ignore
  }
}
