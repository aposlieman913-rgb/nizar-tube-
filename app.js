const searchInput = document.querySelector("#searchInput");
const resultsContainer = document.querySelector("#resultsContainer");
const statusMsg = document.querySelector("#statusMsg");
const fileInput = document.querySelector("#fileInput");
const audioPlayer = document.querySelector("#audioPlayer");
const nowPlayingTitle = document.querySelector("#nowPlayingTitle");
const nowPlayingArtist = document.querySelector("#nowPlayingArtist");
const playerCover = document.querySelector("#playerCover");
const tabs = document.querySelectorAll(".tab");

const DB_NAME = "nizar_tube_db";
const STORE_NAME = "local_tracks";

let presetTracks = [];
let localTracks = [];
let onlineTracks = [];
let activeTab = "all";
let searchTimer = null;

function escapeHtml(text = "") {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setStatus(text) {
  if (statusMsg) statusMsg.textContent = text;
}

// IndexedDB لحفظ ملفات الجوال المختارة عبر الجلسات
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveLocalFileToDB(record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function loadLocalFilesFromDB() {
  try {
    const db = await openDB();
    const records = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });

    localTracks = records.map((rec) => ({
      id: rec.id,
      title: rec.title,
      artist: "ملف الجوال",
      source: "local",
      sourceLabel: "محلي",
      cover: "./icon-192.png",
      url: URL.createObjectURL(rec.blob)
    }));
  } catch (err) {
    console.error("IndexedDB error:", err);
  }
}

async function loadPresetTracks() {
  try {
    const res = await fetch("./tracks.json", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data)) {
      presetTracks = data.map((item, i) => ({
        id: item.id || `preset-${i}`,
        title: item.title || "مقطع",
        artist: item.artist || "نزار تيوب",
        source: "local",
        sourceLabel: item.category || "مكتبة",
        cover: item.cover || "./icon-192.png",
        url: item.url
      }));
    }
  } catch (_) {
    presetTracks = [];
  }
}

async function searchOnline(query) {
  const q = query.trim();
  if (!q) return [];

  const endpoint = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&limit=25`;
  const res = await fetch(endpoint);
  if (!res.ok) throw new Error("فشل البحث من الإنترنت");

  const data = await res.json();
  return (data.results || [])
    .filter((item) => item.previewUrl)
    .map((item) => ({
      id: `online-${item.trackId}`,
      title: item.trackName || "مقطع بدون عنوان",
      artist: item.artistName || "غير معروف",
      source: "online",
      sourceLabel: "أونلاين (معاينة)",
      cover: item.artworkUrl100 || "./icon-192.png",
      url: item.previewUrl
    }));
}

function getFilteredTracks() {
  const q = (searchInput ? searchInput.value : "").trim().toLowerCase();
  const combinedLocal = [...localTracks, ...presetTracks];

  const matchesQuery = (t) =>
    !q ||
    t.title.toLowerCase().includes(q) ||
    t.artist.toLowerCase().includes(q) ||
    t.sourceLabel.toLowerCase().includes(q);

  const filteredLocal = combinedLocal.filter(matchesQuery);
  const filteredOnline = onlineTracks.filter(matchesQuery);

  if (activeTab === "local") return filteredLocal;
  if (activeTab === "online") return filteredOnline;
  return [...filteredLocal, ...filteredOnline];
}

function renderTracks() {
  const items = getFilteredTracks();
  if (!resultsContainer) return;

  if (!items.length) {
    resultsContainer.innerHTML = `<div class="track-card"><div class="track-info"><div class="track-title">لا توجد مقاطع معروضة</div><div class="track-meta">أضف ملفات MP3 من الجوال أو اكتب اسم أغنية للبحث في الإنترنت.</div></div></div>`;
    return;
  }

  resultsContainer.innerHTML = items
    .map(
      (track) => `
      <article class="track-card">
        <img src="${escapeHtml(track.cover)}" alt="" width="56" height="56" />
        <div class="track-info">
          <div class="track-title">${escapeHtml(track.title)}</div>
          <div class="track-meta">${escapeHtml(track.artist)} • ${escapeHtml(track.sourceLabel)}</div>
        </div>
        <button
          type="button"
          class="play-btn"
          data-url="${escapeHtml(track.url)}"
          data-title="${escapeHtml(track.title)}"
          data-artist="${escapeHtml(track.artist)}"
          data-cover="${escapeHtml(track.cover)}"
        >تشغيل</button>
      </article>
    `
    )
    .join("");

  resultsContainer.querySelectorAll(".play-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      playTrack({
        url: btn.dataset.url,
        title: btn.dataset.title,
        artist: btn.dataset.artist,
        cover: btn.dataset.cover
      });
    });
  });
}

function playTrack({ url, title, artist, cover }) {
  if (!url || !audioPlayer) return;
  audioPlayer.src = url;
  audioPlayer.play().catch((err) => {
    console.error(err);
    setStatus("تعذر تشغيل هذا المقطع على المتصفح.");
  });
  if (nowPlayingTitle) nowPlayingTitle.textContent = title;
  if (nowPlayingArtist) nowPlayingArtist.textContent = artist;
  if (playerCover) playerCover.src = cover || "./icon-192.png";
}

fileInput?.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  setStatus("جارٍ حفظ ملفات الجوال...");
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const id = `local-${Date.now()}-${i}`;
    const title = file.name.replace(/\.[^.]+$/, "");
    await saveLocalFileToDB({ id, title, blob: file });
    localTracks.unshift({
      id,
      title,
      artist: "ملف الجوال",
      source: "local",
      sourceLabel: "محلي",
      cover: "./icon-192.png",
      url: URL.createObjectURL(file)
    });
  }
  fileInput.value = "";
  setStatus(`تمت إضافة ${files.length} مقطع من الجوال.`);
  renderTracks();
});

searchInput?.addEventListener("input", (e) => {
  const value = e.target.value.trim();
  clearTimeout(searchTimer);

  if (!value) {
    onlineTracks = [];
    setStatus("جاهز — أضف ملفات MP3 أو ابحث في الإنترنت.");
    renderTracks();
    return;
  }

  setStatus(`جارٍ البحث عن "${value}"...`);
  renderTracks();

  searchTimer = setTimeout(async () => {
    try {
      onlineTracks = await searchOnline(value);
      setStatus(`تم العثور على ${onlineTracks.length} نتيجة أونلاين لـ "${value}".`);
    } catch (err) {
      console.error(err);
      onlineTracks = [];
      setStatus("تعذر الوصول إلى بحث الإنترنت الآن؛ تم عرض نتائج الجوال فقط.");
    }
    renderTracks();
  }, 450);
});

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    activeTab = tab.dataset.tab;
    renderTracks();
  });
});

(async function init() {
  await Promise.all([loadLocalFilesFromDB(), loadPresetTracks()]);
  renderTracks();
})();
