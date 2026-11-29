// ---------------------------------------------------------------------------
// Token verification
// ---------------------------------------------------------------------------

var TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
var VALID_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

function sha256Hex(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var byte = (bytes[i] + 256) % 256;
    hex += (byte < 16 ? '0' : '') + byte.toString(16);
  }
  return hex;
}

/** Verifies a Google ID token and returns the normalized email. Throws INVALID_TOKEN. */
function verifyIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string') throw accessError('INVALID_TOKEN');

  var clientId = requireProperty('GOOGLE_CLIENT_ID');
  var cacheKey = CACHE_KEYS.tokenPrefix + sha256Hex(idToken);
  var cached = cacheGetJson(cacheKey);
  if (cached && cached.email && cached.exp * 1000 > Date.now()) return cached.email;

  var response = UrlFetchApp.fetch(TOKENINFO_URL + encodeURIComponent(idToken), {
    method: 'get',
    muteHttpExceptions: true,
  });
  if (response.getResponseCode() !== 200) throw accessError('INVALID_TOKEN');

  var info;
  try {
    info = JSON.parse(response.getContentText());
  } catch (error) {
    throw accessError('INVALID_TOKEN');
  }

  var exp = Number(info.exp);
  var emailVerified = info.email_verified === true || info.email_verified === 'true';
  var email = normalizeEmail(info.email);
  var valid =
    info.aud === clientId &&
    VALID_ISSUERS.indexOf(info.iss) !== -1 &&
    emailVerified &&
    !!email &&
    isFinite(exp) &&
    exp * 1000 > Date.now();
  if (!valid) throw accessError('INVALID_TOKEN');

  var remaining = Math.floor(exp - Date.now() / 1000);
  var ttl = Math.min(TOKEN_CACHE_MAX_SECONDS, remaining);
  if (ttl > 0) cachePutJson(cacheKey, { email: email, exp: exp }, ttl);
  return email;
}
