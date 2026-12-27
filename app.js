/**
 * Cikify — Client Application Engine
 * Luxury Obsidian, Royal Amethyst & Champagne Gold Music Platform
 * Features: Scraped YouTube Catalog, Genre Qualification, YouTube IFrame Audio/Video Player,
 * Live YouTube Search, Lyrics Resolver, iPhone PWA + Media Session, and Real-Time Cross-Device Sync.
 */

const STORAGE_LIKED = 'cikify_liked_v1';
const STORAGE_PLAYLISTS = 'cikify_custom_playlists_v1';
const STORAGE_PL_DELETED = 'cikify_deleted_playlists_v1';
const STORAGE_PL_SYNC_REPO = 'cikify_pl_sync_repo_v1';
const STORAGE_PL_AUTO_SYNC = 'cikify_pl_auto_sync_v1';
const STORAGE_PL_UPDATED_AT = 'cikify_pl_updated_at_v1';
const STORAGE_DEVICE_ID = 'cikify_device_id_v1';
const STORAGE_LYRIC_OFFSETS = 'cikify_lyric_offsets_v1';
const STORAGE_CLOUD_AUDIO = 'cikify_cloud_audio_v1';
const STORAGE_GH_TOKEN = 'cikify_gh_token_v1';
const STORAGE_LOCK_ACTIVE = 'cikify_locked_v1';
const LOCK_PIN = '0000';
const DEFAULT_SYNC_REPO = 'yusufraffy17-cloud/cikify-music';

// ================= STATE =================

const state = {
  catalog: null,
  audioTracks: [], // Native HTTP 206 / Cloud MP3/M4A streams (100% iPhone sleep/background playback)
  trackById: new Map(),
  likedIds: new Set(JSON.parse(localStorage.getItem(STORAGE_LIKED) || '[]')),
  customPlaylists: JSON.parse(localStorage.getItem(STORAGE_PLAYLISTS) || '[]'),
  deletedPlaylistIds: JSON.parse(localStorage.getItem(STORAGE_PL_DELETED) || '[]'),
  plUpdatedAt: Number(localStorage.getItem(STORAGE_PL_UPDATED_AT) || '0'),
  plSyncRepo: localStorage.getItem(STORAGE_PL_SYNC_REPO) || DEFAULT_SYNC_REPO,
  plAutoSync: localStorage.getItem(STORAGE_PL_AUTO_SYNC) !== '0',
  plSyncState: 'idle', // idle | syncing | synced | error
  plSyncSourceLabel: 'Lokal Perangkat',
  plLastSyncAt: 0,
  detailVisibleLimit: 80,

  // Navigation
  history: [],
  historyIndex: -1,
  view: { type: 'home', selectedGenre: '' },
  libTab: 'playlists',
  sidebarCollapsed: false,
  rightbarHidden: false,

  // Search (Local + Live Autocomplete Dropdown + Smart Lyric Identification + Original/Cover Filter)
  searchQuery: '',
  searchVersionFilter: 'all', // all | original | cover
  dropdownOpen: false,
  dropdownFocusIdx: -1,
  suggestLyricItems: [],
  suggestLoading: false,
  lyricMatches: [],
  liveYtResults: [],
  liveYtLoading: false,
  liveYtError: '',

  // Player
  queue: [],
  queueIndex: -1,
  currentTrack: null,
  contextName: 'Beranjak Dewasa Radio',
  contextId: 'pl_beranjak_dewasa',
  isPlaying: false,
  shuffle: false,
  repeat: 'all', // off | all | one
  volume: 85,
  muted: false,
  currentTime: 0,
  duration: 0,
  isSeeking: false,
  videoMode: false,
  fullscreenOpen: false,
  fullscreenLyrics: false,
  addToPlaylistTrackId: null,

  // Lyrics State (duration-matched LRC timestamps + per-track offset + smooth auto-scroll)
  lyricsLines: [], // [{ time: number, text: string }]
  lyricsSynced: false,
  lyricsLoading: false,
  lyricsEmptyMessage: '',
  lyricsFetchedDuration: 0,
  lyricsLrcDuration: 0,
  lyricsOffsets: JSON.parse(localStorage.getItem(STORAGE_LYRIC_OFFSETS) || '{}'),
  lyricsManualScrollUntil: 0,
  lyricsNeedsResyncScroll: false,
  activeLyricIndex: -1,

  // YouTube Player Instance
  ytPlayer: null,
  ytReady: false,
  pendingVideoId: null,
  ytFallbackTriedTrackId: null,
  ytErrorCount: 0,

  // Audio Output Selector (3-Option Router: iPhone / Bluetooth Headset / Laptop)
  audioOutputs: [],
  selectedAudioOutputId: 'default',
  selectedAudioOutputName: 'Speaker Bawaan',
  preferredBluetoothMode: false,

  // Anti-Ping-Pong Guards (eliminates seek & track jumping back-and-forth!)
  seekLockUntil: 0,
  suppressPausePushUntil: 0,
  lastTrackSwitchAt: 0,
  lastEndedTrackId: null,
  lastEndedAt: 0,
  lastSyncRevision: 0,

  // GitHub Upload Picker State (Favorites / Playlist / Search -> Auto-Upload to GitHub Releases)
  ghPickSource: 'liked', // liked | playlist | search
  ghSelectedTrackIds: [],
  ghSelectedFiles: [],

  // Web Exit Lock (PIN 0000 + Wake Lock Anti-Sleep — music stays 100% usable!)
  isLocked: false,
  pinDialogOpen: false,
  pinBuffer: '',
  wakeLockSentinel: null,

  // Cross-Device Sync (Cikify Connect — iPhone <-> Laptop live follow!)
  deviceId: getOrCreateDeviceId(),
  deviceInfo: detectDeviceInfo(),
  lanUrl: window.location.origin,
  devices: [],
  activeDeviceId: null,
  activeDeviceName: null,
  activeDeviceType: null,
  followSyncEnabled: true,
  explicitRemoteDeviceId: null,
  sse: null,
  deferredInstallPrompt: null,
};

// ================= DOM REFERENCES =================

const el = {
  workspace: document.getElementById('workspace'),
  mainScroll: document.getElementById('mainScroll'),
  libraryList: document.getElementById('libraryList'),
  navBackBtn: document.getElementById('navBackBtn'),
  navForwardBtn: document.getElementById('navForwardBtn'),
  topHomeBtn: document.getElementById('topHomeBtn'),
  brandHomeBtn: document.getElementById('brandHomeBtn'),
  searchBoxWrap: document.getElementById('searchBoxWrap'),
  searchForm: document.getElementById('searchForm'),
  searchInput: document.getElementById('searchInput'),
  searchClearBtn: document.getElementById('searchClearBtn'),
  searchYtBtn: document.getElementById('searchYtBtn'),
  searchDropdown: document.getElementById('searchDropdown'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  toggleRightbarBtn: document.getElementById('toggleRightbarBtn'),
  closeRightbarBtn: document.getElementById('closeRightbarBtn'),

  // Right panel Now Playing
  npContextName: document.getElementById('npContextName'),
  npArtStage: document.getElementById('npArtStage'),
  npCoverImg: document.getElementById('npCoverImg'),
  npTitle: document.getElementById('npTitle'),
  npArtist: document.getElementById('npArtist'),
  npLikeBtn: document.getElementById('npLikeBtn'),
  npAddPlBtn: document.getElementById('npAddPlBtn'),
  npBadges: document.getElementById('npBadges'),
  npLyricsBody: document.getElementById('npLyricsBody'),
  npSlowBtn: document.getElementById('npSlowBtn'),
  npOffsetVal: document.getElementById('npOffsetVal'),
  npFastBtn: document.getElementById('npFastBtn'),
  npInfoBody: document.getElementById('npInfoBody'),
  modeCoverBtn: document.getElementById('modeCoverBtn'),
  modeVideoBtn: document.getElementById('modeVideoBtn'),
  openFsLyricsBtn: document.getElementById('openFsLyricsBtn'),
  ytHost: document.getElementById('ytHost'),
  nativeAudio: document.getElementById('nativeAudio'),
  uploadAudioModal: document.getElementById('uploadAudioModal'),
  uploadGithubPanel: document.getElementById('uploadGithubPanel'),
  ghSelectedCountBadge: document.getElementById('ghSelectedCountBadge'),
  ghPlaylistSelect: document.getElementById('ghPlaylistSelect'),
  ghTrackSearchInput: document.getElementById('ghTrackSearchInput'),
  ghTrackPickList: document.getElementById('ghTrackPickList'),
  ghAudioFilesInput: document.getElementById('ghAudioFilesInput'),
  ghPairedList: document.getElementById('ghPairedList'),
  ghAutoUploadForm: document.getElementById('ghAutoUploadForm'),
  ghUploadRepoInput: document.getElementById('ghUploadRepoInput'),
  ghUploadTagInput: document.getElementById('ghUploadTagInput'),
  ghUploadTokenInput: document.getElementById('ghUploadTokenInput'),
  ghRememberTokenCheck: document.getElementById('ghRememberTokenCheck'),
  ghUploadProgressBox: document.getElementById('ghUploadProgressBox'),
  ghUploadSubmitBtn: document.getElementById('ghUploadSubmitBtn'),
  uploadAudioBulkPanel: document.getElementById('uploadAudioBulkPanel'),
  uploadAudioBulkForm: document.getElementById('uploadAudioBulkForm'),
  bulkCloudUrls: document.getElementById('bulkCloudUrls'),
  bulkImportSubmitBtn: document.getElementById('bulkImportSubmitBtn'),
  ghReleaseRepoInput: document.getElementById('ghReleaseRepoInput'),
  syncGhReleasesBtn: document.getElementById('syncGhReleasesBtn'),
  uploadAudioFileForm: document.getElementById('uploadAudioFileForm'),
  uploadAudioUrlForm: document.getElementById('uploadAudioUrlForm'),
  audioFileInput: document.getElementById('audioFileInput'),
  audioFileTitle: document.getElementById('audioFileTitle'),
  audioFileArtist: document.getElementById('audioFileArtist'),
  audioFileGenre: document.getElementById('audioFileGenre'),
  uploadFileSubmitBtn: document.getElementById('uploadFileSubmitBtn'),
  audioCloudUrl: document.getElementById('audioCloudUrl'),
  audioCloudTitle: document.getElementById('audioCloudTitle'),
  audioCloudArtist: document.getElementById('audioCloudArtist'),
  audioCloudGenre: document.getElementById('audioCloudGenre'),
  uploadUrlSubmitBtn: document.getElementById('uploadUrlSubmitBtn'),

  // Bottom bar
  barCoverImg: document.getElementById('barCoverImg'),
  barTitleBtn: document.getElementById('barTitleBtn'),
  barArtist: document.getElementById('barArtist'),
  barLikeBtn: document.getElementById('barLikeBtn'),
  shuffleBtn: document.getElementById('shuffleBtn'),
  prevBtn: document.getElementById('prevBtn'),
  playPauseBtn: document.getElementById('playPauseBtn'),
  playIcon: document.getElementById('playIcon'),
  pauseIcon: document.getElementById('pauseIcon'),
  stopBtn: document.getElementById('stopBtn'),
  nextBtn: document.getElementById('nextBtn'),
  repeatBtn: document.getElementById('repeatBtn'),
  currentTimeLabel: document.getElementById('currentTimeLabel'),
  durationLabel: document.getElementById('durationLabel'),
  seekSlider: document.getElementById('seekSlider'),
  volumeSlider: document.getElementById('volumeSlider'),
  muteBtn: document.getElementById('muteBtn'),
  toggleLyricsBtn: document.getElementById('toggleLyricsBtn'),
  openQueueBtn: document.getElementById('openQueueBtn'),
  openConnectBarBtn: document.getElementById('openConnectBarBtn'),
  openConnectTopBtn: document.getElementById('openConnectTopBtn'),
  lockAppBtn: document.getElementById('lockAppBtn'),
  lockAppLabel: document.getElementById('lockAppLabel'),
  fsLockBtn: document.getElementById('fsLockBtn'),
  pinLockOverlay: document.getElementById('pinLockOverlay'),
  pinLockStatusText: document.getElementById('pinLockStatusText'),
  lockActiveLyric: document.getElementById('lockActiveLyric'),
  pinDots: document.getElementById('pinDots'),
  pinErrorMsg: document.getElementById('pinErrorMsg'),
  pinClearBtn: document.getElementById('pinClearBtn'),
  pinBackspaceBtn: document.getElementById('pinBackspaceBtn'),
  pinCancelBtn: document.getElementById('pinCancelBtn'),
  openFullscreenBtn: document.getElementById('openFullscreenBtn'),
  installPwaBtn: document.getElementById('installPwaBtn'),

  // Device status bar
  deviceStatusBar: document.getElementById('deviceStatusBar'),
  deviceStatusText: document.getElementById('deviceStatusText'),

  // Mobile
  mobileCoverImg: document.getElementById('mobileCoverImg'),
  mobileTitle: document.getElementById('mobileTitle'),
  mobileArtist: document.getElementById('mobileArtist'),
  mobileOutputLabel: document.getElementById('mobileOutputLabel'),
  mobileDeviceBtn: document.getElementById('mobileDeviceBtn'),
  mobileLikeBtn: document.getElementById('mobileLikeBtn'),
  mobilePlayBtn: document.getElementById('mobilePlayBtn'),
  mobilePlayIcon: document.getElementById('mobilePlayIcon'),
  mobilePauseIcon: document.getElementById('mobilePauseIcon'),
  mobileOpenFsBtn: document.getElementById('mobileOpenFsBtn'),
  mobileMiniProgressFill: document.getElementById('mobileMiniProgressFill'),

  // Fullscreen Scrollable Sheet + Full Lyrics Overlay (Screenshots 2, 3 & 4)
  fullscreenOverlay: document.getElementById('fullscreenOverlay'),
  fsSheetScroll: document.getElementById('fsSheetScroll'),
  fsContextName: document.getElementById('fsContextName'),
  fsArtWrap: document.getElementById('fsArtWrap'),
  fsCoverImg: document.getElementById('fsCoverImg'),
  fsTitle: document.getElementById('fsTitle'),
  fsArtist: document.getElementById('fsArtist'),
  fsLikeBtn: document.getElementById('fsLikeBtn'),
  fsQueueBtn: document.getElementById('fsQueueBtn'),
  fsCurrentTime: document.getElementById('fsCurrentTime'),
  fsDuration: document.getElementById('fsDuration'),
  fsSeekSlider: document.getElementById('fsSeekSlider'),
  fsShuffleBtn: document.getElementById('fsShuffleBtn'),
  fsPrevBtn: document.getElementById('fsPrevBtn'),
  fsPlayPauseBtn: document.getElementById('fsPlayPauseBtn'),
  fsPlayIcon: document.getElementById('fsPlayIcon'),
  fsPauseIcon: document.getElementById('fsPauseIcon'),
  fsStopBtn: document.getElementById('fsStopBtn'),
  fsVideoToggleBtn: document.getElementById('fsVideoToggleBtn'),
  fsNextBtn: document.getElementById('fsNextBtn'),
  fsRepeatBtn: document.getElementById('fsRepeatBtn'),
  fsLyricsToggleBtn: document.getElementById('fsLyricsToggleBtn'),
  fsConnectBtn: document.getElementById('fsConnectBtn'),
  fsOutputLabel: document.getElementById('fsOutputLabel'),
  fsCloseBtn: document.getElementById('fsCloseBtn'),
  fsLyricsPreviewCard: document.getElementById('fsLyricsPreviewCard'),
  fsPreviewSyncPill: document.getElementById('fsPreviewSyncPill'),
  fsLyricsPreviewLines: document.getElementById('fsLyricsPreviewLines'),
  fsOpenFullLyricsBtn: document.getElementById('fsOpenFullLyricsBtn'),
  fsExploreCard: document.getElementById('fsExploreCard'),
  fsExploreTitle: document.getElementById('fsExploreTitle'),
  fsExploreShelf: document.getElementById('fsExploreShelf'),

  // Immersive Full Lyrics Overlay (Screenshot 4)
  lyricsFullOverlay: document.getElementById('lyricsFullOverlay'),
  lyricsFullCloseBtn: document.getElementById('lyricsFullCloseBtn'),
  fsLyricsBox: document.getElementById('fsLyricsBox'),
  lfTitle: document.getElementById('lfTitle'),
  lfArtist: document.getElementById('lfArtist'),
  lfSlowBtn: document.getElementById('lfSlowBtn'),
  lfOffsetVal: document.getElementById('lfOffsetVal'),
  lfFastBtn: document.getElementById('lfFastBtn'),
  lfSeekSlider: document.getElementById('lfSeekSlider'),
  lfCurrentTime: document.getElementById('lfCurrentTime'),
  lfDuration: document.getElementById('lfDuration'),
  lfPrevBtn: document.getElementById('lfPrevBtn'),
  lfPlayPauseBtn: document.getElementById('lfPlayPauseBtn'),
  lfPlayIcon: document.getElementById('lfPlayIcon'),
  lfPauseIcon: document.getElementById('lfPauseIcon'),
  lfNextBtn: document.getElementById('lfNextBtn'),

  // Modals
  connectModal: document.getElementById('connectModal'),
  connectQrImg: document.getElementById('connectQrImg'),
  lanUrlText: document.getElementById('lanUrlText'),
  copyLanUrlBtn: document.getElementById('copyLanUrlBtn'),
  deviceCountBadge: document.getElementById('deviceCountBadge'),
  deviceListContainer: document.getElementById('deviceListContainer'),
  audioOutputListContainer: document.getElementById('audioOutputListContainer'),
  scanAudioOutputsBtn: document.getElementById('scanAudioOutputsBtn'),
  followSyncCheckbox: document.getElementById('followSyncCheckbox'),
  audioRouteActiveBadge: document.getElementById('audioRouteActiveBadge'),
  routeIphoneBtn: document.getElementById('routeIphoneBtn'),
  routeBluetoothBtn: document.getElementById('routeBluetoothBtn'),
  routeLaptopBtn: document.getElementById('routeLaptopBtn'),
  routeIphoneSub: document.getElementById('routeIphoneSub'),
  routeBluetoothSub: document.getElementById('routeBluetoothSub'),
  routeLaptopSub: document.getElementById('routeLaptopSub'),
  connectQrSection: document.getElementById('connectQrSection'),
  queueModal: document.getElementById('queueModal'),
  queueListContainer: document.getElementById('queueListContainer'),
  queueCountBadge: document.getElementById('queueCountBadge'),
  shuffleQueueBtn: document.getElementById('shuffleQueueBtn'),
  clearQueueBtn: document.getElementById('clearQueueBtn'),
  queueSearchInput: document.getElementById('queueSearchInput'),
  queueSearchClearBtn: document.getElementById('queueSearchClearBtn'),
  queuePickerResults: document.getElementById('queuePickerResults'),
  mobileQueueBadge: document.getElementById('mobileQueueBadge'),
  createPlaylistModal: document.getElementById('createPlaylistModal'),
  openCreatePlaylistBtn: document.getElementById('openCreatePlaylistBtn'),
  openPlSyncBtn: document.getElementById('openPlSyncBtn'),
  createPlaylistForm: document.getElementById('createPlaylistForm'),
  newPlName: document.getElementById('newPlName'),
  newPlDesc: document.getElementById('newPlDesc'),
  addToPlModal: document.getElementById('addToPlModal'),
  addToPlList: document.getElementById('addToPlList'),
  addToPlTrackPreview: document.getElementById('addToPlTrackPreview'),
  quickAddPlForm: document.getElementById('quickAddPlForm'),
  quickAddPlInput: document.getElementById('quickAddPlInput'),
  addToPlSyncHint: document.getElementById('addToPlSyncHint'),
  openSyncFromAddPlBtn: document.getElementById('openSyncFromAddPlBtn'),
  barAddPlBtn: document.getElementById('barAddPlBtn'),
  fsAddPlBtn: document.getElementById('fsAddPlBtn'),
  playlistSyncModal: document.getElementById('playlistSyncModal'),
  plSyncModeLabel: document.getElementById('plSyncModeLabel'),
  plSyncSummaryText: document.getElementById('plSyncSummaryText'),
  plSyncBadge: document.getElementById('plSyncBadge'),
  plCloudSyncForm: document.getElementById('plCloudSyncForm'),
  plSyncRepoInput: document.getElementById('plSyncRepoInput'),
  plSyncTokenInput: document.getElementById('plSyncTokenInput'),
  plAutoCloudCheck: document.getElementById('plAutoCloudCheck'),
  plPushCloudBtn: document.getElementById('plPushCloudBtn'),
  plPullCloudBtn: document.getElementById('plPullCloudBtn'),
  plCloudMsg: document.getElementById('plCloudMsg'),
  plSyncQrImg: document.getElementById('plSyncQrImg'),
  plQrIncludeTokenCheck: document.getElementById('plQrIncludeTokenCheck'),
  plCopySyncLinkBtn: document.getElementById('plCopySyncLinkBtn'),
  plExportJsonBtn: document.getElementById('plExportJsonBtn'),
  plImportJsonBtn: document.getElementById('plImportJsonBtn'),
  plImportFileInput: document.getElementById('plImportFileInput'),
  toast: document.getElementById('toast'),
};

// ================= UTILITIES =================

function getOrCreateDeviceId() {
  let id = sessionStorage.getItem(STORAGE_DEVICE_ID);
  if (!id) {
    id = `dev_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(STORAGE_DEVICE_ID, id);
  }
  return id;
}

function detectDeviceInfo() {
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return { name: 'iPhone', type: 'iphone' };
  if (/iPad/i.test(ua)) return { name: 'iPad', type: 'ipad' };
  if (/Android/i.test(ua)) return { name: 'Android Phone', type: 'android' };
  if (/Macintosh/i.test(ua)) return { name: 'Mac Browser', type: 'desktop' };
  if (/Windows/i.test(ua)) return { name: 'Windows PC', type: 'desktop' };
  return { name: 'Web Player', type: 'desktop' };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

function formatTotalRuntime(tracks) {
  const totalSec = tracks.reduce((sum, t) => sum + (t.durationSec || 210), 0);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  return hrs > 0 ? `${hrs} jam ${mins} mnt` : `${mins} mnt`;
}

// Phonetic & space-insensitive Romaji normalizer for effortless Japanese search:
// e.g. typing "shi ra" or "si ra" matches "知らない" (shiranai), "白" (shira/shiro), "Kimi no Shiranai Monogatari",
// typing "shi nu no ga" matches "死ぬのがいいわ" (Shinunoga E-Wa), "yo ru ni" matches "夜に駆ける" (Yoru ni Kakeru)!
function normalizeRomajiPhonetic(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\bwo\b/g, 'o')
    .replace(/\s+/g, '')
    .replace(/shi/g, 'si')
    .replace(/chi/g, 'ti')
    .replace(/tsu/g, 'tu')
    .replace(/fu/g, 'hu')
    .replace(/ji/g, 'zi')
    .replace(/ou/g, 'o')
    .replace(/oo/g, 'o')
    .replace(/uu/g, 'u')
    .replace(/ei/g, 'e')
    .replace(/nn/g, 'n');
}

function buildTrackSearchIndex(t) {
  const hay = `${t.title || ''} ${t.artist || ''} ${t.romaji || ''} ${t.genre || ''} ${t.subGenre || ''}`.toLowerCase();
  t._hay = hay;
  t._romajiText = `${t.title || ''} ${t.artist || ''} ${t.romaji || ''}`.toLowerCase();
  t._romajiCompact = normalizeRomajiPhonetic(t._romajiText);
  // Keep space-delimited phonetic words too so word-start matches rank far above mid-word coincidences!
  t._romajiSpaced = normalizeRomajiPhoneticSpaced(t._romajiText);
  return t;
}

function normalizeRomajiPhoneticSpaced(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\bwo\b/g, 'o')
    .replace(/shi/g, 'si')
    .replace(/chi/g, 'ti')
    .replace(/tsu/g, 'tu')
    .replace(/fu/g, 'hu')
    .replace(/ji/g, 'zi')
    .replace(/ou/g, 'o')
    .replace(/oo/g, 'o')
    .replace(/uu/g, 'u')
    .replace(/ei/g, 'e')
    .replace(/nn/g, 'n')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSpacedSyllableQuery(rawQ) {
  const words = String(rawQ || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  const avgLen = words.reduce((s, w) => s + w.length, 0) / words.length;
  return avgLen <= 3.1 || words.some((w) => w.length <= 2);
}

function matchesTrackQuery(t, rawQ) {
  const q = String(rawQ || '').trim().toLowerCase();
  if (!q) return false;
  const hay = t._hay || `${t.title || ''} ${t.artist || ''} ${t.romaji || ''} ${t.genre || ''}`.toLowerCase();
  if (hay.includes(q)) return true;

  const syllableMode = isSpacedSyllableQuery(q);
  const compactQ = normalizeRomajiPhonetic(q);

  // For spaced Japanese syllable typing (e.g. "shi ra", "si ra", "hi ma wa ri", "su i he i se n"),
  // match CONTIGUOUS phonetic romaji so short syllables don't falsely match unrelated English words!
  if (syllableMode) {
    if (compactQ.length >= 3) {
      const compactHay = t._romajiCompact || normalizeRomajiPhonetic(`${t.title || ''} ${t.artist || ''} ${t.romaji || ''}`);
      if (compactHay.includes(compactQ)) return true;
    }
    return false;
  }

  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => hay.includes(w))) return true;

  if (compactQ.length >= 3) {
    const compactHay = t._romajiCompact || normalizeRomajiPhonetic(`${t.title || ''} ${t.artist || ''} ${t.romaji || ''}`);
    if (compactHay.includes(compactQ)) return true;
  }
  return false;
}

function scoreTrackSearchMatch(t, rawQ) {
  const q = String(rawQ || '').trim().toLowerCase();
  const compactQ = normalizeRomajiPhonetic(q);
  const titleL = (t.title || '').toLowerCase();
  const artistL = (t.artist || '').toLowerCase();
  const romL = (t.romaji || '').toLowerCase();
  const spaced = t._romajiSpaced || normalizeRomajiPhoneticSpaced(`${t.title || ''} ${t.artist || ''} ${t.romaji || ''}`);
  const isJapaneseTrack = t.genre === 'K-Pop & J-Pop' || Boolean(t.romaji) || /[\u3040-\u30ff\u4e00-\u9faf]/.test(t.title || '');
  const syllableMode = isSpacedSyllableQuery(q);

  let score = 0;
  if (titleL === q || romL === q) score += 260;
  if (titleL.startsWith(q) || artistL.startsWith(q) || (romL && romL.startsWith(q))) score += 160;
  if (compactQ.length >= 3) {
    const romCompact = romL ? normalizeRomajiPhonetic(romL) : '';
    const titleCompact = normalizeRomajiPhonetic(titleL);
    // Word-start match inside title or romaji (e.g. "shi ra" -> "shiranai" / "shirayuki" / "shira")
    const wordStartRe = new RegExp(`(?:^|\\s)${compactQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    if (wordStartRe.test(spaced)) score += 180;
    if (romCompact && romCompact.includes(compactQ)) score += 150;
    if (titleCompact && titleCompact.includes(compactQ)) score += 110;
  }
  if (titleL.includes(q)) score += 80;
  if (artistL.includes(q)) score += 55;
  // Boost Japanese songs when user types syllable-style Romaji queries like "shi ra" / "yo ru ni"
  if (syllableMode && isJapaneseTrack) score += 120;
  return score;
}

function formatRomajiHint(t) {
  if (!t?.romaji || !/[\u3040-\u30ff\u4e00-\u9faf]/.test(`${t.title || ''} ${t.artist || ''}`)) return '';
  const shortRom = t.romaji.length > 46 ? `${t.romaji.slice(0, 46)}…` : t.romaji;
  return ` · ${shortRom}`;
}

let toastTimer = null;
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), 2600);
}

function isLocalActiveDevice() {
  if (!state.explicitRemoteDeviceId) return true;
  if (state.explicitRemoteDeviceId === state.deviceId) return true;
  // Fall back to local playback if the chosen remote device disconnected
  const stillOnline = state.devices.some((d) => d.id === state.explicitRemoteDeviceId);
  if (!stillOnline) {
    state.explicitRemoteDeviceId = null;
    return true;
  }
  return false;
}

function svgPlay(size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
}

function svgHeart(filled = false, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
}

function svgPlus(size = 15) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`;
}

function svgQueueAdd(size = 15) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="19" y2="6"/><line x1="3" y1="12" x2="13" y2="12"/><line x1="3" y1="18" x2="11" y2="18"/><line x1="17" y1="13" x2="17" y2="21"/><line x1="13" y1="17" x2="21" y2="17"/></svg>`;
}

function svgDeviceIcon(type) {
  if (type === 'iphone' || type === 'android') {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2.5"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
  }
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`;
}

function renderCollageHtml(covers) {
  const valid = (covers || []).filter(Boolean);
  if (valid.length >= 4) {
    return `<div class="collage-2x2">${valid
      .slice(0, 4)
      .map((src) => `<img src="${escapeHtml(src)}" alt="" loading="lazy" />`)
      .join('')}</div>`;
  }
  const single = valid[0] || '/assets/cikify-logo.png';
  return `<img src="${escapeHtml(single)}" alt="" loading="lazy" />`;
}

// ================= YOUTUBE IFRAME ENGINE =================

function initYouTubePlayer() {
  if (state.ytPlayer) return;
  if (!window.YT || !window.YT.Player) {
    setTimeout(initYouTubePlayer, 250);
    return;
  }
  // Pass `origin` whenever hosted on a valid domain/hostname (sslip.io, .local, localhost, HTTPS).
  // Raw private IPv4 addresses (192.168.x.x) are rejected by YouTube with Error 150.
  const isRawPrivateIp =
    /^\d{1,3}(\.\d{1,3}){3}$/.test(window.location.hostname) &&
    window.location.hostname !== '127.0.0.1';

  const playerVars = {
    autoplay: 0,
    controls: 1,
    rel: 0,
    modestbranding: 1,
    playsinline: 1,
    enablejsapi: 1,
    widget_referrer: window.location.href,
  };
  if (!isRawPrivateIp) playerVars.origin = window.location.origin;

  state.ytPlayer = new window.YT.Player('ytPlayerMount', {
    height: '100%',
    width: '100%',
    host: 'https://www.youtube.com',
    playerVars,
    events: {
      onReady: (ev) => {
        state.ytReady = true;
        try {
          const iframe = ev.target.getIframe?.();
          if (iframe) {
            iframe.setAttribute('referrerpolicy', 'origin');
            iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
          }
        } catch {}
        try {
          state.ytPlayer.unMute();
          state.ytPlayer.setVolume(state.muted ? 0 : state.volume);
        } catch {}
        if (state.pendingVideoId) {
          const vid = state.pendingVideoId;
          state.pendingVideoId = null;
          state.ytPlayer.loadVideoById(vid);
          state.ytPlayer.playVideo();
        }
      },
      onStateChange: (ev) => {
        if (!isLocalActiveDevice()) return;
        const YTState = window.YT.PlayerState;
        if (ev.data === YTState.PLAYING) {
          state.ytErrorCount = 0;
          state.isPlaying = true;
          const trueDur = state.ytPlayer.getDuration() || state.currentTrack?.durationSec || 0;
          state.duration = trueDur;
          updatePlayButtonsUI();
          updateMediaSessionState('playing');
          pushStateUpdate(true);
          if (
            state.currentTrack &&
            trueDur > 30 &&
            Math.abs(trueDur - (state.lyricsFetchedDuration || 0)) > 6
          ) {
            fetchAndRenderLyrics(state.currentTrack, trueDur);
          }
        } else if (ev.data === YTState.PAUSED) {
          // Ignore asynchronous PAUSED fired when a remote device took over playback!
          if (Date.now() < state.suppressPausePushUntil) return;
          state.isPlaying = false;
          updatePlayButtonsUI();
          updateMediaSessionState('paused');
          pushStateUpdate(false);
        } else if (ev.data === YTState.ENDED) {
          handleTrackEnded();
        }
      },
      onError: async (ev) => {
        const code = ev?.data;
        state.isPlaying = false;
        updatePlayButtonsUI();

        // NEVER enter an infinite skip loop on iPhone!
        // On embed restriction (101/150/153) or unavailable (100), try ONE fallback Official Audio / Topic version of the SAME song!
        const cur = state.currentTrack;
        if (cur && (code === 101 || code === 150 || code === 100 || code === 153) && state.ytFallbackTriedTrackId !== cur.id) {
          state.ytFallbackTriedTrackId = cur.id;
          showToast(`Mencari sumber audio alternatif untuk "${cur.title}"...`);
          try {
            const res = await fetch(
              `/api/youtube/fallback?artist=${encodeURIComponent(cur.originalArtist || cur.primaryArtist || cur.artist)}&title=${encodeURIComponent(cur.title)}&exclude=${encodeURIComponent(cur.videoId)}`
            );
            const data = await res.json();
            if (data.found && data.videoId && state.currentTrack?.id === cur.id) {
              cur.videoId = data.videoId;
              state.ytPlayer.loadVideoById(data.videoId);
              state.ytPlayer.unMute();
              state.ytPlayer.playVideo();
              return;
            }
          } catch {}
        }

        // Stop cleanly and give clear recovery guidance (with actual YouTube error code)
        const hasLaptop = state.devices.some((d) => d.type === 'desktop' && d.id !== state.deviceId);
        if (code === 5 || code === 2) {
          showToast('Ketuk tombol Putar sekali lagi untuk memulai audio di iPhone');
        } else if (hasLaptop && (state.deviceInfo.type === 'iphone' || state.deviceInfo.type === 'ipad')) {
          showToast(`YouTube membatasi embed iPhone (Kode ${code}) — ketuk ikon iPhone/Connect lalu pilih "Audio Laptop" atau tombol Video`);
        } else {
          showToast(`YouTube membatasi embed di perangkat ini (Kode ${code}) — buka Now Playing → ikon Video, atau gunakan Audio Laptop / Background iPhone`);
        }
      },
    },
  });
}

window.onYouTubeIframeAPIReady = () => {
  initYouTubePlayer();
};

function isAudioTrack(track) {
  return Boolean(track && (track.streamType === 'audio' || track.audioUrl));
}

function wireNativeAudioEvents() {
  const audio = el.nativeAudio;
  if (!audio) return;

  audio.addEventListener('loadedmetadata', () => {
    if (!isAudioTrack(state.currentTrack)) return;
    const dur = audio.duration;
    if (Number.isFinite(dur) && dur > 0) {
      state.duration = dur;
      if (state.currentTrack && !state.currentTrack.durationSec) {
        state.currentTrack.durationSec = Math.round(dur);
        state.currentTrack.duration = formatTime(dur);
      }
      updateProgressUI();
      updateMediaSessionPosition();
      if (state.currentTrack && Math.abs(dur - (state.lyricsFetchedDuration || 0)) > 6) {
        fetchAndRenderLyrics(state.currentTrack, dur);
      }
    }
  });

  audio.addEventListener('timeupdate', () => {
    if (!isAudioTrack(state.currentTrack) || !isLocalActiveDevice() || state.isSeeking) return;
    if (Date.now() < state.seekLockUntil) return;
    state.currentTime = audio.currentTime || 0;
    if (Number.isFinite(audio.duration) && audio.duration > 0) state.duration = audio.duration;
    updateProgressUI();
    syncActiveLyricLine(state.currentTime);
  });

  audio.addEventListener('play', () => {
    if (!isAudioTrack(state.currentTrack)) return;
    state.isPlaying = true;
    updatePlayButtonsUI();
    updateMediaSessionState('playing');
    updateMediaSessionPosition();
    pushStateUpdate(true);
  });

  audio.addEventListener('pause', () => {
    if (!isAudioTrack(state.currentTrack)) return;
    if (Date.now() < state.suppressPausePushUntil) return;
    state.isPlaying = false;
    updatePlayButtonsUI();
    updateMediaSessionState('paused');
    pushStateUpdate(false);
  });

  audio.addEventListener('ended', () => {
    if (!isAudioTrack(state.currentTrack)) return;
    handleTrackEnded();
  });

  audio.addEventListener('error', () => {
    if (!isAudioTrack(state.currentTrack)) return;
    showToast('Gagal memutar stream audio — cek URL atau file.');
    state.isPlaying = false;
    updatePlayButtonsUI();
  });
}

function updateMediaSessionPosition() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  try {
    if (state.duration > 0 && state.currentTime <= state.duration) {
      navigator.mediaSession.setPositionState({
        duration: state.duration,
        playbackRate: 1,
        position: Math.max(0, state.currentTime),
      });
    }
  } catch {}
}

function startProgressTicker() {
  let syncTickCounter = 0;
  setInterval(() => {
    if (!state.isPlaying || state.isSeeking) return;

    // Smooth passive interpolation when following another active device (no backward/forward jitter!)
    const isActiveHere = isLocalActiveDevice() && (!state.activeDeviceId || state.activeDeviceId === state.deviceId);
    if (!isActiveHere) {
      if (state.followSyncEnabled && state.currentTrack && Date.now() >= state.seekLockUntil) {
        const dur = state.duration || state.currentTrack.durationSec || 0;
        if (!dur || state.currentTime + 0.11 <= dur) {
          state.currentTime += 0.11;
          updateProgressUI();
          syncActiveLyricLine(state.currentTime);
        }
      }
      return;
    }

    // Hold steady during buffering window right after seek/track start so progress bar NEVER snaps backward!
    if (Date.now() < state.seekLockUntil) return;

    if (isAudioTrack(state.currentTrack)) {
      const cur = el.nativeAudio?.currentTime || 0;
      const dur = Number.isFinite(el.nativeAudio?.duration) ? el.nativeAudio.duration : state.duration;
      state.currentTime = cur;
      state.duration = dur;
      updateProgressUI();
      syncActiveLyricLine(cur);
    } else if (state.ytReady && state.ytPlayer) {
      const ytState = state.ytPlayer.getPlayerState?.();
      // Only read getCurrentTime() when YouTube is actively playing (not unstarted/buffering stale position)
      if (ytState === window.YT?.PlayerState?.PLAYING) {
        const cur = state.ytPlayer.getCurrentTime?.() || 0;
        const dur = state.ytPlayer.getDuration?.() || state.currentTrack?.durationSec || 0;
        state.currentTime = cur;
        state.duration = dur;
        updateProgressUI();
        syncActiveLyricLine(cur);
      }
    }

    // Periodically broadcast live playback position (~every 2.5s) ONLY from the active device!
    syncTickCounter++;
    if (syncTickCounter % 23 === 0 && state.devices.length > 1) {
      pushStateUpdate(false);
    }
  }, 110);
}

// ================= PLAYBACK CONTROLLER =================

function getAllPlaylists() {
  return [...state.customPlaylists, ...(state.catalog?.playlists || [])];
}

function resolveTracksByIds(ids) {
  return (ids || []).map((id) => state.trackById.get(id)).filter(Boolean);
}

function playTrackFromList(track, list, contextName = 'Cikify', contextId = '', fromRemote = false) {
  if (!track) return;

  // Ensure track is registered in map (for live YouTube search tracks)
  if (!state.trackById.has(track.id)) {
    state.trackById.set(track.id, track);
  }

  state.queue = list && list.length ? [...list] : [track];
  const idx = state.queue.findIndex((t) => t.id === track.id);
  state.queueIndex = idx >= 0 ? idx : 0;
  state.currentTrack = track;
  state.contextName = contextName || state.contextName;
  state.contextId = contextId;
  state.currentTime = 0;
  state.duration = track.durationSec || 0;
  state.isPlaying = true;
  state.seekLockUntil = Date.now() + 1400;
  state.lyricsManualScrollUntil = 0;
  state.lyricsNeedsResyncScroll = false;
  state.ytFallbackTriedTrackId = null;

  updateNowPlayingUI();
  updateProgressUI();
  updatePlayButtonsUI();
  updateQueueBadgeUI();
  updateMediaSessionMetadata(track);
  fetchAndRenderLyrics(track);
  renderLibrary();
  highlightActiveTrackRows();
  if (el.queueModal?.classList.contains('is-open')) renderQueueModal();

  if (!isLocalActiveDevice() && !fromRemote) {
    // Send remote play command to explicitly selected remote device (e.g. iPhone)
    sendSyncCommand('play_track', { track, contextName: state.contextName });
    showToast(`Memutar "${track.title}" di ${state.activeDeviceName}`);
    return;
  }

  // Claim local active playback on the sync server so audio always plays right here
  if (!fromRemote && state.activeDeviceId !== state.deviceId) {
    state.activeDeviceId = state.deviceId;
    state.activeDeviceName = state.deviceInfo.name;
    state.activeDeviceType = state.deviceInfo.type;
    sendSyncCommand('set_active_device', { deviceId: state.deviceId, silent: true });
    renderDeviceStatusUI();
  }

  if (isAudioTrack(track)) {
    // Pause YouTube and play via native HTML5 <audio> (100% iPhone sleep/background support!)
    if (state.ytReady && state.ytPlayer) {
      try { state.ytPlayer.pauseVideo(); } catch {}
    }
    if (state.videoMode) setVideoMode(false);
    el.nativeAudio.src = track.audioUrl;
    el.nativeAudio.volume = state.muted ? 0 : state.volume / 100;
    el.nativeAudio.play().catch(() => {
      state.isPlaying = false;
      updatePlayButtonsUI();
    });
  } else {
    // Pause native <audio> and play via YouTube IFrame Player
    if (el.nativeAudio && !el.nativeAudio.paused) {
      el.nativeAudio.pause();
    }
    if (state.ytReady && state.ytPlayer) {
      state.ytPlayer.loadVideoById(track.videoId);
      if (!state.muted) state.ytPlayer.unMute();
      state.ytPlayer.setVolume(state.muted ? 0 : state.volume);
      state.ytPlayer.playVideo();
    } else {
      state.pendingVideoId = track.videoId;
      initYouTubePlayer();
    }
  }

  if (!fromRemote) {
    pushStateUpdate(true);
  }
}

function triggerPlayBurstAnimation() {
  [el.playPauseBtn, el.fsPlayPauseBtn, el.mobilePlayBtn].forEach((btn) => {
    if (!btn) return;
    btn.classList.remove('is-burst');
    void btn.offsetWidth;
    btn.classList.add('is-burst');
  });
}

function stopPlayback(fromRemote = false) {
  state.isPlaying = false;
  state.currentTime = 0;
  state.activeLyricIndex = -1;

  if (!isLocalActiveDevice() && !fromRemote) {
    sendSyncCommand('toggle_play', { isPlaying: false });
    sendSyncCommand('seek', { time: 0 });
  } else if (isAudioTrack(state.currentTrack) && el.nativeAudio) {
    el.nativeAudio.pause();
    el.nativeAudio.currentTime = 0;
  } else if (state.ytReady && state.ytPlayer) {
    try {
      state.ytPlayer.pauseVideo();
      state.ytPlayer.seekTo(0, true);
    } catch {}
  }

  [el.stopBtn, el.fsStopBtn].forEach((btn) => {
    if (!btn) return;
    btn.classList.remove('is-stopped-flash');
    void btn.offsetWidth;
    btn.classList.add('is-stopped-flash');
  });

  el.npArtStage.classList.add('is-stopped');
  el.fsArtWrap.classList.add('is-stopped');
  setTimeout(() => {
    el.npArtStage.classList.remove('is-stopped');
    el.fsArtWrap.classList.remove('is-stopped');
  }, 360);

  updatePlayButtonsUI();
  updateProgressUI();
  updateActiveLyricClasses(false);
  updateMediaSessionState('paused');
  if (!fromRemote) pushStateUpdate();
  showToast('Pemutaran dihentikan');
}

function togglePlayPause(fromRemote = false) {
  triggerPlayBurstAnimation();
  if (!state.currentTrack) {
    const first = state.catalog?.tracks?.[0];
    if (first) playTrackFromList(first, state.catalog.tracks, 'Beranjak Dewasa Radio', 'pl_beranjak_dewasa');
    return;
  }

  if (!isLocalActiveDevice() && !fromRemote) {
    state.isPlaying = !state.isPlaying;
    updatePlayButtonsUI();
    sendSyncCommand('toggle_play', { isPlaying: state.isPlaying });
    return;
  }

  if (isAudioTrack(state.currentTrack) && el.nativeAudio) {
    if (!el.nativeAudio.src) {
      el.nativeAudio.src = state.currentTrack.audioUrl;
    }
    if (!el.nativeAudio.paused) {
      el.nativeAudio.pause();
      state.isPlaying = false;
    } else {
      el.nativeAudio.volume = state.muted ? 0 : state.volume / 100;
      el.nativeAudio.play().catch(() => {});
      state.isPlaying = true;
    }
    updatePlayButtonsUI();
    if (!fromRemote) pushStateUpdate();
    return;
  }

  if (!state.ytReady || !state.ytPlayer) {
    playTrackFromList(state.currentTrack, state.queue, state.contextName, state.contextId);
    return;
  }

  const ytState = state.ytPlayer.getPlayerState?.();
  if (ytState === window.YT?.PlayerState?.PLAYING) {
    state.ytPlayer.pauseVideo();
    state.isPlaying = false;
  } else {
    if (!state.muted) state.ytPlayer.unMute();
    state.ytPlayer.setVolume(state.muted ? 0 : state.volume);
    if (ytState === -1 || ytState === 5 || !state.ytPlayer.getVideoData?.()?.video_id) {
      state.ytPlayer.loadVideoById(state.currentTrack.videoId);
    } else {
      state.ytPlayer.playVideo();
    }
    state.isPlaying = true;
  }
  updatePlayButtonsUI();
  if (!fromRemote) pushStateUpdate();
}

function playNext(auto = false) {
  if (!state.queue.length) return;
  const now = Date.now();
  if (now - state.lastTrackSwitchAt < 450) return;
  state.lastTrackSwitchAt = now;

  if (!isLocalActiveDevice()) {
    sendSyncCommand('next', {});
    return;
  }
  if (auto && state.repeat === 'one' && state.currentTrack) {
    state.seekLockUntil = Date.now() + 1400;
    state.currentTime = 0;
    updateProgressUI();
    if (isAudioTrack(state.currentTrack) && el.nativeAudio) {
      el.nativeAudio.currentTime = 0;
      el.nativeAudio.play().catch(() => {});
    } else {
      state.ytPlayer?.seekTo(0, true);
      state.ytPlayer?.playVideo();
    }
    return;
  }
  let nextIndex;
  if (state.shuffle && state.queue.length > 1) {
    do {
      nextIndex = Math.floor(Math.random() * state.queue.length);
    } while (nextIndex === state.queueIndex);
  } else {
    nextIndex = state.queueIndex + 1;
    if (nextIndex >= state.queue.length) {
      if (state.repeat === 'all' || !auto) nextIndex = 0;
      else {
        state.isPlaying = false;
        updatePlayButtonsUI();
        return;
      }
    }
  }
  playTrackFromList(state.queue[nextIndex], state.queue, state.contextName, state.contextId);
}

function playPrev() {
  if (!state.queue.length) return;
  const now = Date.now();
  if (now - state.lastTrackSwitchAt < 450) return;
  state.lastTrackSwitchAt = now;

  if (!isLocalActiveDevice()) {
    sendSyncCommand('prev', {});
    return;
  }
  if (state.currentTime > 4) {
    state.seekLockUntil = Date.now() + 1400;
    state.currentTime = 0;
    updateProgressUI();
    if (isAudioTrack(state.currentTrack) && el.nativeAudio) {
      el.nativeAudio.currentTime = 0;
    } else if (state.ytReady && state.ytPlayer) {
      state.ytPlayer.seekTo(0, true);
    }
    pushStateUpdate(false);
    return;
  }
  const prevIndex = state.queueIndex > 0 ? state.queueIndex - 1 : state.queue.length - 1;
  playTrackFromList(state.queue[prevIndex], state.queue, state.contextName, state.contextId);
}

function handleTrackEnded() {
  const now = Date.now();
  const curId = state.currentTrack?.id || '';
  if (curId && curId === state.lastEndedTrackId && now - state.lastEndedAt < 2500) return;
  state.lastEndedTrackId = curId;
  state.lastEndedAt = now;
  playNext(true);
}

function seekToFraction(pct) {
  const dur = state.duration || state.currentTrack?.durationSec || 0;
  if (!dur) return;
  const targetSec = (pct / 100) * dur;
  state.seekLockUntil = Date.now() + 1500;
  state.lyricsManualScrollUntil = 0;
  state.lyricsNeedsResyncScroll = false;
  state.currentTime = targetSec;
  updateProgressUI();
  syncActiveLyricLine(targetSec, true);

  if (!isLocalActiveDevice()) {
    sendSyncCommand('seek', { time: targetSec });
    return;
  }
  if (isAudioTrack(state.currentTrack) && el.nativeAudio) {
    el.nativeAudio.currentTime = targetSec;
    updateMediaSessionPosition();
    pushStateUpdate(false);
    return;
  }
  if (state.ytReady && state.ytPlayer) {
    state.ytPlayer.seekTo(targetSec, true);
    pushStateUpdate(false);
  }
}

function setVolume(val) {
  state.volume = Math.max(0, Math.min(100, Number(val)));
  state.muted = state.volume === 0;
  el.volumeSlider.value = String(state.volume);
  updateSliderFill(el.volumeSlider, state.volume);

  if (el.nativeAudio) {
    el.nativeAudio.volume = state.muted ? 0 : state.volume / 100;
  }
  if (!isLocalActiveDevice()) {
    sendSyncCommand('set_volume', { volume: state.volume });
    return;
  }
  if (state.ytReady && state.ytPlayer) {
    state.ytPlayer.setVolume(state.muted ? 0 : state.volume);
  }
}

// ================= MEDIA SESSION API (iPhone Lock Screen & AirPods) =================

function updateMediaSessionMetadata(track) {
  if (!('mediaSession' in navigator) || !track) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: `${track.genre} · Cikify`,
      artwork: [
        { src: track.thumbnail, sizes: '480x360', type: 'image/jpeg' },
        { src: '/assets/cikify-logo.png', sizes: '512x512', type: 'image/png' },
      ],
    });
    navigator.mediaSession.setActionHandler('play', () => togglePlayPause());
    navigator.mediaSession.setActionHandler('pause', () => togglePlayPause());
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.seekTime != null && state.ytReady) {
        state.ytPlayer.seekTo(details.seekTime, true);
      }
    });
  } catch {
    // Media Session partially supported on some browsers
  }
}

function updateMediaSessionState(playbackState) {
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = playbackState;
    } catch {
      // ignore
    }
  }
}

// ================= SYNCED LYRICS ENGINE (LRC + Auto-Scroll + Click-to-Seek) =================

function parseLrcText(lrc) {
  const lines = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const rawLine of String(lrc || '').split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(regex)];
    const text = rawLine.replace(regex, '').trim();
    if (!matches.length || !text) continue;
    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const msRaw = m[3] || '0';
      const frac = parseInt(msRaw, 10) / Math.pow(10, msRaw.length);
      lines.push({ time: mins * 60 + secs + frac, text });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

function buildEstimatedLines(plainLyrics, durationSec) {
  const raw = String(plainLyrics || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!raw.length) return [];
  const total = Math.max(durationSec || 210, 60);
  const start = Math.min(10, total * 0.06);
  const usable = Math.max(total * 0.86, 30);
  const step = usable / raw.length;
  return raw.map((text, idx) => ({
    time: Number((start + idx * step).toFixed(2)),
    text,
  }));
}

function getCurrentLyricOffset() {
  const id = state.currentTrack?.id;
  if (!id) return 0;
  return Number(state.lyricsOffsets[id] || 0);
}

function adjustLyricOffset(deltaSec) {
  const id = state.currentTrack?.id;
  if (!id) return;
  const next = deltaSec === 0 ? 0 : Math.round((getCurrentLyricOffset() + deltaSec) * 10) / 10;
  state.lyricsOffsets[id] = Math.max(-45, Math.min(45, next));
  localStorage.setItem(STORAGE_LYRIC_OFFSETS, JSON.stringify(state.lyricsOffsets));
  const label = formatOffsetLabel(state.lyricsOffsets[id]);
  const valEl = document.getElementById('stageLyricOffsetVal');
  if (valEl) valEl.textContent = label;
  if (el.lfOffsetVal) el.lfOffsetVal.textContent = label;
  if (el.npOffsetVal) el.npOffsetVal.textContent = label;
  syncActiveLyricLine(state.currentTime, true);
}

function formatOffsetLabel(sec) {
  const n = Number(sec || 0);
  if (n === 0) return '0.0s';
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}s`;
}

let lyricsRequestId = 0;
async function fetchAndRenderLyrics(track, overrideDuration = 0) {
  const reqId = ++lyricsRequestId;
  const targetDur = Math.round(overrideDuration || track.durationSec || state.duration || 0);
  state.lyricsFetchedDuration = targetDur;
  state.lyricsLines = [];
  state.lyricsSynced = false;
  state.lyricsLoading = true;
  state.lyricsEmptyMessage = '';
  state.lyricsLrcDuration = 0;
  state.activeLyricIndex = -1;
  renderAllLyricsContainers();

  const fetchFromServerOrDirect = async () => {
    try {
      const lookupArtist = track.originalArtist || track.primaryArtist || track.artist;
      const res = await fetch(
        `/api/lyrics?artist=${encodeURIComponent(lookupArtist)}&title=${encodeURIComponent(track.title)}&duration=${targetDur}`
      );
      if (res.ok) return await res.json();
    } catch {}
    try {
      const cleanTitle = track.title.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').trim();
      const cleanArtist = (track.originalArtist || track.primaryArtist || track.artist || '').split(/,|ft\.|feat\.|&/i)[0].trim();
      const r = await fetch(
        `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`
      );
      const list = await r.json();
      const synced = Array.isArray(list) ? list.filter((item) => item.syncedLyrics) : [];
      if (synced.length) {
        synced.sort((a, b) => Math.abs((a.duration || 0) - targetDur) - Math.abs((b.duration || 0) - targetDur));
        const best = synced[0];
        return { found: true, lrcDuration: best.duration || 0, plainLyrics: best.plainLyrics || '', syncedLyrics: best.syncedLyrics || '' };
      }
      const best = Array.isArray(list) ? list.find((item) => item.plainLyrics) : null;
      if (best) return { found: true, lrcDuration: best.duration || 0, plainLyrics: best.plainLyrics || '', syncedLyrics: '' };
    } catch {}
    return { found: false, plainLyrics: '', syncedLyrics: '' };
  };

  const data = await fetchFromServerOrDirect();
  if (reqId !== lyricsRequestId) return;

  state.lyricsLoading = false;
  state.lyricsLrcDuration = Number(data.lrcDuration || 0);
  const parsedLrc = data.syncedLyrics ? parseLrcText(data.syncedLyrics) : [];

  if (parsedLrc.length > 0) {
    state.lyricsLines = parsedLrc;
    state.lyricsSynced = true;
  } else if (data.found && data.plainLyrics) {
    state.lyricsLines = buildEstimatedLines(data.plainLyrics, targetDur || track.durationSec || state.duration);
    state.lyricsSynced = false;
  } else {
    state.lyricsLines = [];
    state.lyricsEmptyMessage = `Lirik belum tersedia untuk "${track.title}". Kamu bisa menonton video musik YouTube langsung lewat tombol Video.`;
  }

  renderAllLyricsContainers();
  syncActiveLyricLine(state.currentTime, true);
}

function renderAllLyricsContainers() {
  // 1. Right Panel Lyrics Preview
  if (state.lyricsLoading) {
    el.npLyricsBody.className = 'lyrics-preview-body is-muted';
    el.npLyricsBody.textContent = 'Memuat lirik tersinkronisasi...';
  } else if (!state.lyricsLines.length) {
    el.npLyricsBody.className = 'lyrics-preview-body is-muted';
    el.npLyricsBody.textContent = state.lyricsEmptyMessage || 'Pilih lagu untuk melihat lirik.';
  } else {
    el.npLyricsBody.className = 'lyrics-preview-lines';
    el.npLyricsBody.innerHTML = state.lyricsLines
      .map(
        (line, i) =>
          `<button class="lyric-preview-line" data-lyric-idx="${i}" data-lyric-time="${line.time}" type="button">${escapeHtml(line.text)}</button>`
      )
      .join('');
    el.npLyricsBody.scrollTop = 0;
    bindLyricSeekButtons(el.npLyricsBody);
  }

  // 2. Fullscreen Sheet "Pratinjau Lirik" Card (Screenshot 3!)
  if (el.fsPreviewSyncPill) {
    el.fsPreviewSyncPill.textContent = state.lyricsLoading
      ? 'Memuat...'
      : state.lyricsSynced
      ? 'Tersinkronisasi'
      : state.lyricsLines.length
      ? 'Estimasi'
      : 'Info';
  }
  if (el.fsLyricsPreviewLines) {
    if (state.lyricsLoading) {
      el.fsLyricsPreviewLines.innerHTML = `<div style="color:var(--color-muted); font-size:0.9rem;">Memuat lirik tersinkronisasi...</div>`;
    } else if (!state.lyricsLines.length) {
      el.fsLyricsPreviewLines.innerHTML = `<div style="color:var(--color-muted); font-size:0.9rem;">${escapeHtml(state.lyricsEmptyMessage)}</div>`;
    } else {
      el.fsLyricsPreviewLines.innerHTML = state.lyricsLines
        .map(
          (line, i) =>
            `<button class="lyric-preview-line" data-lyric-idx="${i}" data-lyric-time="${line.time}" type="button">${escapeHtml(line.text)}</button>`
        )
        .join('');
      bindLyricSeekButtons(el.fsLyricsPreviewLines);
    }
  }

  // 3. Fullscreen Immersive Lyrics Overlay (Screenshot 4!)
  if (state.lyricsLoading) {
    el.fsLyricsBox.innerHTML = `<div style="color:var(--color-muted); text-align:center;">Memuat lirik...</div>`;
  } else if (!state.lyricsLines.length) {
    el.fsLyricsBox.innerHTML = `<div style="color:var(--color-muted); text-align:center;">${escapeHtml(state.lyricsEmptyMessage)}</div>`;
  } else {
    el.fsLyricsBox.innerHTML = state.lyricsLines
      .map(
        (line, i) =>
          `<button class="lyric-line" data-lyric-idx="${i}" data-lyric-time="${line.time}" type="button">${escapeHtml(line.text)}</button>`
      )
      .join('');
    bindLyricSeekButtons(el.fsLyricsBox);
  }

  // 4. Main Stage Spotify-Style Lyrics View (if currently open)
  if (state.view.type === 'lyrics') {
    renderLyricsStageView();
  }
}

function bindLyricSeekButtons(container) {
  container.querySelectorAll('[data-lyric-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTime = parseFloat(btn.getAttribute('data-lyric-time'));
      if (Number.isNaN(targetTime)) return;
      seekToSeconds(targetTime);
    });
  });
}

function seekToSeconds(targetSec) {
  const dur = state.duration || state.currentTrack?.durationSec || 0;
  state.seekLockUntil = Date.now() + 1500;
  state.lyricsManualScrollUntil = 0;
  state.lyricsNeedsResyncScroll = false;
  state.currentTime = Math.max(0, dur ? Math.min(dur, targetSec) : targetSec);
  updateProgressUI();
  syncActiveLyricLine(state.currentTime, true);

  if (!isLocalActiveDevice()) {
    sendSyncCommand('seek', { time: state.currentTime });
    return;
  }
  if (isAudioTrack(state.currentTrack) && el.nativeAudio) {
    el.nativeAudio.currentTime = state.currentTime;
    if (el.nativeAudio.paused) {
      el.nativeAudio.play().catch(() => {});
      state.isPlaying = true;
      updatePlayButtonsUI();
    }
    pushStateUpdate(false);
    return;
  }
  if (state.ytReady && state.ytPlayer) {
    state.ytPlayer.seekTo(state.currentTime, true);
    if (!state.isPlaying) {
      if (!state.muted) state.ytPlayer.unMute();
      state.ytPlayer.playVideo();
      state.isPlaying = true;
      updatePlayButtonsUI();
    }
    pushStateUpdate(false);
  }
}

function syncActiveLyricLine(currentSec, forceScroll = false) {
  if (!state.lyricsLines.length) return;
  const offset = getCurrentLyricOffset();
  // Exact match to LRC timestamp adjusted by user's sync offset (positive offset shifts lyrics earlier)
  const t = currentSec + offset + (state.lyricsSynced ? 0.12 : 0);
  let newIndex = -1;
  for (let i = 0; i < state.lyricsLines.length; i++) {
    if (state.lyricsLines[i].time <= t) newIndex = i;
    else break;
  }

  const now = Date.now();
  const manualPauseOver = now > state.lyricsManualScrollUntil;

  if (newIndex !== state.activeLyricIndex || forceScroll) {
    state.activeLyricIndex = newIndex;
    const allowScroll = forceScroll || manualPauseOver;
    state.lyricsNeedsResyncScroll = !allowScroll;
    updateActiveLyricClasses(allowScroll);
  } else if (state.lyricsNeedsResyncScroll && manualPauseOver) {
    state.lyricsNeedsResyncScroll = false;
    updateActiveLyricClasses(true);
  }
}

function updateActiveLyricClasses(autoScroll = true, instant = false) {
  const idx = state.activeLyricIndex;
  const containers = [
    el.npLyricsBody,
    el.fsLyricsPreviewLines,
    el.fsLyricsBox,
    document.getElementById('stageLyricsWrap'),
  ].filter(Boolean);

  for (const container of containers) {
    const nodes = container.querySelectorAll('[data-lyric-idx]');
    let activeEl = null;
    nodes.forEach((node) => {
      const i = Number(node.getAttribute('data-lyric-idx'));
      node.classList.toggle('is-active', i === idx);
      node.classList.toggle('is-past', idx >= 0 && i < idx);
      node.classList.toggle('is-upcoming', idx === -1 && i === 0);
      if (i === idx) activeEl = node;
    });

    if (!autoScroll) continue;

    // Resolve the actual scrollable box: for #stageLyricsWrap it's el.mainScroll; for others it's the container itself
    const isStage = container.id === 'stageLyricsWrap';
    const scrollBox = isStage ? el.mainScroll : container;
    if (!scrollBox || scrollBox.offsetParent === null) continue;

    const behavior = instant ? 'instant' : 'smooth';

    if (idx === -1) {
      // During song intro before line 0 starts, keep lyrics cleanly positioned at the top
      scrollBox.scrollTo({ top: 0, behavior });
      continue;
    }

    if (activeEl) {
      // Place active sung line cleanly in the upper focus zone (~24%-28% from top)
      // so lyrics continuously glide UPWARD as the music progresses and upcoming lines stay clearly visible below!
      const anchorRatio = isStage ? 0.28 : container === el.fsLyricsBox ? 0.26 : 0.24;
      const boxRect = scrollBox.getBoundingClientRect();
      const elRect = activeEl.getBoundingClientRect();
      const targetTop =
        scrollBox.scrollTop +
        (elRect.top - boxRect.top) -
        scrollBox.clientHeight * anchorRatio;
      scrollBox.scrollTo({ top: Math.max(0, targetTop), behavior });
    }
  }
}

function renderLyricsStageView() {
  const t = state.currentTrack;
  const syncLabel = state.lyricsLoading
    ? 'Memuat...'
    : state.lyricsSynced
    ? 'Lirik Tersinkronisasi'
    : state.lyricsLines.length
    ? 'Auto-Scroll Estimasi'
    : 'Lirik Tidak Tersedia';

  el.mainScroll.innerHTML = `
    <section class="lyrics-stage">
      <div class="lyrics-stage-head">
        <div class="lyrics-stage-meta">
          <span style="font-family:var(--font-display); font-weight:800; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            ${escapeHtml(state.contextName)} ${t ? `· ${escapeHtml(t.title)}` : ''}
          </span>
          <span class="lyrics-sync-pill">${escapeHtml(syncLabel)}</span>
        </div>
        <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
          <div class="lyric-offset-ctrl" title="Sesuaikan timing lirik bila video musik memiliki intro">
            <button class="lyric-offset-btn" id="lyricSlowBtn" type="button" title="Mundurkan lirik 0.5 detik">-0.5s</button>
            <button class="lyric-offset-val" id="stageLyricOffsetVal" type="button" title="Reset sinkronisasi ke 0.0s">${formatOffsetLabel(getCurrentLyricOffset())}</button>
            <button class="lyric-offset-btn" id="lyricFastBtn" type="button" title="Majukan lirik 0.5 detik">+0.5s</button>
          </div>
          <button class="action-ghost-btn" id="lyricsStageFsBtn" type="button">Penuh</button>
          <button class="action-ghost-btn" id="lyricsStageCloseBtn" type="button">Tutup</button>
        </div>
      </div>

      <div class="lyrics-lines-wrap" id="stageLyricsWrap">
        ${
          state.lyricsLoading
            ? `<div style="color:var(--color-muted); font-size:1.1rem;">Memuat lirik tersinkronisasi...</div>`
            : state.lyricsLines.length
            ? state.lyricsLines
                .map(
                  (line, i) =>
                    `<button class="lyric-line ${i === state.activeLyricIndex ? 'is-active' : i < state.activeLyricIndex ? 'is-past' : ''}" data-lyric-idx="${i}" data-lyric-time="${line.time}" type="button">${escapeHtml(line.text)}</button>`
                )
                .join('')
            : `<div style="color:var(--color-muted); font-size:1.05rem;">${escapeHtml(state.lyricsEmptyMessage || 'Belum ada lirik untuk lagu ini.')}</div>`
        }
      </div>
    </section>
  `;

  document.getElementById('lyricSlowBtn')?.addEventListener('click', () => adjustLyricOffset(-0.5));
  document.getElementById('lyricFastBtn')?.addEventListener('click', () => adjustLyricOffset(0.5));
  document.getElementById('stageLyricOffsetVal')?.addEventListener('click', () => adjustLyricOffset(0));
  document.getElementById('lyricsStageFsBtn')?.addEventListener('click', () => openFullscreen(true));
  document.getElementById('lyricsStageCloseBtn')?.addEventListener('click', () => {
    if (state.historyIndex > 0) {
      state.historyIndex--;
      navigate(state.history[state.historyIndex], false);
    } else {
      navigate({ type: 'home', genreFilter: 'Semua' });
    }
  });

  const wrap = document.getElementById('stageLyricsWrap');
  if (wrap) {
    bindLyricSeekButtons(wrap);
    if (state.activeLyricIndex >= 0) {
      requestAnimationFrame(() => updateActiveLyricClasses(true, true));
    }
  }
}

// ================= REAL-TIME CIKIFY CONNECT (iPhone & MULTI-DEVICE) =================

async function initNetworkAndSync() {
  try {
    const res = await fetch('/api/network');
    const net = await res.json();
    state.lanUrl = net.lanUrl || window.location.origin;
    el.lanUrlText.textContent = state.lanUrl;
    el.connectQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=6&color=150d24&bgcolor=f6f1e6&data=${encodeURIComponent(state.lanUrl)}`;

    // If opened on a raw LAN IP (e.g. old iPhone Home Screen shortcut to 192.168.x.x),
    // automatically upgrade to the YouTube-compatible domain (sslip.io or .local) so Error 150 never happens!
    const host = window.location.hostname;
    const isRawLanIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host !== '127.0.0.1';
    if (isRawLanIp && !window.location.search.includes('rawip=1')) {
      const candidates = [net.lanUrl, net.sslipUrl, net.mdnsUrl].filter(
        (u, idx, arr) => u && !u.includes(`//${host}`) && arr.indexOf(u) === idx
      );
      for (const candidate of candidates) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1800);
          const ping = await fetch(`${candidate}/api/network`, { signal: ctrl.signal });
          clearTimeout(timer);
          if (ping.ok) {
            window.location.replace(`${candidate}${window.location.pathname}${window.location.search}`);
            return;
          }
        } catch {
          // Try next candidate
        }
      }
    }
    if (net.supportsSync === false) {
      el.deviceStatusText.textContent = `Cikify Cloud 24 Jam · ${state.lanUrl}`;
      renderConnectDeviceList();
      renderAudioRouteCards();
      return;
    }
  } catch {
    state.lanUrl = window.location.origin;
    el.lanUrlText.textContent = state.lanUrl;
  }

  connectSseStream();
}

function connectSseStream() {
  if (state.sse) state.sse.close();
  const params = new URLSearchParams({
    deviceId: state.deviceId,
    deviceName: state.deviceInfo.name,
    deviceType: state.deviceInfo.type,
  });

  const sse = new EventSource(`/api/sync/stream?${params.toString()}`);
  state.sse = sse;

  sse.addEventListener('sync', (ev) => {
    try {
      const data = JSON.parse(ev.data);
      state.devices = data.devices || [];
      const sess = data.session || {};
      const incomingRev = Number(sess.revision || 0);

      // Ignore out-of-order / stale sync packets (fixes seek & track ping-pong!)
      if (incomingRev > 0 && incomingRev < state.lastSyncRevision) {
        renderDeviceStatusUI();
        renderConnectDeviceList();
        renderAudioRouteCards();
        return;
      }
      if (incomingRev > 0) state.lastSyncRevision = incomingRev;

      state.activeDeviceId = sess.activeDeviceId;
      state.activeDeviceName = sess.activeDeviceName;
      state.activeDeviceType = sess.activeDeviceType;

      // Never overwrite our own playback state from our own echoed sync event!
      const isEcho = sess.lastSenderId === state.deviceId;

      // REAL-TIME FOLLOW SYNC (iPhone <-> Laptop):
      // Whenever another connected device (e.g. iPhone or Laptop) is actively playing a song and Follow Sync is ON,
      // automatically mirror its song, cover art, lyrics, and smooth progress bar right here without ping-pong!
      if (!isEcho && state.followSyncEnabled && sess.activeDeviceId && sess.activeDeviceId !== state.deviceId && sess.track) {
        const trackChanged = state.currentTrack?.id !== sess.track.id;
        state.currentTrack = sess.track;
        state.contextName = sess.contextName || state.contextName;
        state.isPlaying = Boolean(sess.isPlaying);
        state.duration = sess.duration || sess.track.durationSec || 0;

        // Only snap currentTime if track changed OR drift exceeds 2.5 seconds (prevents seek bar jumping back & forth!)
        const remoteTime = Number(sess.currentTime || 0);
        if (trackChanged || Math.abs(state.currentTime - remoteTime) > 2.5) {
          state.currentTime = remoteTime;
        }

        // Pause local audio cleanly WITHOUT triggering a PAUSED state_update echo back to server!
        if (sess.isPlaying && state.ytReady && state.ytPlayer) {
          try {
            if (state.ytPlayer.getPlayerState?.() === window.YT?.PlayerState?.PLAYING) {
              state.suppressPausePushUntil = Date.now() + 2200;
              state.ytPlayer.pauseVideo();
            }
          } catch {}
        }
        if (sess.isPlaying && el.nativeAudio && !el.nativeAudio.paused) {
          state.suppressPausePushUntil = Date.now() + 2200;
          el.nativeAudio.pause();
        }
        updateNowPlayingUI();
        updateProgressUI();
        updatePlayButtonsUI();
        syncActiveLyricLine(state.currentTime);
        if (trackChanged) fetchAndRenderLyrics(sess.track, state.duration);
      }

      renderDeviceStatusUI();
      renderConnectDeviceList();
      renderAudioRouteCards();
      updateOutputLabelsUI();
    } catch {
      // ignore malformed SSE
    }
  });

  sse.addEventListener('playlists_updated', (ev) => {
    try {
      const data = JSON.parse(ev.data);
      if (data.senderId && data.senderId === state.deviceId) return;
      if (data.store) {
        applySyncedPlaylistStore(data.store, { silent: false, sourceLabel: 'Sinkron Real-Time Wi-Fi' });
      }
    } catch {}
  });

  sse.addEventListener('command', (ev) => {
    try {
      const cmd = JSON.parse(ev.data);
      if (cmd.senderId === state.deviceId) return;

      if (cmd.type === 'handoff') {
        if (cmd.activeDeviceId === state.deviceId) {
          // This device just became active! Resume track here at exact timestamp
          state.explicitRemoteDeviceId = null;
          if (cmd.session?.track) {
            const resumeSec = Number(cmd.session.currentTime || 0);
            playTrackFromList(cmd.session.track, state.queue.length ? state.queue : [cmd.session.track], cmd.session.contextName, '', true);
            if (resumeSec > 2) {
              setTimeout(() => seekToSeconds(resumeSec), 650);
            }
          }
          if (!cmd.silent) showToast(`Pemutaran dipindahkan ke ${state.deviceInfo.name}`);
        } else {
          // Another device (e.g. iPhone or Laptop) took over -> pause local audio silently
          state.suppressPausePushUntil = Date.now() + 2200;
          if (state.ytReady && state.ytPlayer) {
            try { state.ytPlayer.pauseVideo(); } catch {}
          }
          if (el.nativeAudio && !el.nativeAudio.paused) {
            el.nativeAudio.pause();
          }
          if (!cmd.silent) showToast(`Diputar di ${cmd.activeDeviceName}`);
        }
        renderAudioRouteCards();
        updateOutputLabelsUI();
        return;
      }

      if (cmd.type === 'queue_update' && Array.isArray(cmd.payload?.queue)) {
        state.queue = cmd.payload.queue;
        for (const t of state.queue) {
          if (t?.id && !state.trackById.has(t.id)) state.trackById.set(t.id, t);
        }
        if (typeof cmd.payload.queueIndex === 'number') {
          state.queueIndex = cmd.payload.queueIndex;
        }
        updateQueueBadgeUI();
        if (el.queueModal?.classList.contains('is-open')) renderQueueModal();
        return;
      }

      // Only execute remote playback commands if THIS device is the active device
      if (cmd.targetDeviceId !== state.deviceId) return;

      if (cmd.type === 'play_track' && cmd.payload?.track) {
        playTrackFromList(cmd.payload.track, state.queue.length ? state.queue : [cmd.payload.track], cmd.payload.contextName, '', true);
      } else if (cmd.type === 'toggle_play') {
        if (cmd.payload?.isPlaying && !state.isPlaying) togglePlayPause(true);
        else if (cmd.payload?.isPlaying === false && state.isPlaying) togglePlayPause(true);
        else togglePlayPause(true);
      } else if (cmd.type === 'seek' && typeof cmd.payload?.time === 'number') {
        seekToSeconds(cmd.payload.time);
      } else if (cmd.type === 'set_volume' && typeof cmd.payload?.volume === 'number') {
        setVolume(cmd.payload.volume);
      } else if (cmd.type === 'next') {
        playNext(false);
      } else if (cmd.type === 'prev') {
        playPrev();
      }
    } catch {
      // ignore
    }
  });
}

async function sendSyncCommand(type, payload) {
  try {
    await fetch('/api/sync/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, senderId: state.deviceId, payload }),
    });
  } catch {
    // offline or single-device mode
  }
}

let lastPushTs = 0;
function pushStateUpdate(claimActive = false) {
  const now = Date.now();
  if (!claimActive && now - lastPushTs < 450) return;
  if (!claimActive && now < state.suppressPausePushUntil) return;
  if (!isLocalActiveDevice()) return;
  if (!claimActive && state.activeDeviceId && state.activeDeviceId !== state.deviceId) return;
  lastPushTs = now;
  sendSyncCommand('state_update', {
    claimActive,
    track: state.currentTrack,
    contextName: state.contextName,
    isPlaying: state.isPlaying,
    currentTime: state.currentTime,
    duration: state.duration,
    volume: state.volume,
    audioOutputName: state.selectedAudioOutputName,
  });
}

// ================= AUDIO OUTPUT SELECTOR (HEADSET / BLUETOOTH vs INTERNAL SPEAKER) =================

async function refreshAudioOutputs(requestPermission = false) {
  const isIOS = /iPhone|iPad/i.test(navigator.userAgent || '');
  const outputs = [
    { deviceId: 'default', label: isIOS ? 'Speaker Bawaan iPhone' : 'Speaker Bawaan / Default', kind: 'internal' },
  ];

  if (navigator.mediaDevices?.enumerateDevices) {
    try {
      if (requestPermission && navigator.mediaDevices.getUserMedia) {
        // Brief mic permission unlock lets browsers reveal exact Bluetooth headset names (e.g. AirPods / Olike T405)
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((tr) => tr.stop());
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      const sinks = list.filter((d) => d.kind === 'audiooutput');
      for (const dev of sinks) {
        if (!dev.deviceId || dev.deviceId === 'default' || dev.deviceId === 'communications') continue;
        const label = dev.label || 'Perangkat Audio Eksternal';
        const isHeadset = /(headset|headphone|earphone|airpods|buds|bluetooth|tws|olike|jbl|sony|bose|usb|hands-free)/i.test(label);
        outputs.push({
          deviceId: dev.deviceId,
          label,
          kind: isHeadset ? 'headset' : 'speaker',
        });
      }
    } catch {
      // User declined permission or browser restricts enumerateDevices
    }
  }

  state.audioOutputs = outputs;
  renderAudioOutputList();
  renderAudioRouteCards();
  updateOutputLabelsUI();
}

function getConnectedDeviceByRole(role) {
  if (role === 'iphone') {
    return state.devices.find((d) => d.type === 'iphone' || d.type === 'ipad' || d.type === 'android') || null;
  }
  return state.devices.find((d) => d.type === 'desktop') || null;
}

function getActiveAudioRoute() {
  if (state.preferredBluetoothMode) return 'bluetooth';
  const activeOut = state.audioOutputs.find((o) => o.deviceId === state.selectedAudioOutputId);
  if (activeOut && activeOut.kind === 'headset' && isLocalActiveDevice()) return 'bluetooth';

  const effType = !isLocalActiveDevice()
    ? state.activeDeviceType
    : state.deviceInfo.type;
  if (effType === 'iphone' || effType === 'ipad' || effType === 'android') return 'iphone';
  return 'laptop';
}

function renderAudioRouteCards() {
  if (!el.routeIphoneBtn || !el.routeBluetoothBtn || !el.routeLaptopBtn) return;

  const isPhoneHere = state.deviceInfo.type === 'iphone' || state.deviceInfo.type === 'ipad' || state.deviceInfo.type === 'android';
  const iphoneDev = getConnectedDeviceByRole('iphone');
  const laptopDev = getConnectedDeviceByRole('laptop');
  const btDevice = state.audioOutputs.find((o) => o.kind === 'headset');
  const activeRoute = getActiveAudioRoute();

  // Subtitles reflecting live device & Bluetooth connection status
  if (el.routeIphoneSub) {
    if (isPhoneHere) el.routeIphoneSub.textContent = 'Speaker HP ini · Laptop ikut';
    else if (iphoneDev) el.routeIphoneSub.textContent = `${iphoneDev.name} tersambung`;
    else el.routeIphoneSub.textContent = 'Scan QR di Safari iPhone';
  }
  if (el.routeBluetoothSub) {
    if (btDevice) el.routeBluetoothSub.textContent = btDevice.label;
    else if (isPhoneHere) el.routeBluetoothSub.textContent = 'AirPods / TWS Bluetooth';
    else el.routeBluetoothSub.textContent = 'Pilih Headset tersambung';
  }
  if (el.routeLaptopSub) {
    if (!isPhoneHere) el.routeLaptopSub.textContent = 'Speaker Laptop ini';
    else if (laptopDev) el.routeLaptopSub.textContent = `${laptopDev.name} · iPhone remote`;
    else el.routeLaptopSub.textContent = 'Buka Cikify di Laptop';
  }

  const cards = [
    { btn: el.routeIphoneBtn, key: 'iphone', label: 'Audio iPhone' },
    { btn: el.routeBluetoothBtn, key: 'bluetooth', label: btDevice ? btDevice.label : 'Bluetooth / Headset' },
    { btn: el.routeLaptopBtn, key: 'laptop', label: 'Audio Laptop' },
  ];

  for (const c of cards) {
    const isAct = activeRoute === c.key;
    c.btn.classList.toggle('is-active', isAct);
    c.btn.setAttribute('aria-checked', String(isAct));
  }
  if (el.audioRouteActiveBadge) {
    const activeCard = cards.find((c) => c.key === activeRoute);
    el.audioRouteActiveBadge.textContent = activeCard ? activeCard.label : 'Aktif';
  }
}

async function chooseAudioRoute(route) {
  const isPhoneHere = state.deviceInfo.type === 'iphone' || state.deviceInfo.type === 'ipad' || state.deviceInfo.type === 'android';

  if (route === 'iphone') {
    state.preferredBluetoothMode = false;
    if (isPhoneHere) {
      state.explicitRemoteDeviceId = null;
      await selectAudioOutput('default', 'Speaker Bawaan iPhone');
      state.activeDeviceId = state.deviceId;
      state.activeDeviceName = state.deviceInfo.name;
      state.activeDeviceType = state.deviceInfo.type;
      sendSyncCommand('set_active_device', { deviceId: state.deviceId, silent: true });
      if (state.currentTrack) {
        playTrackFromList(state.currentTrack, state.queue.length ? state.queue : [state.currentTrack], state.contextName, state.contextId);
      }
      showToast('Audio aktif lewat Speaker iPhone');
    } else {
      const iphoneDev = getConnectedDeviceByRole('iphone');
      if (!iphoneDev) {
        el.connectQrSection?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        showToast('Buka tautan / scan QR di Safari iPhone dulu agar tersambung');
        return;
      }
      state.explicitRemoteDeviceId = iphoneDev.id;
      state.suppressPausePushUntil = Date.now() + 2200;
      if (state.ytReady && state.ytPlayer) {
        try { state.ytPlayer.pauseVideo(); } catch {}
      }
      if (el.nativeAudio && !el.nativeAudio.paused) el.nativeAudio.pause();
      sendSyncCommand('set_active_device', { deviceId: iphoneDev.id });
      showToast(`Audio dialihkan ke ${iphoneDev.name}`);
    }
  } else if (route === 'bluetooth') {
    state.preferredBluetoothMode = true;
    const isIOS = /iPhone|iPad/i.test(navigator.userAgent || '');
    if (isIOS) {
      state.selectedAudioOutputName = 'Bluetooth / Headset';
      openNativeIOSAudioPicker();
    } else {
      let bt = state.audioOutputs.find((o) => o.kind === 'headset');
      if (!bt) {
        await refreshAudioOutputs(true);
        bt = state.audioOutputs.find((o) => o.kind === 'headset');
      }
      if (bt) {
        await selectAudioOutput(bt.deviceId, bt.label);
      } else {
        state.selectedAudioOutputName = 'Bluetooth / Headset';
        showToast('Pastikan headset Bluetooth tersambung, lalu pilih di daftar di bawah');
      }
    }
  } else if (route === 'laptop') {
    state.preferredBluetoothMode = false;
    if (!isPhoneHere) {
      state.explicitRemoteDeviceId = null;
      await selectAudioOutput('default', 'Speaker Laptop');
      state.activeDeviceId = state.deviceId;
      state.activeDeviceName = state.deviceInfo.name;
      state.activeDeviceType = state.deviceInfo.type;
      sendSyncCommand('set_active_device', { deviceId: state.deviceId, silent: true });
      if (state.currentTrack) {
        playTrackFromList(state.currentTrack, state.queue.length ? state.queue : [state.currentTrack], state.contextName, state.contextId);
      }
      showToast('Audio aktif di Speaker Laptop');
    } else {
      const laptopDev = getConnectedDeviceByRole('laptop');
      if (!laptopDev) {
        showToast('Buka Cikify di browser Laptop pada Wi-Fi yang sama agar terhubung');
        return;
      }
      state.explicitRemoteDeviceId = laptopDev.id;
      state.suppressPausePushUntil = Date.now() + 2200;
      if (state.ytReady && state.ytPlayer) {
        try { state.ytPlayer.pauseVideo(); } catch {}
      }
      if (el.nativeAudio && !el.nativeAudio.paused) el.nativeAudio.pause();
      sendSyncCommand('set_active_device', { deviceId: laptopDev.id });
      showToast(`Audio dialihkan ke ${laptopDev.name} — iPhone menjadi remote`);
    }
  }

  renderDeviceStatusUI();
  renderConnectDeviceList();
  renderAudioRouteCards();
  updateOutputLabelsUI();
}

async function selectAudioOutput(deviceId, label) {
  state.selectedAudioOutputId = deviceId;
  state.selectedAudioOutputName = label;
  const matched = state.audioOutputs.find((o) => o.deviceId === deviceId);
  state.preferredBluetoothMode = Boolean(matched && matched.kind === 'headset');

  if (el.nativeAudio && typeof el.nativeAudio.setSinkId === 'function') {
    try {
      await el.nativeAudio.setSinkId(deviceId);
      showToast(`Output audio dialihkan ke: ${label}`);
    } catch {
      showToast(`Output dipilih: ${label} (aktif pada mode Background Audio)`);
    }
  } else {
    showToast(`Output dipilih: ${label}`);
  }

  renderAudioOutputList();
  renderAudioRouteCards();
  updateOutputLabelsUI();
}

function openNativeIOSAudioPicker() {
  if (el.nativeAudio && typeof el.nativeAudio.webkitShowPlaybackTargetPicker === 'function') {
    try {
      el.nativeAudio.webkitShowPlaybackTargetPicker();
      return;
    } catch {}
  }
  showToast('Di iPhone: usap kanan atas (Control Center) lalu ketuk ikon Output Audio untuk ganti Headset / Speaker');
}

function renderAudioOutputList() {
  if (!el.audioOutputListContainer) return;
  const isIOS = /iPhone|iPad/i.test(navigator.userAgent || '');
  const supportsSink = Boolean(el.nativeAudio && typeof el.nativeAudio.setSinkId === 'function');
  const supportsIOSPicker = Boolean(el.nativeAudio && typeof el.nativeAudio.webkitShowPlaybackTargetPicker === 'function');

  const rows = [];

  if (isIOS) {
    rows.push(`
      <button class="device-row is-active" id="iosNativeOutputPickerBtn" type="button">
        <div class="device-row-left">
          <span style="color:var(--color-gold-bright); display:inline-flex;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
          </span>
          <div>
            <div style="font-weight:700; color:var(--color-ink);">Pilih Headset Bluetooth / Speaker iPhone</div>
            <div style="font-size:0.75rem; color:var(--color-muted);">${supportsIOSPicker ? 'Ketuk untuk membuka pemilih AirPlay & Headset bawaan iOS' : 'Ganti cepat via Control Center iPhone → ikon Audio'}</div>
          </div>
        </div>
        <span class="device-status-pill">Pilih</span>
      </button>
    `);
  }

  for (const out of state.audioOutputs) {
    const active = out.deviceId === state.selectedAudioOutputId;
    const iconSvg =
      out.kind === 'headset'
        ? `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>`
        : `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
    rows.push(`
      <button class="device-row ${active ? 'is-active' : ''}" data-audio-sink="${escapeHtml(out.deviceId)}" data-audio-label="${escapeHtml(out.label)}" type="button">
        <div class="device-row-left">
          <span style="color:var(--color-gold-bright); display:inline-flex;">${iconSvg}</span>
          <div style="min-width:0;">
            <div style="font-weight:600; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(out.label)}</div>
            <div style="font-size:0.74rem; color:var(--color-muted);">${out.kind === 'headset' ? 'Headset / Bluetooth tersambung' : 'Audio bawaan internal perangkat'}</div>
          </div>
        </div>
        ${active ? '<span class="device-status-pill">Aktif</span>' : `<span style="font-size:0.76rem; color:var(--color-gold);">${supportsSink ? 'Pakai' : 'Pilih'}</span>`}
      </button>
    `);
  }

  el.audioOutputListContainer.innerHTML = rows.join('');

  document.getElementById('iosNativeOutputPickerBtn')?.addEventListener('click', openNativeIOSAudioPicker);
  el.audioOutputListContainer.querySelectorAll('[data-audio-sink]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectAudioOutput(btn.getAttribute('data-audio-sink'), btn.getAttribute('data-audio-label'));
    });
  });
}

function updateOutputLabelsUI() {
  const remoteActive = !isLocalActiveDevice() && state.activeDeviceName;
  const label = remoteActive ? `Playing on ${state.activeDeviceName}` : state.selectedAudioOutputName;
  if (el.mobileOutputLabel) el.mobileOutputLabel.textContent = label;
  if (el.fsOutputLabel) el.fsOutputLabel.textContent = label;
}

function renderDeviceStatusUI() {
  const remoteActive = !isLocalActiveDevice() && state.activeDeviceName;
  el.deviceStatusBar.classList.toggle('is-remote-active', Boolean(remoteActive));

  if (remoteActive) {
    el.deviceStatusText.textContent = `Playing on ${state.activeDeviceName}`;
  } else if (state.devices.length > 1) {
    el.deviceStatusText.textContent = `Playing on ${state.deviceInfo.name} · ${state.devices.length} perangkat tersambung`;
  } else {
    el.deviceStatusText.textContent = `Cikify Connect · Hubungkan ke iPhone & perangkat lain (${state.lanUrl})`;
  }
}

function renderConnectDeviceList() {
  el.deviceCountBadge.textContent = `${state.devices.length} online`;
  if (!state.devices.length) {
    el.deviceListContainer.innerHTML = `<div style="font-size:0.84rem; color:var(--color-muted);">Menghubungkan ke server lokal...</div>`;
    return;
  }

  el.deviceListContainer.innerHTML = state.devices
    .map((d) => {
      const isMe = d.id === state.deviceId;
      return `
        <button class="device-row ${d.isActive ? 'is-active' : ''}" data-select-device="${escapeHtml(d.id)}" type="button">
          <div class="device-row-left">
            <span style="color:var(--color-gold-bright); display:inline-flex;">${svgDeviceIcon(d.type)}</span>
            <div>
              <div style="font-weight:700; color:var(--color-ink);">${escapeHtml(d.name)} ${isMe ? '(Perangkat Ini)' : ''}</div>
              <div style="font-size:0.76rem; color:var(--color-muted);">${d.isActive ? 'Sedang menjadi pemutar aktif' : 'Ketuk untuk pindahkan pemutaran ke sini'}</div>
            </div>
          </div>
          ${d.isActive ? '<span class="device-status-pill">Aktif</span>' : '<span style="font-size:0.76rem; color:var(--color-gold);">Pilih</span>'}
        </button>
      `;
    })
    .join('');

  el.deviceListContainer.querySelectorAll('[data-select-device]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-select-device');
      if (targetId === state.deviceId) {
        state.explicitRemoteDeviceId = null;
        if (state.currentTrack) {
          playTrackFromList(state.currentTrack, state.queue, state.contextName, state.contextId);
        }
      } else {
        state.explicitRemoteDeviceId = targetId;
        if (state.ytReady && state.ytPlayer) {
          state.ytPlayer.pauseVideo();
        }
      }
      sendSyncCommand('set_active_device', { deviceId: targetId });
      renderDeviceStatusUI();
      renderConnectDeviceList();
    });
  });
}

// ================= LIKED, CUSTOM PLAYLISTS & CROSS-DEVICE SYNC =================

let playlistSyncDebounce = null;

function isTrackInAnyCustomPlaylist(trackId) {
  if (!trackId) return false;
  return state.customPlaylists.some((pl) => Array.isArray(pl.trackIds) && pl.trackIds.includes(trackId));
}

function getLocalPlaylistStoreSnapshot() {
  return {
    version: 1,
    updatedAt: state.plUpdatedAt || Date.now(),
    customPlaylists: state.customPlaylists.map((pl) => ({
      ...pl,
      updatedAt: Number(pl.updatedAt) || state.plUpdatedAt || Date.now(),
    })),
    likedIds: Array.from(state.likedIds),
    deletedPlaylistIds: state.deletedPlaylistIds.slice(-100),
  };
}

function persistLocalPlaylistState(touchTimestamp = true) {
  if (touchTimestamp) {
    state.plUpdatedAt = Date.now();
  }
  localStorage.setItem(STORAGE_LIKED, JSON.stringify(Array.from(state.likedIds)));
  localStorage.setItem(STORAGE_PLAYLISTS, JSON.stringify(state.customPlaylists));
  localStorage.setItem(STORAGE_PL_DELETED, JSON.stringify(state.deletedPlaylistIds.slice(-100)));
  localStorage.setItem(STORAGE_PL_UPDATED_AT, String(state.plUpdatedAt));
}

function updatePlaylistSyncIndicators() {
  const hasCloudTok = Boolean(localStorage.getItem(STORAGE_GH_TOKEN));
  if (el.openPlSyncBtn) {
    el.openPlSyncBtn.classList.toggle('is-synced', state.plSyncState === 'synced' || hasCloudTok);
  }
  if (el.addToPlSyncHint) {
    el.addToPlSyncHint.textContent =
      state.plSyncState === 'synced'
        ? `Tersinkron (${state.plSyncSourceLabel})`
        : hasCloudTok
        ? 'Auto-sync Cloud aktif ke semua perangkat'
        : 'Tersimpan lokal · Klik Sinkron untuk sambung ke iPhone';
  }
  if (el.plSyncSummaryText) {
    el.plSyncSummaryText.textContent = `${state.customPlaylists.length} playlist pribadi · ${state.likedIds.size} lagu disukai`;
  }
  if (el.plSyncModeLabel) {
    el.plSyncModeLabel.textContent = state.plSyncSourceLabel || 'Lokal Perangkat';
  }
  if (el.plSyncBadge) {
    el.plSyncBadge.textContent =
      state.plSyncState === 'syncing'
        ? 'Menyinkronkan...'
        : state.plSyncState === 'synced'
        ? 'Tersinkron'
        : hasCloudTok
        ? 'Cloud Siap'
        : 'Lokal';
  }
}

function applySyncedPlaylistStore(remoteStore, { silent = true, sourceLabel = 'Cloud Sinkron' } = {}) {
  if (!remoteStore || typeof remoteStore !== 'object') return false;
  const deletedSet = new Set([...(state.deletedPlaylistIds || []), ...(remoteStore.deletedPlaylistIds || [])]);
  const byId = new Map();

  for (const p of state.customPlaylists) {
    if (p?.id && !deletedSet.has(p.id)) byId.set(p.id, p);
  }
  for (const p of remoteStore.customPlaylists || []) {
    if (!p?.id || deletedSet.has(p.id)) continue;
    const prev = byId.get(p.id);
    if (!prev || (Number(p.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
      byId.set(p.id, {
        ...p,
        trackIds: Array.from(new Set(p.trackIds || [])),
        covers: p.covers?.length
          ? p.covers
          : resolveTracksByIds(p.trackIds || []).slice(0, 4).map((t) => t.thumbnail),
      });
    }
  }

  const nextPlaylists = Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const remoteNewer = (Number(remoteStore.updatedAt) || 0) > (state.plUpdatedAt || 0);
  const nextLikes = remoteNewer
    ? new Set(remoteStore.likedIds || [])
    : new Set([...state.likedIds, ...(remoteStore.likedIds || [])]);

  const changed =
    JSON.stringify(nextPlaylists.map((p) => [p.id, p.name, p.trackIds])) !==
      JSON.stringify(state.customPlaylists.map((p) => [p.id, p.name, p.trackIds])) ||
    nextLikes.size !== state.likedIds.size;

  state.customPlaylists = nextPlaylists;
  state.likedIds = nextLikes;
  state.deletedPlaylistIds = Array.from(deletedSet).slice(-100);
  state.plUpdatedAt = Math.max(state.plUpdatedAt || 0, Number(remoteStore.updatedAt) || 0);
  state.plSyncState = 'synced';
  state.plSyncSourceLabel = sourceLabel;
  state.plLastSyncAt = Date.now();

  persistLocalPlaylistState(false);
  updateLikeIcons();
  updatePlaylistSyncIndicators();

  if (changed) {
    renderLibrary();
    if (['playlist', 'liked', 'library', 'home'].includes(state.view.type)) {
      renderMainStage();
    }
    if (!silent) {
      showToast(`Playlist tersinkron (${state.customPlaylists.length} playlist · ${state.likedIds.size} disukai)`);
    }
  }
  return changed;
}

async function pushPlaylistsToRemote({ authoritative = true, forceCloud = false, showFeedback = false } = {}) {
  const payload = {
    ...getLocalPlaylistStoreSnapshot(),
    senderId: state.deviceId,
    authoritative,
  };

  // 1. Always push to Local Server when available (instant real-time Wi-Fi SSE sync across iPhone & Laptop!)
  if (state.supportsSync) {
    try {
      const lRes = await fetch('/api/playlists/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (lRes.ok) {
        state.plSyncState = 'synced';
        state.plSyncSourceLabel = 'Sinkron Wi-Fi Lokal';
      }
    } catch {}
  }

  // 2. Push to Cloud GitHub if user enabled Auto-Sync + provided Token (or clicked Manual Cloud Push)
  const token = (el.plSyncTokenInput?.value || localStorage.getItem(STORAGE_GH_TOKEN) || '').trim();
  const repo = (el.plSyncRepoInput?.value || state.plSyncRepo || DEFAULT_SYNC_REPO).trim();
  if ((state.plAutoSync || forceCloud) && token && repo) {
    state.plSyncState = 'syncing';
    updatePlaylistSyncIndicators();
    try {
      const cRes = await fetch('/api/playlists/cloud', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, repo, token }),
      });
      const data = await cRes.json();
      if (!cRes.ok) throw new Error(data.error || 'Gagal menyimpan ke Cloud');
      state.plSyncState = 'synced';
      state.plSyncSourceLabel = 'Cloud GitHub (Semua Perangkat)';
      state.plLastSyncAt = Date.now();
      if (data.store) applySyncedPlaylistStore(data.store, { silent: true, sourceLabel: 'Cloud GitHub (Semua Perangkat)' });
      if (showFeedback) showToast('Playlist berhasil disinkronkan ke Cloud semua perangkat!');
      return { ok: true, data };
    } catch (err) {
      state.plSyncState = 'error';
      updatePlaylistSyncIndicators();
      if (showFeedback) showToast(err.message || 'Gagal sinkron ke Cloud');
      return { ok: false, error: err.message };
    }
  }

  updatePlaylistSyncIndicators();
  return { ok: true };
}

function schedulePlaylistSync(authoritative = true) {
  persistLocalPlaylistState(true);
  updatePlaylistSyncIndicators();
  clearTimeout(playlistSyncDebounce);
  playlistSyncDebounce = setTimeout(() => {
    pushPlaylistsToRemote({ authoritative, forceCloud: false, showFeedback: false });
  }, 900);
}

async function pullSyncedPlaylistsFromCloud({ showFeedback = false } = {}) {
  const repo = (el.plSyncRepoInput?.value || state.plSyncRepo || DEFAULT_SYNC_REPO).trim();
  const token = (el.plSyncTokenInput?.value || localStorage.getItem(STORAGE_GH_TOKEN) || '').trim();

  // First try local server when on LAN/laptop
  if (state.supportsSync) {
    try {
      const lRes = await fetch('/api/playlists/local');
      if (lRes.ok) {
        const ld = await lRes.json();
        if (ld.store && (ld.store.customPlaylists?.length || ld.store.likedIds?.length)) {
          applySyncedPlaylistStore(ld.store, { silent: true, sourceLabel: 'Sinkron Wi-Fi Lokal' });
        }
      }
    } catch {}
  }

  // Then pull LIVE from Cloud GitHub (works even WITHOUT token on public repo!)
  try {
    const res = await fetch(`/api/playlists/cloud?repo=${encodeURIComponent(repo)}`, {
      headers: token ? { 'X-GitHub-Token': token } : {},
    });
    const data = await res.json();
    if (res.ok && data.store) {
      const hasData = (data.store.customPlaylists?.length || 0) > 0 || (data.store.likedIds?.length || 0) > 0;
      if (hasData) {
        const changed = applySyncedPlaylistStore(data.store, {
          silent: !showFeedback,
          sourceLabel: data.source === 'github' ? 'Cloud GitHub (Semua Perangkat)' : 'Sinkron Lokal',
        });
        if (showFeedback && !changed) {
          showToast('Playlist sudah versi terbaru dari Cloud');
        }
        return { ok: true, count: data.store.customPlaylists?.length || 0 };
      } else if (showFeedback) {
        showToast('Belum ada playlist tersimpan di Cloud — simpan dulu dari perangkat ini');
      }
    }
  } catch (err) {
    if (showFeedback) showToast('Gagal mengambil playlist dari Cloud');
  }
  updatePlaylistSyncIndicators();
  return { ok: false };
}

function encodeBase64UrlUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64UrlUtf8(b64) {
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 ? '='.repeat(4 - (norm.length % 4)) : '';
  const bin = atob(norm + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function buildPlaylistSyncShareUrl(includeCloudConfig = false) {
  const compact = {
    v: 1,
    u: state.plUpdatedAt || Date.now(),
    p: state.customPlaylists.slice(0, 20).map((pl) => ({
      i: pl.id,
      n: pl.name,
      d: pl.description || '',
      t: (pl.trackIds || []).slice(0, 120),
      u: pl.updatedAt || Date.now(),
    })),
    l: Array.from(state.likedIds).slice(0, 200),
  };
  if (includeCloudConfig) {
    compact.r = (el.plSyncRepoInput?.value || state.plSyncRepo || DEFAULT_SYNC_REPO).trim();
    const tok = (el.plSyncTokenInput?.value || localStorage.getItem(STORAGE_GH_TOKEN) || '').trim();
    if (tok) compact.k = tok;
  }
  const encoded = encodeBase64UrlUtf8(JSON.stringify(compact));
  const base = (state.lanUrl && !state.lanUrl.includes('localhost') ? state.lanUrl : window.location.origin).replace(/\/+$/, '');
  return `${base}/#plsync=${encoded}`;
}

function importPlaylistFromUrlHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#plsync=')) return false;
  try {
    const raw = decodeBase64UrlUtf8(hash.slice('#plsync='.length));
    const data = JSON.parse(raw);
    if (data.r) {
      state.plSyncRepo = data.r;
      localStorage.setItem(STORAGE_PL_SYNC_REPO, data.r);
    }
    if (data.k) {
      localStorage.setItem(STORAGE_GH_TOKEN, data.k);
      state.plAutoSync = true;
      localStorage.setItem(STORAGE_PL_AUTO_SYNC, '1');
    }
    const store = {
      version: 1,
      updatedAt: Number(data.u) || Date.now(),
      customPlaylists: (data.p || []).map((p) => ({
        id: p.i,
        name: p.n,
        description: p.d || 'Playlist pribadi di Cikify.',
        creator: 'Kamu',
        tag: 'Playlist Kamu',
        covers: [],
        trackIds: Array.isArray(p.t) ? p.t : [],
        updatedAt: Number(p.u) || Date.now(),
      })),
      likedIds: Array.isArray(data.l) ? data.l : [],
      deletedPlaylistIds: [],
    };
    applySyncedPlaylistStore(store, { silent: false, sourceLabel: data.k ? 'Cloud GitHub (Auto-Sync Aktif)' : 'Link Sinkron Perangkat' });
    // Clear hash cleanly so refresh won't re-import stale data or leave token in address bar
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {}
    return true;
  } catch {
    return false;
  }
}

function renderPlaylistSyncModal() {
  updatePlaylistSyncIndicators();
  if (el.plSyncRepoInput) el.plSyncRepoInput.value = state.plSyncRepo || DEFAULT_SYNC_REPO;
  const savedTok = localStorage.getItem(STORAGE_GH_TOKEN) || '';
  if (el.plSyncTokenInput && !el.plSyncTokenInput.value && savedTok) {
    el.plSyncTokenInput.value = savedTok;
  }
  if (el.plAutoCloudCheck) el.plAutoCloudCheck.checked = state.plAutoSync;

  const includeTok = Boolean(el.plQrIncludeTokenCheck?.checked);
  const syncUrl = buildPlaylistSyncShareUrl(includeTok);
  if (el.plSyncQrImg) {
    // QR codes have practical length limit (~1800 chars); if playlist is huge, fall back to cloud repo sync URL
    const qrTarget =
      syncUrl.length <= 1650
        ? syncUrl
        : `${(state.lanUrl || window.location.origin).replace(/\/+$/, '')}/#plsync=${encodeBase64UrlUtf8(
            JSON.stringify({
              v: 1,
              u: Date.now(),
              p: [],
              l: [],
              r: state.plSyncRepo || DEFAULT_SYNC_REPO,
              ...(includeTok && savedTok ? { k: savedTok } : {}),
            })
          )}`;
    el.plSyncQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${encodeURIComponent(qrTarget)}`;
  }
}

function toggleLike(trackId) {
  if (!trackId) return;
  if (state.likedIds.has(trackId)) {
    state.likedIds.delete(trackId);
    showToast('Dihapus dari Lagu Disukai');
  } else {
    state.likedIds.add(trackId);
    showToast('Disimpan ke Lagu Disukai');
  }
  schedulePlaylistSync(true);
  updateLikeIcons();
  renderLibrary();
  if (state.view.type === 'liked') renderMainStage();
}

function saveCustomPlaylists() {
  schedulePlaylistSync(true);
}

function addTrackToCustomPlaylist(plId, trackId, { toggle = true } = {}) {
  const pl = state.customPlaylists.find((p) => p.id === plId);
  if (!pl || !trackId) return false;
  const idx = pl.trackIds.indexOf(trackId);
  if (idx >= 0) {
    if (!toggle) {
      showToast(`Sudah ada di "${pl.name}"`);
      return false;
    }
    pl.trackIds.splice(idx, 1);
    pl.updatedAt = Date.now();
    pl.covers = resolveTracksByIds(pl.trackIds).slice(0, 4).map((t) => t.thumbnail);
    saveCustomPlaylists();
    renderLibrary();
    if (state.view.type === 'playlist' && state.view.id === pl.id) renderMainStage();
    showToast(`Dihapus dari "${pl.name}"`);
    return false;
  } else {
    pl.trackIds.unshift(trackId);
    pl.updatedAt = Date.now();
    pl.covers = resolveTracksByIds(pl.trackIds).slice(0, 4).map((t) => t.thumbnail);
    saveCustomPlaylists();
    renderLibrary();
    if (state.view.type === 'playlist' && state.view.id === pl.id) renderMainStage();
    showToast(`Ditambahkan ke "${pl.name}"`);
    return true;
  }
}

function deleteCustomPlaylist(plId) {
  const idx = state.customPlaylists.findIndex((p) => p.id === plId);
  if (idx < 0) return;
  const [removed] = state.customPlaylists.splice(idx, 1);
  if (!state.deletedPlaylistIds.includes(plId)) state.deletedPlaylistIds.push(plId);
  saveCustomPlaylists();
  renderLibrary();
  navigate({ type: 'home', selectedGenre: state.view.selectedGenre || '' });
  showToast(`Playlist "${removed.name}" dihapus`);
}

function renderAddToPlaylistList(trackId) {
  if (!el.addToPlList) return;
  if (!state.customPlaylists.length) {
    el.addToPlList.innerHTML = `
      <div style="font-size:0.84rem; color:var(--color-ink-2); padding:8px 2px;">
        Belum ada playlist pribadi. Ketik nama playlist di kotak atas lalu klik <strong>+ Buat</strong> untuk langsung menyimpan lagu ini.
      </div>
    `;
    return;
  }

  el.addToPlList.innerHTML = state.customPlaylists
    .map((pl) => {
      const exists = pl.trackIds.includes(trackId);
      const cover = pl.covers?.[0] || '/assets/cikify-logo.png';
      return `
        <button class="device-row ${exists ? 'is-active' : ''}" data-add-pl-id="${escapeHtml(pl.id)}" type="button">
          <div class="device-row-left">
            <img src="${escapeHtml(cover)}" alt="" style="width:36px; height:36px; border-radius:6px; object-fit:cover; flex-shrink:0;" />
            <div style="min-width:0; text-align:left;">
              <div style="font-weight:700; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(pl.name)}</div>
              <div style="font-size:0.75rem; color:var(--color-muted);">${pl.trackIds.length} lagu</div>
            </div>
          </div>
          <span style="font-size:0.78rem; color:${exists ? 'var(--color-gold-bright)' : 'var(--color-ink-2)'}; font-weight:700; flex-shrink:0;">
            ${exists ? '✓ Tersimpan' : '+ Tambah'}
          </span>
        </button>
      `;
    })
    .join('');

  el.addToPlList.querySelectorAll('[data-add-pl-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const plId = btn.getAttribute('data-add-pl-id');
      addTrackToCustomPlaylist(plId, trackId, { toggle: true });
      renderAddToPlaylistList(trackId);
      // Update any visible card/row buttons for this track
      document.querySelectorAll(`[data-card-add-pl="${CSS.escape(trackId)}"], [data-chart-pl="${CSS.escape(trackId)}"], [data-add-pl-track="${CSS.escape(trackId)}"]`).forEach((b) => {
        b.classList.toggle('is-in-pl', isTrackInAnyCustomPlaylist(trackId));
      });
    });
  });
}

function openAddToPlaylistModal(trackId) {
  if (!trackId) return;
  state.addToPlaylistTrackId = trackId;
  const track = state.trackById.get(trackId) || (state.currentTrack?.id === trackId ? state.currentTrack : null);
  if (el.addToPlTrackPreview) {
    if (track) {
      el.addToPlTrackPreview.hidden = false;
      el.addToPlTrackPreview.innerHTML = `
        <img src="${escapeHtml(track.thumbnail || '/assets/cikify-logo.png')}" alt="" />
        <div style="min-width:0; flex:1;">
          <div style="font-weight:700; font-size:0.88rem; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(track.title)}</div>
          <div style="font-size:0.76rem; color:var(--color-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(track.artist)}</div>
        </div>
      `;
    } else {
      el.addToPlTrackPreview.hidden = true;
    }
  }
  if (el.quickAddPlInput) el.quickAddPlInput.value = '';
  updatePlaylistSyncIndicators();
  renderAddToPlaylistList(trackId);
  openModal('addToPlModal');
}

// ================= NAVIGATION =================

function navigate(viewObj, pushHistory = true) {
  state.view = viewObj;
  state.detailVisibleLimit = 80;
  if (pushHistory) {
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(viewObj);
    state.historyIndex = state.history.length - 1;
  }
  el.navBackBtn.disabled = state.historyIndex <= 0;
  el.navForwardBtn.disabled = state.historyIndex >= state.history.length - 1;
  el.topHomeBtn.classList.toggle('is-active', viewObj.type === 'home');

  document.querySelectorAll('[data-mobile-nav]').forEach((btn) => {
    const tab = btn.getAttribute('data-mobile-nav');
    const active =
      (tab === 'home' && viewObj.type === 'home') ||
      (tab === 'search' && viewObj.type === 'search') ||
      (tab === 'library' && (viewObj.type === 'library' || viewObj.type === 'playlist' || viewObj.type === 'liked' || viewObj.type === 'artist' || viewObj.type === 'genre'));
    btn.classList.toggle('is-active', active);
  });

  renderLibrary();
  renderMainStage();
  if (viewObj.type !== 'lyrics') {
    el.mainScroll.scrollTo({ top: 0, behavior: 'instant' });
  }
}

// ================= RENDERING: LEFT LIBRARY =================

function renderLibrary() {
  if (!state.catalog) return;
  const items = [];

  // Always show Liked Songs + Background iPhone Audio first in Playlists tab
  if (state.libTab === 'playlists') {
    const likedActive = state.view.type === 'liked';
    items.push(`
      <button class="lib-item ${likedActive ? 'is-active' : ''}" data-open-liked="true" title="Lagu Disukai">
        <div class="lib-thumb is-liked">${svgHeart(true, 20)}</div>
        <div class="lib-meta">
          <div class="lib-title">Liked Songs</div>
          <div class="lib-sub">Playlist · ${state.likedIds.size} lagu</div>
        </div>
      </button>
    `);

    const bgActive = state.view.type === 'bg_audio';
    items.push(`
      <button class="lib-item ${bgActive ? 'is-active' : ''}" data-open-bgaudio="true" title="Audio Background iPhone (Sleep Mode)">
        <div class="lib-thumb is-bg-audio">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </div>
        <div class="lib-meta">
          <div class="lib-title">Background iPhone</div>
          <div class="lib-sub">Sleep Mode · ${state.audioTracks.length} audio</div>
        </div>
      </button>
    `);

    for (const pl of getAllPlaylists()) {
      const isActive = state.view.type === 'playlist' && state.view.id === pl.id;
      const isPlayingHere = state.contextId === pl.id && state.isPlaying;
      items.push(`
        <button class="lib-item ${isActive ? 'is-active' : ''} ${isPlayingHere ? 'is-playing' : ''}" data-open-playlist="${escapeHtml(pl.id)}" title="${escapeHtml(pl.name)}">
          <div class="lib-thumb">${renderCollageHtml(pl.covers)}</div>
          <div class="lib-meta">
            <div class="lib-title">${escapeHtml(pl.name)}</div>
            <div class="lib-sub">Playlist · ${escapeHtml(pl.creator || 'Kamu')} · ${pl.trackIds.length} lagu</div>
          </div>
        </button>
      `);
    }
  } else if (state.libTab === 'artists') {
    for (const artist of state.catalog.artists) {
      const isActive = state.view.type === 'artist' && state.view.id === artist.id;
      items.push(`
        <button class="lib-item ${isActive ? 'is-active' : ''}" data-open-artist="${escapeHtml(artist.id)}" title="${escapeHtml(artist.name)}">
          <div class="lib-thumb is-round"><img src="${escapeHtml(artist.avatar)}" alt="${escapeHtml(artist.name)}" loading="lazy" /></div>
          <div class="lib-meta">
            <div class="lib-title">${escapeHtml(artist.name)}</div>
            <div class="lib-sub">Artist · ${escapeHtml(artist.genre)}</div>
          </div>
        </button>
      `);
    }
  } else if (state.libTab === 'genres') {
    for (const genre of state.catalog.genres) {
      const isActive = state.view.type === 'genre' && state.view.name === genre.name;
      items.push(`
        <button class="lib-item ${isActive ? 'is-active' : ''}" data-open-genre="${escapeHtml(genre.name)}" title="${escapeHtml(genre.name)}">
          <div class="lib-thumb">${renderCollageHtml(genre.covers)}</div>
          <div class="lib-meta">
            <div class="lib-title">${escapeHtml(genre.name)}</div>
            <div class="lib-sub">Genre · ${genre.count} lagu terkurasi</div>
          </div>
        </button>
      `);
    }
  }

  el.libraryList.innerHTML = items.join('');
  bindCollectionClicks(el.libraryList);
}

// ================= RENDERING: CENTER MAIN STAGE =================

function renderMainStage() {
  if (!state.catalog) return;
  const v = state.view;
  if (v.type === 'home') renderHomeView();
  else if (v.type === 'playlist') renderPlaylistDetailView(v.id);
  else if (v.type === 'artist') renderArtistDetailView(v.id);
  else if (v.type === 'genre') renderGenreDetailView(v.name);
  else if (v.type === 'liked') renderLikedDetailView();
  else if (v.type === 'bg_audio') renderBackgroundAudioView();
  else if (v.type === 'search') renderSearchView();
  else if (v.type === 'lyrics') renderLyricsStageView();
  else if (v.type === 'library') renderMobileLibraryView();
}

function renderHomeView() {
  const genres = state.catalog.genres || [];
  const selectedGenreName = state.view.selectedGenre || genres[0]?.name || 'Pop Indonesia';
  const activeGenre = genres.find((g) => g.name === selectedGenreName) || genres[0];

  // Section 1: Genre Musik + Pilihan Lagu di Tiap Genre (at top of Home!)
  const genreTracks = activeGenre
    ? state.catalog.tracks
        .filter((t) => t.genre === activeGenre.name)
        .sort((a, b) => b.views - a.views)
    : [];

  const genreSectionHtml = `
    <section class="shelf-section">
      <div class="shelf-head">
        <div>
          <h1 class="shelf-title">Genre Musik</h1>
          <div class="shelf-sub">${genres.length} genre terkurasi · ${state.catalog.totalTracks} lagu siap putar</div>
        </div>
      </div>

      <div class="genre-selector-grid" role="tablist" aria-label="Pilih Genre Musik">
        ${genres
          .map((g) => {
            const isSel = activeGenre && g.name === activeGenre.name;
            return `
              <button class="genre-select-card ${isSel ? 'is-selected' : ''}" data-select-home-genre="${escapeHtml(g.name)}" role="tab" aria-selected="${isSel}" type="button">
                ${g.covers?.[0] ? `<img class="genre-card-bg" src="${escapeHtml(g.covers[0])}" alt="" loading="lazy" />` : ''}
                <span class="genre-card-name">${escapeHtml(g.name)}</span>
                <span class="genre-card-count">${g.count} lagu</span>
              </button>
            `;
          })
          .join('')}
      </div>

      ${
        activeGenre
          ? `
        <div class="genre-spotlight">
          <div class="genre-spotlight-head">
            <div>
              <h2 class="genre-spotlight-title">Pilihan Lagu · ${escapeHtml(activeGenre.name)}</h2>
              <div class="shelf-sub">${escapeHtml(activeGenre.tagline || `${genreTracks.length} lagu pilihan`)}</div>
            </div>
            <div class="genre-spotlight-actions">
              <button class="gold-pill-cta" id="playSpotlightGenreBtn" type="button">${svgPlay(13)}<span>Putar Genre</span></button>
              <button class="shelf-link" data-open-genre="${escapeHtml(activeGenre.name)}" type="button">Lihat Semua (${genreTracks.length})</button>
            </div>
          </div>

          <div class="media-shelf">
            ${genreTracks
              .slice(0, 14)
              .map((t) => renderTrackCardHtml(t, activeGenre.name, activeGenre.id))
              .join('')}
          </div>
        </div>
      `
          : ''
      }
    </section>
  `;

  // Section 2 (Directly Below Genres): Lagu-Lagu Hits & Viral
  const viralSorted = [...state.catalog.tracks].sort((a, b) => b.views - a.views);
  const topChartTracks = viralSorted.slice(0, 12);
  const moreViralTracks = viralSorted.slice(12, 26);

  const hitsViralSectionHtml = `
    <section class="shelf-section">
      <div class="shelf-head">
        <div>
          <h2 class="shelf-title">Lagu Hits &amp; Viral</h2>
          <div class="shelf-sub">Lagu paling banyak diputar lintas genre dari YouTube</div>
        </div>
        <button class="shelf-link" data-open-playlist="pl_viral_youtube" type="button">Lihat Semua</button>
      </div>

      <div class="viral-chart-grid">
        ${topChartTracks
          .map((t, idx) => {
            const isActive = state.currentTrack?.id === t.id;
            const liked = state.likedIds.has(t.id);
            const rankStr = idx + 1 < 10 ? `0${idx + 1}` : `${idx + 1}`;
            return `
              <div class="chart-row ${isActive ? 'is-active' : ''} ${idx < 3 ? 'is-top3' : ''}" data-chart-idx="${idx}" data-row-track-id="${escapeHtml(t.id)}">
                <div class="chart-rank">
                  ${isActive && state.isPlaying ? `<div class="eq-bars"><span></span><span></span><span></span></div>` : rankStr}
                </div>
                <div class="chart-thumb-wrap">
                  <img src="${escapeHtml(t.thumbnail)}" alt="" loading="lazy" />
                </div>
                <div class="chart-meta">
                  <div class="chart-title">${escapeHtml(t.title)}</div>
                  <div class="chart-sub">${escapeHtml(t.artist)} · ${escapeHtml(t.genre)}</div>
                </div>
                <div class="chart-right">
                  <span class="chart-views">${escapeHtml(t.viewsText)}</span>
                  <button class="mini-icon-btn ${isTrackInAnyCustomPlaylist(t.id) ? 'is-in-pl' : ''}" data-chart-pl="${escapeHtml(t.id)}" aria-label="Tambah ke playlist" title="Tambah ke Playlist" type="button">${svgPlus(15)}</button>
                  <button class="mini-icon-btn" data-chart-queue="${escapeHtml(t.id)}" aria-label="Tambah ke antrean" title="Tambah ke Antrean" type="button">${svgQueueAdd(15)}</button>
                  <button class="mini-icon-btn ${liked ? 'is-liked' : ''}" data-chart-like="${escapeHtml(t.id)}" aria-label="Sukai" type="button">${svgHeart(liked, 15)}</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </section>

    <section class="shelf-section">
      <div class="shelf-head">
        <h2 class="shelf-title">Sedang Ramai Diputar</h2>
        <button class="shelf-link" data-open-playlist="pl_beranjak_dewasa" type="button">Buka Radio</button>
      </div>
      <div class="media-shelf">
        ${moreViralTracks
          .map((t) => renderTrackCardHtml(t, 'Hits & Viral di YouTube', 'pl_viral_youtube'))
          .join('')}
      </div>
    </section>
  `;

  // Section 3: 15 Artis Pilihan Kamu
  const artistShelfHtml = `
    <section class="shelf-section">
      <div class="shelf-head">
        <div>
          <h2 class="shelf-title">Artis Pilihan Kamu</h2>
          <div class="shelf-sub">${state.catalog.artists.length} artis kurasi khusus</div>
        </div>
      </div>
      <div class="media-shelf">
        ${state.catalog.artists
          .map(
            (a) => `
          <div class="media-card" role="button" tabindex="0" data-open-artist="${escapeHtml(a.id)}">
            <div class="media-card-art is-artist">
              <img src="${escapeHtml(a.avatar)}" alt="${escapeHtml(a.name)}" loading="lazy" />
              <button class="card-play-fab" data-quick-play="artist:${escapeHtml(a.id)}" aria-label="Putar ${escapeHtml(a.name)}" type="button">${svgPlay(16)}</button>
            </div>
            <div class="media-card-title">${escapeHtml(a.name)}</div>
            <div class="media-card-sub">${escapeHtml(a.genre)} · ${a.trackCount} lagu</div>
          </div>`
          )
          .join('')}
      </div>
    </section>
  `;

  el.mainScroll.innerHTML = `${genreSectionHtml}${hitsViralSectionHtml}${artistShelfHtml}`;

  // Bind Genre Selector Tabs on Home
  el.mainScroll.querySelectorAll('[data-select-home-genre]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gName = btn.getAttribute('data-select-home-genre');
      state.view = { type: 'home', selectedGenre: gName };
      renderHomeView();
    });
  });

  document.getElementById('playSpotlightGenreBtn')?.addEventListener('click', () => {
    if (genreTracks[0]) playTrackFromList(genreTracks[0], genreTracks, activeGenre.name, activeGenre.id);
  });

  // Bind Hits & Viral Chart Rows
  el.mainScroll.querySelectorAll('.chart-row').forEach((row) => {
    const idx = Number(row.getAttribute('data-chart-idx'));
    row.addEventListener('click', () => {
      const track = topChartTracks[idx];
      if (track) playTrackFromList(track, viralSorted.slice(0, 40), 'Hits & Viral di YouTube', 'pl_viral_youtube');
    });
  });
  el.mainScroll.querySelectorAll('[data-chart-pl]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddToPlaylistModal(btn.getAttribute('data-chart-pl'));
    });
  });
  el.mainScroll.querySelectorAll('[data-chart-queue]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const track = state.trackById.get(btn.getAttribute('data-chart-queue'));
      if (track) addToQueue(track, false);
    });
  });
  el.mainScroll.querySelectorAll('[data-chart-like]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-chart-like');
      toggleLike(id);
      const liked = state.likedIds.has(id);
      btn.classList.toggle('is-liked', liked);
      btn.innerHTML = svgHeart(liked, 15);
    });
  });

  bindCollectionClicks(el.mainScroll);
  bindTrackCardClicks(el.mainScroll, genreTracks);
}

function renderTrackCardHtml(track, contextName, contextId) {
  const isPlaying = state.currentTrack?.id === track.id && state.isPlaying;
  const inPl = isTrackInAnyCustomPlaylist(track.id);
  return `
    <div class="media-card ${isPlaying ? 'is-playing' : ''}" role="button" tabindex="0" data-play-track="${escapeHtml(track.id)}" data-ctx-name="${escapeHtml(contextName)}" data-ctx-id="${escapeHtml(contextId)}">
      <div class="media-card-art">
        <img src="${escapeHtml(track.thumbnail)}" alt="${escapeHtml(track.title)}" loading="lazy" />
        <button class="card-pl-fab ${inPl ? 'is-in-pl' : ''}" data-card-add-pl="${escapeHtml(track.id)}" type="button" aria-label="Tambah ${escapeHtml(track.title)} ke playlist" title="Tambah ke Playlist">${svgPlus(14)}</button>
        <button class="card-play-fab" type="button" aria-label="Putar ${escapeHtml(track.title)}">${svgPlay(16)}</button>
      </div>
      <div class="media-card-title">${escapeHtml(track.title)}</div>
      <div class="media-card-sub">${escapeHtml(track.artist)}</div>
    </div>
  `;
}

function renderCollectionDetail({ typeLabel, title, description, creator, covers, isRound, tracks, contextId, showVersionPill = false, isCustomPlaylist = false }) {
  const visibleLimit = Math.max(80, state.detailVisibleLimit || 80);
  const visibleTracks = tracks.slice(0, visibleLimit);
  const remaining = Math.max(0, tracks.length - visibleTracks.length);

  el.mainScroll.innerHTML = `
    <section class="detail-hero">
      <div class="detail-cover ${isRound ? 'is-round' : ''}">${renderCollageHtml(covers)}</div>
      <div class="detail-info">
        <div class="detail-type">${escapeHtml(typeLabel)}</div>
        <h1 class="detail-title">${escapeHtml(title)}</h1>
        ${description ? `<p class="detail-desc">${escapeHtml(description)}</p>` : ''}
        <div class="detail-meta">
          <strong>${escapeHtml(creator)}</strong>
          <span>·</span>
          <span class="mono">${tracks.length.toLocaleString('id-ID')} lagu</span>
          <span>·</span>
          <span class="mono">${formatTotalRuntime(tracks)}</span>
        </div>
      </div>
    </section>

    <div class="detail-actions">
      <button class="gold-cta-circle" id="detailPlayAllBtn" aria-label="Putar semua" ${tracks.length ? '' : 'disabled'}>${svgPlay(22)}</button>
      <button class="action-ghost-btn ${state.shuffle ? 'is-active' : ''}" id="detailShuffleBtn" type="button">Acak</button>
      <button class="action-ghost-btn" id="detailSendIphoneBtn" type="button">Kirim ke iPhone</button>
      ${
        isCustomPlaylist || contextId === 'liked_songs'
          ? `<button class="action-ghost-btn" id="detailSyncPlBtn" type="button">Sinkron Perangkat</button>`
          : ''
      }
      ${
        isCustomPlaylist
          ? `<button class="action-ghost-btn" id="detailDeletePlBtn" type="button" style="color:var(--color-muted);">Hapus Playlist</button>`
          : ''
      }
    </div>

    ${
      isCustomPlaylist
        ? `
      <div class="pl-inline-add-box">
        <div style="font-family:var(--font-display); font-size:0.86rem; font-weight:700; color:var(--color-ink); margin-bottom:8px;">Tambahkan Lagu ke "${escapeHtml(title)}"</div>
        <div class="queue-search-row">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--color-muted); flex-shrink:0;"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="search" id="plInlineAddInput" class="queue-search-input" placeholder="Cari dari 10.000+ lagu untuk langsung dimasukkan ke playlist ini..." autocomplete="off" />
        </div>
        <div id="plInlineAddResults" class="queue-picker-results" hidden></div>
      </div>`
        : ''
    }

    ${
      visibleTracks.length
        ? renderTrackTableHtml(visibleTracks, title, contextId, showVersionPill, isCustomPlaylist)
        : `<div style="padding:36px 0; text-align:center; color:var(--color-muted);">Belum ada lagu di koleksi ini. Cari lagu di kotak atas atau klik ikon <strong>+</strong> pada lagu mana saja untuk menambahkannya.</div>`
    }

    ${
      remaining > 0
        ? `
      <div class="load-more-row">
        <button class="action-ghost-btn" id="detailLoadMoreBtn" type="button">Muat 80 Lagu Lagi (${remaining.toLocaleString('id-ID')} tersisa)</button>
      </div>`
        : ''
    }
  `;

  document.getElementById('detailPlayAllBtn')?.addEventListener('click', () => {
    if (tracks[0]) playTrackFromList(tracks[0], tracks, title, contextId);
  });
  document.getElementById('detailShuffleBtn')?.addEventListener('click', () => {
    if (!tracks.length) return;
    state.shuffle = !state.shuffle;
    updateControlToggleUI();
    const pick = tracks[Math.floor(Math.random() * tracks.length)];
    playTrackFromList(pick, tracks, title, contextId);
  });
  document.getElementById('detailSendIphoneBtn')?.addEventListener('click', () => openModal('connectModal'));
  document.getElementById('detailSyncPlBtn')?.addEventListener('click', () => openModal('playlistSyncModal'));
  document.getElementById('detailDeletePlBtn')?.addEventListener('click', () => {
    if (window.confirm(`Hapus playlist "${title}"?`)) deleteCustomPlaylist(contextId);
  });
  document.getElementById('detailLoadMoreBtn')?.addEventListener('click', () => {
    state.detailVisibleLimit = (state.detailVisibleLimit || 80) + 80;
    renderCollectionDetail({ typeLabel, title, description, creator, covers, isRound, tracks, contextId, showVersionPill, isCustomPlaylist });
  });

  if (isCustomPlaylist) {
    const inlineInput = document.getElementById('plInlineAddInput');
    const inlineResults = document.getElementById('plInlineAddResults');
    const renderInlineResults = (rawQ) => {
      const q = (rawQ || '').trim().toLowerCase();
      if (!q || q.length < 2) {
        inlineResults.hidden = true;
        inlineResults.innerHTML = '';
        return;
      }
      const plObj = state.customPlaylists.find((p) => p.id === contextId);
      const existingSet = new Set(plObj?.trackIds || []);
      const hits = (state.catalog?.tracks || [])
        .filter((t) => matchesTrackQuery(t, q))
        .sort((a, b) => scoreTrackSearchMatch(b, q) - scoreTrackSearchMatch(a, q) || (b.views || 0) - (a.views || 0))
        .slice(0, 14);
      if (!hits.length) {
        inlineResults.hidden = false;
        inlineResults.innerHTML = `<div style="padding:10px; font-size:0.8rem; color:var(--color-muted);">Lagu tidak ditemukan di katalog lokal.</div>`;
        return;
      }
      inlineResults.hidden = false;
      inlineResults.innerHTML = hits
        .map((t) => {
          const added = existingSet.has(t.id);
          return `
            <div class="queue-picker-row">
              <img src="${escapeHtml(t.thumbnail)}" alt="" />
              <div style="min-width:0; flex:1;">
                <div style="font-size:0.84rem; font-weight:600; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</div>
                <div style="font-size:0.74rem; color:var(--color-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.artist)} · ${escapeHtml(t.genre)}</div>
              </div>
              <button class="chip-btn ${added ? 'is-active' : ''}" data-inline-pl-add="${escapeHtml(t.id)}" type="button">${added ? '✓ Ada' : '+ Tambah'}</button>
            </div>`;
        })
        .join('');
      inlineResults.querySelectorAll('[data-inline-pl-add]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tid = btn.getAttribute('data-inline-pl-add');
          addTrackToCustomPlaylist(contextId, tid, { toggle: false });
          renderInlineResults(inlineInput.value);
        });
      });
    };
    inlineInput?.addEventListener('input', () => renderInlineResults(inlineInput.value));
  }

  bindTrackRows(visibleTracks, title, contextId, tracks);
}

function renderPlaylistDetailView(playlistId) {
  const isCustom = state.customPlaylists.some((p) => p.id === playlistId);
  const pl = getAllPlaylists().find((p) => p.id === playlistId);
  if (!pl) return navigate({ type: 'home', genreFilter: 'Semua' });
  const tracks = resolveTracksByIds(pl.trackIds);
  renderCollectionDetail({
    typeLabel: pl.tag || 'Playlist',
    title: pl.name,
    description: pl.description,
    creator: pl.creator || 'Kamu',
    covers: pl.covers?.length ? pl.covers : tracks.slice(0, 4).map((t) => t.thumbnail),
    isRound: false,
    tracks,
    contextId: pl.id,
    showVersionPill: pl.id === 'pl_collab_covers',
    isCustomPlaylist: isCustom,
  });
}

function renderArtistDetailView(artistId) {
  const artist = state.catalog.artists.find((a) => a.id === artistId);
  if (!artist) return navigate({ type: 'home', genreFilter: 'Semua' });
  const tracks = resolveTracksByIds(artist.trackIds);
  renderCollectionDetail({
    typeLabel: `Artis Terverifikasi · ${artist.genre}`,
    title: artist.name,
    description: `Koleksi lagu pilihan & hits populer YouTube dari ${artist.name} (${artist.subGenre}).`,
    creator: 'Cikify Artist Catalog',
    covers: [artist.avatar],
    isRound: true,
    tracks,
    contextId: artist.id,
  });
}

function renderGenreDetailView(genreName) {
  const genre = state.catalog.genres.find((g) => g.name === genreName);
  const tracks = state.catalog.tracks.filter((t) => t.genre === genreName);
  renderCollectionDetail({
    typeLabel: 'Kualifikasi Genre',
    title: genreName,
    description: `Semua lagu hasil scrape YouTube yang dikualifikasi dalam kategori ${genreName}.`,
    creator: 'Cikify Genre Curator',
    covers: genre?.covers || tracks.slice(0, 4).map((t) => t.thumbnail),
    isRound: false,
    tracks,
    contextId: `genre_${genreName}`,
  });
}

function renderLikedDetailView() {
  const tracks = resolveTracksByIds(Array.from(state.likedIds));
  renderCollectionDetail({
    typeLabel: 'Koleksi Pribadi',
    title: 'Liked Songs',
    description: 'Semua lagu yang kamu tandai hati di Cikify tersimpan otomatis di sini.',
    creator: 'Kamu',
    covers: tracks.slice(0, 4).map((t) => t.thumbnail),
    isRound: false,
    tracks,
    contextId: 'liked_songs',
  });
}

function renderBackgroundAudioView() {
  const tracks = state.audioTracks || [];
  el.mainScroll.innerHTML = `
    <section class="detail-hero">
      <div class="detail-cover" style="display:flex; align-items:center; justify-content:center; background:linear-gradient(135deg, var(--color-gold-deep) 0%, var(--color-violet-deep) 75%); color:var(--color-gold-bright);">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      </div>
      <div class="detail-info">
        <div class="detail-type">Native iOS Background Stream · HTTP 206</div>
        <h1 class="detail-title">Background iPhone</h1>
        <p class="detail-desc">Lagu MP3 / M4A yang di-stream langsung dari server atau Cloud URL (GitHub Releases / Cloudflare R2). Tidak memakai memori internal iPhone dan tetap berbunyi walau layar HP mati (sleep) atau pindah aplikasi.</p>
        <div class="detail-meta">
          <strong>Cikify Native Audio</strong>
          <span>·</span>
          <span class="mono">${tracks.length} audio</span>
        </div>
      </div>
    </section>

    <div class="detail-actions">
      <button class="gold-cta-circle" id="bgPlayAllBtn" aria-label="Putar semua" ${tracks.length ? '' : 'disabled'}>${svgPlay(22)}</button>
      <button class="primary-gold-btn" id="openUploadAudioBtn" type="button">+ Impor Banyak / GitHub</button>
      <button class="action-ghost-btn" id="quickSyncGhBtn" type="button">Sinkron GitHub Releases</button>
      <button class="action-ghost-btn" id="bgOpenConnectBtn" type="button">Hubungkan iPhone</button>
    </div>

    ${
      tracks.length
        ? renderTrackTableHtml(tracks, 'Background iPhone', 'bg_audio', true)
        : `<div style="padding:36px 20px; border-radius:var(--radius-lg); background:var(--color-paper-3); color:var(--color-ink-2); text-align:center;">
            <div style="font-family:var(--font-display); font-size:1.05rem; font-weight:700; color:var(--color-ink); margin-bottom:6px;">Belum ada audio Background iPhone</div>
            <div style="font-size:0.84rem; margin-bottom:16px;">Upload file MP3/M4A ke GitHub Releases lalu klik <strong>Sinkron GitHub Releases</strong> atau tempel banyak link sekaligus — otomatis tampil di Dynamic Island &amp; tetap jalan saat layar mati!</div>
            <button class="primary-gold-btn" id="emptyUploadAudioBtn" type="button">+ Impor Banyak Lagu / GitHub</button>
          </div>`
    }
  `;

  document.getElementById('bgPlayAllBtn')?.addEventListener('click', () => {
    if (tracks[0]) playTrackFromList(tracks[0], tracks, 'Background iPhone', 'bg_audio');
  });
  document.getElementById('openUploadAudioBtn')?.addEventListener('click', () => openModal('uploadAudioModal'));
  document.getElementById('emptyUploadAudioBtn')?.addEventListener('click', () => openModal('uploadAudioModal'));
  document.getElementById('quickSyncGhBtn')?.addEventListener('click', () => syncFromGithubReleases());
  document.getElementById('bgOpenConnectBtn')?.addEventListener('click', () => openModal('connectModal'));

  if (tracks.length) bindTrackRows(tracks, 'Background iPhone', 'bg_audio');
}

function parseMetaFromAudioUrl(audioUrl, customLineTitle = '', customLineArtist = '') {
  let title = customLineTitle.trim();
  let artist = customLineArtist.trim();
  if (!title) {
    try {
      const urlObj = new URL(audioUrl);
      const rawName = decodeURIComponent(urlObj.pathname.split('/').pop() || '');
      const base = rawName
        .replace(/\.(mp3|m4a|aac|ogg|wav|flac|mp4)$/i, '')
        .replace(/[+_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const parts = base.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        artist = artist || parts[0].trim();
        title = parts.slice(1).join(' - ').trim();
      } else {
        title = base || 'Audio Stream';
      }
    } catch {
      title = 'Audio Stream';
    }
  }
  if (!artist) artist = 'Koleksi Pribadi';

  // Auto-match REAL album cover art & genre from the 1,032+ Cikify catalog for Dynamic Island & Lock Screen!
  let thumbnail = '/assets/cikify-logo.png';
  let genre = 'Pop Indonesia';
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const nTitle = norm(title);
  const nArtist = norm(artist);
  if (state.catalog?.tracks?.length && nTitle.length >= 3) {
    const found = state.catalog.tracks.find((c) => {
      const ct = norm(c.title);
      const ca = norm(c.artist);
      const titleHit = ct === nTitle || ct.includes(nTitle) || nTitle.includes(ct);
      if (!titleHit) return false;
      if (nArtist && nArtist !== 'koleksi pribadi') {
        const tok = nArtist.split(' ')[0];
        return ca.includes(tok) || nArtist.includes(ca.split(' ')[0]);
      }
      return true;
    });
    if (found) {
      thumbnail = found.thumbnail || thumbnail;
      genre = found.genre || genre;
      if (artist === 'Koleksi Pribadi') artist = found.artist;
    }
  }

  return {
    id: `audio_cloud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
    thumbnail,
    youtubeUrl: audioUrl,
  };
}

function saveBulkCloudAudioTracks(newTracks) {
  const existingUrls = new Set(state.audioTracks.map((t) => t.audioUrl));
  const added = [];
  for (const tr of newTracks) {
    if (!tr?.audioUrl || existingUrls.has(tr.audioUrl)) continue;
    existingUrls.add(tr.audioUrl);
    added.push(tr);
  }
  if (!added.length) return 0;

  const savedLocal = JSON.parse(localStorage.getItem(STORAGE_CLOUD_AUDIO) || '[]');
  const mergedLocal = [...added, ...savedLocal];
  localStorage.setItem(STORAGE_CLOUD_AUDIO, JSON.stringify(mergedLocal));

  state.audioTracks = [...added, ...state.audioTracks];
  for (const t of added) state.trackById.set(t.id, t);

  renderLibrary();
  if (state.view.type === 'bg_audio') renderBackgroundAudioView();
  return added.length;
}

function deleteBackgroundAudioTrack(trackId) {
  state.audioTracks = state.audioTracks.filter((t) => t.id !== trackId);
  const savedLocal = JSON.parse(localStorage.getItem(STORAGE_CLOUD_AUDIO) || '[]').filter((t) => t.id !== trackId);
  localStorage.setItem(STORAGE_CLOUD_AUDIO, JSON.stringify(savedLocal));
  fetch(`/api/audio/${encodeURIComponent(trackId)}`, { method: 'DELETE' }).catch(() => {});
  renderLibrary();
  if (state.view.type === 'bg_audio') renderBackgroundAudioView();
  showToast('Lagu dihapus dari Background iPhone');
}

function buildGithubUploadPairs() {
  const files = Array.from(state.ghSelectedFiles || []);
  const selectedTracks = state.ghSelectedTrackIds.map((id) => state.trackById.get(id)).filter(Boolean);
  const usedTrackIds = new Set();
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  // Pass 1: Smart filename matching to user's selected Favorites/Playlist/Search songs
  const pairs = files.map((file) => {
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const nFile = norm(baseName);
    let matched = selectedTracks.find((t) => {
      if (usedTrackIds.has(t.id)) return false;
      const nt = norm(t.title);
      return nt.length >= 3 && (nFile.includes(nt) || nt.includes(nFile));
    });
    if (matched) usedTrackIds.add(matched.id);
    return { file, track: matched || null };
  });

  // Pass 2: Pair remaining selected songs in order; fallback to auto-parsed filename metadata + catalog cover
  const remainingTracks = selectedTracks.filter((t) => !usedTrackIds.has(t.id));
  let rIdx = 0;
  for (const p of pairs) {
    if (!p.track && rIdx < remainingTracks.length) {
      p.track = remainingTracks[rIdx++];
    } else if (!p.track) {
      const fakeUrl = `https://local.file/${encodeURIComponent(p.file.name)}`;
      p.track = parseMetaFromAudioUrl(fakeUrl);
    }
  }
  return pairs;
}

function renderGithubPairedFiles() {
  if (!el.ghPairedList) return;
  const pairs = buildGithubUploadPairs();
  if (!pairs.length) {
    el.ghPairedList.hidden = true;
    el.ghPairedList.innerHTML = '';
    return;
  }
  el.ghPairedList.hidden = false;
  el.ghPairedList.innerHTML = pairs
    .map(
      (p) => `
      <div class="gh-pair-item">
        <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
          <img src="${escapeHtml(p.track.thumbnail || '/assets/cikify-logo.png')}" alt="" style="width:28px; height:28px; border-radius:4px; object-fit:cover; flex-shrink:0;" />
          <div style="min-width:0;">
            <div style="font-weight:700; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(p.track.artist)} — ${escapeHtml(p.track.title)}</div>
            <div style="font-size:0.71rem; color:var(--color-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">File: ${escapeHtml(p.file.name)} (${(p.file.size / (1024 * 1024)).toFixed(1)} MB)</div>
          </div>
        </div>
        <span class="ver-pill is-original">Siap</span>
      </div>`
    )
    .join('');
}

function renderGithubSongPicker() {
  if (!el.ghTrackPickList) return;
  if (el.ghSelectedCountBadge) {
    el.ghSelectedCountBadge.textContent = `${state.ghSelectedTrackIds.length} dipilih`;
  }

  // Populate playlist dropdown when Playlist tab is active
  if (el.ghPlaylistSelect) {
    el.ghPlaylistSelect.hidden = state.ghPickSource !== 'playlist';
    if (state.ghPickSource === 'playlist' && !el.ghPlaylistSelect.options.length) {
      el.ghPlaylistSelect.innerHTML = getAllPlaylists()
        .map((pl) => `<option value="${escapeHtml(pl.id)}">${escapeHtml(pl.name)} (${pl.trackIds.length} lagu)</option>`)
        .join('');
    }
  }
  if (el.ghTrackSearchInput) {
    el.ghTrackSearchInput.hidden = state.ghPickSource !== 'search';
  }

  let list = [];
  if (state.ghPickSource === 'liked') {
    list = resolveTracksByIds(Array.from(state.likedIds));
  } else if (state.ghPickSource === 'playlist') {
    const plId = el.ghPlaylistSelect?.value || getAllPlaylists()[0]?.id;
    const pl = getAllPlaylists().find((p) => p.id === plId);
    list = resolveTracksByIds(pl?.trackIds || []);
  } else {
    const q = String(el.ghTrackSearchInput?.value || '').trim().toLowerCase();
    const pool = state.catalog?.tracks || [];
    if (!q) {
      list = pool.slice(0, 20);
    } else {
      const words = q.split(/\s+/).filter(Boolean);
      list = pool
        .filter((t) => words.every((w) => `${t.title} ${t.artist} ${t.genre}`.toLowerCase().includes(w)))
        .slice(0, 24);
    }
  }

  if (!list.length) {
    el.ghTrackPickList.innerHTML = `<div style="padding:12px 6px; font-size:0.8rem; color:var(--color-muted); text-align:center;">${
      state.ghPickSource === 'liked'
        ? 'Belum ada lagu di Favorit (Liked Songs). Klik ikon hati pada lagu favoritmu, atau pindah ke tab Playlist / Cari Semua Lagu.'
        : 'Tidak ada lagu yang cocok.'
    }</div>`;
    renderGithubPairedFiles();
    return;
  }

  const selSet = new Set(state.ghSelectedTrackIds);
  el.ghTrackPickList.innerHTML = list
    .map((t) => {
      const checked = selSet.has(t.id);
      return `
        <button class="gh-pick-row ${checked ? 'is-selected' : ''}" data-gh-pick-id="${escapeHtml(t.id)}" type="button">
          <div class="device-row-left" style="flex:1; min-width:0;">
            <img src="${escapeHtml(t.thumbnail)}" alt="" style="width:32px; height:32px; border-radius:5px; object-fit:cover; flex-shrink:0;" />
            <div style="min-width:0;">
              <div style="font-size:0.82rem; font-weight:600; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</div>
              <div style="font-size:0.72rem; color:var(--color-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.artist)} · ${escapeHtml(t.genre)}</div>
            </div>
          </div>
          <span style="font-size:0.75rem; font-weight:700; color:${checked ? 'var(--color-gold-bright)' : 'var(--color-muted)'}; flex-shrink:0;">${checked ? 'Dipilih' : '+ Pilih'}</span>
        </button>`;
    })
    .join('');

  el.ghTrackPickList.querySelectorAll('[data-gh-pick-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-gh-pick-id');
      const idx = state.ghSelectedTrackIds.indexOf(id);
      if (idx >= 0) state.ghSelectedTrackIds.splice(idx, 1);
      else state.ghSelectedTrackIds.push(id);
      renderGithubSongPicker();
      renderGithubPairedFiles();
    });
  });

  renderGithubPairedFiles();
}

async function runGithubAutoUpload(e) {
  e.preventDefault();
  const pairs = buildGithubUploadPairs();
  if (!pairs.length) {
    showToast('Pilih minimal 1 file .mp3 / .m4a terlebih dahulu di langkah 2');
    return;
  }

  const repo = (el.ghUploadRepoInput?.value || '').trim();
  const tag = (el.ghUploadTagInput?.value || 'audio-v1').trim();
  const token = (el.ghUploadTokenInput?.value || '').trim();
  if (!token) {
    showToast('Masukkan GitHub Token (izin Contents: Read & Write)');
    return;
  }

  if (el.ghRememberTokenCheck?.checked) {
    localStorage.setItem(STORAGE_GH_TOKEN, token);
  } else {
    localStorage.removeItem(STORAGE_GH_TOKEN);
  }

  el.ghUploadSubmitBtn.disabled = true;
  el.ghUploadSubmitBtn.setAttribute('data-state', 'loading');
  el.ghUploadSubmitBtn.textContent = 'Mengunggah ke GitHub...';
  el.ghUploadProgressBox.hidden = false;

  const uploadedTracks = [];
  let failedCount = 0;

  try {
    for (let i = 0; i < pairs.length; i++) {
      const { file, track } = pairs[i];
      el.ghUploadProgressBox.textContent = `Mengunggah ${i + 1}/${pairs.length}: ${track.artist} — ${track.title}...`;

      const res = await fetch('/api/github/upload-asset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-GitHub-Token': token,
          'X-GitHub-Repo': repo,
          'X-GitHub-Tag': tag,
          'X-File-Name': encodeURIComponent(file.name),
          'X-Track-Title': encodeURIComponent(track.title),
          'X-Track-Artist': encodeURIComponent(track.artist),
          'X-Track-Genre': encodeURIComponent(track.genre || 'Pop Indonesia'),
          'X-Track-Thumb': encodeURIComponent(track.thumbnail || '/assets/cikify-logo.png'),
        },
        body: file,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        failedCount++;
        el.ghUploadProgressBox.textContent = `Gagal (${file.name}): ${data.error || `HTTP ${res.status}`}`;
        if (res.status === 413) {
          showToast('File > 4 MB di Vercel: unggah lewat http://localhost:3000 di Laptop untuk ukuran hingga 35 MB');
        }
        continue;
      }
      if (data.track) uploadedTracks.push(data.track);
    }

    if (uploadedTracks.length) {
      saveBulkCloudAudioTracks(uploadedTracks);

      if (el.ghRememberTokenCheck?.checked) {
        el.ghUploadProgressBox.textContent = `Menyinkronkan audio-library.json ke GitHub agar otomatis muncul di iPhone...`;
        await fetch('/api/github/sync-library', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-GitHub-Token': token },
          body: JSON.stringify({ repo, tracks: state.audioTracks }),
        }).catch(() => {});
      }

      state.ghSelectedFiles = [];
      state.ghSelectedTrackIds = [];
      if (el.ghAudioFilesInput) el.ghAudioFilesInput.value = '';
      renderGithubPairedFiles();
      closeModal('uploadAudioModal');
      navigate({ type: 'bg_audio' });
      showToast(`${uploadedTracks.length} lagu otomatis terupload ke GitHub Releases & siap di Background iPhone!`);
    } else if (failedCount > 0) {
      showToast('Upload gagal — periksa GitHub Token (izin Contents: Read & Write) atau ukuran file.');
    }
  } finally {
    el.ghUploadSubmitBtn.disabled = false;
    el.ghUploadSubmitBtn.removeAttribute('data-state');
    el.ghUploadSubmitBtn.textContent = 'Upload Otomatis ke GitHub Releases';
    setTimeout(() => {
      if (el.ghUploadProgressBox) el.ghUploadProgressBox.hidden = true;
    }, 3500);
  }
}

async function syncFromGithubReleases() {
  const rawRepo = (el.ghReleaseRepoInput?.value || 'yusufraffy17-cloud/cikify-music')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '');
  if (!/^[^/\s]+\/[^/\s]+$/.test(rawRepo)) {
    showToast('Format repo harus username/nama-repo (contoh: yusufraffy17-cloud/cikify-music)');
    return;
  }

  const btn = el.syncGhReleasesBtn;
  if (btn) {
    btn.disabled = true;
    btn.setAttribute('data-state', 'loading');
    btn.textContent = 'Memindai Releases...';
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${rawRepo}/releases`);
    if (!res.ok) throw new Error(`GitHub Releases tidak ditemukan (HTTP ${res.status})`);
    const releases = await res.json();
    const audioRe = /\.(mp3|m4a|aac|ogg|wav|flac|mp4)$/i;
    const foundTracks = [];

    for (const rel of Array.isArray(releases) ? releases : []) {
      for (const asset of rel.assets || []) {
        const dlUrl = asset.browser_download_url;
        if (!dlUrl || !audioRe.test(asset.name || dlUrl)) continue;
        foundTracks.push(parseMetaFromAudioUrl(dlUrl));
      }
    }

    if (!foundTracks.length) {
      showToast(`Belum ada file .mp3/.m4a di Releases ${rawRepo}. Upload file ke Releases GitHub dulu!`);
      return;
    }

    const addedCount = saveBulkCloudAudioTracks(foundTracks);
    closeModal('uploadAudioModal');
    navigate({ type: 'bg_audio' });
    if (addedCount > 0) {
      showToast(`${addedCount} lagu dari GitHub Releases otomatis terpasang!`);
    } else {
      showToast(`Semua ${foundTracks.length} lagu dari GitHub Releases sudah ada di daftar`);
    }
  } catch (err) {
    showToast(err.message || 'Gagal membaca GitHub Releases');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.removeAttribute('data-state');
      btn.textContent = 'Muat dari GitHub';
    }
  }
}

function renderVersionBadge(track) {
  if (isAudioTrack(track)) {
    return `<span class="ver-pill is-original" title="Native HTML5 Audio — tetap menyala saat iPhone sleep">Background iOS</span>`;
  }
  const isCover = track?.versionType === 'cover' || track?.isOriginal === false;
  if (isCover) {
    const label = track?.coverBy ? `Cover · ${track.coverBy}` : 'Cover';
    return `<span class="ver-pill is-cover" title="Versi Cover">${escapeHtml(label)}</span>`;
  }
  if (track?.featuredArtist) {
    return `<span class="ver-pill is-original" title="Penyanyi Asli & Kolaborasi">Ft. ${escapeHtml(track.featuredArtist)}</span>`;
  }
  return `<span class="ver-pill is-original" title="Penyanyi Asli / Resmi">Asli</span>`;
}

function renderTrackTableHtml(tracks, contextName, contextId, showVersionPill = false, isCustomPlaylist = false) {
  return `
    <div class="track-table" role="list">
      <div class="track-table-head">
        <span style="text-align:center;">#</span>
        <span>Judul</span>
        <span class="track-genre-col">Genre</span>
        <span class="track-views">YouTube</span>
        <span class="track-dur">Durasi</span>
        <span></span>
      </div>
      ${tracks
        .map((t, idx) => {
          const isActive = state.currentTrack?.id === t.id;
          const liked = state.likedIds.has(t.id);
          const inPl = isTrackInAnyCustomPlaylist(t.id);
          return `
            <div class="track-row ${isActive ? 'is-active' : ''}" role="listitem" data-row-track-id="${escapeHtml(t.id)}" data-row-index="${idx}">
              <div class="track-idx">
                ${
                  isActive && state.isPlaying
                    ? `<div class="eq-bars"><span></span><span></span><span></span></div>`
                    : `<span class="idx-num">${idx + 1}</span><span class="idx-play">${svgPlay(14)}</span>`
                }
              </div>
              <div class="track-main">
                <div class="track-thumb-box"><img src="${escapeHtml(t.thumbnail)}" alt="" loading="lazy" /></div>
                <div class="track-titles">
                  <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                    <div class="track-name">${escapeHtml(t.title)}</div>
                    ${showVersionPill ? renderVersionBadge(t) : ''}
                  </div>
                  <div class="track-artist">${escapeHtml(t.artist)}${escapeHtml(formatRomajiHint(t))}</div>
                </div>
              </div>
              <div class="track-genre-col">
                <span class="genre-inline-label">${escapeHtml(t.genre)}</span>
              </div>
              <div class="track-views">${escapeHtml(t.viewsText)}</div>
              <div class="track-dur">${escapeHtml(t.duration || formatTime(t.durationSec))}</div>
              <div class="track-row-actions">
                <button class="mini-icon-btn" data-add-queue-track="${escapeHtml(t.id)}" aria-label="Tambah ke antrean" title="Tambah ke Antrean" type="button">${svgQueueAdd(15)}</button>
                <button class="mini-icon-btn ${liked ? 'is-liked' : ''}" data-like-id="${escapeHtml(t.id)}" aria-label="Sukai lagu" type="button">${svgHeart(liked, 15)}</button>
                <button class="mini-icon-btn ${inPl ? 'is-in-pl' : ''}" data-add-pl-track="${escapeHtml(t.id)}" aria-label="Tambah ke playlist" title="Tambah ke Playlist" type="button">${svgPlus(15)}</button>
                ${
                  isCustomPlaylist
                    ? `<button class="mini-icon-btn" data-remove-pl-track="${escapeHtml(t.id)}" aria-label="Hapus dari playlist ini" title="Hapus dari playlist ini" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`
                    : ''
                }
                ${
                  contextId === 'bg_audio'
                    ? `<button class="mini-icon-btn" data-delete-bg-track="${escapeHtml(t.id)}" aria-label="Hapus audio" title="Hapus dari Background iPhone" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`
                    : ''
                }
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

// ================= LIVE SEARCH AUTOCOMPLETE DROPDOWN =================

let suggestReqId = 0;
let suggestDebounce = null;

function closeSearchDropdown() {
  state.dropdownOpen = false;
  state.dropdownFocusIdx = -1;
  el.searchDropdown.hidden = true;
  el.searchInput.setAttribute('aria-expanded', 'false');
}

function openSearchDropdown() {
  const q = state.searchQuery.trim();
  if (!q) {
    closeSearchDropdown();
    return;
  }
  state.dropdownOpen = true;
  el.searchDropdown.hidden = false;
  el.searchInput.setAttribute('aria-expanded', 'true');
  renderSearchDropdown();
}

function fetchLiveSuggestions(query) {
  const clean = query.trim();
  if (clean.length < 2) {
    state.suggestLyricItems = [];
    renderSearchDropdown();
    return;
  }
  const reqId = ++suggestReqId;
  state.suggestLoading = true;
  renderSearchDropdown();

  fetch(`/api/search/suggest?q=${encodeURIComponent(clean)}`)
    .then((r) => (r.ok ? r.json() : { lyricSuggestions: [] }))
    .then((data) => {
      if (reqId !== suggestReqId) return;
      state.suggestLyricItems = data.lyricSuggestions || [];
      state.suggestLoading = false;
      if (state.dropdownOpen) renderSearchDropdown();
    })
    .catch(() => {
      if (reqId !== suggestReqId) return;
      state.suggestLoading = false;
      if (state.dropdownOpen) renderSearchDropdown();
    });
}

function renderSearchDropdown() {
  if (!state.catalog || !state.dropdownOpen) return;
  const rawQ = state.searchQuery.trim();
  const q = rawQ.toLowerCase();
  if (!q) return closeSearchDropdown();

  const matchedTracks = state.catalog.tracks
    .filter((t) => matchesTrackQuery(t, rawQ))
    .sort((a, b) => scoreTrackSearchMatch(b, rawQ) - scoreTrackSearchMatch(a, rawQ) || (b.views || 0) - (a.views || 0))
    .slice(0, 7);

  const compactQArtist = normalizeRomajiPhonetic(rawQ);
  const matchedArtists = state.catalog.artists
    .filter((a) => {
      const n = a.name.toLowerCase();
      return n.includes(q) || (compactQArtist.length >= 3 && normalizeRomajiPhonetic(n).includes(compactQArtist));
    })
    .slice(0, 2);

  const matchedGenres = state.catalog.genres
    .filter((g) => g.name.toLowerCase().includes(q))
    .slice(0, 2);

  // Deduplicate live lyric suggestions that are already listed in matchedTracks
  const shownTrackIds = new Set(matchedTracks.map((t) => t.id));
  const lyricItems = state.suggestLyricItems
    .filter((s) => !s.localTrackId || !shownTrackIds.has(s.localTrackId))
    .slice(0, 4);

  const htmlParts = [];
  let itemIdx = 0;

  if (matchedArtists.length) {
    htmlParts.push(`<div class="suggest-group-label">Artis</div>`);
    for (const a of matchedArtists) {
      const focused = state.dropdownFocusIdx === itemIdx ? 'is-focused' : '';
      htmlParts.push(`
        <button class="suggest-item ${focused}" role="option" data-suggest-kind="artist" data-suggest-val="${escapeHtml(a.id)}" data-suggest-idx="${itemIdx++}" type="button">
          <div class="suggest-thumb is-round"><img src="${escapeHtml(a.avatar)}" alt="" /></div>
          <div class="suggest-meta">
            <div class="suggest-title">${escapeHtml(a.name)}</div>
            <div class="suggest-sub">Artis · ${escapeHtml(a.genre)} · ${a.trackCount} lagu</div>
          </div>
        </button>
      `);
    }
  }

  if (matchedTracks.length) {
    htmlParts.push(`<div class="suggest-group-label">Lagu Penyanyi Asli</div>`);
    for (const t of matchedTracks) {
      const focused = state.dropdownFocusIdx === itemIdx ? 'is-focused' : '';
      htmlParts.push(`
        <button class="suggest-item ${focused}" role="option" data-suggest-kind="track" data-suggest-val="${escapeHtml(t.id)}" data-suggest-idx="${itemIdx++}" type="button">
          <div class="suggest-thumb"><img src="${escapeHtml(t.thumbnail)}" alt="" /></div>
          <div class="suggest-meta">
            <div class="suggest-title">${escapeHtml(t.title)}</div>
            <div class="suggest-sub">${escapeHtml(t.artist)}${escapeHtml(formatRomajiHint(t))} · ${escapeHtml(t.genre)}</div>
          </div>
          ${renderVersionBadge(t)}
        </button>
      `);
    }
  }

  if (matchedGenres.length) {
    htmlParts.push(`<div class="suggest-group-label">Genre</div>`);
    for (const g of matchedGenres) {
      const focused = state.dropdownFocusIdx === itemIdx ? 'is-focused' : '';
      htmlParts.push(`
        <button class="suggest-item ${focused}" role="option" data-suggest-kind="genre" data-suggest-val="${escapeHtml(g.name)}" data-suggest-idx="${itemIdx++}" type="button">
          <div class="suggest-thumb">${g.covers?.[0] ? `<img src="${escapeHtml(g.covers[0])}" alt="" />` : ''}</div>
          <div class="suggest-meta">
            <div class="suggest-title">${escapeHtml(g.name)}</div>
            <div class="suggest-sub">Genre · ${g.count} lagu asli</div>
          </div>
        </button>
      `);
    }
  }

  if (lyricItems.length) {
    htmlParts.push(`<div class="suggest-group-label">Cocok dari Penggalan Lirik</div>`);
    for (const item of lyricItems) {
      const focused = state.dropdownFocusIdx === itemIdx ? 'is-focused' : '';
      const val = item.localTrackId ? `local:${item.localTrackId}` : `query:${item.artist} ${item.title}`;
      htmlParts.push(`
        <button class="suggest-item ${focused}" role="option" data-suggest-kind="lyric" data-suggest-val="${escapeHtml(val)}" data-suggest-idx="${itemIdx++}" type="button">
          <div class="suggest-thumb">
            ${
              item.thumbnail
                ? `<img src="${escapeHtml(item.thumbnail)}" alt="" />`
                : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>`
            }
          </div>
          <div class="suggest-meta">
            <div class="suggest-lyric-hit">"${escapeHtml(item.matchedLyric || rawQ)}"</div>
            <div class="suggest-sub">${escapeHtml(item.title)} · ${escapeHtml(item.artist)}</div>
          </div>
          <span class="ver-pill is-original">Lirik</span>
        </button>
      `);
    }
  } else if (state.suggestLoading && rawQ.length >= 3) {
    htmlParts.push(`<div style="padding:8px 10px; font-size:0.76rem; color:var(--color-muted);">Mencocokkan penggalan lirik...</div>`);
  }

  const footerFocused = state.dropdownFocusIdx === itemIdx ? 'is-focused' : '';
  htmlParts.push(`
    <button class="suggest-footer-btn ${footerFocused}" role="option" data-suggest-kind="fullsearch" data-suggest-val="${escapeHtml(rawQ)}" data-suggest-idx="${itemIdx}" type="button">
      <span>Cari lengkap judul, lirik &amp; YouTube untuk "${escapeHtml(rawQ)}"</span>
      <span class="mono" style="font-size:0.7rem;">Enter ↵</span>
    </button>
  `);

  el.searchDropdown.innerHTML = htmlParts.join('');
  el.searchDropdown.querySelectorAll('[data-suggest-kind]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault(); // prevent blur before click
      activateSuggestionNode(btn);
    });
  });
}

function activateSuggestionNode(btn) {
  const kind = btn.getAttribute('data-suggest-kind');
  const val = btn.getAttribute('data-suggest-val') || '';
  closeSearchDropdown();

  if (kind === 'artist') {
    navigate({ type: 'artist', id: val });
  } else if (kind === 'genre') {
    navigate({ type: 'genre', name: val });
  } else if (kind === 'track') {
    const t = state.trackById.get(val);
    if (t) playTrackFromList(t, state.catalog.tracks, `Pencarian: ${state.searchQuery}`, 'search_pick');
  } else if (kind === 'lyric') {
    if (val.startsWith('local:')) {
      const t = state.trackById.get(val.slice(6));
      if (t) playTrackFromList(t, state.catalog.tracks, `Lirik: ${state.searchQuery}`, 'search_lyric');
    } else {
      const q = val.slice(6);
      el.searchInput.value = q;
      state.searchQuery = q;
      if (state.view.type !== 'search') navigate({ type: 'search' });
      runSmartSearch(q, true);
    }
  } else if (kind === 'fullsearch') {
    if (state.view.type !== 'search') navigate({ type: 'search' });
    runSmartSearch(val, false);
  }
}

function renderSearchView() {
  const q = state.searchQuery.trim().toLowerCase();
  const localMatches = q
    ? state.catalog.tracks
        .filter((t) => matchesTrackQuery(t, state.searchQuery))
        .sort((a, b) => scoreTrackSearchMatch(b, state.searchQuery) - scoreTrackSearchMatch(a, state.searchQuery) || (b.views || 0) - (a.views || 0))
    : [];

  const compactQA = normalizeRomajiPhonetic(state.searchQuery);
  const artistMatches = q
    ? state.catalog.artists.filter(
        (a) =>
          `${a.name} ${a.genre}`.toLowerCase().includes(q) ||
          (compactQA.length >= 3 && normalizeRomajiPhonetic(a.name).includes(compactQA))
      )
    : [];

  const sampleLyricQueries = [
    'shi ra',
    'shi nu no ga',
    'yo ru ni kakeru',
    'bila nanti saatnya telah tiba',
    'terima kasih katanya semua aku dirayakan',
    'yang patah tumbuh yang hilang berganti',
  ];

  const applyVersionFilter = (list) => {
    if (state.searchVersionFilter === 'original') return list.filter((t) => t.versionType !== 'cover' && t.isOriginal !== false);
    if (state.searchVersionFilter === 'cover') return list.filter((t) => t.versionType === 'cover' || t.isOriginal === false);
    return list;
  };

  const filteredLocal = applyVersionFilter(localMatches);
  const filteredLyric = applyVersionFilter(state.lyricMatches);
  const filteredYt = applyVersionFilter(state.liveYtResults);

  el.mainScroll.innerHTML = `
    <div class="shelf-head">
      <div>
        <h1 class="shelf-title">${q ? `Pencarian: "${escapeHtml(state.searchQuery)}"` : 'Cari Judul, Artis, atau Sepenggal Lirik'}</h1>
        <div class="shelf-sub">Katalog utama berisi lagu penyanyi asli bebas duplikat; hasil live YouTube otomatis membedakan Asli vs Cover</div>
      </div>
      ${
        q
          ? `<button class="primary-gold-btn" id="triggerLiveYtBtn" ${state.liveYtLoading ? 'data-state="loading" disabled' : ''} type="button">
              ${state.liveYtLoading ? 'Mengidentifikasi...' : 'Identifikasi Lirik &amp; YouTube'}
            </button>`
          : ''
      }
    </div>

    ${
      q
        ? `
      <div class="search-filter-row" role="tablist" aria-label="Filter Versi Lagu">
        <button class="chip-btn ${state.searchVersionFilter === 'all' ? 'is-active' : ''}" data-ver-filter="all" type="button">Semua</button>
        <button class="chip-btn ${state.searchVersionFilter === 'original' ? 'is-active' : ''}" data-ver-filter="original" type="button">Penyanyi Asli</button>
        <button class="chip-btn ${state.searchVersionFilter === 'cover' ? 'is-active' : ''}" data-ver-filter="cover" type="button">Cover</button>
      </div>`
        : ''
    }

    ${
      !q
        ? `
      <div class="lyric-examples">
        ${sampleLyricQueries
          .map(
            (ex) => `<button class="lyric-example-btn" data-sample-lyric="${escapeHtml(ex)}" type="button">"${escapeHtml(ex)}"</button>`
          )
          .join('')}
      </div>
    `
        : ''
    }

    ${
      filteredLyric.length
        ? `
      <section class="shelf-section">
        <div class="shelf-head">
          <h2 class="shelf-title" style="font-size:1.1rem;">Ditemukan dari Sepenggal Lirik</h2>
        </div>
        <div class="lyric-match-list">
          ${filteredLyric
            .map(
              (t, idx) => `
            <div class="lyric-match-card" role="button" tabindex="0" data-lyric-match-idx="${idx}">
              <div class="lyric-match-thumb"><img src="${escapeHtml(t.thumbnail)}" alt="" /></div>
              <div style="min-width:0; flex:1;">
                <div class="lyric-quote">"${escapeHtml(t.matchedLyric || state.searchQuery)}"</div>
                <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                  <div class="media-card-title">${escapeHtml(t.title)}</div>
                  ${renderVersionBadge(t)}
                </div>
                <div class="media-card-sub">${escapeHtml(t.artist)} · ${escapeHtml(t.genre)}</div>
              </div>
              <button class="mini-icon-btn ${isTrackInAnyCustomPlaylist(t.id) ? 'is-in-pl' : ''}" data-lyric-add-pl="${escapeHtml(t.id)}" aria-label="Tambah ke playlist" title="Tambah ke Playlist" type="button" style="flex-shrink:0;">${svgPlus(17)}</button>
              <span class="gold-cta-circle" style="width:36px; height:36px; flex-shrink:0;">${svgPlay(14)}</span>
            </div>`
            )
            .join('')}
        </div>
      </section>`
        : ''
    }

    ${
      artistMatches.length
        ? `
      <section class="shelf-section">
        <h2 class="shelf-title" style="font-size:1.05rem; margin-bottom:12px;">Artis</h2>
        <div class="card-grid">
          ${artistMatches
            .map(
              (a) => `
            <div class="media-card" role="button" tabindex="0" data-open-artist="${escapeHtml(a.id)}">
              <div class="media-card-art is-artist">
                <img src="${escapeHtml(a.avatar)}" alt="${escapeHtml(a.name)}" loading="lazy" />
                <button class="card-play-fab" data-quick-play="artist:${escapeHtml(a.id)}" type="button">${svgPlay(16)}</button>
              </div>
              <div class="media-card-title">${escapeHtml(a.name)}</div>
              <div class="media-card-sub">${escapeHtml(a.genre)}</div>
            </div>`
            )
            .join('')}
        </div>
      </section>`
        : ''
    }

    ${
      q
        ? `
      <section class="shelf-section">
        <h2 class="shelf-title" style="font-size:1.05rem; margin-bottom:12px;">Katalog Penyanyi Asli (${filteredLocal.length})</h2>
        ${
          filteredLocal.length
            ? renderTrackTableHtml(filteredLocal.slice(0, 40), `Pencarian: ${state.searchQuery}`, 'search_local', true)
            : `<div style="padding:14px 0; color:var(--color-muted);">Tidak ada di filter ini — tekan <strong>Identifikasi Lirik &amp; YouTube</strong> di atas untuk mencari langsung di YouTube.</div>`
        }
      </section>`
        : ''
    }

    ${
      state.liveYtError
        ? `<div style="padding:12px 16px; border-radius:var(--radius-md); background:var(--color-paper-3); color:var(--color-error);">${escapeHtml(state.liveYtError)}</div>`
        : ''
    }

    ${
      filteredYt.length
        ? `
      <section class="shelf-section">
        <h2 class="shelf-title" style="font-size:1.05rem; margin-bottom:12px;">Hasil YouTube · Asli &amp; Cover (${filteredYt.length})</h2>
        ${renderTrackTableHtml(filteredYt, `YouTube: ${state.searchQuery}`, 'search_youtube', true)}
      </section>`
        : ''
    }
  `;

  document.getElementById('triggerLiveYtBtn')?.addEventListener('click', () => runSmartSearch(state.searchQuery));
  el.mainScroll.querySelectorAll('[data-ver-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.searchVersionFilter = btn.getAttribute('data-ver-filter');
      renderSearchView();
    });
  });
  el.mainScroll.querySelectorAll('[data-sample-lyric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = btn.getAttribute('data-sample-lyric');
      el.searchInput.value = ex;
      state.searchQuery = ex;
      el.searchClearBtn.hidden = false;
      runSmartSearch(ex);
    });
  });
  el.mainScroll.querySelectorAll('[data-lyric-add-pl]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddToPlaylistModal(btn.getAttribute('data-lyric-add-pl'));
    });
  });
  el.mainScroll.querySelectorAll('[data-lyric-match-idx]').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = Number(card.getAttribute('data-lyric-match-idx'));
      const track = filteredLyric[idx];
      if (track) playTrackFromList(track, filteredLyric, `Lirik: ${state.searchQuery}`, 'search_lyric');
    });
  });

  bindCollectionClicks(el.mainScroll);

  const tables = el.mainScroll.querySelectorAll('.track-table');
  if (tables[0] && filteredLocal.length) bindTrackRowsInContainer(tables[0], filteredLocal.slice(0, 40), `Pencarian: ${state.searchQuery}`, 'search_local');
  const ytTable = filteredLocal.length ? tables[1] : tables[0];
  if (ytTable && filteredYt.length) bindTrackRowsInContainer(ytTable, filteredYt, `YouTube: ${state.searchQuery}`, 'search_youtube');
}

async function runSmartSearch(query, autoPlayFirst = false) {
  const clean = (query || '').trim();
  if (clean.length < 2) return;
  state.liveYtLoading = true;
  state.liveYtError = '';
  state.lyricMatches = [];
  renderSearchView();

  try {
    const res = await fetch(`/api/search/smart?q=${encodeURIComponent(clean)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gagal mencari');
    state.lyricMatches = data.lyricMatches || [];
    state.liveYtResults = data.youtubeTracks || [];
    for (const t of [...state.lyricMatches, ...state.liveYtResults]) {
      if (!state.trackById.has(t.id)) state.trackById.set(t.id, t);
    }
    if (autoPlayFirst) {
      const first = state.lyricMatches[0] || state.liveYtResults[0];
      if (first) playTrackFromList(first, [...state.lyricMatches, ...state.liveYtResults], `Pencarian: ${clean}`, 'search_auto');
    }
  } catch (err) {
    state.liveYtError = err.message || 'Gagal mengidentifikasi lagu.';
  } finally {
    state.liveYtLoading = false;
    if (state.view.type === 'search') renderSearchView();
  }
}

// ================= EVENT BINDING HELPERS =================

function bindGenreChipClicks() {
  el.mainScroll.querySelectorAll('[data-genre-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const genre = btn.getAttribute('data-genre-chip');
      navigate({ type: 'home', genreFilter: genre });
    });
  });
}

function bindCollectionClicks(container) {
  if (!container) return;
  container.querySelectorAll('[data-open-liked]').forEach((node) => {
    node.addEventListener('click', () => navigate({ type: 'liked' }));
  });
  container.querySelectorAll('[data-open-bgaudio]').forEach((node) => {
    node.addEventListener('click', () => navigate({ type: 'bg_audio' }));
  });
  container.querySelectorAll('[data-open-playlist]').forEach((node) => {
    node.addEventListener('click', () => navigate({ type: 'playlist', id: node.getAttribute('data-open-playlist') }));
  });
  container.querySelectorAll('[data-open-artist]').forEach((node) => {
    node.addEventListener('click', () => navigate({ type: 'artist', id: node.getAttribute('data-open-artist') }));
  });
  container.querySelectorAll('[data-open-genre]').forEach((node) => {
    node.addEventListener('click', () => navigate({ type: 'genre', name: node.getAttribute('data-open-genre') }));
  });
  container.querySelectorAll('[data-quick-play]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [kind, id] = btn.getAttribute('data-quick-play').split(':');
      if (kind === 'playlist') {
        const pl = getAllPlaylists().find((p) => p.id === id);
        const tracks = resolveTracksByIds(pl?.trackIds);
        if (tracks[0]) playTrackFromList(tracks[0], tracks, pl.name, pl.id);
      } else if (kind === 'artist') {
        const artist = state.catalog.artists.find((a) => a.id === id);
        const tracks = resolveTracksByIds(artist?.trackIds);
        if (tracks[0]) playTrackFromList(tracks[0], tracks, artist.name, artist.id);
      }
    });
  });
}

function renderMobileLibraryView() {
  el.mainScroll.innerHTML = `
    <div class="shelf-head">
      <h1 class="shelf-title">Koleksi Kamu</h1>
      <div style="display:flex; gap:6px; align-items:center;">
        <button class="action-ghost-btn" id="mobileSyncPlBtn" type="button" style="height:30px; padding:0 11px; font-size:0.78rem;">Sinkron</button>
        <button class="create-pl-btn" id="mobileCreatePlBtn" type="button">+ Buat Playlist</button>
      </div>
    </div>
    <div style="display:flex; gap:8px; margin-bottom:16px;">
      <button class="chip-btn ${state.libTab === 'playlists' ? 'is-active' : ''}" data-mobile-lib-tab="playlists">Playlists</button>
      <button class="chip-btn ${state.libTab === 'artists' ? 'is-active' : ''}" data-mobile-lib-tab="artists">Artists</button>
      <button class="chip-btn ${state.libTab === 'genres' ? 'is-active' : ''}" data-mobile-lib-tab="genres">Genres</button>
    </div>
    <div id="mobileLibBody" style="display:flex; flex-direction:column; gap:6px;">
      ${el.libraryList.innerHTML}
    </div>
  `;

  document.getElementById('mobileSyncPlBtn')?.addEventListener('click', () => openModal('playlistSyncModal'));
  document.getElementById('mobileCreatePlBtn')?.addEventListener('click', () => openModal('createPlaylistModal'));
  el.mainScroll.querySelectorAll('[data-mobile-lib-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.libTab = btn.getAttribute('data-mobile-lib-tab');
      renderLibrary();
      renderMobileLibraryView();
    });
  });
  bindCollectionClicks(document.getElementById('mobileLibBody'));
}

function bindTrackCardClicks(container, preferredQueue = null) {
  container.querySelectorAll('[data-card-add-pl]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddToPlaylistModal(btn.getAttribute('data-card-add-pl'));
    });
  });
  container.querySelectorAll('[data-play-track]').forEach((card) => {
    card.addEventListener('click', () => {
      const id = card.getAttribute('data-play-track');
      const ctxName = card.getAttribute('data-ctx-name') || 'Cikify';
      const ctxId = card.getAttribute('data-ctx-id') || '';
      const track = state.trackById.get(id);
      const q = preferredQueue && preferredQueue.some((t) => t.id === id) ? preferredQueue : state.catalog.tracks;
      if (track) playTrackFromList(track, q, ctxName, ctxId);
    });
  });
}

function bindTrackRows(tracks, contextName, contextId, fullQueue = null) {
  const table = el.mainScroll.querySelector('.track-table');
  if (table) bindTrackRowsInContainer(table, tracks, contextName, contextId, fullQueue || tracks);
}

function bindTrackRowsInContainer(table, tracks, contextName, contextId, fullQueue = null) {
  const queueList = fullQueue || tracks;
  table.querySelectorAll('.track-row').forEach((row) => {
    const idx = Number(row.getAttribute('data-row-index'));
    const track = tracks[idx];
    row.addEventListener('click', () => {
      if (track) playTrackFromList(track, queueList, contextName, contextId);
    });
  });
  table.querySelectorAll('[data-add-queue-track]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const track = state.trackById.get(btn.getAttribute('data-add-queue-track'));
      if (track) addToQueue(track, false);
    });
  });
  table.querySelectorAll('[data-like-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleLike(btn.getAttribute('data-like-id'));
      const liked = state.likedIds.has(btn.getAttribute('data-like-id'));
      btn.classList.toggle('is-liked', liked);
      btn.innerHTML = svgHeart(liked, 15);
    });
  });
  table.querySelectorAll('[data-add-pl-track]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddToPlaylistModal(btn.getAttribute('data-add-pl-track'));
    });
  });
  table.querySelectorAll('[data-remove-pl-track]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const tid = btn.getAttribute('data-remove-pl-track');
      if (contextId && tid) addTrackToCustomPlaylist(contextId, tid, { toggle: true });
    });
  });
  table.querySelectorAll('[data-delete-bg-track]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteBackgroundAudioTrack(btn.getAttribute('data-delete-bg-track'));
    });
  });
}

function highlightActiveTrackRows() {
  document.querySelectorAll('.track-row').forEach((row) => {
    const id = row.getAttribute('data-row-track-id');
    const isActive = state.currentTrack?.id === id;
    row.classList.toggle('is-active', isActive);
  });
}

// ================= PLAYER UI SYNC =================

function updateNowPlayingUI() {
  const t = state.currentTrack;
  if (!t) return;

  el.npContextName.textContent = state.contextName;
  el.npCoverImg.src = t.thumbnail;
  el.npTitle.textContent = t.title;
  el.npArtist.textContent = t.artist;
  el.npBadges.innerHTML = `
    <span>${escapeHtml(t.genre)}</span>
    <span>·</span>
    <span>${escapeHtml(t.subGenre || 'YouTube')}</span>
    <span>·</span>
    <span class="mono">${escapeHtml(t.viewsText)}</span>
  `;

  const isCover = t.versionType === 'cover' || t.isOriginal === false;
  el.npInfoBody.innerHTML = `
    <div>Penyanyi: <strong style="color:var(--color-ink);">${escapeHtml(t.artist)}</strong></div>
    ${isCover && t.coverBy ? `<div>Versi Cover oleh: <strong style="color:var(--color-gold-bright);">${escapeHtml(t.coverBy)}</strong></div>` : ''}
    ${isCover && t.originalArtist ? `<div>Penyanyi Asli: <strong style="color:var(--color-ink);">${escapeHtml(t.originalArtist)}</strong></div>` : ''}
    ${!isCover && t.featuredArtist ? `<div>Kolaborasi (Ft.): <strong style="color:var(--color-gold-bright);">${escapeHtml(t.featuredArtist)}</strong></div>` : ''}
    <div>Sumber Kanal: ${escapeHtml(t.channel || 'YouTube Official')}</div>
    <div>Genre: <strong style="color:var(--color-ink);">${escapeHtml(t.genre)}</strong> · ${escapeHtml(t.subGenre || '')}</div>
    <div style="margin-top:4px;">
      <a href="${escapeHtml(t.youtubeUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--color-gold); text-decoration:underline; text-underline-offset:3px;">Buka sumber di YouTube</a>
    </div>
  `;

  // Bottom bar & Mobile mini-player & Fullscreen Sheet & Full Lyrics Overlay
  el.barCoverImg.src = t.thumbnail;
  el.barTitleBtn.textContent = t.title;
  el.barArtist.textContent = t.artist;
  el.mobileCoverImg.src = t.thumbnail;
  el.mobileTitle.textContent = `${t.title} · ${t.artist}`;
  updateOutputLabelsUI();

  el.fsContextName.textContent = state.contextName;
  el.fsCoverImg.src = t.thumbnail;
  el.fsTitle.textContent = t.title;
  el.fsArtist.textContent = t.artist;
  if (el.lfTitle) el.lfTitle.textContent = t.title;
  if (el.lfArtist) el.lfArtist.textContent = t.artist;
  if (el.lfOffsetVal) el.lfOffsetVal.textContent = formatOffsetLabel(getCurrentLyricOffset());
  if (el.npOffsetVal) el.npOffsetVal.textContent = formatOffsetLabel(getCurrentLyricOffset());

  // Populate "Jelajahi <Artis>" inside scrollable Fullscreen Now Playing sheet (Screenshot 3!)
  if (el.fsExploreCard && el.fsExploreShelf && state.catalog) {
    const artistKey = (t.originalArtist || t.primaryArtist || '').toLowerCase();
    const sameArtistTracks = state.catalog.tracks
      .filter((x) => x.id !== t.id && (x.primaryArtist || '').toLowerCase() === artistKey)
      .slice(0, 8);
    if (sameArtistTracks.length) {
      el.fsExploreCard.hidden = false;
      el.fsExploreTitle.textContent = `Jelajahi ${t.primaryArtist || t.artist}`;
      el.fsExploreShelf.innerHTML = sameArtistTracks
        .map((x) => renderTrackCardHtml(x, t.primaryArtist || t.artist, 'fs_explore'))
        .join('');
      bindTrackCardClicks(el.fsExploreShelf, sameArtistTracks);
    } else {
      el.fsExploreCard.hidden = true;
    }
  }

  document.title = `${t.title} · ${t.artist} — Cikify`;
  updateLikeIcons();
}

function updateLikeIcons() {
  const liked = state.currentTrack && state.likedIds.has(state.currentTrack.id);
  [el.npLikeBtn, el.barLikeBtn, el.mobileLikeBtn, el.fsLikeBtn].forEach((btn) => {
    if (!btn) return;
    btn.classList.toggle('is-liked', Boolean(liked));
    btn.innerHTML = svgHeart(Boolean(liked), btn === el.fsLikeBtn ? 22 : 18);
  });
}

function updatePlayButtonsUI() {
  const playing = state.isPlaying;
  el.playIcon.toggleAttribute('hidden', playing);
  el.pauseIcon.toggleAttribute('hidden', !playing);
  el.mobilePlayIcon.toggleAttribute('hidden', playing);
  el.mobilePauseIcon.toggleAttribute('hidden', !playing);
  el.fsPlayIcon.toggleAttribute('hidden', playing);
  el.fsPauseIcon.toggleAttribute('hidden', !playing);
  el.lfPlayIcon?.toggleAttribute('hidden', playing);
  el.lfPauseIcon?.toggleAttribute('hidden', !playing);

  [el.playPauseBtn, el.fsPlayPauseBtn, el.mobilePlayBtn, el.lfPlayPauseBtn].forEach((btn) => {
    btn?.classList.toggle('is-playing', playing);
  });
  el.npArtStage?.classList.toggle('is-playing', playing);
  el.fsArtWrap?.classList.toggle('is-playing', playing);
}

function updateControlToggleUI() {
  el.shuffleBtn.classList.toggle('is-active', state.shuffle);
  el.fsShuffleBtn.classList.toggle('is-active', state.shuffle);
  const repActive = state.repeat !== 'off';
  el.repeatBtn.classList.toggle('is-active', repActive);
  el.fsRepeatBtn.classList.toggle('is-active', repActive);
  el.repeatBtn.title = state.repeat === 'one' ? 'Ulangi 1 Lagu' : state.repeat === 'all' ? 'Ulangi Semua' : 'Ulangi Mati';
}

function updateSliderFill(slider, pct) {
  const clamped = Math.max(0, Math.min(100, pct));
  slider.style.background = `linear-gradient(90deg, var(--color-gold) 0%, var(--color-gold-bright) ${clamped}%, var(--color-paper-4) ${clamped}%)`;
}

function updateProgressUI() {
  const dur = state.duration || state.currentTrack?.durationSec || 0;
  const pct = dur > 0 ? (state.currentTime / dur) * 100 : 0;
  const rem = Math.max(0, dur - state.currentTime);
  el.currentTimeLabel.textContent = formatTime(state.currentTime);
  el.durationLabel.textContent = formatTime(dur);
  el.fsCurrentTime.textContent = formatTime(state.currentTime);
  el.fsDuration.textContent = dur > 0 ? `-${formatTime(rem)}` : '0:00';
  if (el.lfCurrentTime) el.lfCurrentTime.textContent = formatTime(state.currentTime);
  if (el.lfDuration) el.lfDuration.textContent = dur > 0 ? `-${formatTime(rem)}` : '0:00';
  if (el.mobileMiniProgressFill) el.mobileMiniProgressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;

  if (!state.isSeeking) {
    el.seekSlider.value = String(pct);
    el.fsSeekSlider.value = String(pct);
    updateSliderFill(el.seekSlider, pct);
    updateSliderFill(el.fsSeekSlider, pct);
    if (el.lfSeekSlider) {
      el.lfSeekSlider.value = String(pct);
      updateSliderFill(el.lfSeekSlider, pct);
    }
  }
}

function syncVideoOverlayPosition() {
  if (!state.videoMode) return;
  const targetStage = state.fullscreenOpen && el.fsArtWrap ? el.fsArtWrap : el.npArtStage;
  const rect = targetStage?.getBoundingClientRect();
  if (!rect || rect.width < 40 || rect.height < 40) return;
  el.ytHost.classList.toggle('is-in-sheet', Boolean(state.fullscreenOpen));
  el.ytHost.style.left = `${rect.left}px`;
  el.ytHost.style.top = `${rect.top}px`;
  el.ytHost.style.right = 'auto';
  el.ytHost.style.bottom = 'auto';
  el.ytHost.style.width = `${rect.width}px`;
  el.ytHost.style.height = `${rect.height}px`;
}

function setVideoMode(enabled) {
  state.videoMode = enabled;
  el.modeCoverBtn.classList.toggle('is-active', !enabled);
  el.modeVideoBtn.classList.toggle('is-active', enabled);
  el.fsVideoToggleBtn?.classList.toggle('is-active', enabled);

  if (enabled) {
    el.ytHost.classList.add('is-video-visible');
    syncVideoOverlayPosition();
  } else {
    el.ytHost.classList.remove('is-video-visible', 'is-in-sheet');
    el.ytHost.style.left = '-320px';
    el.ytHost.style.top = '0';
    el.ytHost.style.right = 'auto';
    el.ytHost.style.bottom = 'auto';
    el.ytHost.style.width = '240px';
    el.ytHost.style.height = '240px';
  }
}

// ================= WEB EXIT LOCK (PIN: 0000 + WAKE LOCK — MUSIK TETAP BEBAS DIPAKAI!) =================

async function requestWakeLock() {
  if (!('wakeLock' in navigator) || !state.isLocked) {
    if (el.pinLockStatusText) el.pinLockStatusText.textContent = 'Mode Kunci Web Aktif · Butuh PIN 0000';
    return;
  }
  try {
    state.wakeLockSentinel = await navigator.wakeLock.request('screen');
    if (el.pinLockStatusText) el.pinLockStatusText.textContent = 'Mode Kunci Web Aktif · Anti-Sleep Aktif';
    state.wakeLockSentinel.addEventListener('release', () => {
      state.wakeLockSentinel = null;
    });
  } catch {
    if (el.pinLockStatusText) el.pinLockStatusText.textContent = 'Mode Kunci Web Aktif · Butuh PIN 0000';
  }
}

async function releaseWakeLock() {
  try {
    await state.wakeLockSentinel?.release();
  } catch {}
  state.wakeLockSentinel = null;
}

function updateLockButtonUI() {
  el.lockAppBtn?.classList.toggle('is-locked-active', state.isLocked);
  el.fsLockBtn?.classList.toggle('is-locked-active', state.isLocked);
  if (el.lockAppLabel) {
    el.lockAppLabel.textContent = state.isLocked ? 'Terkunci' : 'Kunci';
  }
  if (el.lockAppBtn) {
    el.lockAppBtn.title = state.isLocked
      ? 'Web Terkunci — ketuk & masukkan PIN 0000 untuk buka kunci'
      : 'Kunci Web (bebas pilih lagu, butuh PIN 0000 untuk keluar web)';
  }
}

function renderPinDots(isError = false) {
  if (!el.pinDots) return;
  const dots = el.pinDots.querySelectorAll('.pin-dot');
  dots.forEach((dot, i) => {
    dot.classList.toggle('is-filled', i < state.pinBuffer.length);
    dot.classList.toggle('is-error', isError);
  });
}

function openPinUnlockPrompt(reason = 'Masukkan PIN 4 digit untuk menonaktifkan kunci & keluar web') {
  state.pinDialogOpen = true;
  state.pinBuffer = '';
  if (el.lockActiveLyric) el.lockActiveLyric.textContent = reason;
  if (el.pinErrorMsg) el.pinErrorMsg.textContent = '';
  renderPinDots(false);
  el.pinLockOverlay?.classList.add('is-open');
}

function closePinUnlockPrompt() {
  state.pinDialogOpen = false;
  state.pinBuffer = '';
  if (el.pinErrorMsg) el.pinErrorMsg.textContent = '';
  renderPinDots(false);
  el.pinLockOverlay?.classList.remove('is-open');
}

function activateWebExitLock(silent = false) {
  state.isLocked = true;
  localStorage.setItem(STORAGE_LOCK_ACTIVE, '1');
  updateLockButtonUI();
  requestWakeLock();

  // Push history guard so Back gesture / Back button cannot leave Cikify!
  try {
    window.history.pushState({ cikifyExitLock: true }, '', window.location.href);
  } catch {}

  if (!silent) {
    showToast('Kunci Web aktif — tetap bebas pilih lagu, butuh PIN 0000 untuk keluar web');
  }
}

function unlockWebExitLock() {
  state.isLocked = false;
  localStorage.removeItem(STORAGE_LOCK_ACTIVE);
  closePinUnlockPrompt();
  updateLockButtonUI();
  releaseWakeLock();
  showToast('Kunci Web dibuka — kamu sekarang bebas keluar dari web');
}

function handlePinDigit(digit) {
  if (!state.pinDialogOpen || state.pinBuffer.length >= 4) return;
  el.pinErrorMsg.textContent = '';
  state.pinBuffer += String(digit);
  renderPinDots(false);

  if (state.pinBuffer.length === 4) {
    if (state.pinBuffer === LOCK_PIN) {
      setTimeout(unlockWebExitLock, 120);
    } else {
      renderPinDots(true);
      el.pinDots?.classList.remove('is-shake');
      void el.pinDots?.offsetWidth;
      el.pinDots?.classList.add('is-shake');
      el.pinErrorMsg.textContent = 'PIN salah — coba lagi';
      setTimeout(() => {
        state.pinBuffer = '';
        renderPinDots(false);
      }, 520);
    }
  }
}

// ================= MODALS & FULLSCREEN SHEET / LYRICS =================

function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  if (id === 'queueModal') renderQueueModal();
  if (id === 'connectModal') {
    refreshAudioOutputs(false);
    renderConnectDeviceList();
    renderAudioRouteCards();
  }
  if (id === 'playlistSyncModal') {
    renderPlaylistSyncModal();
  }
  if (id === 'uploadAudioModal') {
    const savedTok = localStorage.getItem(STORAGE_GH_TOKEN);
    if (savedTok && el.ghUploadTokenInput && !el.ghUploadTokenInput.value) {
      el.ghUploadTokenInput.value = savedTok;
    }
    renderGithubSongPicker();
  }
  modal.classList.add('is-open');
}

function closeModal(id) {
  document.getElementById(id)?.classList.remove('is-open');
}

function openFullscreen(showLyrics = false) {
  state.fullscreenOpen = true;
  el.fullscreenOverlay.classList.add('is-open');
  if (el.fsSheetScroll) el.fsSheetScroll.scrollTo({ top: 0, behavior: 'instant' });
  if (state.videoMode) setTimeout(syncVideoOverlayPosition, 60);
  if (showLyrics) openFullLyricsOverlay();
}

function closeFullscreen() {
  state.fullscreenOpen = false;
  el.fullscreenOverlay.classList.remove('is-open');
  el.ytHost.classList.remove('is-in-sheet');
  if (state.videoMode) setVideoMode(false);
  closeFullLyricsOverlay();
}

function openFullLyricsOverlay() {
  state.fullscreenLyrics = true;
  el.lyricsFullOverlay?.classList.add('is-open');
  if (state.activeLyricIndex >= 0) {
    setTimeout(() => updateActiveLyricClasses(true), 80);
  }
}

function closeFullLyricsOverlay() {
  state.fullscreenLyrics = false;
  el.lyricsFullOverlay?.classList.remove('is-open');
}

function updateQueueBadgeUI() {
  const upcoming = state.queue.length ? Math.max(0, state.queue.length - Math.max(0, state.queueIndex) - 1) : 0;
  if (el.queueCountBadge) {
    el.queueCountBadge.textContent = `${state.queue.length} lagu`;
  }
  if (el.mobileQueueBadge) {
    el.mobileQueueBadge.hidden = upcoming === 0 && state.queue.length === 0;
    el.mobileQueueBadge.textContent = String(upcoming > 0 ? upcoming : state.queue.length);
  }
}

function broadcastQueueUpdate() {
  updateQueueBadgeUI();
  sendSyncCommand('queue_update', {
    queue: state.queue.slice(0, 120),
    queueIndex: state.queueIndex,
  });
}

function addToQueue(track, playNext = false) {
  if (!track) return;
  if (!state.trackById.has(track.id)) state.trackById.set(track.id, track);

  if (!state.queue.length) {
    playTrackFromList(track, [track], 'Antrean Kustom', 'custom_queue');
    broadcastQueueUpdate();
    showToast(`Memutar "${track.title}"`);
    return;
  }

  if (playNext) {
    const insertAt = Math.min(state.queue.length, Math.max(0, state.queueIndex + 1));
    // Remove duplicate upcoming entry before inserting at next slot
    const dupIdx = state.queue.findIndex((t, i) => i > state.queueIndex && t.id === track.id);
    if (dupIdx >= 0) state.queue.splice(dupIdx, 1);
    state.queue.splice(insertAt, 0, track);
    showToast(`"${track.title}" akan diputar berikutnya`);
  } else {
    state.queue.push(track);
    showToast(`"${track.title}" ditambahkan ke Antrean`);
  }

  broadcastQueueUpdate();
  if (el.queueModal?.classList.contains('is-open')) renderQueueModal();
}

function removeFromQueue(idx) {
  if (idx < 0 || idx >= state.queue.length) return;
  const [removed] = state.queue.splice(idx, 1);

  if (idx < state.queueIndex) {
    state.queueIndex = Math.max(0, state.queueIndex - 1);
  } else if (idx === state.queueIndex) {
    if (state.queue.length === 0) {
      state.queueIndex = -1;
      stopPlayback();
    } else {
      const nextIdx = Math.min(idx, state.queue.length - 1);
      playTrackFromList(state.queue[nextIdx], state.queue, state.contextName, state.contextId);
    }
  }

  broadcastQueueUpdate();
  renderQueueModal();
  if (removed) showToast(`"${removed.title}" dihapus dari Antrean`);
}

function moveQueueItem(idx, delta) {
  const targetIdx = idx + delta;
  if (idx < 0 || idx >= state.queue.length || targetIdx < 0 || targetIdx >= state.queue.length) return;
  const currentId = state.currentTrack?.id;
  const [item] = state.queue.splice(idx, 1);
  state.queue.splice(targetIdx, 0, item);

  // Keep queueIndex synced with the currently playing track
  if (idx === state.queueIndex) state.queueIndex = targetIdx;
  else if (idx < state.queueIndex && targetIdx >= state.queueIndex) state.queueIndex--;
  else if (idx > state.queueIndex && targetIdx <= state.queueIndex) state.queueIndex++;
  else if (currentId && state.queue[state.queueIndex]?.id !== currentId) {
    const found = state.queue.findIndex((t) => t.id === currentId);
    if (found >= 0) state.queueIndex = found;
  }

  broadcastQueueUpdate();
  renderQueueModal();
}

function shuffleUpcomingQueue() {
  const start = Math.max(0, state.queueIndex + 1);
  if (state.queue.length - start < 2) {
    showToast('Minimal ada 2 lagu berikutnya untuk diacak');
    return;
  }
  for (let i = state.queue.length - 1; i > start; i--) {
    const j = start + Math.floor(Math.random() * (i - start + 1));
    [state.queue[i], state.queue[j]] = [state.queue[j], state.queue[i]];
  }
  broadcastQueueUpdate();
  renderQueueModal();
  showToast('Urutan antrean berikutnya diacak');
}

function clearUpcomingQueue() {
  if (!state.queue.length) return;
  const keepCount = state.queueIndex >= 0 ? state.queueIndex + 1 : 0;
  if (state.queue.length <= keepCount) {
    showToast('Tidak ada lagu berikutnya untuk dibersihkan');
    return;
  }
  state.queue = state.queue.slice(0, keepCount);
  broadcastQueueUpdate();
  renderQueueModal();
  showToast('Antrean berikutnya dibersihkan');
}

function renderQueuePicker(query = '') {
  if (!el.queuePickerResults) return;
  const q = String(query || '').trim().toLowerCase();
  if (el.queueSearchClearBtn) el.queueSearchClearBtn.hidden = !q;

  if (!q) {
    el.queuePickerResults.hidden = true;
    el.queuePickerResults.innerHTML = '';
    return;
  }

  const allPool = Array.from(state.trackById.values());
  const matches = allPool
    .filter((t) => matchesTrackQuery(t, query))
    .sort((a, b) => scoreTrackSearchMatch(b, query) - scoreTrackSearchMatch(a, query) || (b.views || 0) - (a.views || 0))
    .slice(0, 14);

  el.queuePickerResults.hidden = false;
  if (!matches.length) {
    el.queuePickerResults.innerHTML = `<div style="padding:10px; font-size:0.82rem; color:var(--color-muted); text-align:center;">Tidak ada lagu cocok dengan "${escapeHtml(query)}"</div>`;
    return;
  }

  el.queuePickerResults.innerHTML = matches
    .map(
      (t) => `
      <div class="queue-picker-row">
        <div class="device-row-left" style="flex:1; min-width:0;">
          <img src="${escapeHtml(t.thumbnail)}" alt="" style="width:36px; height:36px; border-radius:6px; object-fit:cover; flex-shrink:0;" />
          <div style="min-width:0;">
            <div style="font-size:0.84rem; font-weight:600; color:var(--color-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</div>
            <div style="font-size:0.74rem; color:var(--color-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.artist)} · ${escapeHtml(t.genre || '')}</div>
          </div>
        </div>
        <div class="queue-picker-actions">
          <button class="queue-mini-btn is-gold" data-qpick-next="${escapeHtml(t.id)}" type="button">+ Berikutnya</button>
          <button class="queue-mini-btn" data-qpick-end="${escapeHtml(t.id)}" type="button">+ Akhir</button>
        </div>
      </div>`
    )
    .join('');

  el.queuePickerResults.querySelectorAll('[data-qpick-next]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tr = state.trackById.get(btn.getAttribute('data-qpick-next'));
      if (tr) addToQueue(tr, true);
    });
  });
  el.queuePickerResults.querySelectorAll('[data-qpick-end]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tr = state.trackById.get(btn.getAttribute('data-qpick-end'));
      if (tr) addToQueue(tr, false);
    });
  });
}

function renderQueueModal() {
  updateQueueBadgeUI();
  if (!state.queue.length) {
    el.queueListContainer.innerHTML = `<div style="color:var(--color-muted); padding:20px 8px; text-align:center; font-size:0.86rem;">Antrean kosong. Ketik judul lagu atau artis di kolom pencarian atas untuk menambahkan lagu dari semua katalog.</div>`;
    return;
  }

  const renderQueueRow = (t, i, isCurrent) => {
    const canUp = i > (isCurrent ? 0 : Math.max(0, state.queueIndex + 1));
    const canDown = i < state.queue.length - 1;
    return `
      <div class="queue-item-row ${isCurrent ? 'is-active' : ''}">
        <button class="queue-item-play" data-queue-idx="${i}" type="button">
          <img src="${escapeHtml(t.thumbnail)}" alt="" style="width:40px; height:40px; border-radius:6px; object-fit:cover; flex-shrink:0;" />
          <div style="min-width:0; flex:1;">
            <div style="font-weight:700; font-size:0.86rem; color:${isCurrent ? 'var(--color-gold-bright)' : 'var(--color-ink)'}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.title)}</div>
            <div style="font-size:0.75rem; color:var(--color-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.artist)} · ${escapeHtml(t.duration || formatTime(t.durationSec))}</div>
          </div>
        </button>
        <div class="queue-item-controls">
          ${
            !isCurrent
              ? `
            <button class="queue-ctrl-icon" data-queue-up="${i}" aria-label="Naikkan urutan" title="Naikkan" type="button" ${canUp ? '' : 'disabled'}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
            </button>
            <button class="queue-ctrl-icon" data-queue-down="${i}" aria-label="Turunkan urutan" title="Turunkan" type="button" ${canDown ? '' : 'disabled'}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          `
              : `<span class="device-status-pill" style="margin-right:4px;">Aktif</span>`
          }
          <button class="queue-ctrl-icon is-danger" data-queue-remove="${i}" aria-label="Hapus dari antrean" title="Hapus dari Antrean" type="button">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
    `;
  };

  const parts = [];
  if (state.queueIndex >= 0 && state.queue[state.queueIndex]) {
    parts.push(`<div class="queue-section-label">Sedang Diputar</div>`);
    parts.push(renderQueueRow(state.queue[state.queueIndex], state.queueIndex, true));
  }

  const upcomingStart = Math.max(0, state.queueIndex + 1);
  const upcomingCount = Math.max(0, state.queue.length - upcomingStart);
  parts.push(`<div class="queue-section-label">Antrean Berikutnya (${upcomingCount} lagu)</div>`);
  if (upcomingCount === 0) {
    parts.push(`<div style="padding:12px 8px; font-size:0.82rem; color:var(--color-muted);">Belum ada lagu berikutnya. Gunakan kolom cari di atas atau ikon + Antrean pada lagu mana saja.</div>`);
  } else {
    for (let i = upcomingStart; i < state.queue.length; i++) {
      parts.push(renderQueueRow(state.queue[i], i, false));
    }
  }

  if (state.queueIndex > 0) {
    parts.push(`<div class="queue-section-label">Sudah Diputar (${state.queueIndex})</div>`);
    for (let i = state.queueIndex - 1; i >= Math.max(0, state.queueIndex - 10); i--) {
      parts.push(renderQueueRow(state.queue[i], i, false));
    }
  }

  el.queueListContainer.innerHTML = parts.join('');

  el.queueListContainer.querySelectorAll('[data-queue-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-queue-idx'));
      if (state.queue[idx]) {
        playTrackFromList(state.queue[idx], state.queue, state.contextName, state.contextId);
        renderQueueModal();
      }
    });
  });
  el.queueListContainer.querySelectorAll('[data-queue-up]').forEach((btn) => {
    btn.addEventListener('click', () => moveQueueItem(Number(btn.getAttribute('data-queue-up')), -1));
  });
  el.queueListContainer.querySelectorAll('[data-queue-down]').forEach((btn) => {
    btn.addEventListener('click', () => moveQueueItem(Number(btn.getAttribute('data-queue-down')), 1));
  });
  el.queueListContainer.querySelectorAll('[data-queue-remove]').forEach((btn) => {
    btn.addEventListener('click', () => removeFromQueue(Number(btn.getAttribute('data-queue-remove'))));
  });
}

// ================= GLOBAL EVENTS =================

function wireGlobalEvents() {
  // Navigation
  el.brandHomeBtn.addEventListener('click', () => navigate({ type: 'home', genreFilter: 'Semua' }));
  el.topHomeBtn.addEventListener('click', () => navigate({ type: 'home', genreFilter: 'Semua' }));
  el.navBackBtn.addEventListener('click', () => {
    if (state.historyIndex > 0) {
      state.historyIndex--;
      navigate(state.history[state.historyIndex], false);
    }
  });
  el.navForwardBtn.addEventListener('click', () => {
    if (state.historyIndex < state.history.length - 1) {
      state.historyIndex++;
      navigate(state.history[state.historyIndex], false);
    }
  });

  // Library sidebar toggle (Screenshots 1/3 <-> Screenshots 4/5)
  el.toggleSidebarBtn.addEventListener('click', () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    el.workspace.classList.toggle('is-sidebar-collapsed', state.sidebarCollapsed);
  });

  // Right Now Playing sidebar toggle
  const toggleRight = () => {
    state.rightbarHidden = !state.rightbarHidden;
    el.workspace.classList.toggle('is-rightbar-hidden', state.rightbarHidden);
    el.toggleRightbarBtn.classList.toggle('is-active', !state.rightbarHidden);
    if (state.rightbarHidden && state.videoMode) setVideoMode(false);
    else setTimeout(syncVideoOverlayPosition, 260);
  };
  window.addEventListener('resize', syncVideoOverlayPosition);
  document.querySelector('.rightbar-scroll')?.addEventListener('scroll', syncVideoOverlayPosition);
  el.mainScroll?.addEventListener('wheel', () => {
    if (state.view.type === 'lyrics') state.lyricsManualScrollUntil = Date.now() + 4000;
  }, { passive: true });
  el.mainScroll?.addEventListener('touchmove', () => {
    if (state.view.type === 'lyrics') state.lyricsManualScrollUntil = Date.now() + 4000;
  }, { passive: true });
  // Pause auto-scroll briefly when user manually scrolls the right-panel Lirik box or Fullscreen Lirik preview
  [el.npLyricsBody, el.fsLyricsPreviewLines, el.fsLyricsBox].filter(Boolean).forEach((box) => {
    box.addEventListener('wheel', () => {
      state.lyricsManualScrollUntil = Date.now() + 4000;
    }, { passive: true });
    box.addEventListener('touchmove', () => {
      state.lyricsManualScrollUntil = Date.now() + 4000;
    }, { passive: true });
  });
  el.toggleRightbarBtn.addEventListener('click', toggleRight);
  el.closeRightbarBtn.addEventListener('click', toggleRight);

  // Library tabs
  document.querySelectorAll('[data-lib-tab]').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      state.libTab = tabBtn.getAttribute('data-lib-tab');
      document.querySelectorAll('[data-lib-tab]').forEach((b) => {
        const active = b === tabBtn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderLibrary();
    });
  });

  // Search (Live Autocomplete Dropdown + Smart Lyric & YouTube Identification)
  el.searchInput.addEventListener('input', () => {
    state.searchQuery = el.searchInput.value;
    state.dropdownFocusIdx = -1;
    el.searchClearBtn.hidden = !state.searchQuery;

    if (state.searchQuery.trim()) {
      openSearchDropdown();
      clearTimeout(suggestDebounce);
      suggestDebounce = setTimeout(() => fetchLiveSuggestions(state.searchQuery), 260);
    } else {
      state.suggestLyricItems = [];
      closeSearchDropdown();
    }

    if (state.view.type === 'search') {
      renderSearchView();
    }
  });
  el.searchInput.addEventListener('focus', () => {
    if (state.searchQuery.trim()) openSearchDropdown();
  });
  el.searchInput.addEventListener('keydown', (e) => {
    if (!state.dropdownOpen) return;
    const opts = el.searchDropdown.querySelectorAll('[data-suggest-kind]');
    if (!opts.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.dropdownFocusIdx = (state.dropdownFocusIdx + 1) % opts.length;
      renderSearchDropdown();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.dropdownFocusIdx = state.dropdownFocusIdx <= 0 ? opts.length - 1 : state.dropdownFocusIdx - 1;
      renderSearchDropdown();
    } else if (e.key === 'Enter' && state.dropdownFocusIdx >= 0 && opts[state.dropdownFocusIdx]) {
      e.preventDefault();
      activateSuggestionNode(opts[state.dropdownFocusIdx]);
    } else if (e.key === 'Escape') {
      closeSearchDropdown();
    }
  });
  document.addEventListener('click', (e) => {
    if (state.dropdownOpen && !el.searchBoxWrap?.contains(e.target)) {
      closeSearchDropdown();
    }
  });
  el.searchClearBtn.addEventListener('click', () => {
    el.searchInput.value = '';
    state.searchQuery = '';
    state.suggestLyricItems = [];
    state.lyricMatches = [];
    state.liveYtResults = [];
    el.searchClearBtn.hidden = true;
    closeSearchDropdown();
    navigate({ type: 'home', selectedGenre: '' });
  });
  el.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(suggestDebounce);
    closeSearchDropdown();
    state.searchQuery = el.searchInput.value;
    if (state.view.type !== 'search') navigate({ type: 'search' });
    runSmartSearch(state.searchQuery);
  });

  // Playback Controls (Desktop + Mobile + Fullscreen Sheet + Full Lyrics Overlay)
  [el.playPauseBtn, el.mobilePlayBtn, el.fsPlayPauseBtn, el.lfPlayPauseBtn].forEach((b) => b?.addEventListener('click', () => togglePlayPause()));
  [el.stopBtn, el.fsStopBtn].forEach((b) => b?.addEventListener('click', () => stopPlayback()));
  [el.nextBtn, el.fsNextBtn, el.lfNextBtn].forEach((b) => b?.addEventListener('click', () => playNext(false)));
  [el.prevBtn, el.fsPrevBtn, el.lfPrevBtn].forEach((b) => b?.addEventListener('click', () => playPrev()));

  const toggleShuffle = () => {
    state.shuffle = !state.shuffle;
    updateControlToggleUI();
    showToast(state.shuffle ? 'Mode Acak Aktif' : 'Mode Acak Mati');
  };
  el.shuffleBtn.addEventListener('click', toggleShuffle);
  el.fsShuffleBtn.addEventListener('click', toggleShuffle);

  const cycleRepeat = () => {
    state.repeat = state.repeat === 'all' ? 'one' : state.repeat === 'one' ? 'off' : 'all';
    updateControlToggleUI();
    showToast(state.repeat === 'one' ? 'Ulangi 1 Lagu' : state.repeat === 'all' ? 'Ulangi Semua Antrean' : 'Ulangi Mati');
  };
  el.repeatBtn.addEventListener('click', cycleRepeat);
  el.fsRepeatBtn.addEventListener('click', cycleRepeat);

  // Seek Sliders (Desktop + Fullscreen Sheet + Full Lyrics Overlay)
  [el.seekSlider, el.fsSeekSlider, el.lfSeekSlider].filter(Boolean).forEach((slider) => {
    slider.addEventListener('input', () => {
      state.isSeeking = true;
      updateSliderFill(slider, Number(slider.value));
    });
    slider.addEventListener('change', () => {
      state.isSeeking = false;
      seekToFraction(Number(slider.value));
    });
  });

  // Volume
  el.volumeSlider.addEventListener('input', () => setVolume(el.volumeSlider.value));
  el.muteBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    if (el.nativeAudio) el.nativeAudio.volume = state.muted ? 0 : state.volume / 100;
    if (state.ytReady && state.ytPlayer) state.ytPlayer.setVolume(state.muted ? 0 : state.volume);
    updateSliderFill(el.volumeSlider, state.muted ? 0 : state.volume);
    el.muteBtn.classList.toggle('is-active', state.muted);
  });

  // Upload & Bulk Import Background iPhone Audio Modal Tabs & Forms
  document.querySelectorAll('[data-upload-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.getAttribute('data-upload-tab');
      document.querySelectorAll('[data-upload-tab]').forEach((b) => b.classList.toggle('is-active', b === tab));
      if (el.uploadGithubPanel) el.uploadGithubPanel.hidden = mode !== 'github';
      if (el.uploadAudioBulkPanel) el.uploadAudioBulkPanel.hidden = mode !== 'bulk';
      el.uploadAudioFileForm.hidden = mode !== 'file';
      el.uploadAudioUrlForm.hidden = mode !== 'url';
    });
  });

  // GitHub Upload Song Picker (Favorit / Playlist / Cari Semua Lagu) + Auto-Upload
  document.querySelectorAll('[data-gh-src]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ghPickSource = btn.getAttribute('data-gh-src');
      document.querySelectorAll('[data-gh-src]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderGithubSongPicker();
    });
  });
  el.ghPlaylistSelect?.addEventListener('change', () => renderGithubSongPicker());
  el.ghTrackSearchInput?.addEventListener('input', () => renderGithubSongPicker());
  el.ghAudioFilesInput?.addEventListener('change', () => {
    state.ghSelectedFiles = Array.from(el.ghAudioFilesInput.files || []);
    renderGithubPairedFiles();
  });
  el.ghAutoUploadForm?.addEventListener('submit', runGithubAutoUpload);

  el.syncGhReleasesBtn?.addEventListener('click', () => syncFromGithubReleases());

  el.uploadAudioBulkForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const rawLines = String(el.bulkCloudUrls?.value || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!rawLines.length) {
      showToast('Tempel minimal 1 link .mp3 / .m4a terlebih dahulu');
      return;
    }

    const parsedTracks = [];
    for (const line of rawLines) {
      // Support both raw URL AND "Artist - Title | https://..."
      const pipeParts = line.split('|').map((p) => p.trim());
      if (pipeParts.length >= 2 && /^https?:\/\/.+/i.test(pipeParts[pipeParts.length - 1])) {
        const urlPart = pipeParts[pipeParts.length - 1];
        const metaPart = pipeParts[0];
        const dash = metaPart.split(/\s+[-–—]\s+/);
        if (dash.length >= 2) {
          parsedTracks.push(parseMetaFromAudioUrl(urlPart, dash.slice(1).join(' - '), dash[0]));
        } else {
          parsedTracks.push(parseMetaFromAudioUrl(urlPart, metaPart, ''));
        }
      } else {
        const urlMatch = line.match(/https?:\/\/\S+/i);
        if (urlMatch) {
          parsedTracks.push(parseMetaFromAudioUrl(urlMatch[0]));
        }
      }
    }

    if (!parsedTracks.length) {
      showToast('Tidak ditemukan link HTTPS valid. Pastikan diawali https://');
      return;
    }

    const addedCount = saveBulkCloudAudioTracks(parsedTracks);
    el.uploadAudioBulkForm.reset();
    closeModal('uploadAudioModal');
    navigate({ type: 'bg_audio' });
    showToast(
      addedCount > 0
        ? `${addedCount} lagu berhasil diimpor ke Background iPhone!`
        : 'Semua link tersebut sudah ada di Background iPhone'
    );
  });

  el.audioCloudUrl?.addEventListener('input', () => {
    const val = el.audioCloudUrl.value.trim();
    if (/^https?:\/\/.+\.(mp3|m4a|aac|ogg|wav|flac)/i.test(val)) {
      const guess = parseMetaFromAudioUrl(val);
      if (!el.audioCloudTitle.value && guess.title !== 'Audio Stream') el.audioCloudTitle.value = guess.title;
      if (!el.audioCloudArtist.value && guess.artist !== 'Koleksi Pribadi') el.audioCloudArtist.value = guess.artist;
    }
  });

  el.audioFileInput?.addEventListener('change', () => {
    const file = el.audioFileInput.files?.[0];
    if (!file) return;
    const base = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
    const parts = base.split(/\s+-\s+/);
    if (parts.length >= 2) {
      if (!el.audioFileArtist.value) el.audioFileArtist.value = parts[0].trim();
      if (!el.audioFileTitle.value) el.audioFileTitle.value = parts.slice(1).join(' - ').trim();
    } else if (!el.audioFileTitle.value) {
      el.audioFileTitle.value = base;
    }
  });

  el.uploadAudioFileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = el.audioFileInput.files?.[0];
    if (!file) return;
    el.uploadFileSubmitBtn.disabled = true;
    el.uploadFileSubmitBtn.setAttribute('data-state', 'loading');
    el.uploadFileSubmitBtn.textContent = 'Mengunggah ke server...';

    try {
      const res = await fetch('/api/audio/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
          'X-Track-Title': encodeURIComponent(el.audioFileTitle.value.trim()),
          'X-Track-Artist': encodeURIComponent(el.audioFileArtist.value.trim()),
          'X-Track-Genre': encodeURIComponent(el.audioFileGenre.value),
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengunggah audio');
      state.audioTracks = data.tracks || [];
      for (const t of state.audioTracks) state.trackById.set(t.id, t);
      el.uploadAudioFileForm.reset();
      closeModal('uploadAudioModal');
      renderLibrary();
      navigate({ type: 'bg_audio' });
      showToast(`"${data.track.title}" siap diputar di Background iPhone!`);
    } catch (err) {
      showToast(err.message || 'Gagal mengunggah file');
    } finally {
      el.uploadFileSubmitBtn.disabled = false;
      el.uploadFileSubmitBtn.removeAttribute('data-state');
      el.uploadFileSubmitBtn.textContent = 'Simpan ke Server Streaming';
    }
  });

  el.uploadAudioUrlForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    el.uploadUrlSubmitBtn.disabled = true;
    el.uploadUrlSubmitBtn.textContent = 'Menyimpan...';
    const newItem = {
      audioUrl: el.audioCloudUrl.value.trim(),
      title: el.audioCloudTitle.value.trim(),
      artist: el.audioCloudArtist.value.trim(),
      genre: el.audioCloudGenre.value,
    };
    try {
      const res = await fetch('/api/audio/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newItem),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Server read-only');
      state.audioTracks = data.tracks || [];
      for (const t of state.audioTracks) state.trackById.set(t.id, t);
      el.uploadAudioUrlForm.reset();
      closeModal('uploadAudioModal');
      renderLibrary();
      navigate({ type: 'bg_audio' });
      showToast(`"${data.track.title}" ditambahkan ke Background iPhone!`);
    } catch {
      // Serverless cloud fallback (e.g. Vercel Free): persist Cloud MP3/M4A link directly in browser storage!
      const localTrack = {
        id: `audio_local_${Date.now()}`,
        streamType: 'audio',
        audioUrl: newItem.audioUrl,
        title: newItem.title || 'Audio Stream',
        artist: newItem.artist || 'Koleksi Pribadi',
        primaryArtist: (newItem.artist || 'Koleksi Pribadi').split(/,|ft\.|feat\.|&/i)[0].trim(),
        originalArtist: (newItem.artist || 'Koleksi Pribadi').split(/,|ft\.|feat\.|&/i)[0].trim(),
        genre: newItem.genre || 'Pop Indonesia',
        subGenre: 'Background iOS Stream',
        duration: '',
        durationSec: 0,
        views: 0,
        viewsText: 'Background iOS',
        channel: 'Cloud Audio Stream',
        isOriginal: true,
        versionType: 'original',
        thumbnail: '/assets/cikify-logo.png',
        youtubeUrl: newItem.audioUrl,
      };
      const saved = JSON.parse(localStorage.getItem(STORAGE_CLOUD_AUDIO) || '[]');
      saved.unshift(localTrack);
      localStorage.setItem(STORAGE_CLOUD_AUDIO, JSON.stringify(saved));
      state.audioTracks.unshift(localTrack);
      state.trackById.set(localTrack.id, localTrack);
      el.uploadAudioUrlForm.reset();
      closeModal('uploadAudioModal');
      renderLibrary();
      navigate({ type: 'bg_audio' });
      showToast(`"${localTrack.title}" siap diputar di Background iPhone & Dynamic Island!`);
    } finally {
      el.uploadUrlSubmitBtn.disabled = false;
      el.uploadUrlSubmitBtn.textContent = 'Tambahkan Link Stream';
    }
  });

  // Likes & Add to Playlist
  [el.npLikeBtn, el.barLikeBtn, el.mobileLikeBtn, el.fsLikeBtn].forEach((b) =>
    b?.addEventListener('click', () => toggleLike(state.currentTrack?.id))
  );
  el.mobileDeviceBtn?.addEventListener('click', () => openModal('connectModal'));
  el.fsQueueBtn?.addEventListener('click', () => openModal('queueModal'));
  el.scanAudioOutputsBtn?.addEventListener('click', () => refreshAudioOutputs(true));
  el.followSyncCheckbox?.addEventListener('change', () => {
    state.followSyncEnabled = Boolean(el.followSyncCheckbox.checked);
    showToast(state.followSyncEnabled ? 'Mode Saling Mengikuti iPhone ↔ Laptop Aktif' : 'Mode Saling Mengikuti Dimatikan');
  });
  [el.npAddPlBtn, el.barAddPlBtn, el.fsAddPlBtn].forEach((b) =>
    b?.addEventListener('click', () => {
      if (state.currentTrack) openAddToPlaylistModal(state.currentTrack.id);
    })
  );
  el.openPlSyncBtn?.addEventListener('click', () => openModal('playlistSyncModal'));
  el.openSyncFromAddPlBtn?.addEventListener('click', () => {
    closeModal('addToPlModal');
    openModal('playlistSyncModal');
  });
  el.quickAddPlForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (el.quickAddPlInput?.value || '').trim();
    if (!name) return;
    const trackId = state.addToPlaylistTrackId;
    const track = trackId ? state.trackById.get(trackId) : null;
    const newPl = {
      id: `pl_user_${Date.now()}`,
      name,
      description: 'Playlist pribadi di Cikify.',
      creator: 'Kamu',
      tag: 'Playlist Kamu',
      covers: track?.thumbnail ? [track.thumbnail] : [],
      trackIds: trackId ? [trackId] : [],
      updatedAt: Date.now(),
    };
    state.customPlaylists.unshift(newPl);
    saveCustomPlaylists();
    el.quickAddPlInput.value = '';
    renderLibrary();
    renderAddToPlaylistList(trackId);
    showToast(`Playlist "${name}" dibuat & lagu langsung dimasukkan!`);
  });

  // Cross-Device Playlist Sync Modal Events
  el.plCloudSyncForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const repo = (el.plSyncRepoInput?.value || DEFAULT_SYNC_REPO).trim();
    const token = (el.plSyncTokenInput?.value || '').trim();
    const autoSync = Boolean(el.plAutoCloudCheck?.checked);
    state.plSyncRepo = repo;
    state.plAutoSync = autoSync;
    localStorage.setItem(STORAGE_PL_SYNC_REPO, repo);
    localStorage.setItem(STORAGE_PL_AUTO_SYNC, autoSync ? '1' : '0');
    if (token) localStorage.setItem(STORAGE_GH_TOKEN, token);

    if (!token) {
      if (el.plCloudMsg) {
        el.plCloudMsg.hidden = false;
        el.plCloudMsg.textContent = 'Masukkan GitHub Token untuk menyimpan otomatis ke Cloud, atau gunakan QR / Link Sinkron di bawah tanpa token.';
      }
      return;
    }

    el.plPushCloudBtn.disabled = true;
    el.plPushCloudBtn.textContent = 'Menyinkronkan...';
    const res = await pushPlaylistsToRemote({ authoritative: true, forceCloud: true, showFeedback: true });
    el.plPushCloudBtn.disabled = false;
    el.plPushCloudBtn.textContent = 'Simpan & Sinkron ke Cloud';
    if (el.plCloudMsg) {
      el.plCloudMsg.hidden = false;
      el.plCloudMsg.textContent = res.ok
        ? `Tersimpan di Cloud GitHub (${state.customPlaylists.length} playlist · ${state.likedIds.size} disukai). Buka di iPhone / laptop lain untuk langsung sinkron!`
        : `Gagal: ${res.error}`;
    }
    renderPlaylistSyncModal();
  });

  el.plPullCloudBtn?.addEventListener('click', async () => {
    const repo = (el.plSyncRepoInput?.value || DEFAULT_SYNC_REPO).trim();
    state.plSyncRepo = repo;
    localStorage.setItem(STORAGE_PL_SYNC_REPO, repo);
    el.plPullCloudBtn.disabled = true;
    el.plPullCloudBtn.textContent = 'Mengambil...';
    await pullSyncedPlaylistsFromCloud({ showFeedback: true });
    el.plPullCloudBtn.disabled = false;
    el.plPullCloudBtn.textContent = 'Ambil Playlist dari Cloud';
    renderPlaylistSyncModal();
  });

  el.plQrIncludeTokenCheck?.addEventListener('change', () => renderPlaylistSyncModal());

  el.plCopySyncLinkBtn?.addEventListener('click', async () => {
    const url = buildPlaylistSyncShareUrl(Boolean(el.plQrIncludeTokenCheck?.checked));
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link Sinkron Playlist disalin! Buka di Safari iPhone / perangkat lain.');
    } catch {
      showToast('Salin link dari QR atau klik Unduh Backup');
    }
  });

  el.plExportJsonBtn?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(getLocalPlaylistStoreSnapshot(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cikify-playlists-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    showToast('Backup playlist berhasil diunduh');
  });

  el.plImportJsonBtn?.addEventListener('click', () => el.plImportFileInput?.click());
  el.plImportFileInput?.addEventListener('change', async () => {
    const file = el.plImportFileInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      applySyncedPlaylistStore(parsed, { silent: false, sourceLabel: 'Impor File Backup' });
      schedulePlaylistSync(true);
      renderPlaylistSyncModal();
    } catch {
      showToast('File backup playlist tidak valid');
    } finally {
      el.plImportFileInput.value = '';
    }
  });
  el.barTitleBtn.addEventListener('click', () => openFullscreen(false));

  // 3-Option Audio Route Selector (iPhone / Bluetooth / Laptop)
  el.routeIphoneBtn?.addEventListener('click', () => chooseAudioRoute('iphone'));
  el.routeBluetoothBtn?.addEventListener('click', () => chooseAudioRoute('bluetooth'));
  el.routeLaptopBtn?.addEventListener('click', () => chooseAudioRoute('laptop'));
  el.fsVideoToggleBtn?.addEventListener('click', () => setVideoMode(!state.videoMode));
  el.fsSheetScroll?.addEventListener('scroll', syncVideoOverlayPosition, { passive: true });

  // Cover vs Video mode
  el.modeCoverBtn.addEventListener('click', () => setVideoMode(false));
  el.modeVideoBtn.addEventListener('click', () => setVideoMode(true));

  // Fullscreen & Synced Lyrics Stage (matches Spotify Lyrics button behavior)
  el.openFullscreenBtn.addEventListener('click', () => openFullscreen(false));
  el.mobileOpenFsBtn.addEventListener('click', () => openFullscreen(false));
  el.openFsLyricsBtn.addEventListener('click', () => navigate({ type: 'lyrics' }));
  el.toggleLyricsBtn.addEventListener('click', () => {
    if (state.view.type === 'lyrics') {
      if (state.historyIndex > 0) {
        state.historyIndex--;
        navigate(state.history[state.historyIndex], false);
      } else {
        navigate({ type: 'home', genreFilter: 'Semua' });
      }
    } else {
      navigate({ type: 'lyrics' });
    }
    el.toggleLyricsBtn.classList.toggle('is-active', state.view.type === 'lyrics');
  });
  el.fsLyricsToggleBtn.addEventListener('click', () => openFullLyricsOverlay());
  el.fsOpenFullLyricsBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    openFullLyricsOverlay();
  });
  el.fsLyricsPreviewCard?.addEventListener('click', () => openFullLyricsOverlay());
  el.lyricsFullCloseBtn?.addEventListener('click', closeFullLyricsOverlay);
  el.lfSlowBtn?.addEventListener('click', () => adjustLyricOffset(-0.5));
  el.lfFastBtn?.addEventListener('click', () => adjustLyricOffset(0.5));
  el.lfOffsetVal?.addEventListener('click', () => adjustLyricOffset(0));
  el.npSlowBtn?.addEventListener('click', () => adjustLyricOffset(-0.5));
  el.npFastBtn?.addEventListener('click', () => adjustLyricOffset(0.5));
  el.npOffsetVal?.addEventListener('click', () => adjustLyricOffset(0));
  el.fsCloseBtn.addEventListener('click', closeFullscreen);
  el.fsConnectBtn.addEventListener('click', () => openModal('connectModal'));

  // Connect & Queue & Create Playlist Modals
  [el.openConnectTopBtn, el.openConnectBarBtn, el.deviceStatusBar].forEach((b) =>
    b.addEventListener('click', () => openModal('connectModal'))
  );
  el.openQueueBtn.addEventListener('click', () => openModal('queueModal'));
  el.shuffleQueueBtn?.addEventListener('click', shuffleUpcomingQueue);
  el.clearQueueBtn?.addEventListener('click', clearUpcomingQueue);
  el.queueSearchInput?.addEventListener('input', () => renderQueuePicker(el.queueSearchInput.value));
  el.queueSearchClearBtn?.addEventListener('click', () => {
    el.queueSearchInput.value = '';
    renderQueuePicker('');
    el.queueSearchInput.focus();
  });
  el.openCreatePlaylistBtn.addEventListener('click', () => openModal('createPlaylistModal'));

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.remove('is-open');
    });
  });

  // Copy LAN URL for iPhone
  el.copyLanUrlBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.lanUrl);
      el.copyLanUrlBtn.textContent = 'Disalin!';
      setTimeout(() => (el.copyLanUrlBtn.textContent = 'Salin'), 1800);
    } catch {
      showToast(state.lanUrl);
    }
  });

  // Create Playlist Submit
  el.createPlaylistForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = el.newPlName.value.trim();
    if (!name) return;
    const newPl = {
      id: `pl_user_${Date.now()}`,
      name,
      description: el.newPlDesc.value.trim() || 'Playlist pribadi di Cikify.',
      creator: 'Kamu',
      tag: 'Playlist Kamu',
      covers: [],
      trackIds: [],
      updatedAt: Date.now(),
    };
    state.customPlaylists.unshift(newPl);
    saveCustomPlaylists();
    el.newPlName.value = '';
    el.newPlDesc.value = '';
    closeModal('createPlaylistModal');
    renderLibrary();
    navigate({ type: 'playlist', id: newPl.id });
    showToast(`Playlist "${name}" berhasil dibuat`);
  });

  // Mobile Bottom Nav
  document.querySelectorAll('[data-mobile-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-mobile-nav');
      if (target === 'home') navigate({ type: 'home', genreFilter: 'Semua' });
      else if (target === 'search') {
        navigate({ type: 'search' });
        el.searchInput.focus();
      } else if (target === 'queue') openModal('queueModal');
      else if (target === 'library') navigate({ type: 'library' });
      else if (target === 'connect') openModal('connectModal');
    });
  });

  // PWA Install Button
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });
  el.installPwaBtn.addEventListener('click', async () => {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
    } else {
      openModal('connectModal');
    }
  });

  // Web Exit Lock (PIN 0000) — clicking Kunci toggles ON without blocking music; clicking again opens PIN 0000 dialog!
  const onLockButtonClick = () => {
    if (!state.isLocked) {
      activateWebExitLock(false);
    } else {
      openPinUnlockPrompt('Masukkan PIN 0000 untuk membuka kunci agar bisa keluar web');
    }
  };
  [el.lockAppBtn, el.fsLockBtn].forEach((b) => b?.addEventListener('click', onLockButtonClick));
  document.querySelectorAll('[data-pin-digit]').forEach((btn) => {
    btn.addEventListener('click', () => handlePinDigit(btn.getAttribute('data-pin-digit')));
  });
  el.pinClearBtn?.addEventListener('click', () => {
    state.pinBuffer = '';
    el.pinErrorMsg.textContent = '';
    renderPinDots(false);
  });
  el.pinBackspaceBtn?.addEventListener('click', () => {
    state.pinBuffer = state.pinBuffer.slice(0, -1);
    el.pinErrorMsg.textContent = '';
    renderPinDots(false);
  });
  el.pinCancelBtn?.addEventListener('click', closePinUnlockPrompt);

  // Block external outbound links (e.g. YouTube/GitHub links) while Web Exit Lock is active!
  document.addEventListener('click', (e) => {
    if (!state.isLocked) return;
    const link = e.target?.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href) && !href.startsWith(window.location.origin)) {
      e.preventDefault();
      e.stopPropagation();
      openPinUnlockPrompt('Tautan luar diblokir saat Kunci Web aktif — masukkan PIN 0000 untuk keluar');
    }
  });

  // Prevent browser Back navigation & ask for PIN 0000 if someone tries to exit via Back gesture!
  window.addEventListener('popstate', () => {
    if (state.isLocked) {
      try {
        window.history.pushState({ cikifyExitLock: true }, '', window.location.href);
      } catch {}
      openPinUnlockPrompt('Tidak bisa keluar web saat terkunci — masukkan PIN 0000 untuk membuka kunci');
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (state.isLocked) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (state.isLocked && document.visibilityState === 'visible') {
      requestWakeLock();
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (state.pinDialogOpen) {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handlePinDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        state.pinBuffer = state.pinBuffer.slice(0, -1);
        renderPinDots(false);
      } else if (e.key === 'Escape') {
        closePinUnlockPrompt();
      }
      return;
    }
    const tag = document.activeElement?.tagName;
    if (e.key === 'Escape') {
      if (state.fullscreenLyrics) closeFullLyricsOverlay();
      else closeFullscreen();
      document.querySelectorAll('.modal-backdrop.is-open').forEach((m) => m.classList.remove('is-open'));
    } else if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
      e.preventDefault();
      togglePlayPause();
    }
  });
}

// ================= BOOTSTRAP =================

async function boot() {
  wireGlobalEvents();
  wireNativeAudioEvents();
  updateSliderFill(el.volumeSlider, state.volume);
  updateControlToggleUI();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  try {
    let res = await fetch('/api/catalog').catch(() => null);
    if (!res || !res.ok) {
      res = await fetch('/data/catalog.json');
    }
    const catalog = await res.json();
    state.catalog = catalog;
    for (const t of catalog.tracks || []) {
      buildTrackSearchIndex(t);
      state.trackById.set(t.id, t);
    }

    // Import shared playlist link (#plsync=...) immediately if opened via QR / Sync Link
    importPlaylistFromUrlHash();

    // Load Native Background iPhone Audio library (Server + browser Cloud Audio storage)
    try {
      let aRes = await fetch('/api/audio/list').catch(() => null);
      if (!aRes || !aRes.ok) aRes = await fetch('/data/audio-library.json').catch(() => null);
      const serverTracks = aRes && aRes.ok ? (await aRes.json()).tracks || [] : [];
      const localCloudTracks = JSON.parse(localStorage.getItem(STORAGE_CLOUD_AUDIO) || '[]');
      const seenA = new Set();
      state.audioTracks = [...localCloudTracks, ...serverTracks].filter((t) => {
        if (!t?.id || seenA.has(t.id)) return false;
        seenA.add(t.id);
        return true;
      });
      for (const t of state.audioTracks) state.trackById.set(t.id, t);
    } catch {}

    // Load default featured playlist & track (Umay Shahab - Perayaan Mati Rasa if present)
    const defaultPl = catalog.playlists?.[0];
    const defaultQueue = defaultPl ? resolveTracksByIds(defaultPl.trackIds) : catalog.tracks;
    state.queue = defaultQueue.length ? defaultQueue : catalog.tracks;
    state.queueIndex = 0;
    state.currentTrack = state.queue[0] || catalog.tracks[0] || null;
    state.contextName = defaultPl?.name || 'Beranjak Dewasa Radio';
    state.contextId = defaultPl?.id || '';

    updateNowPlayingUI();
    updateProgressUI();
    if (state.currentTrack) fetchAndRenderLyrics(state.currentTrack);
    navigate({ type: 'home', genreFilter: 'Semua' });
  } catch (err) {
    el.mainScroll.innerHTML = `<div style="padding:32px; color:var(--color-error);">Gagal memuat katalog Cikify: ${escapeHtml(err.message)}</div>`;
  }

  initYouTubePlayer();
  startProgressTicker();
  initNetworkAndSync();
  refreshAudioOutputs(false);
  updatePlaylistSyncIndicators();

  // Pull latest synced playlists from Local Wi-Fi / Cloud GitHub across devices!
  setTimeout(() => {
    pullSyncedPlaylistsFromCloud({ showFeedback: false });
  }, 600);

  // Auto-refresh synced playlists whenever returning to the app on iPhone/Laptop
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      pullSyncedPlaylistsFromCloud({ showFeedback: false });
    }
  });

  // Restore Web Exit Lock state silently if page was refreshed while locked!
  if (localStorage.getItem(STORAGE_LOCK_ACTIVE) === '1') {
    activateWebExitLock(true);
  }
}

boot();
