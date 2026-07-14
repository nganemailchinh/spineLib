const state = {
  root: "",
  status: "idle",
  assets: [],
  filtered: [],
  selectedId: "",
  query: "",
  type: "all",
  category: "all",
  version: "all",
  userTag: "all",
  quick: "all",
  favoritesOnly: false,
  sort: "name",
  favorites: new Set(JSON.parse(localStorage.getItem("spineLibraryFavorites") || "[]")),
  notes: JSON.parse(localStorage.getItem("spineLibraryNotes") || "{}"),
  customTags: JSON.parse(localStorage.getItem("spineLibraryCustomTags") || "{}"),
};

const els = {
  rootLabel: document.getElementById("rootLabel"),
  searchInput: document.getElementById("searchInput"),
  typeFilters: document.getElementById("typeFilters"),
  versionFilters: document.getElementById("versionFilters"),
  userTagFilters: document.getElementById("userTagFilters"),
  categoryFilters: document.getElementById("categoryFilters"),
  statusText: document.getElementById("statusText"),
  statsLine: document.getElementById("statsLine"),
  sortSelect: document.getElementById("sortSelect"),
  favoritesToggle: document.getElementById("favoritesToggle"),
  rescanBtn: document.getElementById("rescanBtn"),
  progressBar: document.getElementById("progressBar"),
  quickFilters: document.getElementById("quickFilters"),
  matchCount: document.getElementById("matchCount"),
  assetGrid: document.getElementById("assetGrid"),
  detailPanel: document.getElementById("detailPanel"),
};

let searchTimer = 0;

els.searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = els.searchInput.value.trim();
    applyFilters();
  }, 90);
});

els.searchInput.addEventListener("search", updateSearchNow);
els.searchInput.addEventListener("change", updateSearchNow);
els.searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") updateSearchNow();
  if (event.key === "Escape" && els.searchInput.value) {
    event.stopPropagation();
    els.searchInput.value = "";
    updateSearchNow();
  }
});

els.sortSelect.addEventListener("change", () => {
  state.sort = els.sortSelect.value;
  applyFilters();
});

els.favoritesToggle.addEventListener("click", () => {
  state.favoritesOnly = !state.favoritesOnly;
  els.favoritesToggle.classList.toggle("active", state.favoritesOnly);
  applyFilters();
});

els.rescanBtn.addEventListener("click", async () => {
  await fetch("/api/rescan");
  showToast("Dang quet lai");
  pollLibrary();
});

document.addEventListener("keydown", (event) => {
  const tagName = (event.target && event.target.tagName) || "";
  const isTyping = tagName === "INPUT" || tagName === "TEXTAREA" || event.target?.isContentEditable;
  if (event.key === "Escape") closeDetail();
  if ((event.key === "/" && !isTyping) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) {
    event.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
  }
});

function updateSearchNow() {
  clearTimeout(searchTimer);
  state.query = els.searchInput.value.trim();
  applyFilters();
}

async function pollLibrary() {
  try {
    const response = await fetch("/api/library", { cache: "no-store" });
    const data = await response.json();
    loadLibrary(data);
    if (data.status === "scanning" || data.status === "idle") {
      setTimeout(pollLibrary, 1400);
    }
  } catch {
    els.statusText.textContent = "Chua ket noi duoc server";
    setTimeout(pollLibrary, 1800);
  }
}

function loadLibrary(data) {
  state.root = data.root || "";
  state.status = data.status || "idle";
  state.assets = Array.isArray(data.assets) ? data.assets.map(prepareAsset) : [];
  els.rootLabel.textContent = state.root;

  if (data.status === "scanning") {
    els.statusText.textContent = data.assets?.length ? "Dang cap nhat index" : "Dang quet thu vien";
    const cachedText = data.assets?.length ? `${data.assets.length.toLocaleString("vi-VN")} asset dang hien tu cache · ` : "";
    els.statsLine.textContent = `${cachedText}${data.progress?.dirs || 0} folder, ${data.progress?.files || 0} file`;
    els.progressBar.classList.add("active");
  } else if (data.status === "error") {
    els.statusText.textContent = "Khong mo duoc thu vien";
    els.statsLine.textContent = data.error || "";
    els.progressBar.classList.remove("active");
  } else {
    els.statusText.textContent = `${state.assets.length.toLocaleString("vi-VN")} Spine asset`;
    els.statsLine.textContent = statsText(data);
    els.progressBar.classList.remove("active");
  }

  renderFilters(buildStatsFromAssets(state.assets));
  renderQuickFilters();
  applyFilters();
  refreshIcons();
}

function statsText(data) {
  const stats = data.stats || {};
  const seconds = data.durationMs ? Math.max(1, Math.round(data.durationMs / 1000)) : 0;
  const parts = [
    `${(stats.filesScanned || 0).toLocaleString("vi-VN")} file`,
    `${(stats.imageCount || 0).toLocaleString("vi-VN")} image`,
    `${(stats.atlasCount || 0).toLocaleString("vi-VN")} atlas`,
  ];
  if (seconds) parts.push(`${seconds}s`);
  if (data.cache?.loaded) parts.push("cache");
  return parts.join(" · ");
}

function renderFilters(stats) {
  renderFilterGroup(els.typeFilters, "type", stats.types || {}, "Tat ca");
  renderFilterGroup(els.versionFilters, "version", stats.versions || {}, "All");
  renderFilterGroup(els.userTagFilters, "userTag", stats.customTags || {}, "All");
  renderFilterGroup(els.categoryFilters, "category", stats.categories || {}, "Tat ca");
}

const quickFilterDefs = [
  { id: "all", label: "Tat ca", icon: "layout-grid", test: () => true },
  { id: "animated", label: "Co animation", icon: "play", test: (asset) => Number(asset.animationCount || 0) > 0 },
  { id: "ready", label: "Ready", icon: "check-circle-2", test: (asset) => asset.versionMajorMinor && asset.previewPath && Number(asset.skeletonCount || 0) > 0 && Number(asset.atlasCount || 0) > 0 && Number(asset.imageCount || 0) > 0 },
  { id: "missingVersion", label: "Thieu version", icon: "badge-alert", test: (asset) => !asset.versionMajorMinor },
  { id: "missingPreview", label: "Thieu preview", icon: "image-off", test: (asset) => !asset.previewPath },
  { id: "manyAnimations", label: "10+ anim", icon: "list-video", test: (asset) => Number(asset.animationCount || 0) >= 10 },
  { id: "deep", label: "Folder sau", icon: "folder-tree", test: (asset) => Number(asset.depth || 0) >= 4 },
  { id: "manyImages", label: "20+ image", icon: "images", test: (asset) => Number(asset.imageCount || 0) >= 20 },
];

function renderQuickFilters() {
  els.quickFilters.innerHTML = "";
  for (const def of quickFilterDefs) {
    const count = def.id === "all" ? state.assets.length : state.assets.filter(def.test).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `quickBtn${state.quick === def.id ? " active" : ""}`;
    button.innerHTML = `<i data-lucide="${def.icon}"></i><span>${escapeHtml(def.label)}</span><strong>${count.toLocaleString("vi-VN")}</strong>`;
    button.addEventListener("click", () => {
      state.quick = def.id;
      renderQuickFilters();
      applyFilters();
    });
    els.quickFilters.appendChild(button);
  }
}

function renderFilterGroup(container, key, values, allLabel) {
  const active = state[key] || "all";
  const entries = Object.entries(values).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"));
  const total = entries.reduce((sum, item) => sum + item[1], 0);
  container.innerHTML = "";
  container.appendChild(filterButton(key, "all", allLabel, total, active === "all"));
  for (const [name, count] of entries) {
    container.appendChild(filterButton(key, name, name, count, active === name));
  }
}

function filterButton(key, value, label, count, active) {
  const button = document.createElement("button");
  button.className = `filterBtn${active ? " active" : ""}`;
  button.type = "button";
  button.innerHTML = `<span>${escapeHtml(label)}</span><span class="count">${count}</span>`;
  button.addEventListener("click", () => {
    state[key] = value;
    renderFilters(buildStatsFromAssets(state.assets));
    applyFilters();
  });
  return button;
}

function buildStatsFromAssets(assets) {
  const stats = { categories: {}, versions: {}, types: {}, customTags: {} };
  for (const asset of assets) {
    bump(stats.categories, asset.category || "Khac");
    bump(stats.types, asset.type || "Khac");
    if (asset.versionMajorMinor) bump(stats.versions, asset.versionMajorMinor);
    for (const tag of getUserTags(asset.id)) bump(stats.customTags, tag);
  }
  return stats;
}

function applyFilters() {
  const queryTerms = parseSearchTerms(state.query);
  const quickDef = quickFilterDefs.find((item) => item.id === state.quick) || quickFilterDefs[0];
  let filtered = state.assets.filter((asset) => {
    if (!quickDef.test(asset)) return false;
    if (state.type !== "all" && asset.type !== state.type) return false;
    if (state.category !== "all" && asset.category !== state.category) return false;
    if (state.version !== "all" && asset.versionMajorMinor !== state.version) return false;
    if (state.userTag !== "all" && !getUserTags(asset.id).includes(state.userTag)) return false;
    if (state.favoritesOnly && !state.favorites.has(asset.id)) return false;
    if (queryTerms.length === 0) return true;
    return matchSearch(asset, queryTerms);
  });

  filtered = sortAssets(filtered, state.sort);
  state.filtered = filtered;
  if (state.selectedId && !filtered.some((asset) => asset.id === state.selectedId)) {
    state.selectedId = filtered[0] ? filtered[0].id : "";
  }
  if (!state.selectedId && filtered[0]) state.selectedId = filtered[0].id;
  renderGrid();
  renderMatchCount();
  renderDetail();
  refreshIcons();
}

function sortAssets(assets, sort) {
  const copy = [...assets];
  const byName = (a, b) => a.name.localeCompare(b.name, "vi", { numeric: true });
  if (sort === "category") {
    copy.sort((a, b) => a.category.localeCompare(b.category, "vi") || byName(a, b));
  } else if (sort === "type") {
    copy.sort((a, b) => a.type.localeCompare(b.type, "vi") || byName(a, b));
  } else if (sort === "version") {
    copy.sort((a, b) => (a.versionMajorMinor || "z").localeCompare(b.versionMajorMinor || "z") || byName(a, b));
  } else if (sort === "animations") {
    copy.sort((a, b) => (b.animationCount || 0) - (a.animationCount || 0) || byName(a, b));
  } else {
    copy.sort(byName);
  }
  return copy;
}

function searchBlob(asset) {
  const userTags = getUserTags(asset.id);
  if (userTags.length === 0) return asset._searchText || "";
  return [
    asset._searchText || "",
    ...userTags,
  ]
    .join(" ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function prepareAsset(asset) {
  return {
    ...asset,
    _searchText: normalizeSearchText([
      asset.name,
      asset.category,
      asset.type,
      asset.relPath,
      asset.version,
      asset.versionMajorMinor,
      ...(asset.tags || []),
      ...(asset.animations || []),
      ...(asset.skins || []),
      ...(asset.skeletonFiles || []).map((file) => file.name),
      ...(asset.atlasFiles || []).map((file) => file.name),
    ]),
  };
}

function parseSearchTerms(query) {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean);
}

function normalizeSearchText(value) {
  const text = Array.isArray(value) ? value.join(" ") : String(value || "");
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(\p{N}+)\+/gu, "$1plus $1")
    .replace(/[^\p{L}\p{N}:._-]+/gu, " ")
    .trim();
}

function matchSearch(asset, terms) {
  const text = searchBlob(asset);
  return terms.every((term) => {
    if (term.startsWith("tag:")) {
      const needle = term.slice(4);
      return normalizeSearchText([...(asset.tags || []), ...getUserTags(asset.id)]).includes(needle);
    }
    if (term.startsWith("v:") || term.startsWith("ver:")) {
      const needle = term.includes(":") ? term.split(":").slice(1).join(":") : "";
      return normalizeSearchText(asset.versionMajorMinor || asset.version).includes(needle);
    }
    if (term.startsWith("type:")) {
      return normalizeSearchText(asset.type).includes(term.slice(5));
    }
    return text.includes(term);
  });
}

function renderMatchCount() {
  const shown = Math.min(state.filtered.length, 900);
  const total = state.assets.length;
  const filteredText = state.filtered.length === total
    ? `${total.toLocaleString("vi-VN")} asset`
    : `${state.filtered.length.toLocaleString("vi-VN")} / ${total.toLocaleString("vi-VN")}`;
  els.matchCount.textContent = state.filtered.length > 900 ? `${filteredText} · dang hien ${shown}` : filteredText;
}

function renderGrid() {
  els.assetGrid.innerHTML = "";
  const limit = 900;
  const visible = state.filtered.slice(0, limit);

  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "emptyDetail";
    empty.innerHTML = `<i data-lucide="folder-search"></i><span>Khong co asset</span>`;
    els.assetGrid.appendChild(empty);
    return;
  }

  for (const asset of visible) {
    const card = document.createElement("article");
    card.className = `assetCard${asset.id === state.selectedId ? " selected" : ""}`;
    card.tabIndex = 0;
    card.innerHTML = `
      <div class="thumb">${thumbHtml(asset)}</div>
      <div class="assetBody">
        <div class="assetTitle" title="${escapeHtml(asset.name)}">${escapeHtml(asset.name)}</div>
        <div class="assetMeta">
          <span class="pill teal">${escapeHtml(asset.type || "Asset")}</span>
          ${asset.versionMajorMinor ? `<span class="pill amber">${escapeHtml(asset.versionMajorMinor)}</span>` : ""}
          ${state.favorites.has(asset.id) ? `<span class="pill">Ghim</span>` : ""}
        </div>
      </div>
    `;
    card.addEventListener("click", () => selectAsset(asset.id));
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectAsset(asset.id);
      }
    });
    els.assetGrid.appendChild(card);
  }

  if (state.filtered.length > limit) {
    const more = document.createElement("div");
    more.className = "emptyDetail";
    more.innerHTML = `<i data-lucide="list-plus"></i><span>${state.filtered.length - limit} muc nua</span>`;
    els.assetGrid.appendChild(more);
  }
}

function selectAsset(id) {
  state.selectedId = id;
  renderGrid();
  renderDetail();
  refreshIcons();
  if (window.matchMedia("(max-width: 1180px)").matches) {
    els.detailPanel.classList.add("open");
  }
}

function closeDetail() {
  state.selectedId = "";
  els.detailPanel.classList.remove("open");
  renderGrid();
  renderDetail();
  refreshIcons();
}

function renderDetail() {
  const asset = state.assets.find((item) => item.id === state.selectedId);
  if (!asset) {
    els.detailPanel.classList.remove("open");
    els.detailPanel.innerHTML = `<div class="emptyDetail"><i data-lucide="scan-eye"></i><span>Chon mot asset</span></div>`;
    return;
  }

  const favorite = state.favorites.has(asset.id);
  const note = state.notes[asset.id] || "";
  const userTags = getUserTags(asset.id);
  els.detailPanel.innerHTML = `
    <div class="detail">
      <div class="detailHeader">
        <span></span>
        <button class="closeDetailBtn" id="closeDetailBtn" type="button" title="Dong bang"><i data-lucide="x"></i></button>
      </div>
      <div class="detailPreview">${thumbHtml(asset, true)}</div>
      <div>
        <h2 class="detailTitle">${escapeHtml(asset.name)}</h2>
        <div class="pathLine">${escapeHtml(asset.path)}</div>
      </div>

      <div class="actionRow">
        <button class="actionBtn" id="openFolderBtn" type="button"><i data-lucide="folder-open"></i><span>Mo</span></button>
        <button class="actionBtn" id="copyPathBtn" type="button"><i data-lucide="copy"></i><span>Path</span></button>
        <button class="actionBtn ${favorite ? "active" : ""}" id="favoriteBtn" type="button"><i data-lucide="star"></i><span>Ghim</span></button>
      </div>

      <div class="section">
        <div class="sectionTitle">Thong tin</div>
        <div class="kv"><span>Loai</span><span>${escapeHtml(asset.type || "Asset")}</span></div>
        <div class="kv"><span>Bo</span><span>${escapeHtml(asset.category || "")}</span></div>
        <div class="kv"><span>Version</span><span>${escapeHtml(asset.version || asset.versionMajorMinor || "Chua ro")}</span></div>
        <div class="kv"><span>Files</span><span>${asset.filesInFolder} trong folder · ${formatBytes(asset.folderBytes)}</span></div>
        <div class="kv"><span>Images</span><span>${asset.imageCount}</span></div>
      </div>

      <div class="section">
        <div class="sectionTitle">Tags</div>
        <div class="chipWrap">${(asset.tags || []).map((tag) => `<span class="pill">${escapeHtml(tag)}</span>`).join("")}</div>
        <div class="chipWrap userTagWrap" id="userTagWrap">${userTags.map((tag) => userTagPill(asset.id, tag)).join("")}</div>
        <form class="tagEditor" id="tagForm">
          <input id="tagInput" type="text" placeholder="Them tag..." autocomplete="off" maxlength="32" />
          <button class="iconBtn" type="submit" title="Them tag"><i data-lucide="plus"></i></button>
        </form>
      </div>

      ${chipSection("Animations", asset.animations, asset.animationCount)}
      ${chipSection("Skins", asset.skins, asset.skinCount)}
      ${fileSection("Skeleton", asset.skeletonFiles, asset.skeletonCount)}
      ${fileSection("Atlas", asset.atlasFiles, asset.atlasCount)}

      <div class="section">
        <div class="sectionTitle">Note</div>
        <textarea class="noteBox" id="noteBox" spellcheck="false">${escapeHtml(note)}</textarea>
      </div>
    </div>
  `;

  document.getElementById("closeDetailBtn").addEventListener("click", closeDetail);
  document.getElementById("openFolderBtn").addEventListener("click", () => openFolder(asset.path));
  document.getElementById("copyPathBtn").addEventListener("click", () => copyText(asset.path));
  document.getElementById("favoriteBtn").addEventListener("click", () => toggleFavorite(asset.id));
  document.getElementById("tagForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("tagInput");
    addCustomTag(asset.id, input.value);
    input.value = "";
  });
  for (const button of document.querySelectorAll("[data-remove-tag]")) {
    button.addEventListener("click", () => removeCustomTag(asset.id, button.dataset.removeTag));
  }
  document.getElementById("noteBox").addEventListener("input", (event) => {
    state.notes[asset.id] = event.target.value;
    localStorage.setItem("spineLibraryNotes", JSON.stringify(state.notes));
  });
}

function userTagPill(assetId, tag) {
  return `
    <span class="pill userTag">
      ${escapeHtml(tag)}
      <button type="button" title="Xoa tag" data-remove-tag="${escapeHtml(tag)}"><i data-lucide="x"></i></button>
    </span>
  `;
}

function chipSection(title, values, count) {
  if (!values || count === 0) return "";
  const more = count > values.length ? `<span class="pill">+${count - values.length}</span>` : "";
  return `
    <div class="section">
      <div class="sectionTitle">${title}</div>
      <div class="chipWrap">${values.map((value) => `<span class="pill">${escapeHtml(value)}</span>`).join("")}${more}</div>
    </div>
  `;
}

function fileSection(title, files, count) {
  if (!files || count === 0) return "";
  const more = count > files.length ? `<div class="fileItem"><span>+${count - files.length}</span><span></span></div>` : "";
  return `
    <div class="section">
      <div class="sectionTitle">${title}</div>
      <div class="fileList">
        ${files.map((file) => `<div class="fileItem"><span title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</span><span>${formatBytes(file.size)}</span></div>`).join("")}
        ${more}
      </div>
    </div>
  `;
}

function thumbHtml(asset, large = false) {
  if (asset.previewPath) {
    const src = `/api/file?path=${encodeURIComponent(asset.previewPath)}`;
    return `<img src="${src}" alt="${escapeHtml(asset.name)}" loading="${large ? "eager" : "lazy"}" onerror="this.replaceWith(fallbackThumb(this.alt))" />`;
  }
  return fallbackThumbHtml(asset.name);
}

window.fallbackThumb = (name) => {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = fallbackThumbHtml(name);
  return wrapper.firstElementChild;
};

function fallbackThumbHtml(name) {
  const text = String(name || "S").trim().slice(0, 2).toUpperCase();
  return `<div class="fallbackThumb">${escapeHtml(text)}</div>`;
}

async function openFolder(path) {
  await fetch(`/api/open?path=${encodeURIComponent(path)}`);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast("Da copy path");
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    showToast("Da copy path");
  }
}

function toggleFavorite(id) {
  if (state.favorites.has(id)) state.favorites.delete(id);
  else state.favorites.add(id);
  localStorage.setItem("spineLibraryFavorites", JSON.stringify([...state.favorites]));
  applyFilters();
}

function getUserTags(id) {
  const tags = state.customTags[id];
  return Array.isArray(tags) ? tags : [];
}

function addCustomTag(id, rawTag) {
  const tag = normalizeTag(rawTag);
  if (!tag) return;
  const tags = getUserTags(id);
  if (!tags.some((item) => item.toLowerCase() === tag.toLowerCase())) {
    state.customTags[id] = [...tags, tag].sort((a, b) => a.localeCompare(b, "vi"));
    saveCustomTags();
    showToast("Da them tag");
  }
  renderFilters(buildStatsFromAssets(state.assets));
  applyFilters();
}

function removeCustomTag(id, tag) {
  const tags = getUserTags(id).filter((item) => item !== tag);
  if (tags.length) state.customTags[id] = tags;
  else delete state.customTags[id];
  saveCustomTags();
  renderFilters(buildStatsFromAssets(state.assets));
  applyFilters();
}

function saveCustomTags() {
  localStorage.setItem("spineLibraryCustomTags", JSON.stringify(state.customTags));
}

function normalizeTag(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 32);
}

function showToast(text) {
  const old = document.querySelector(".toast");
  if (old) old.remove();
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = text;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 1600);
}

function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

function bump(map, key) {
  map[key] = (map[key] || 0) + 1;
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

pollLibrary();
