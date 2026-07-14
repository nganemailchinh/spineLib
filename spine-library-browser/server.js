const childProcess = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const fsp = require("fs/promises");
const http = require("http");
const path = require("path");

const PROJECT_ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(__dirname, "public");
const DEFAULT_PORT = 5180;
const CACHE_VERSION = 1;
const CACHE_DIR = path.join(__dirname, ".cache");
const CACHE_FILE = path.join(CACHE_DIR, "library-index.json");
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const JSON_PARSE_LIMIT = 24 * 1024 * 1024;
const SHALLOW_PREVIEW_LIMIT = 350;

const args = parseArgs(process.argv.slice(2));
const libraryRoot = path.resolve(args.root || process.env.SPINE_LIBRARY_ROOT || readSavedRoot() || "D:\\spineLib");
const noOpen = Boolean(args.noOpen || process.env.SPINE_LIBRARY_NO_OPEN);

let rootExists = false;
let rootKey = "";
let indexState = {
  status: "idle",
  root: libraryRoot,
  scannedAt: null,
  durationMs: 0,
  assets: [],
  stats: emptyStats(),
  progress: { dirs: 0, files: 0, current: "" },
  error: null,
};
let scanPromise = null;

function parseArgs(argv) {
  const parsed = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root" && argv[i + 1]) parsed.root = argv[++i];
    else if (arg.startsWith("--root=")) parsed.root = arg.slice("--root=".length);
    else if (arg === "--port" && argv[i + 1]) parsed.port = Number(argv[++i]);
    else if (arg.startsWith("--port=")) parsed.port = Number(arg.slice("--port=".length));
    else if (arg === "--no-open") parsed.noOpen = true;
    else if (arg === "--refresh") parsed.refresh = true;
  }
  return parsed;
}

function readSavedRoot() {
  const file = path.join(PROJECT_ROOT, "duong-dan.txt");
  try {
    const value = fs.readFileSync(file, "utf8").trim();
    return value || "";
  } catch {
    return "";
  }
}

function emptyStats() {
  return {
    assetCount: 0,
    categories: {},
    versions: {},
    types: {},
    dirsScanned: 0,
    filesScanned: 0,
    imageCount: 0,
    jsonCount: 0,
    atlasCount: 0,
    spineCount: 0,
    skelCount: 0,
  };
}

function normalizeKey(value) {
  return path.resolve(value).trim().replace(/[\\/]+$/, "").toLowerCase();
}

function getRootKey() {
  if (!rootKey) rootKey = normalizeKey(libraryRoot);
  return rootKey;
}

function assertInsideRoot(value) {
  const resolved = path.resolve(String(value || ""));
  const key = normalizeKey(resolved);
  const root = getRootKey();
  if (key !== root && !key.startsWith(root + path.sep.toLowerCase())) {
    const err = new Error("Path is outside the library root");
    err.status = 403;
    throw err;
  }
  return resolved;
}

function relPath(fullPath) {
  const rel = path.relative(libraryRoot, fullPath);
  return rel || ".";
}

function shortPath(fullPath) {
  return relPath(fullPath).replaceAll(path.sep, "/");
}

function idFor(fullPath) {
  return crypto.createHash("sha1").update(path.resolve(fullPath).toLowerCase()).digest("hex").slice(0, 16);
}

function mimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".atlas" || ext === ".txt") return "text/plain; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".html") return "text/html; charset=utf-8";
  return "application/octet-stream";
}

function sendJson(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(json);
}

function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

function serveStatic(req, res, pathname) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.resolve(PUBLIC_DIR, "." + cleanPath);
  if (!normalizeKey(filePath).startsWith(normalizeKey(PUBLIC_DIR))) {
    sendText(res, 403, "Forbidden");
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      sendText(res, 404, "Not found");
      return;
    }

    res.writeHead(200, {
      "Content-Type": mimeType(filePath),
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function openInExplorer(targetPath) {
  const stat = fs.existsSync(targetPath) ? fs.statSync(targetPath) : null;
  const folder = stat && stat.isFile() ? path.dirname(targetPath) : targetPath;
  childProcess.spawn("explorer.exe", [folder], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  }).unref();
}

function openBrowser(port) {
  const target = `http://localhost:${port}`;
  childProcess.spawn("cmd", ["/c", "start", "", target], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
}

function createServer() {
  return http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(requestUrl.pathname || "/");

    try {
      if (pathname === "/api/library") {
        sendJson(res, 200, indexState);
        return;
      }

      if (pathname === "/api/rescan") {
        startScan({ preserveExisting: true });
        sendJson(res, 202, { ok: true, status: indexState.status });
        return;
      }

      if (pathname === "/api/open") {
        const target = assertInsideRoot(requestUrl.searchParams.get("path"));
        openInExplorer(target);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === "/api/file") {
        const target = assertInsideRoot(requestUrl.searchParams.get("path"));
        const stat = await fsp.stat(target);
        if (!stat.isFile()) {
          sendText(res, 404, "Not a file");
          return;
        }
        res.writeHead(200, {
          "Content-Type": mimeType(target),
          "Content-Length": stat.size,
          "Cache-Control": "public, max-age=3600",
        });
        fs.createReadStream(target).pipe(res);
        return;
      }

      serveStatic(req, res, pathname);
    } catch (err) {
      sendJson(res, err.status || 500, { ok: false, error: err.message || String(err) });
    }
  });
}

async function startScan(options = {}) {
  if (scanPromise) return scanPromise;
  scanPromise = scanLibrary(options)
    .catch((err) => {
      indexState.status = "error";
      indexState.error = err.message || String(err);
      console.error("[scan]", err);
    })
    .finally(() => {
      scanPromise = null;
    });
  return scanPromise;
}

async function scanLibrary(options = {}) {
  const started = Date.now();
  rootExists = fs.existsSync(libraryRoot);
  const previous = indexState;
  const preserveExisting = Boolean(options.preserveExisting && previous.assets && previous.assets.length);
  indexState = {
    status: rootExists ? "scanning" : "error",
    root: libraryRoot,
    scannedAt: preserveExisting ? previous.scannedAt : null,
    durationMs: 0,
    assets: preserveExisting ? previous.assets : [],
    stats: preserveExisting ? previous.stats : emptyStats(),
    progress: { dirs: 0, files: 0, current: "" },
    error: rootExists ? null : `Khong thay thu muc: ${libraryRoot}`,
    cache: preserveExisting ? previous.cache : null,
  };

  if (!rootExists) return;

  const assets = [];
  const stats = emptyStats();
  const stack = [libraryRoot];

  while (stack.length > 0) {
    const dir = stack.pop();
    indexState.progress.dirs++;
    indexState.progress.current = shortPath(dir);

    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    const files = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!shouldSkipDir(entry.name)) stack.push(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;

      const ext = path.extname(entry.name).toLowerCase();
      let size = 0;
      try {
        const stat = await fsp.stat(fullPath);
        size = stat.size;
      } catch {
        continue;
      }

      files.push({ name: entry.name, path: fullPath, ext, size });
      stats.filesScanned++;
      indexState.progress.files = stats.filesScanned;
      if (IMAGE_EXTS.has(ext)) stats.imageCount++;
      if (ext === ".json") stats.jsonCount++;
      if (ext === ".atlas") stats.atlasCount++;
      if (ext === ".spine") stats.spineCount++;
      if (ext === ".skel") stats.skelCount++;
    }

    const asset = await makeAssetFromDir(dir, files);
    if (asset) {
      assets.push(asset);
      recordAssetStats(stats, asset);
    }
    stats.dirsScanned = indexState.progress.dirs;
    stats.assetCount = assets.length;

    if (stats.dirsScanned % 80 === 0) {
      indexState.assets = assets.slice();
      indexState.stats = cloneStats(stats);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  assets.sort((a, b) => {
    const byCategory = a.category.localeCompare(b.category, "vi");
    if (byCategory) return byCategory;
    return a.name.localeCompare(b.name, "vi", { numeric: true });
  });

  stats.assetCount = assets.length;

  indexState = {
    status: "ready",
    root: libraryRoot,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    assets,
    stats,
    progress: { dirs: stats.dirsScanned, files: stats.filesScanned, current: "" },
    error: null,
    cache: { loaded: false, savedAt: null },
  };
  await writeIndexCache(indexState);
  console.log(`[scan] ${assets.length} assets, ${stats.filesScanned} files, ${stats.dirsScanned} dirs`);
}

async function loadIndexCache() {
  try {
    const raw = await fsp.readFile(CACHE_FILE, "utf8");
    const cache = JSON.parse(raw);
    if (!cache || cache.cacheVersion !== CACHE_VERSION) return false;
    if (normalizeKey(cache.root || "") !== getRootKey()) return false;
    if (!Array.isArray(cache.assets) || !cache.stats) return false;

    indexState = {
      status: "ready",
      root: libraryRoot,
      scannedAt: cache.scannedAt || cache.savedAt || null,
      durationMs: Number(cache.durationMs || 0),
      assets: cache.assets,
      stats: cache.stats,
      progress: {
        dirs: Number(cache.stats.dirsScanned || 0),
        files: Number(cache.stats.filesScanned || 0),
        current: "",
      },
      error: null,
      cache: { loaded: true, savedAt: cache.savedAt || cache.scannedAt || null },
    };

    console.log(`[cache] loaded ${cache.assets.length} assets from ${CACHE_FILE}`);
    return true;
  } catch {
    return false;
  }
}

async function writeIndexCache(state) {
  const payload = {
    cacheVersion: CACHE_VERSION,
    root: libraryRoot,
    savedAt: new Date().toISOString(),
    scannedAt: state.scannedAt,
    durationMs: state.durationMs,
    stats: state.stats,
    assets: state.assets,
  };

  await fsp.mkdir(CACHE_DIR, { recursive: true });
  const tmpFile = `${CACHE_FILE}.tmp`;
  await fsp.writeFile(tmpFile, JSON.stringify(payload), "utf8");
  await fsp.rename(tmpFile, CACHE_FILE);
  indexState.cache = { loaded: false, savedAt: payload.savedAt };
  console.log(`[cache] saved ${state.assets.length} assets to ${CACHE_FILE}`);
}

function cloneStats(stats) {
  return {
    ...stats,
    categories: { ...stats.categories },
    versions: { ...stats.versions },
    types: { ...stats.types },
  };
}

function recordAssetStats(stats, asset) {
  bump(stats.categories, asset.category || "Khac");
  bump(stats.types, asset.type || "Khac");
  if (asset.versionMajorMinor) bump(stats.versions, asset.versionMajorMinor);
}

function shouldSkipDir(name) {
  const lower = name.toLowerCase();
  return (
    lower === "__macosx" ||
    lower === ".git" ||
    lower === "node_modules" ||
    lower === ".openai" ||
    lower.startsWith("._extract_")
  );
}

async function makeAssetFromDir(dir, files) {
  if (files.length === 0) return null;

  const jsonFiles = files.filter((file) => file.ext === ".json");
  const projectFiles = files.filter((file) => file.ext === ".spine");
  const skelFiles = files.filter((file) => file.ext === ".skel");
  const atlasFiles = files.filter((file) => file.ext === ".atlas");

  const jsonInfos = [];
  for (const file of jsonFiles.slice(0, 5)) {
    const info = await readSpineJsonInfo(file.path, file.size);
    if (info) jsonInfos.push({ file, info });
  }

  const hasSpineData = projectFiles.length > 0 || skelFiles.length > 0 || jsonInfos.length > 0;
  if (!hasSpineData && atlasFiles.length === 0) return null;
  if (!hasSpineData && atlasFiles.length > 0 && files.every((file) => IMAGE_EXTS.has(file.ext) || file.ext === ".atlas")) {
    return null;
  }

  const rel = relPath(dir);
  const parts = rel === "." ? [] : rel.split(path.sep);
  const category = parts[0] || path.basename(dir);
  const name = path.basename(dir);
  const imageFiles = files.filter((file) => IMAGE_EXTS.has(file.ext));
  const preview = await findPreviewImage(dir, imageFiles);
  const jsonInfo = jsonInfos[0] ? jsonInfos[0].info : null;
  const version = (jsonInfo && jsonInfo.version) || inferVersion(`${rel} ${files.map((file) => file.name).join(" ")}`);
  const versionMajorMinor = version ? majorMinor(version) : "";
  const type = inferType(`${category} ${name} ${rel}`);
  const skeletonFiles = projectFiles.concat(skelFiles, jsonInfos.map((entry) => entry.file));

  return {
    id: idFor(dir),
    name,
    category,
    type,
    path: dir,
    relPath: rel.replaceAll(path.sep, "/"),
    depth: parts.length,
    version,
    versionMajorMinor,
    previewPath: preview ? preview.path : "",
    previewName: preview ? preview.name : "",
    skeletonFiles: skeletonFiles.map(publicFileInfo).slice(0, 20),
    skeletonCount: skeletonFiles.length,
    atlasFiles: atlasFiles.map(publicFileInfo).slice(0, 20),
    atlasCount: atlasFiles.length,
    imageCount: imageFiles.length,
    filesInFolder: files.length,
    folderBytes: files.reduce((sum, file) => sum + file.size, 0),
    animations: jsonInfo ? jsonInfo.animations.slice(0, 80) : [],
    animationCount: jsonInfo ? jsonInfo.animationCount : 0,
    skins: jsonInfo ? jsonInfo.skins.slice(0, 60) : [],
    skinCount: jsonInfo ? jsonInfo.skinCount : 0,
    tags: inferTags(`${category} ${name} ${rel}`, type),
  };
}

function publicFileInfo(file) {
  return {
    name: file.name,
    path: file.path,
    size: file.size,
  };
}

async function readSpineJsonInfo(filePath, size) {
  if (size > JSON_PARSE_LIMIT) return null;
  try {
    const text = await fsp.readFile(filePath, "utf8");
    const trimmed = text.trimStart();
    if (!trimmed.startsWith("{")) return null;
    const data = JSON.parse(trimmed);
    if (!data || typeof data !== "object") return null;
    const skeleton = data.skeleton || {};
    const animations = data.animations && typeof data.animations === "object" ? Object.keys(data.animations) : [];
    const skins = Array.isArray(data.skins)
      ? data.skins.map((skin) => (typeof skin === "string" ? skin : skin.name)).filter(Boolean)
      : data.skins && typeof data.skins === "object"
        ? Object.keys(data.skins)
        : [];
    const isSpine = Boolean(skeleton.spine || animations.length || skins.length);
    if (!isSpine) return null;
    return {
      version: String(skeleton.spine || "").trim(),
      animations,
      animationCount: animations.length,
      skins,
      skinCount: skins.length,
    };
  } catch {
    return null;
  }
}

async function findPreviewImage(dir, directImages) {
  const bestDirect = choosePreview(directImages);
  if (bestDirect) return bestDirect;

  const collected = [];
  const stack = [{ dir, depth: 0 }];
  while (stack.length && collected.length < SHALLOW_PREVIEW_LIMIT) {
    const current = stack.pop();
    if (current.depth >= 2) continue;

    let entries;
    try {
      entries = await fsp.readdir(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const full = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        if (!shouldSkipDir(entry.name)) stack.push({ dir: full, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!IMAGE_EXTS.has(ext)) continue;
      try {
        const stat = await fsp.stat(full);
        collected.push({ name: entry.name, path: full, ext, size: stat.size });
      } catch {}
    }
  }

  return choosePreview(collected);
}

function choosePreview(images) {
  if (!images || images.length === 0) return null;
  return [...images].sort((a, b) => scoreImage(b) - scoreImage(a))[0];
}

function scoreImage(file) {
  const name = file.name.toLowerCase();
  let score = Math.min(file.size / 1024, 8000);
  if (name.includes("preview") || name.includes("thumb") || name.includes("demo")) score += 9000;
  if (name.includes("icon") || name.includes("cover")) score += 5000;
  if (name.includes("shadow") || name.includes("alpha")) score -= 1000;
  return score;
}

function inferVersion(text) {
  const spineMatch = text.match(/spine\s*([0-9]+(?:\.[0-9]+){1,2})/i);
  if (spineMatch) return spineMatch[1];
  const plainMatch = text.match(/\b([0-9]\.[0-9](?:\.[0-9]+)?)\b/);
  return plainMatch ? plainMatch[1] : "";
}

function majorMinor(version) {
  const match = String(version || "").match(/^([0-9]+\.[0-9]+)/);
  return match ? match[1] : "";
}

function inferType(text) {
  const lower = text.toLowerCase();
  if (lower.includes("ui") || lower.includes("slot")) return "UI";
  if (lower.includes("vfx") || lower.includes("fx") || lower.includes("buff") || lower.includes("aura")) return "FX";
  if (lower.includes("monster") || lower.includes("boss") || lower.includes("zombie")) return "Monster";
  if (lower.includes("character") || lower.includes("char") || lower.includes("hero") || lower.includes("npc")) return "Character";
  if (lower.includes("fish")) return "Creature";
  return "Asset";
}

function inferTags(text, type) {
  const lower = text.toLowerCase();
  const tags = new Set([type]);
  const words = [
    "naruto",
    "pokemon",
    "warcraft",
    "nikke",
    "chibi",
    "slot",
    "boss",
    "monster",
    "zombie",
    "fish",
    "ui",
    "vfx",
    "fx",
    "hero",
    "showcase",
  ];
  for (const word of words) {
    if (lower.includes(word)) tags.add(word.toUpperCase() === "UI" ? "UI" : word);
  }
  return [...tags].filter(Boolean);
}

function bump(map, key) {
  map[key] = (map[key] || 0) + 1;
}

function listenWithFallback(startPort) {
  return new Promise((resolve, reject) => {
    let port = Number(startPort || DEFAULT_PORT);
    const server = createServer();

    const tryListen = () => {
      server.listen(port, "127.0.0.1");
    };

    server.on("listening", () => resolve({ server, port }));
    server.on("error", (err) => {
      if (err.code === "EADDRINUSE" && port < Number(startPort || DEFAULT_PORT) + 20) {
        port++;
        setTimeout(tryListen, 50);
      } else {
        reject(err);
      }
    });

    tryListen();
  });
}

(async () => {
  const { port } = await listenWithFallback(args.port || DEFAULT_PORT);
  console.log("============================================================");
  console.log("  Spine Library Browser");
  console.log("============================================================");
  console.log(`Library : ${libraryRoot}`);
  console.log(`URL     : http://localhost:${port}`);
  console.log("Close this window to stop the library browser.");
  console.log("");
  const cacheLoaded = await loadIndexCache();
  if (!cacheLoaded) {
    startScan();
  } else if (args.refresh) {
    startScan({ preserveExisting: true });
  } else {
    console.log("[cache] using cached index. Click rescan in the app after adding/removing assets.");
  }
  if (!noOpen) openBrowser(port);
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
