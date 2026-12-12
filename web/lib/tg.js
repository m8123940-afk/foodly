// Обёртка над Telegram WebApp API. Всё работает и вне Telegram (в обычном браузере) — с запасными вариантами.
const W = window.Telegram?.WebApp;
const inTg = !!(W && W.initData);

export const tg = {
  inTelegram: inTg,
  initData: inTg ? W.initData : '',
  user: inTg ? W.initDataUnsafe?.user || null : null,
  platform: W?.platform || 'web',
  version: (v) => !!W?.isVersionAtLeast?.(v),
};

export function initTelegram() {
  if (!W) return;
  try {
    W.ready();
    if (inTg && tg.version('6.1')) document.body.classList.add('tg-back'); // системная кнопка «Назад» Telegram
    W.expand();
    if (tg.version('6.1')) { W.setHeaderColor('#ffffff'); W.setBackgroundColor('#ffffff'); }
    if (tg.version('7.10')) W.setBottomBarColor?.('#ffffff');
    if (tg.version('7.7')) W.disableVerticalSwipes?.(); // чтобы скролл списков не сворачивал приложение
  } catch { /* старые клиенты */ }
}

export const haptic = {
  tap() { try { W?.HapticFeedback?.selectionChanged(); } catch { /* */ } },
  light() { try { W?.HapticFeedback?.impactOccurred('light'); } catch { /* */ } },
  ok() { try { W?.HapticFeedback?.notificationOccurred('success'); } catch { /* */ } },
  warn() { try { W?.HapticFeedback?.notificationOccurred('warning'); } catch { /* */ } },
};

let backHandler = null;
export function setBackButton(visible, handler) {
  if (!W?.BackButton || !tg.version('6.1')) return;
  if (backHandler) W.BackButton.offClick(backHandler);
  backHandler = null;
  if (visible) { backHandler = handler; W.BackButton.onClick(handler); W.BackButton.show(); } else W.BackButton.hide();
}

// --- CloudStorage (данные пользователя синхронизируются между его устройствами) ---
const cloudOk = () => inTg && tg.version('6.9') && W.CloudStorage;
export const cloud = {
  available: () => !!cloudOk(),
  get(keys) {
    return new Promise((resolve) => {
      if (!cloudOk()) return resolve({});
      try { W.CloudStorage.getItems(keys, (err, vals) => resolve(err ? {} : vals || {})); } catch { resolve({}); }
    });
  },
  set(key, value) {
    return new Promise((resolve) => {
      if (!cloudOk()) return resolve(false);
      try { W.CloudStorage.setItem(key, value, (err) => resolve(!err)); } catch { resolve(false); }
    });
  },
  remove(keys) {
    return new Promise((resolve) => {
      if (!cloudOk()) return resolve(false);
      try { W.CloudStorage.removeItems(keys, (err) => resolve(!err)); } catch { resolve(false); }
    });
  },
};

// --- Геолокация: LocationManager (Bot API 8.0) → navigator.geolocation ---
export function getLocation({ timeout = 10000 } = {}) {
  return new Promise((resolve) => {
    const fallback = () => {
      if (!navigator.geolocation) return resolve({ ok: false, reason: 'unsupported' });
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ ok: true, lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }),
        (e) => resolve({ ok: false, reason: e.code === 1 ? 'denied' : 'unavailable' }),
        { enableHighAccuracy: false, timeout, maximumAge: 5 * 60 * 1000 },
      );
    };
    const LM = W?.LocationManager;
    if (!inTg || !LM || !tg.version('8.0')) return fallback();
    const ask = () => {
      if (!LM.isLocationAvailable) return fallback();
      LM.getLocation((data) => {
        if (data) resolve({ ok: true, lat: data.latitude, lon: data.longitude, accuracy: data.horizontal_accuracy });
        else resolve({ ok: false, reason: LM.isAccessGranted === false ? 'denied' : 'unavailable', canOpenSettings: LM.isAccessRequested && !LM.isAccessGranted });
      });
    };
    try { if (LM.isInited) ask(); else LM.init(ask); } catch { fallback(); }
  });
}

export function openLocationSettings() {
  try { W?.LocationManager?.openSettings(); } catch { /* */ }
}

export function openLink(url) {
  if (inTg && W.openLink) W.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

export async function shareText(text) {
  const link = window.FOODLY_CONFIG?.botLink || '';
  if (inTg && W.openTelegramLink && link) {
    W.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
    return 'telegram';
  }
  if (navigator.share) {
    try { await navigator.share({ text }); return 'native'; } catch { /* отменено */ }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}

export function confirmDialog(message) {
  return new Promise((resolve) => {
    if (inTg && tg.version('6.2') && W.showConfirm) W.showConfirm(message, (ok) => resolve(!!ok));
    else resolve(window.confirm(message));
  });
}

/** Сканер QR от Telegram (WebApp 6.4+). Возвращает текст или null. */
export function scanQr(text = 'Наведите на QR-код чека') {
  const w = window.Telegram?.WebApp;
  if (!w?.showScanQrPopup || !w.isVersionAtLeast?.('6.4')) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    let done = false;
    const onClose = () => { if (!done) { done = true; resolve(null); } w.offEvent?.('scanQrPopupClosed', onClose); };
    w.onEvent?.('scanQrPopupClosed', onClose);
    w.showScanQrPopup({ text }, (data) => { if (done) return true; if (/ofd\.soliq\.uz|soliq\.uz/.test(data)) { done = true; resolve(data); return true; } return false; });
  });
}
