/**
 * Cikify Server — Static PWA Host, Scraped Catalog API, Live YouTube Search,
 * Lyrics Resolver, and Real-Time Cross-Device Sync (Cikify Connect for iPhone & Multi-Device).
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import dns from 'node:dns/promises';
import { fileURLToPath } from 'node:url';

const YT_SCRAPE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

function extractVideoRenderers(obj, out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if (obj.videoRenderer && obj.videoRenderer.videoId) {
    out.push(obj.videoRenderer);
    return out;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) extractVideoRenderers(item, out);
  } else {
    for (const key of Object.keys(obj)) {
      extractVideoRenderers(obj[key], out);
    }
  }
  return out;
}

async function scrapeYouTubeQuery(query, attempt = 1) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, { headers: YT_SCRAPE_HEADERS, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const marker = 'var ytInitialData = ';
    const idx = html.indexOf(marker);
    if (idx < 0) return [];
    const start = idx + marker.length;
    const end = html.indexOf(';</script>', start);
    if (end < 0) return [];
    const data = JSON.parse(html.slice(start, end));
    return extractVideoRenderers(data);
  } catch (err) {
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 500));
      return scrapeYouTubeQuery(query, attempt + 1);
    }
    return [];
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const CWD_PUBLIC_DIR = path.join(process.cwd(), 'public');
const CATALOG_PATH = path.join(__dirname, 'data', 'catalog.json');
const AUDIO_LIB_PATH = path.join(__dirname, 'data', 'audio-library.json');
const PUBLIC_AUDIO_LIB_PATH = path.join(__dirname, 'public', 'data', 'audio-library.json');
const USER_PLAYLISTS_PATH = path.join(__dirname, 'data', 'user-playlists.json');
const PUBLIC_USER_PLAYLISTS_PATH = path.join(__dirname, 'public', 'data', 'user-playlists.json');
const AUDIO_UPLOAD_DIR = path.join(__dirname, 'uploads', 'audio');
const PORT = parseInt(process.env.PORT || '3000', 10);

async function readFirstExisting(paths) {
  for (const p of paths) {
    try {
      return await fs.readFile(p);
    } catch {
      // try next candidate
    }
  }
  return null;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.mp4': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
};

// Connected devices map: deviceId -> { id, name, type, userAgent, res, lastSeen }
const connectedDevices = new Map();

// Shared cross-device playback session state (with monotonic revision to prevent seek/track ping-pong)
const sessionState = {
  revision: 0,
  lastSenderId: null,
  activeDeviceId: null,
  activeDeviceName: null,
  activeDeviceType: null,
  track: null,
  queue: [],
  queueIndex: -1,
  contextName: 'Beranjak Dewasa Radio',
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 85,
  updatedAt: Date.now(),
};

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const addresses = [];
  for (const [iface, list] of Object.entries(nets)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        const score =
          /wi-fi|wlan|wireless|ethernet/i.test(iface) && info.address.startsWith('192.168.')
            ? 3
            : info.address.startsWith('192.168.')
            ? 2
            : info.address.startsWith('10.')
            ? 1
            : 0;
        addresses.push({ iface, address: info.address, score });
      }
    }
  }
  addresses.sort((a, b) => b.score - a.score);
  return addresses;
}

const RAW_IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

function buildLanUrls(primaryIp) {
  const safeIp = primaryIp || 'localhost';
  const mdnsHost = `${os.hostname()}.local`;
  const mdnsUrl = `http://${mdnsHost}:${PORT}`;
  const rawIpUrl = `http://${safeIp}:${PORT}`;
  // YouTube blocks Error 150 when HTTP Referer is a raw private IP (e.g. 192.168.1.15).
  // Using a valid DNS hostname resolving to the exact same LAN IP (sslip.io / .local) fixes Error 150 on iPhone!
  const sslipHost = RAW_IPV4_RE.test(safeIp) ? `${safeIp.replace(/\./g, '-')}.sslip.io` : safeIp;
  const sslipUrl = `http://${sslipHost}:${PORT}`;
  return { primaryIp: safeIp, sslipHost, sslipUrl, mdnsHost, mdnsUrl, rawIpUrl };
}

let cachedPreferredLanUrl = null;
async function resolvePreferredLanInfo() {
  const lans = getLanAddresses();
  const primaryIp = lans[0]?.address || 'localhost';
  const info = buildLanUrls(primaryIp);
  if (!RAW_IPV4_RE.test(primaryIp)) {
    return { ...info, lanUrl: info.rawIpUrl, addresses: lans };
  }
  if (!cachedPreferredLanUrl) {
    try {
      const look = await dns.lookup(info.sslipHost);
      cachedPreferredLanUrl = look?.address === primaryIp ? info.sslipUrl : info.mdnsUrl;
    } catch {
      cachedPreferredLanUrl = info.mdnsUrl;
    }
  }
  return { ...info, lanUrl: cachedPreferredLanUrl, addresses: lans };
}

function getDeviceListSnapshot() {
  return Array.from(connectedDevices.values()).map((d) => ({
    id: d.id,
    name: d.name,
    type: d.type,
    connectedAt: d.connectedAt,
    isActive: d.id === sessionState.activeDeviceId,
  }));
}

function broadcastEvent(eventName, payload) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [id, client] of connectedDevices.entries()) {
    try {
      client.res.write(data);
    } catch {
      connectedDevices.delete(id);
    }
  }
}

function broadcastSession() {
  broadcastEvent('sync', {
    devices: getDeviceListSnapshot(),
    session: sessionState,
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function parseDurationToSeconds(text) {
  if (!text || typeof text !== 'string') return 0;
  const parts = text.trim().replace(/\./g, ':').split(':').map(Number);
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function guessGenre(title, artist) {
  const hay = `${title} ${artist}`.toLowerCase();
  if (/(reggae|bob marley|ub40|steven|tony q|souljah|shaggydog|dhyo haw|momonon)/.test(hay)) {
    return { genre: 'Reggae', subGenre: 'Reggae Vibes' };
  }
  if (/(dewa\s*19|rock|queen|coldplay|oasis)/.test(hay)) {
    return { genre: 'Pop Rock', subGenre: 'Pop Rock' };
  }
  if (/(billie eilish|the weeknd|sza|frank ocean)/.test(hay)) {
    return { genre: 'Alt-Pop & R&B', subGenre: 'Alt-Pop' };
  }
  if (/(nadin amizah|feby putri|hindia|payung teduh|banda neira|raavfy|fourtwnty|feast)/.test(hay)) {
    return { genre: 'Indie & Folk', subGenre: 'Indie Nusantara' };
  }
  if (/(bernadya|idgitaf|sal priadi|hivi|umay shahab|tulus|mahalini|tiara andini|juicy luicy)/.test(hay)) {
    return { genre: 'Pop Indonesia', subGenre: 'Pop Indonesia' };
  }
  return { genre: 'Pop Internasional', subGenre: 'YouTube Live' };
}

function extractMatchingLyricSnippet(lyricsText, query) {
  if (!lyricsText) return '';
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const lines = lyricsText
    .replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return '';

  let bestLine = '';
  let bestScore = 0;
  for (const line of lines) {
    const low = line.toLowerCase();
    let score = 0;
    if (low.includes(query.toLowerCase().trim())) score += 10;
    for (const w of words) {
      if (low.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestLine = line;
    }
  }
  return bestScore > 0 ? bestLine : lines[0];
}

const OFFICIAL_CHANNEL_REGEX =
  /(vevo|- topic|official|records|music|musica|trinity optima|sony|warner|universal|hits records|aquarius|juni records|sun eater|demajors|nagaswara|pelangi|gp records|dc production|rc music|smtown|hybe|jyp|yg entertainment|88rising|atlantic|republic|interscope|columbia|island records|capitol|def jam|bighit)/i;

const COVER_REGEX =
  /\b(cover|covered by|acoustic cover|piano cover|guitar cover|fingerstyle|tribute|reprise by|sung by|versi cover|versi jawa|coveran|pengamen|jazz project|by [a-z0-9 ]+ cover)\b/i;

function normalizeSongPart(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(official|music|video|audio|lyric|lyrics|lirik|mv|hd|4k|remastered|live|version|feat|ft|the)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

function canonicalSearchKey(title, artist) {
  const t = normalizeSongPart(title).slice(0, 18);
  const a = normalizeSongPart(String(artist || '').split(/,|&|\bx\b|feat|ft\./i)[0]).slice(0, 18);
  return [a, t].sort().join('::');
}

function classifyVersionType(rawTitle, channelName, artist, vr = null) {
  const hay = `${rawTitle} ${channelName}`;
  if (COVER_REGEX.test(hay)) {
    return { versionType: 'cover', isOriginal: false, authorityScore: 10 };
  }
  const badges = vr?.ownerBadges || [];
  const hasOfficialBadge = badges.some((b) => {
    const style = b?.metadataBadgeRenderer?.style || '';
    const tip = b?.metadataBadgeRenderer?.tooltip || '';
    return style.includes('VERIFIED') || style.includes('OFFICIAL_ARTIST') || /official artist|verified/i.test(tip);
  });
  const isTopicOrVevo = /vevo$|-\s*topic$/i.test(channelName || '');
  const artistToken = normalizeSongPart(artist).slice(0, 8);
  const channelMatchesArtist = artistToken.length >= 3 && normalizeSongPart(channelName).includes(artistToken);
  const isOfficialLabel = OFFICIAL_CHANNEL_REGEX.test(channelName || '');

  let score = 0;
  if (hasOfficialBadge) score += 50;
  if (isTopicOrVevo) score += 45;
  if (channelMatchesArtist) score += 40;
  if (isOfficialLabel) score += 25;
  if (/\bofficial\b/i.test(rawTitle)) score += 15;

  // If title explicitly says "by <someone else>" or channel is clearly a cover channel
  if (/(cover|fingerstyle|acoustic session by|karaoke)/i.test(channelName || '')) {
    return { versionType: 'cover', isOriginal: false, authorityScore: 5 };
  }

  const isOriginal = score >= 25;
  return {
    versionType: isOriginal ? 'original' : 'cover',
    isOriginal,
    authorityScore: score,
  };
}

function buildTrackFromRenderer(vr, fallbackArtist = '', fallbackTitle = '') {
  const videoId = vr.videoId;
  if (!videoId) return null;
  const rawTitle = vr.title?.runs?.map((r) => r.text).join('') || vr.title?.simpleText || '';
  const durationText = vr.lengthText?.simpleText || '';
  const durationSec = parseDurationToSeconds(durationText);
  if (!rawTitle || durationSec < 60 || durationSec > 620) return null;
  if (/\b(karaoke|instrumental only|1 hour|1 jam|full album|nonstop|reaction|tutorial|chord|shorts)\b/i.test(rawTitle)) {
    return null;
  }

  const channelName =
    vr.ownerText?.runs?.[0]?.text || vr.longBylineText?.runs?.[0]?.text || 'YouTube';
  let title = rawTitle
    .replace(/\s*\((official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|lirik|mv|audio|hd|4k)[^)]*\)/gi, '')
    .replace(/\s*\[(official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|lirik|mv|audio)[^\]]*\]/gi, '')
    .replace(/\s*\|\s*(official.*|lirik.*|lyrics.*)$/i, '')
    .trim();
  let artist = channelName.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();

  const parts = title.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    const left = parts[0].trim();
    const right = parts.slice(1).join(' - ').trim();
    const chNorm = normalizeSongPart(artist);
    const leftNorm = normalizeSongPart(left);
    const rightNorm = normalizeSongPart(right);
    if (chNorm && rightNorm && (rightNorm.includes(chNorm.slice(0, 6)) || chNorm.includes(rightNorm.slice(0, 6))) && !leftNorm.includes(chNorm.slice(0, 6))) {
      artist = right;
      title = left;
    } else if (left.length <= 44 && right.length >= 2) {
      artist = left;
      title = right;
    }
  }

  if (fallbackTitle) title = fallbackTitle;
  if (fallbackArtist) artist = fallbackArtist;

  const viewsText = vr.shortViewCountText?.simpleText || 'YouTube';
  const qualified = guessGenre(title, artist);
  const auth = classifyVersionType(rawTitle, channelName, artist, vr);

  return {
    id: `yt_${videoId}`,
    videoId,
    title: title || rawTitle,
    artist: artist || 'YouTube Artist',
    primaryArtist: (artist || '').split(/,|ft\.|feat\.|&/i)[0].trim(),
    channel: channelName,
    genre: qualified.genre,
    subGenre: qualified.subGenre,
    duration: durationText,
    durationSec,
    views: 0,
    viewsText,
    publishedText: vr.publishedTimeText?.simpleText || 'YouTube',
    viral: false,
    isOriginal: auth.isOriginal,
    versionType: auth.versionType,
    authorityScore: auth.authorityScore,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

async function handleSuggestSearch(query, res) {
  const clean = (query || '').trim();
  if (clean.length < 2) {
    return sendJson(res, 200, { query: clean, lyricSuggestions: [] });
  }

  let localTracks = [];
  try {
    const raw = await fs.readFile(CATALOG_PATH, 'utf8');
    localTracks = JSON.parse(raw).tracks || [];
  } catch {}

  try {
    const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(clean)}`, {
      headers: { 'User-Agent': 'CikifyMusicWeb/2.0' },
      signal: AbortSignal.timeout(3000),
    });
    const list = r.ok ? await r.json() : [];
    const seen = new Set();
    const lyricSuggestions = [];

    for (const hit of (Array.isArray(list) ? list : []).slice(0, 10)) {
      if (lyricSuggestions.length >= 5) break;
      const tName = (hit.trackName || '').trim();
      const aName = (hit.artistName || '').trim();
      if (!tName || !aName) continue;
      const key = canonicalSearchKey(tName, aName);
      if (seen.has(key)) continue;
      seen.add(key);

      const snippet = extractMatchingLyricSnippet(hit.plainLyrics || hit.syncedLyrics || '', clean);
      const localMatch = localTracks.find(
        (t) =>
          normalizeSongPart(t.title).includes(normalizeSongPart(tName).slice(0, 10)) &&
          normalizeSongPart(t.artist).includes(normalizeSongPart(aName).slice(0, 7))
      );

      lyricSuggestions.push({
        title: localMatch ? localMatch.title : tName,
        artist: localMatch ? localMatch.artist : aName,
        matchedLyric: snippet,
        localTrackId: localMatch ? localMatch.id : null,
        thumbnail: localMatch ? localMatch.thumbnail : null,
        versionType: 'original',
      });
    }

    // If LRCLIB didn't return enough lyric matches (common for Indonesian lyric phrases),
    // ask YouTube lyric index cleanly so typing any lyric snippet suggests the right original song!
    if (lyricSuggestions.length < 3 && clean.split(/\s+/).length >= 2 && clean.length >= 6) {
      const ytRenderers = await scrapeYouTubeQuery(`${clean} lirik official`).catch(() => []);
      for (const vr of ytRenderers) {
        if (lyricSuggestions.length >= 5) break;
        const built = buildTrackFromRenderer(vr);
        if (!built) continue;
        const key = canonicalSearchKey(built.title, built.artist);
        if (seen.has(key)) continue;
        seen.add(key);

        const localMatch = localTracks.find(
          (t) =>
            t.videoId === built.videoId ||
            (normalizeSongPart(t.title).includes(normalizeSongPart(built.title).slice(0, 10)) &&
              normalizeSongPart(t.artist).includes(normalizeSongPart(built.artist).slice(0, 7)))
        );

        lyricSuggestions.push({
          title: localMatch ? localMatch.title : built.title,
          artist: localMatch ? localMatch.artist : built.artist,
          matchedLyric: clean,
          localTrackId: localMatch ? localMatch.id : null,
          videoId: localMatch ? localMatch.videoId : built.videoId,
          thumbnail: localMatch ? localMatch.thumbnail : built.thumbnail,
          versionType: localMatch ? 'original' : built.versionType,
        });
      }
      // Always rank original artist suggestions above covers
      lyricSuggestions.sort((a, b) => (a.versionType === 'original' ? 0 : 1) - (b.versionType === 'original' ? 0 : 1));
    }

    return sendJson(res, 200, { query: clean, lyricSuggestions });
  } catch {
    return sendJson(res, 200, { query: clean, lyricSuggestions: [] });
  }
}

async function handleSmartSearch(query, res) {
  const clean = (query || '').trim();
  if (clean.length < 2) {
    return sendJson(res, 200, { query: clean, lyricMatches: [], youtubeTracks: [] });
  }

  // Load current catalog for instant match
  let localTracks = [];
  try {
    const raw = await fs.readFile(CATALOG_PATH, 'utf8');
    localTracks = JSON.parse(raw).tracks || [];
  } catch {}

  const [lrcHits, ytDirect, ytLyricSearch] = await Promise.all([
    // 1. LRCLIB full-text lyric & title search
    fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(clean)}`, {
      headers: { 'User-Agent': 'CikifyMusicWeb/2.0' },
      signal: AbortSignal.timeout(4500),
    })
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),

    // 2. Direct YouTube search (join spaced romaji syllables like "shi ra" -> "shira" when short syllables)
    scrapeYouTubeQuery(
      /^[a-z]{1,3}(\s+[a-z]{1,3}){1,4}$/i.test(clean)
        ? `${clean.replace(/\s+/g, '')} japanese song official`
        : `${clean} official audio`
    ).catch(() => []),

    // 3. YouTube lyric-phrase search (great for Indonesian & Romaji Japanese lyric fragments!)
    clean.split(/\s+/).length >= 3
      ? scrapeYouTubeQuery(`${clean} lirik lagu`).catch(() => [])
      : Promise.resolve([]),
  ]);

  // Process LRCLIB lyric matches -> pair with local catalog or resolve YouTube videoId
  const lyricMatches = [];
  const seenLyricKeys = new Set();
  const topLrc = (Array.isArray(lrcHits) ? lrcHits : []).slice(0, 6);

  for (const hit of topLrc) {
    const tName = (hit.trackName || '').trim();
    const aName = (hit.artistName || '').trim();
    if (!tName || !aName) continue;
    const key = `${aName.toLowerCase()}::${tName.toLowerCase()}`;
    if (seenLyricKeys.has(key)) continue;
    seenLyricKeys.add(key);

    const snippet = extractMatchingLyricSnippet(hit.plainLyrics || hit.syncedLyrics || '', clean);
    const localHit = localTracks.find(
      (t) =>
        t.title.toLowerCase().includes(tName.toLowerCase().slice(0, 14)) &&
        t.artist.toLowerCase().includes(aName.toLowerCase().split(/[&,]/)[0].trim().slice(0, 10))
    );

    if (localHit) {
      lyricMatches.push({
        ...localHit,
        matchedLyric: snippet,
        matchSource: 'Identifikasi Lirik',
      });
    } else if (lyricMatches.length < 4) {
      try {
        const resolved = await scrapeYouTubeQuery(`${aName} ${tName} official audio`);
        const firstGood = resolved.map((vr) => buildTrackFromRenderer(vr, aName, tName)).find(Boolean);
        if (firstGood) {
          lyricMatches.push({
            ...firstGood,
            matchedLyric: snippet,
            matchSource: 'Identifikasi Lirik',
          });
        }
      } catch {}
    }
  }

  // Merge YouTube lyric-search hits if user typed a phrase (>= 3 words), deduplicated & original-first
  const seenYtKeys = new Set(lyricMatches.map((t) => canonicalSearchKey(t.title, t.artist)));
  for (const vr of ytLyricSearch) {
    if (lyricMatches.length >= 6) break;
    const built = buildTrackFromRenderer(vr);
    if (!built) continue;
    const key = canonicalSearchKey(built.title, built.artist);
    if (seenYtKeys.has(key)) continue;
    seenYtKeys.add(key);
    lyricMatches.push({
      ...built,
      matchedLyric: clean,
      matchSource: built.isOriginal ? 'Penyanyi Asli · Lirik' : 'Cover · Lirik',
    });
  }

  // Sort lyric matches: original artists first
  lyricMatches.sort((a, b) => (b.isOriginal ? 1 : 0) - (a.isOriginal ? 1 : 0));

  // Direct YouTube tracks: strictly deduplicated per (artist, title, versionType) & original-first!
  const directByKey = new Map();
  for (const vr of ytDirect) {
    const built = buildTrackFromRenderer(vr);
    if (!built) continue;
    // Allow at most 1 original + 1 cover for the same song, never duplicate identical videos
    const dedupeKey = `${canonicalSearchKey(built.title, built.artist)}::${built.versionType}`;
    const existing = directByKey.get(dedupeKey);
    if (!existing || (built.authorityScore || 0) > (existing.authorityScore || 0)) {
      directByKey.set(dedupeKey, built);
    }
  }
  const youtubeTracks = Array.from(directByKey.values())
    .sort((a, b) => (b.isOriginal ? 1 : 0) - (a.isOriginal ? 1 : 0) || (b.authorityScore || 0) - (a.authorityScore || 0))
    .slice(0, 16);

  return sendJson(res, 200, { query: clean, lyricMatches, youtubeTracks });
}

async function handleLiveYouTubeSearch(query, res) {
  if (!query || query.trim().length < 2) {
    return sendJson(res, 200, { tracks: [] });
  }
  try {
    const renderers = await scrapeYouTubeQuery(`${query.trim()} official audio`);
    const tracks = [];
    const seen = new Set();

    for (const vr of renderers) {
      if (tracks.length >= 16) break;
      const videoId = vr.videoId;
      if (!videoId || seen.has(videoId)) continue;
      const rawTitle = vr.title?.runs?.map((r) => r.text).join('') || vr.title?.simpleText || '';
      const durationText = vr.lengthText?.simpleText || '';
      const durationSec = parseDurationToSeconds(durationText);
      if (!rawTitle || durationSec < 60 || durationSec > 600) continue;

      const channelName =
        vr.ownerText?.runs?.[0]?.text || vr.longBylineText?.runs?.[0]?.text || 'YouTube';
      let title = rawTitle
        .replace(/\s*\((official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|lirik|mv|audio)[^)]*\)/gi, '')
        .replace(/\s*\[(official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|lirik|mv|audio)[^\]]*\]/gi, '')
        .trim();
      let artist = channelName.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();

      const parts = title.split(/\s+[-–—]\s+/);
      if (parts.length >= 2 && parts[0].length <= 42) {
        artist = parts[0].trim();
        title = parts.slice(1).join(' - ').trim();
      }

      const viewsText = vr.shortViewCountText?.simpleText || 'YouTube';
      const qualified = guessGenre(title, artist);
      seen.add(videoId);

      tracks.push({
        id: `yt_${videoId}`,
        videoId,
        title: title || rawTitle,
        artist: artist || 'YouTube Artist',
        primaryArtist: artist.split(/,|ft\.|feat\.|&/i)[0].trim(),
        channel: channelName,
        genre: qualified.genre,
        subGenre: qualified.subGenre,
        duration: durationText,
        durationSec,
        views: 0,
        viewsText,
        publishedText: vr.publishedTimeText?.simpleText || 'YouTube',
        viral: false,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        accent: '#6D28D9',
        youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      });
    }

    return sendJson(res, 200, { query, tracks });
  } catch (err) {
    return sendJson(res, 502, { error: 'Gagal mencari di YouTube', detail: err.message });
  }
}

async function handleEmbedFallback(artist, title, excludeVideoId, res) {
  if (!title) return sendJson(res, 200, { found: false });
  try {
    const query = `${artist || ''} ${title} official audio topic`.trim();
    const renderers = await scrapeYouTubeQuery(query);
    for (const vr of renderers) {
      if (!vr.videoId || vr.videoId === excludeVideoId) continue;
      const built = buildTrackFromRenderer(vr, artist, title);
      if (!built) continue;
      // Prefer "- Topic" or official audio channels which rarely block mobile embeds
      if (/-\s*topic$|official/i.test(built.channel || '') || built.isOriginal) {
        return sendJson(res, 200, { found: true, videoId: built.videoId, track: built });
      }
    }
    return sendJson(res, 200, { found: false });
  } catch {
    return sendJson(res, 200, { found: false });
  }
}

function cleanTitleForLyrics(rawTitle, rawArtist) {
  let t = String(rawTitle || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/【[^】]*】/g, ' ')
    .replace(/\|.*$/g, ' ')
    .replace(/\/\/.*$/g, ' ')
    .replace(/\b(official\s*(4k\s*)?(remastered\s*)?(music\s*|lyric\s*|lyrics\s*|audio\s*)?(video|mv|audio)|lyric\s*video|lirik\s*lagu|music\s*video|remastered|4k|hd|hq)\b.*$/gi, ' ')
    .replace(/\b(feat\.?|ft\.?|featuring)\b.*$/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip redundant leading "Artist - Song" prefix (e.g. "Dewa - Pupus", "Dewa 19 - Risalah Hati")
  const dashMatch = t.match(/^([^-–—]{2,36})\s+[-–—]\s+(.{2,})$/);
  if (dashMatch) {
    const leftNorm = normalizeSongPart(dashMatch[1]);
    const artNorm = normalizeSongPart(rawArtist || '');
    if (
      leftNorm &&
      artNorm &&
      (artNorm.includes(leftNorm) || leftNorm.includes(artNorm.split(' ')[0]))
    ) {
      t = dashMatch[2].trim();
    }
  }
  return t.replace(/^[-–—:\s]+|[-–—:\s]+$/g, '').trim();
}

function cleanArtistForLyrics(rawArtist) {
  const coverOriginMatch = String(rawArtist || '').match(/\(Cover\s*[·-]\s*([^)]+)\)/i);
  const base = coverOriginMatch ? coverOriginMatch[1] : String(rawArtist || '');
  return base
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/,|ft\.|feat\.|featuring|&|\bx\b/i)[0]
    .replace(/\b(official|vevo|topic|lyric|lyrics|lirik|music|channel|records|entertainment|tv|id|indonesia)\b/gi, ' ')
    .replace(/\s*-\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlapRatio(a, b) {
  const tokA = normalizeSongPart(a).split(' ').filter((w) => w.length >= 2);
  const tokB = new Set(normalizeSongPart(b).split(' ').filter((w) => w.length >= 2));
  if (!tokA.length || !tokB.size) return 0;
  let hits = 0;
  for (const w of tokA) {
    if (tokB.has(w)) hits++;
  }
  return hits / tokA.length;
}

async function handleLyricsLookup(artist, title, targetDurationSec, res) {
  if (!title) return sendJson(res, 200, { found: false, plainLyrics: '', syncedLyrics: '' });
  try {
    const cleanArtist = cleanArtistForLyrics(artist);
    const cleanTitle = cleanTitleForLyrics(title, cleanArtist || artist);
    const altArtist = cleanArtist.replace(/\s+\d+$/, '').trim(); // e.g. "Dewa 19" -> "Dewa"
    const targetDur = Number(targetDurationSec) || 0;
    const rawTitleLower = String(title || '').toLowerCase();
    const wantsSpecial = /\b(remix|slowed|sped up|acoustic|akustik|live|karaoke|cover|instrumental)\b/i.test(rawTitleLower);

    const fetchLrc = async (url) => {
      try {
        const r = await fetch(url, {
          headers: { 'User-Agent': 'CikifyMusicWeb/3.0' },
          signal: AbortSignal.timeout(5500),
        });
        if (!r.ok) return [];
        const data = await r.json();
        return Array.isArray(data) ? data : data ? [data] : [];
      } catch {
        return [];
      }
    };

    // Multi-tier LRCLIB cascade with deduplication
    const seenIds = new Set();
    const collected = [];
    const addResults = (arr) => {
      for (const it of arr || []) {
        if (!it || (!it.syncedLyrics && !it.plainLyrics)) continue;
        if (it.duration && it.duration < 45) continue;
        const key = it.id || `${it.artistName}::${it.trackName}::${it.duration}`;
        if (seenIds.has(key)) continue;
        seenIds.add(key);
        collected.push(it);
      }
    };

    if (cleanTitle && cleanArtist) {
      addResults(
        await fetchLrc(
          `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`
        )
      );
    }
    if (!collected.length && cleanTitle && altArtist && altArtist !== cleanArtist) {
      addResults(
        await fetchLrc(
          `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(altArtist)}`
        )
      );
    }
    if (!collected.length && cleanTitle.length >= 2) {
      addResults(
        await fetchLrc(`https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}`)
      );
    }
    if (!collected.length && cleanTitle.length >= 3) {
      addResults(
        await fetchLrc(`https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}`)
      );
    }

    const normTitle = normalizeSongPart(cleanTitle);
    const normArtist = normalizeSongPart(cleanArtist);
    const normAltArtist = normalizeSongPart(altArtist);

    // STRICT VERIFICATION GATE: reject unrelated songs so lyrics NEVER mismatch the music!
    const verified = collected.filter((it) => {
      const candTitle = normalizeSongPart(it.trackName || '');
      const candArtist = normalizeSongPart(it.artistName || '');
      const titleExact = candTitle === normTitle || candTitle.includes(normTitle) || normTitle.includes(candTitle);
      const titleSim = Math.max(tokenOverlapRatio(cleanTitle, it.trackName || ''), tokenOverlapRatio(it.trackName || '', cleanTitle));
      if (!titleExact && titleSim < 0.6) return false;

      if (normArtist) {
        const artistTokens = normArtist.split(' ').filter((w) => w.length >= 2);
        const altTokens = normAltArtist.split(' ').filter((w) => w.length >= 2);
        const artistMatch =
          candArtist.includes(normArtist) ||
          normArtist.includes(candArtist) ||
          (normAltArtist && (candArtist.includes(normAltArtist) || normAltArtist.includes(candArtist))) ||
          artistTokens.some((w) => candArtist.includes(w)) ||
          altTokens.some((w) => candArtist.includes(w));
        if (!artistMatch) return false;
      }
      return true;
    });

    if (verified.length) {
      verified.sort((a, b) => {
        const scoreItem = (it) => {
          let s = 0;
          const candTitle = normalizeSongPart(it.trackName || '');
          const candArtist = normalizeSongPart(it.artistName || '');
          const candRaw = `${it.trackName || ''} ${it.albumName || ''}`.toLowerCase();

          if (it.syncedLyrics) s += 1500;
          if (candTitle === normTitle) s += 650;
          else if (candTitle.startsWith(normTitle)) s += 350;
          if (normArtist && (candArtist === normArtist || candArtist === normAltArtist)) s += 450;
          else if (normArtist && candArtist.includes(normAltArtist || normArtist)) s += 260;

          if (!wantsSpecial && /\b(remix|slowed|sped up|karaoke|instrumental|live|cover)\b/i.test(candRaw)) {
            s -= 900;
          }

          if (targetDur > 30 && it.duration > 30) {
            const diff = Math.abs(it.duration - targetDur);
            if (diff <= 4) s += 320;
            s -= diff * 14;
          }
          return s;
        };
        return scoreItem(b) - scoreItem(a);
      });

      const best = verified[0];
      return sendJson(res, 200, {
        found: true,
        trackName: best.trackName,
        artistName: best.artistName,
        lrcDuration: best.duration || 0,
        plainLyrics: best.plainLyrics || '',
        syncedLyrics: best.syncedLyrics || '',
      });
    }

    // Secondary backup: lyrics.ovh (plain lyrics when LRCLIB has no entry)
    if (cleanArtist && cleanTitle) {
      try {
        const ovh = await fetch(
          `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (ovh.ok) {
          const ovhData = await ovh.json();
          if (ovhData?.lyrics && ovhData.lyrics.trim().length > 30) {
            return sendJson(res, 200, {
              found: true,
              trackName: cleanTitle,
              artistName: cleanArtist,
              lrcDuration: targetDur,
              plainLyrics: ovhData.lyrics.trim(),
              syncedLyrics: '',
            });
          }
        }
      } catch {
        // ignore backup timeout
      }
    }

    return sendJson(res, 200, { found: false, plainLyrics: '', syncedLyrics: '' });
  } catch {
    return sendJson(res, 200, { found: false, plainLyrics: '', syncedLyrics: '' });
  }
}

async function readAudioLibrary() {
  const buf = await readFirstExisting([
    AUDIO_LIB_PATH,
    PUBLIC_AUDIO_LIB_PATH,
    path.join(process.cwd(), 'data', 'audio-library.json'),
    path.join(CWD_PUBLIC_DIR, 'data', 'audio-library.json'),
  ]);
  if (!buf) return [];
  try {
    const parsed = JSON.parse(buf.toString('utf8'));
    return Array.isArray(parsed.tracks) ? parsed.tracks : [];
  } catch {
    return [];
  }
}

async function saveAudioLibrary(tracks) {
  await fs.mkdir(path.dirname(AUDIO_LIB_PATH), { recursive: true });
  await fs.mkdir(path.dirname(PUBLIC_AUDIO_LIB_PATH), { recursive: true });
  const payload = JSON.stringify({ updatedAt: new Date().toISOString(), tracks }, null, 2);
  await fs.writeFile(AUDIO_LIB_PATH, payload, 'utf8');
  await fs.writeFile(PUBLIC_AUDIO_LIB_PATH, payload, 'utf8');
}

async function handleAudioUpload(req, res) {
  const MAX_BYTES = 35 * 1024 * 1024; // 35 MB max per audio file
  try {
    const contentType = (req.headers['content-type'] || '').toLowerCase();

    // Mode A: External Cloud Direct Audio URL (e.g. GitHub Releases, Cloudflare R2, Supabase)
    if (contentType.includes('application/json')) {
      const body = await readJsonBody(req);
      const audioUrl = String(body.audioUrl || '').trim();
      if (!/^https?:\/\/.+/i.test(audioUrl)) {
        return sendJson(res, 400, { error: 'Masukkan URL audio langsung yang valid (https://... .mp3 / .m4a).' });
      }
      const title = String(body.title || 'Audio Stream').trim().slice(0, 100);
      const artist = String(body.artist || 'Koleksi Pribadi').trim().slice(0, 80);
      const genre = String(body.genre || 'Pop Indonesia').trim();
      const coverUrl = /^https?:\/\/.+/.test(String(body.coverUrl || ''))
        ? String(body.coverUrl).trim()
        : '/assets/cikify-logo.png';

      const id = `audio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const track = {
        id,
        streamType: 'audio',
        audioUrl,
        title,
        artist,
        primaryArtist: artist.split(/,|ft\.|feat\.|&/i)[0].trim(),
        originalArtist: artist.split(/,|ft\.|feat\.|&/i)[0].trim(),
        genre,
        subGenre: 'Background iOS Stream',
        duration: '',
        durationSec: 0,
        views: 0,
        viewsText: 'Background iOS',
        channel: 'Cloud Audio Stream',
        isOriginal: true,
        versionType: 'original',
        thumbnail: coverUrl,
        youtubeUrl: audioUrl,
        addedAt: new Date().toISOString(),
      };

      const tracks = await readAudioLibrary();
      tracks.unshift(track);
      await saveAudioLibrary(tracks);
      return sendJson(res, 201, { ok: true, track, tracks });
    }

    // Mode B: Raw binary MP3/M4A/AAC file upload stored on server (streamed via HTTP 206, 0 MB stored on iPhone!)
    const rawFileName = decodeURIComponent(String(req.headers['x-file-name'] || 'track.mp3'));
    const ext = path.extname(rawFileName).toLowerCase();
    const allowedExts = ['.mp3', '.m4a', '.aac', '.ogg', '.wav', '.mp4', '.flac'];
    if (!allowedExts.includes(ext)) {
      return sendJson(res, 400, { error: 'Format tidak didukung. Gunakan MP3, M4A, AAC, WAV, OGG, atau FLAC.' });
    }

    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > MAX_BYTES) {
        return sendJson(res, 413, { error: 'Ukuran file melebihi batas 35 MB.' });
      }
      chunks.push(chunk);
    }
    if (total === 0) {
      return sendJson(res, 400, { error: 'File audio kosong.' });
    }

    const baseSafe = path
      .basename(rawFileName, ext)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 48);
    const id = `audio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const storedFileName = `${id}_${baseSafe}${ext}`;

    await fs.mkdir(AUDIO_UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(AUDIO_UPLOAD_DIR, storedFileName), Buffer.concat(chunks));

    const defaultTitle = path.basename(rawFileName, ext).replace(/[_-]+/g, ' ').trim();
    const title = decodeURIComponent(String(req.headers['x-track-title'] || '')).trim() || defaultTitle || 'Audio Track';
    const artist = decodeURIComponent(String(req.headers['x-track-artist'] || '')).trim() || 'Koleksi Pribadi';
    const genre = decodeURIComponent(String(req.headers['x-track-genre'] || '')).trim() || 'Pop Indonesia';

    const track = {
      id,
      streamType: 'audio',
      fileName: storedFileName,
      audioUrl: `/api/audio/stream/${encodeURIComponent(storedFileName)}`,
      fileSizeBytes: total,
      title,
      artist,
      primaryArtist: artist.split(/,|ft\.|feat\.|&/i)[0].trim(),
      originalArtist: artist.split(/,|ft\.|feat\.|&/i)[0].trim(),
      genre,
      subGenre: 'Background iOS Stream',
      duration: '',
      durationSec: 0,
      views: 0,
      viewsText: `${(total / (1024 * 1024)).toFixed(1)} MB · Server`,
      channel: 'Server Audio Stream',
      isOriginal: true,
      versionType: 'original',
      thumbnail: '/assets/cikify-logo.png',
      youtubeUrl: '',
      addedAt: new Date().toISOString(),
    };

    const tracks = await readAudioLibrary();
    tracks.unshift(track);
    await saveAudioLibrary(tracks);
    return sendJson(res, 201, { ok: true, track, tracks });
  } catch (err) {
    return sendJson(res, 500, { error: 'Gagal menyimpan audio', detail: err.message });
  }
}

async function handleGithubAssetUpload(req, res) {
  const MAX_BYTES = 35 * 1024 * 1024;
  try {
    const token = String(req.headers['x-github-token'] || '').trim();
    const repo = String(req.headers['x-github-repo'] || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    const tag = String(req.headers['x-github-tag'] || 'audio-v1').trim().replace(/[^a-zA-Z0-9._-]/g, '') || 'audio-v1';

    if (!token) return sendJson(res, 400, { error: 'GitHub Personal Access Token wajib diisi.' });
    if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) return sendJson(res, 400, { error: 'Format repository harus username/nama-repo.' });

    const rawFileName = decodeURIComponent(String(req.headers['x-file-name'] || 'track.mp3'));
    const ext = path.extname(rawFileName).toLowerCase();
    const allowedExts = ['.mp3', '.m4a', '.aac', '.ogg', '.wav', '.mp4', '.flac'];
    if (!allowedExts.includes(ext)) {
      return sendJson(res, 400, { error: 'Format tidak didukung. Gunakan MP3, M4A, AAC, OGG, WAV, atau FLAC.' });
    }

    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > MAX_BYTES) return sendJson(res, 413, { error: 'Ukuran file melebihi batas 35 MB.' });
      chunks.push(chunk);
    }
    if (!total) return sendJson(res, 400, { error: 'File audio kosong.' });
    const fileBuffer = Buffer.concat(chunks);

    const title = decodeURIComponent(String(req.headers['x-track-title'] || '')).trim() || path.basename(rawFileName, ext);
    const artist = decodeURIComponent(String(req.headers['x-track-artist'] || '')).trim() || 'Koleksi Pribadi';
    const genre = decodeURIComponent(String(req.headers['x-track-genre'] || '')).trim() || 'Pop Indonesia';
    const thumb = decodeURIComponent(String(req.headers['x-track-thumb'] || '')).trim() || '/assets/cikify-logo.png';

    const safeAssetBase = `${artist} - ${title}`
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90) || path.basename(rawFileName, ext);
    const assetName = `${safeAssetBase}${ext}`;

    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CikifyMusicUploader/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    // 1. Find or create Release for tag
    let release = null;
    const tagRes = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`, {
      headers: ghHeaders,
    });
    if (tagRes.ok) {
      release = await tagRes.json();
    } else if (tagRes.status === 404) {
      const createRes = await fetch(`https://api.github.com/repos/${repo}/releases`, {
        method: 'POST',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tag_name: tag,
          name: `Cikify Audio (${tag})`,
          body: 'Koleksi audio Background iPhone & Dynamic Island yang diunggah dari Cikify.',
          draft: false,
          prerelease: false,
        }),
      });
      if (!createRes.ok) {
        const errTxt = await createRes.text();
        return sendJson(res, createRes.status, { error: `Gagal membuat Release GitHub: ${errTxt.slice(0, 160)}` });
      }
      release = await createRes.json();
    } else {
      const errTxt = await tagRes.text();
      return sendJson(res, tagRes.status, { error: `Akses GitHub ditolak (cek Token & izin Contents): ${errTxt.slice(0, 140)}` });
    }

    // 2. Replace existing asset with identical name if present
    const existingAsset = (release.assets || []).find(
      (a) => String(a.name || '').toLowerCase() === assetName.toLowerCase()
    );
    if (existingAsset?.id) {
      await fetch(`https://api.github.com/repos/${repo}/releases/assets/${existingAsset.id}`, {
        method: 'DELETE',
        headers: ghHeaders,
      }).catch(() => {});
    }

    // 3. Upload binary asset to uploads.github.com
    const uploadBase = String(release.upload_url || `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets`).replace(/\{[^}]*\}$/, '');
    const uploadRes = await fetch(`${uploadBase}?name=${encodeURIComponent(assetName)}`, {
      method: 'POST',
      headers: {
        ...ghHeaders,
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': String(fileBuffer.length),
      },
      body: fileBuffer,
    });

    if (!uploadRes.ok) {
      const errTxt = await uploadRes.text();
      return sendJson(res, uploadRes.status, { error: `Gagal mengunggah file ke GitHub: ${errTxt.slice(0, 160)}` });
    }

    const uploaded = await uploadRes.json();
    const track = {
      id: `audio_gh_${uploaded.id || Date.now()}`,
      streamType: 'audio',
      audioUrl: uploaded.browser_download_url,
      fileSizeBytes: total,
      title,
      artist,
      primaryArtist: artist.split(/,|ft\.|feat\.|&/i)[0].trim(),
      originalArtist: artist.split(/,|ft\.|feat\.|&/i)[0].trim(),
      genre,
      subGenre: 'Background iOS · GitHub',
      duration: '',
      durationSec: 0,
      views: 0,
      viewsText: `${(total / (1024 * 1024)).toFixed(1)} MB · GitHub`,
      channel: 'GitHub Releases',
      isOriginal: true,
      versionType: 'original',
      thumbnail: thumb,
      youtubeUrl: uploaded.browser_download_url,
      addedAt: new Date().toISOString(),
    };

    // Also persist locally when running on laptop server
    if (!process.env.VERCEL) {
      try {
        const tracks = await readAudioLibrary();
        const filtered = tracks.filter((t) => t.audioUrl !== track.audioUrl);
        filtered.unshift(track);
        await saveAudioLibrary(filtered);
      } catch {
        // ignore if read-only
      }
    }

    return sendJson(res, 201, { ok: true, track, releaseUrl: release.html_url });
  } catch (err) {
    return sendJson(res, 500, { error: 'Gagal upload ke GitHub Releases', detail: err.message });
  }
}

async function handleGithubLibraryCommit(req, res) {
  try {
    const body = await readJsonBody(req);
    const token = String(body.token || req.headers['x-github-token'] || '').trim();
    const repo = String(body.repo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    const tracks = Array.isArray(body.tracks) ? body.tracks : [];
    if (!token || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
      return sendJson(res, 400, { error: 'Token & repo GitHub wajib diisi.' });
    }

    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CikifyMusicUploader/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    const payloadJson = JSON.stringify({ updatedAt: new Date().toISOString(), tracks }, null, 2);
    const contentB64 = Buffer.from(payloadJson, 'utf8').toString('base64');

    // Update public/data/audio-library.json in repo so Vercel auto-deploys & iPhone sees tracks instantly!
    const filePath = 'public/data/audio-library.json';
    let sha = undefined;
    const getRes = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}`, { headers: ghHeaders });
    if (getRes.ok) {
      const meta = await getRes.json();
      sha = meta.sha;
    }

    const putRes = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}`, {
      method: 'PUT',
      headers: { ...ghHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Update Background iPhone library (${tracks.length} tracks)`,
        content: contentB64,
        ...(sha ? { sha } : {}),
      }),
    });

    if (!putRes.ok) {
      const errTxt = await putRes.text();
      return sendJson(res, putRes.status, { error: `Gagal sinkron audio-library.json: ${errTxt.slice(0, 150)}` });
    }

    return sendJson(res, 200, { ok: true, count: tracks.length });
  } catch (err) {
    return sendJson(res, 500, { error: 'Gagal menyimpan daftar ke GitHub', detail: err.message });
  }
}

// ================= CROSS-DEVICE PLAYLIST & LIKED SYNC =================

function emptyUserPlaylistsStore() {
  return {
    version: 1,
    updatedAt: 0,
    customPlaylists: [],
    likedIds: [],
    deletedPlaylistIds: [],
  };
}

function normalizeUserPlaylistsStore(raw) {
  if (!raw || typeof raw !== 'object') return emptyUserPlaylistsStore();
  const customPlaylists = Array.isArray(raw.customPlaylists)
    ? raw.customPlaylists
        .filter((p) => p && typeof p === 'object' && p.id && p.name)
        .map((p) => ({
          id: String(p.id),
          name: String(p.name).slice(0, 80),
          description: String(p.description || 'Playlist pribadi di Cikify.').slice(0, 180),
          creator: String(p.creator || 'Kamu').slice(0, 40),
          tag: String(p.tag || 'Playlist Kamu').slice(0, 32),
          covers: Array.isArray(p.covers) ? p.covers.slice(0, 4) : [],
          trackIds: Array.isArray(p.trackIds) ? Array.from(new Set(p.trackIds.map(String))) : [],
          updatedAt: Number(p.updatedAt) || Number(raw.updatedAt) || Date.now(),
        }))
    : [];
  const likedIds = Array.isArray(raw.likedIds) ? Array.from(new Set(raw.likedIds.map(String))) : [];
  const deletedPlaylistIds = Array.isArray(raw.deletedPlaylistIds)
    ? Array.from(new Set(raw.deletedPlaylistIds.map(String))).slice(-100)
    : [];
  return {
    version: 1,
    updatedAt: Number(raw.updatedAt) || 0,
    customPlaylists,
    likedIds,
    deletedPlaylistIds,
  };
}

function mergeUserPlaylistsStores(baseRaw, incomingRaw, { authoritative = false } = {}) {
  const base = normalizeUserPlaylistsStore(baseRaw);
  const inc = normalizeUserPlaylistsStore(incomingRaw);
  const deletedSet = new Set([...base.deletedPlaylistIds, ...inc.deletedPlaylistIds]);

  const byId = new Map();
  for (const p of base.customPlaylists) {
    if (!deletedSet.has(p.id)) byId.set(p.id, p);
  }
  for (const p of inc.customPlaylists) {
    if (deletedSet.has(p.id)) continue;
    const prev = byId.get(p.id);
    if (!prev || authoritative || (p.updatedAt || 0) >= (prev.updatedAt || 0)) {
      byId.set(p.id, p);
    }
  }

  const mergedPlaylists = Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const mergedLikes = authoritative
    ? inc.likedIds
    : (inc.updatedAt || 0) >= (base.updatedAt || 0)
    ? inc.likedIds
    : Array.from(new Set([...base.likedIds, ...inc.likedIds]));

  return {
    version: 1,
    updatedAt: Math.max(base.updatedAt || 0, inc.updatedAt || 0, Date.now()),
    customPlaylists: mergedPlaylists,
    likedIds: mergedLikes,
    deletedPlaylistIds: Array.from(deletedSet).slice(-100),
  };
}

async function readLocalUserPlaylists() {
  const raw = await readFirstExisting([
    USER_PLAYLISTS_PATH,
    PUBLIC_USER_PLAYLISTS_PATH,
    path.join(process.cwd(), 'data', 'user-playlists.json'),
    path.join(CWD_PUBLIC_DIR, 'data', 'user-playlists.json'),
  ]);
  if (!raw) return emptyUserPlaylistsStore();
  try {
    return normalizeUserPlaylistsStore(JSON.parse(raw.toString('utf8')));
  } catch {
    return emptyUserPlaylistsStore();
  }
}

async function writeLocalUserPlaylists(store) {
  if (process.env.VERCEL) return;
  const json = JSON.stringify(store, null, 2);
  await fs.mkdir(path.dirname(USER_PLAYLISTS_PATH), { recursive: true }).catch(() => {});
  await fs.writeFile(USER_PLAYLISTS_PATH, json, 'utf8').catch(() => {});
  await fs.mkdir(path.dirname(PUBLIC_USER_PLAYLISTS_PATH), { recursive: true }).catch(() => {});
  await fs.writeFile(PUBLIC_USER_PLAYLISTS_PATH, json, 'utf8').catch(() => {});
}

async function handleCloudPlaylistsGet(url, req, res) {
  try {
    const repo = String(url.searchParams.get('repo') || 'yusufraffy17-cloud/cikify-music')
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\/+$/, '');
    const token = String(req.headers['x-github-token'] || '').trim();
    if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
      return sendJson(res, 400, { error: 'Format repo GitHub tidak valid.' });
    }

    const ghHeaders = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CikifyPlaylistSync/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    const apiUrl = `https://api.github.com/repos/${repo}/contents/data/user-playlists.json`;
    const ghRes = await fetch(apiUrl, { headers: ghHeaders, signal: AbortSignal.timeout(9000) });
    if (ghRes.status === 404) {
      const localFallback = await readLocalUserPlaylists();
      return sendJson(res, 200, { ok: true, source: 'empty', store: localFallback });
    }
    if (!ghRes.ok) {
      const localFallback = await readLocalUserPlaylists();
      return sendJson(res, 200, { ok: true, source: 'local_fallback', store: localFallback, warning: `GitHub HTTP ${ghRes.status}` });
    }
    const meta = await ghRes.json();
    const decoded = Buffer.from(String(meta.content || '').replace(/\n/g, ''), 'base64').toString('utf8');
    const store = normalizeUserPlaylistsStore(JSON.parse(decoded));
    return sendJson(res, 200, { ok: true, source: 'github', sha: meta.sha, store });
  } catch (err) {
    const localFallback = await readLocalUserPlaylists();
    return sendJson(res, 200, { ok: true, source: 'local_fallback', store: localFallback, warning: err.message });
  }
}

async function handleCloudPlaylistsPost(req, res) {
  try {
    const body = await readJsonBody(req);
    const repo = String(body.repo || req.headers['x-github-repo'] || 'yusufraffy17-cloud/cikify-music')
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\/+$/, '');
    const token = String(body.token || req.headers['x-github-token'] || '').trim();
    if (!token || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
      return sendJson(res, 400, { error: 'Token GitHub & nama repo wajib diisi untuk menyimpan sinkronisasi cloud.' });
    }

    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CikifyPlaylistSync/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    const apiUrl = `https://api.github.com/repos/${repo}/contents/data/user-playlists.json`;
    let remoteStore = emptyUserPlaylistsStore();
    let sha = undefined;

    const getRes = await fetch(apiUrl, { headers: ghHeaders, signal: AbortSignal.timeout(9000) });
    if (getRes.ok) {
      const meta = await getRes.json();
      sha = meta.sha;
      try {
        const decoded = Buffer.from(String(meta.content || '').replace(/\n/g, ''), 'base64').toString('utf8');
        remoteStore = normalizeUserPlaylistsStore(JSON.parse(decoded));
      } catch {}
    }

    const merged = mergeUserPlaylistsStores(remoteStore, body, { authoritative: Boolean(body.authoritative) });
    const contentB64 = Buffer.from(JSON.stringify(merged, null, 2), 'utf8').toString('base64');

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: { ...ghHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `Sync Cikify playlists (${merged.customPlaylists.length} playlist, ${merged.likedIds.length} disukai)`,
        content: contentB64,
        ...(sha ? { sha } : {}),
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!putRes.ok) {
      const errTxt = await putRes.text();
      return sendJson(res, putRes.status, { error: `Gagal simpan playlist ke Cloud GitHub: ${errTxt.slice(0, 150)}` });
    }

    await writeLocalUserPlaylists(merged);
    broadcastEvent('playlists_updated', { senderId: body.senderId || null, store: merged });
    return sendJson(res, 200, { ok: true, source: 'github', store: merged });
  } catch (err) {
    return sendJson(res, 500, { error: 'Gagal sinkronisasi playlist ke cloud', detail: err.message });
  }
}

async function handleAudioRangeStream(fileNameParam, req, res) {
  const safeName = path.basename(decodeURIComponent(fileNameParam || ''));
  if (!safeName || safeName.includes('..')) {
    res.writeHead(400);
    res.end('Invalid filename');
    return;
  }

  const filePath = path.join(AUDIO_UPLOAD_DIR, safeName);
  try {
    const stat = await fs.stat(filePath);
    const fileSize = stat.size;
    const ext = path.extname(safeName).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'audio/mpeg';
    const range = req.headers.range;

    // HTTP 206 Partial Content is mandatory for iOS Safari background playback & seeking!
    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      const start = match && match[1] ? parseInt(match[1], 10) : 0;
      const end = match && match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;

      if (start >= fileSize || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
        res.end();
        return;
      }

      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
      });
      createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Accept-Ranges': 'bytes',
        'Content-Length': fileSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
      });
      createReadStream(filePath).pipe(res);
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Audio file not found');
  }
}

async function serveStatic(urlPath, res) {
  const safePath = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[/\\])+/, '');
  const roots = [PUBLIC_DIR, CWD_PUBLIC_DIR];

  for (const root of roots) {
    let filePath = path.join(root, safePath);
    try {
      const stat = await fs.stat(filePath);
      if (stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const content = await fs.readFile(filePath);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ['.html', '.css', '.js', '.json'].includes(ext) ? 'no-cache' : 'public, max-age=3600',
        ...(ext === '.html' ? { 'Referrer-Policy': 'origin' } : {}),
      });
      res.end(content);
      return;
    } catch {
      // try next root
    }
  }

  // SPA fallback to index.html for unknown non-file routes
  if (!path.extname(urlPath)) {
    const indexHtml = await readFirstExisting([
      path.join(PUBLIC_DIR, 'index.html'),
      path.join(CWD_PUBLIC_DIR, 'index.html'),
    ]);
    if (indexHtml) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Referrer-Policy': 'origin',
      });
      res.end(indexHtml);
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

export async function handleRequest(req, res) {
  try {
    const url = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, X-File-Name, X-Track-Title, X-Track-Artist, X-Track-Genre, X-Track-Thumb, X-GitHub-Token, X-GitHub-Repo, X-GitHub-Tag',
    });
    res.end();
    return;
  }

  // API: Upload user's local MP3/M4A directly to their GitHub Release (CORS-safe server relay; token never logged/stored)
  if (url.pathname === '/api/github/upload-asset' && req.method === 'POST') {
    await handleGithubAssetUpload(req, res);
    return;
  }

  // API: Commit updated public/data/audio-library.json directly into user's GitHub repo so Vercel/iPhone auto-updates
  if (url.pathname === '/api/github/sync-library' && req.method === 'POST') {
    await handleGithubLibraryCommit(req, res);
    return;
  }

  // API: Cross-Device User Playlists & Liked Songs Sync (Local LAN SSE + Cloud GitHub Live!)
  if (url.pathname === '/api/playlists/local' && req.method === 'GET') {
    const store = await readLocalUserPlaylists();
    return sendJson(res, 200, { ok: true, source: 'local', store });
  }

  if (url.pathname === '/api/playlists/local' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const current = await readLocalUserPlaylists();
      const merged = mergeUserPlaylistsStores(current, body, { authoritative: Boolean(body.authoritative) });
      await writeLocalUserPlaylists(merged);
      broadcastEvent('playlists_updated', { senderId: body.senderId || null, store: merged });
      return sendJson(res, 200, { ok: true, source: 'local', store: merged });
    } catch (err) {
      return sendJson(res, 400, { error: 'Gagal menyimpan playlist lokal', detail: err.message });
    }
  }

  if (url.pathname === '/api/playlists/cloud' && req.method === 'GET') {
    await handleCloudPlaylistsGet(url, req, res);
    return;
  }

  if (url.pathname === '/api/playlists/cloud' && req.method === 'POST') {
    await handleCloudPlaylistsPost(req, res);
    return;
  }

  // API: Native Background iOS Audio Library (List / Upload / Delete / HTTP 206 Stream)
  if (url.pathname === '/api/audio/list' && req.method === 'GET') {
    const tracks = await readAudioLibrary();
    sendJson(res, 200, { tracks });
    return;
  }

  if (url.pathname === '/api/audio/upload' && req.method === 'POST') {
    await handleAudioUpload(req, res);
    return;
  }

  if (url.pathname.startsWith('/api/audio/stream/') && req.method === 'GET') {
    const fileName = url.pathname.slice('/api/audio/stream/'.length);
    await handleAudioRangeStream(fileName, req, res);
    return;
  }

  if (url.pathname.startsWith('/api/audio/') && req.method === 'DELETE') {
    const targetId = decodeURIComponent(url.pathname.slice('/api/audio/'.length));
    const tracks = await readAudioLibrary();
    const idx = tracks.findIndex((t) => t.id === targetId);
    if (idx < 0) return sendJson(res, 404, { error: 'Lagu tidak ditemukan' });
    const [removed] = tracks.splice(idx, 1);
    if (removed.fileName) {
      await fs.unlink(path.join(AUDIO_UPLOAD_DIR, path.basename(removed.fileName))).catch(() => {});
    }
    await saveAudioLibrary(tracks);
    return sendJson(res, 200, { ok: true, tracks });
  }

  // API: Catalog
  if (url.pathname === '/api/catalog' && req.method === 'GET') {
    const raw = await readFirstExisting([
      CATALOG_PATH,
      path.join(PUBLIC_DIR, 'data', 'catalog.json'),
      path.join(process.cwd(), 'data', 'catalog.json'),
      path.join(CWD_PUBLIC_DIR, 'data', 'catalog.json'),
    ]);
    if (raw) {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(raw);
    } else {
      sendJson(res, 500, { error: 'Katalog belum tersedia.' });
    }
    return;
  }

  // API: Health check (used by Render & UptimeRobot free 24/7 keep-alive)
  if (url.pathname === '/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      service: 'cikify',
      uptimeSec: Math.round(process.uptime()),
      devicesOnline: connectedDevices.size,
    });
    return;
  }

  // API: Network / LAN URL for iPhone QR pairing (supports both Cloud HTTPS & Local Wi-Fi!)
  if (url.pathname === '/api/network' && req.method === 'GET') {
    const reqHost = String(req.headers.host || '');
    const reqHostName = reqHost.split(':')[0];
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const isLocalHost =
      !reqHostName ||
      reqHostName === 'localhost' ||
      reqHostName === '127.0.0.1' ||
      RAW_IPV4_RE.test(reqHostName) ||
      reqHostName.endsWith('.local') ||
      reqHostName.endsWith('.sslip.io') ||
      reqHostName.endsWith('.nip.io');

    const cloudUrl =
      process.env.RENDER_EXTERNAL_URL ||
      (!isLocalHost ? `${forwardedProto || 'https'}://${reqHost}` : '');

    if (cloudUrl) {
      const cleanCloud = cloudUrl.replace(/\/+$/, '');
      sendJson(res, 200, {
        port: PORT,
        isCloud: true,
        supportsSync: !process.env.VERCEL,
        primaryIp: reqHostName,
        lanUrl: cleanCloud,
        sslipUrl: cleanCloud,
        mdnsUrl: cleanCloud,
        rawIpUrl: cleanCloud,
        addresses: [],
        devices: getDeviceListSnapshot(),
        session: sessionState,
      });
      return;
    }

    const net = await resolvePreferredLanInfo();
    sendJson(res, 200, {
      port: PORT,
      isCloud: false,
      supportsSync: !process.env.VERCEL,
      primaryIp: net.primaryIp,
      lanUrl: net.lanUrl,
      sslipUrl: net.sslipUrl,
      mdnsUrl: net.mdnsUrl,
      rawIpUrl: net.rawIpUrl,
      addresses: net.addresses,
      devices: getDeviceListSnapshot(),
      session: sessionState,
    });
    return;
  }

  // API: Live YouTube Search
  if (url.pathname === '/api/youtube/search' && req.method === 'GET') {
    await handleLiveYouTubeSearch(url.searchParams.get('q') || '', res);
    return;
  }

  // API: Smart Search (Title + Lyric Snippet Identification via LRCLIB + YouTube)
  if (url.pathname === '/api/search/smart' && req.method === 'GET') {
    await handleSmartSearch(url.searchParams.get('q') || '', res);
    return;
  }

  // API: Instant Live Autocomplete Suggestions (Local + LRCLIB Lyrics)
  if (url.pathname === '/api/search/suggest' && req.method === 'GET') {
    await handleSuggestSearch(url.searchParams.get('q') || '', res);
    return;
  }

  // API: Find alternative embeddable videoId (Official Audio / Topic) when iOS blocks an MV
  if (url.pathname === '/api/youtube/fallback' && req.method === 'GET') {
    await handleEmbedFallback(
      url.searchParams.get('artist') || '',
      url.searchParams.get('title') || '',
      url.searchParams.get('exclude') || '',
      res
    );
    return;
  }

  // API: Lyrics Lookup (Duration-aware synced LRC matching)
  if (url.pathname === '/api/lyrics' && req.method === 'GET') {
    await handleLyricsLookup(
      url.searchParams.get('artist') || '',
      url.searchParams.get('title') || '',
      url.searchParams.get('duration') || '',
      res
    );
    return;
  }

  // API: Real-time SSE Device Sync Stream (Cikify Connect)
  if (url.pathname === '/api/sync/stream' && req.method === 'GET') {
    if (process.env.VERCEL) {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
      res.end();
      return;
    }
    const deviceId = url.searchParams.get('deviceId') || `dev_${Math.random().toString(36).slice(2, 10)}`;
    const deviceName = url.searchParams.get('deviceName') || 'Web Browser';
    const deviceType = url.searchParams.get('deviceType') || 'desktop';

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(': connected\n\n');

    connectedDevices.set(deviceId, {
      id: deviceId,
      name: deviceName,
      type: deviceType,
      connectedAt: Date.now(),
      res,
    });

    if (!sessionState.activeDeviceId || !connectedDevices.has(sessionState.activeDeviceId)) {
      sessionState.activeDeviceId = deviceId;
      sessionState.activeDeviceName = deviceName;
      sessionState.activeDeviceType = deviceType;
    }

    broadcastSession();

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      connectedDevices.delete(deviceId);
      if (sessionState.activeDeviceId === deviceId) {
        const nextDev = connectedDevices.values().next().value;
        sessionState.activeDeviceId = nextDev ? nextDev.id : null;
        sessionState.activeDeviceName = nextDev ? nextDev.name : null;
        sessionState.activeDeviceType = nextDev ? nextDev.type : null;
      }
      broadcastSession();
    });
    return;
  }

  // API: Cross-Device Remote Commands
  if (url.pathname === '/api/sync/command' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { type, senderId, payload = {} } = body;

      if (type === 'set_active_device') {
        const target = connectedDevices.get(payload.deviceId);
        if (target) {
          sessionState.activeDeviceId = target.id;
          sessionState.activeDeviceName = target.name;
          sessionState.activeDeviceType = target.type;
          sessionState.lastSenderId = senderId || null;
          sessionState.revision++;
          sessionState.updatedAt = Date.now();
          broadcastEvent('command', {
            type: 'handoff',
            senderId,
            activeDeviceId: target.id,
            activeDeviceName: target.name,
            silent: Boolean(payload.silent),
            session: sessionState,
          });
          broadcastSession();
        }
      } else if (type === 'state_update') {
        // Ignore stale updates from non-active devices unless they explicitly claim active playback
        const isSenderActive = senderId && sessionState.activeDeviceId === senderId;
        if (!isSenderActive && !payload.claimActive) {
          return sendJson(res, 200, { ok: true, ignored: true, session: sessionState, devices: getDeviceListSnapshot() });
        }
        if (payload.track !== undefined) sessionState.track = payload.track;
        if (payload.contextName !== undefined) sessionState.contextName = payload.contextName;
        if (payload.isPlaying !== undefined) sessionState.isPlaying = Boolean(payload.isPlaying);
        if (payload.currentTime !== undefined) sessionState.currentTime = Number(payload.currentTime) || 0;
        if (payload.duration !== undefined) sessionState.duration = Number(payload.duration) || 0;
        if (payload.volume !== undefined) sessionState.volume = Number(payload.volume);
        if (payload.audioOutputName !== undefined) sessionState.audioOutputName = payload.audioOutputName;
        if (senderId && connectedDevices.has(senderId) && payload.claimActive) {
          const sender = connectedDevices.get(senderId);
          sessionState.activeDeviceId = sender.id;
          sessionState.activeDeviceName = sender.name;
          sessionState.activeDeviceType = sender.type;
        }
        sessionState.lastSenderId = senderId || null;
        sessionState.revision++;
        sessionState.updatedAt = Date.now();
        broadcastSession();
      } else if (type === 'queue_update') {
        if (Array.isArray(payload.queue)) {
          sessionState.queue = payload.queue.slice(0, 200);
        }
        if (typeof payload.queueIndex === 'number') {
          sessionState.queueIndex = payload.queueIndex;
        }
        sessionState.lastSenderId = senderId || null;
        sessionState.revision++;
        sessionState.updatedAt = Date.now();
        broadcastEvent('command', {
          type: 'queue_update',
          senderId,
          payload: { queue: sessionState.queue, queueIndex: sessionState.queueIndex },
          session: sessionState,
        });
        broadcastSession();
      } else {
        if (type === 'play_track' && payload.track) {
          sessionState.track = payload.track;
          sessionState.isPlaying = true;
          sessionState.currentTime = 0;
          if (payload.contextName) sessionState.contextName = payload.contextName;
        } else if (type === 'toggle_play') {
          sessionState.isPlaying = payload.isPlaying !== undefined ? Boolean(payload.isPlaying) : !sessionState.isPlaying;
        } else if (type === 'seek' && typeof payload.time === 'number') {
          sessionState.currentTime = payload.time;
        } else if (type === 'set_volume' && typeof payload.volume === 'number') {
          sessionState.volume = payload.volume;
        }
        sessionState.lastSenderId = senderId || null;
        sessionState.revision++;
        sessionState.updatedAt = Date.now();
        broadcastEvent('command', {
          type,
          senderId,
          targetDeviceId: sessionState.activeDeviceId,
          payload,
          session: sessionState,
        });
        broadcastSession();
      }

      sendJson(res, 200, { ok: true, session: sessionState, devices: getDeviceListSnapshot() });
    } catch (err) {
      sendJson(res, 400, { error: 'Invalid sync payload', detail: err.message });
    }
    return;
  }

  // Redirect raw private IPv4 HTML navigation (e.g. http://192.168.1.15:3000/) to sslip.io / .local hostname
  // so YouTube IFrame on iPhone receives a valid domain Referer and NEVER returns Error 150!
  const reqHostName = (req.headers.host || '').split(':')[0];
  const acceptsHtml = (req.headers.accept || '').includes('text/html');
  if (
    req.method === 'GET' &&
    acceptsHtml &&
    !url.pathname.startsWith('/api/') &&
    !path.extname(url.pathname) &&
    RAW_IPV4_RE.test(reqHostName) &&
    reqHostName !== '127.0.0.1' &&
    url.searchParams.get('rawip') !== '1'
  ) {
    const net = await resolvePreferredLanInfo();
    if (net.lanUrl && !net.lanUrl.includes(`//${reqHostName}`)) {
      const targetUrl = `${net.lanUrl}${url.pathname}${url.search}`;
      res.writeHead(302, {
        Location: targetUrl,
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }
  }

  // Static files
  await serveStatic(url.pathname, res);
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal server error', detail: err?.message || String(err) });
    }
  }
}

export default handleRequest;

if (!process.env.VERCEL) {
  const server = http.createServer(handleRequest);
  server.listen(PORT, '0.0.0.0', async () => {
    const net = await resolvePreferredLanInfo();
    console.log(`\n✦ Cikify Music Server aktif!`);
    console.log(`  Local        : http://localhost:${PORT}`);
    if (net.primaryIp !== 'localhost') {
      console.log(`  iPhone (YT OK): ${net.lanUrl}`);
      console.log(`  iPhone (mDNS) : ${net.mdnsUrl}`);
      console.log(`  LAN IP (auto-redirect): ${net.rawIpUrl}`);
    }
    console.log('');
  });
}
