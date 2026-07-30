// ============================================================
//  Video Vault - Backend Server
//  Express + Multer. Saves uploaded videos to disk and keeps
//  a small JSON file as the "database" of video metadata.
// ============================================================

const express = require("express");
const multer = require("multer");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 4000;

// -------------------------------------------------------------
// Admin password (simple, hardcoded as requested).
// Change this before deploying, or set it via an environment
// variable on Render/Railway (ADMIN_PASSWORD).
// -------------------------------------------------------------
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "changeme123";

// -------------------------------------------------------------
// Allow the Netlify frontend to call this API.
// Set FRONTEND_URL on your hosting platform to your Netlify
// domain, e.g. https://your-site.netlify.app
// -------------------------------------------------------------
const FRONTEND_URL = process.env.FRONTEND_URL || "*";
app.use(cors({ origin: FRONTEND_URL }));
app.use(express.json());

// -------------------------------------------------------------
// Storage locations
// -------------------------------------------------------------
const UPLOAD_DIR = path.join(__dirname, "uploads");
const DB_FILE = path.join(__dirname, "videos.json");

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, "[]");

function readDB() {
  return JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
}
function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// -------------------------------------------------------------
// Multer setup: accept video files only, 500MB max
// -------------------------------------------------------------
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, `${unique}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500 MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("video/")) cb(null, true);
    else cb(new Error("الملف لازم يكون فيديو"));
  },
});

// -------------------------------------------------------------
// Serve uploaded videos statically
// -------------------------------------------------------------
app.use("/uploads", express.static(UPLOAD_DIR));

// -------------------------------------------------------------
// Routes
// -------------------------------------------------------------

// Health check
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Check admin password
app.post("/api/admin/login", (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    res.json({ ok: true });
  } else {
    res.status(401).json({ ok: false, error: "كلمة السر غلط" });
  }
});

// Get list of all videos
app.get("/api/videos", (req, res) => {
  const videos = readDB().sort((a, b) => b.uploadedAt - a.uploadedAt);
  res.json(videos);
});

// Upload a new video (requires admin password in the form data)
app.post("/api/videos", upload.single("video"), (req, res) => {
  const { password, title } = req.body;

  if (password !== ADMIN_PASSWORD) {
    // remove the file that multer already saved, since auth failed
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(401).json({ ok: false, error: "كلمة السر غلط" });
  }

  if (!req.file) {
    return res.status(400).json({ ok: false, error: "ما في فيديو مرفوع" });
  }

  const videos = readDB();
  const newVideo = {
    id: Date.now().toString(),
    title: title && title.trim() ? title.trim() : req.file.originalname,
    filename: req.file.filename,
    url: `/uploads/${req.file.filename}`,
    uploadedAt: Date.now(),
  };
  videos.push(newVideo);
  writeDB(videos);

  res.json({ ok: true, video: newVideo });
});

// Delete a video (requires admin password)
app.delete("/api/videos/:id", (req, res) => {
  const { password } = req.body;
  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ ok: false, error: "كلمة السر غلط" });
  }

  const videos = readDB();
  const video = videos.find((v) => v.id === req.params.id);
  if (!video) return res.status(404).json({ ok: false, error: "الفيديو مش موجود" });

  const filePath = path.join(UPLOAD_DIR, video.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

  const updated = videos.filter((v) => v.id !== req.params.id);
  writeDB(updated);

  res.json({ ok: true });
});

// Multer / generic error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(400).json({ ok: false, error: err.message || "صار خطأ" });
});

app.listen(PORT, () => {
  console.log(`✅ Video Vault server running on port ${PORT}`);
});
