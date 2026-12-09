require("dotenv").config();
const express = require("express");
const multer = require("multer");
const path = require("path");

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Unsupported image format. Please use PNG, JPG, or WEBP."));
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.REMOVE_BG_API_KEY),
    message: process.env.REMOVE_BG_API_KEY ? "AI service configured" : "Add REMOVE_BG_API_KEY to .env to enable AI processing"
  });
});

app.post("/api/remove-background", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No image received. Paste or upload an image and try again." });
    }

    const apiKey = process.env.REMOVE_BG_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: "Background removal is not configured. Add your remove.bg API key to the .env file and restart the server."
      });
    }

    // Use the native WHATWG FormData/Blob supported by Node.js 18+.
    // Do not use the legacy `form-data` package with Node's built-in fetch.
    const form = new FormData();
    const imageBlob = new Blob([req.file.buffer], { type: req.file.mimetype });
    form.append("image_file", imageBlob, req.file.originalname || "image.png");
    form.append("size", "auto");

    const apiResponse = await fetch("https://api.remove.bg/v1.0/removebg", {
      method: "POST",
      headers: { "X-Api-Key": apiKey },
      body: form
    });

    if (!apiResponse.ok) {
      const detail = await apiResponse.text();
      let message = "The background removal provider rejected the request.";
      if (apiResponse.status === 401 || apiResponse.status === 403) {
        message = "Your remove.bg API key is invalid or does not have permission. Check the key in .env.";
      } else if (apiResponse.status === 402) {
        message = "Your remove.bg account needs available credits or a suitable plan.";
      } else if (apiResponse.status === 429) {
        message = "The remove.bg rate limit was reached. Please wait and try again.";
      } else if (apiResponse.status >= 500) {
        message = "The background removal service is temporarily unavailable. Please try again shortly.";
      }
      console.error("remove.bg error:", apiResponse.status, detail.slice(0, 1000));
      return res.status(apiResponse.status >= 400 && apiResponse.status < 600 ? apiResponse.status : 502, { error: message });
    }

    const output = Buffer.from(await apiResponse.arrayBuffer());
    if (!output.length) {
      return res.status(502).json({ error: "The AI service returned an empty image. Please try another image." });
    }
    res.set({
      "Content-Type": "image/png",
      "Content-Disposition": 'attachment; filename="background-removed.png"',
      "Cache-Control": "no-store"
    });
    return res.send(output);
  } catch (error) {
    console.error("Background removal error:", error);
    return res.status(500).json({ error: "The server could not process this image. Check the server terminal for details." });
  }
});

app.use((err, _req, res, _next) => {
  console.error("Request error:", err);
  const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
  const message = err.code === "LIMIT_FILE_SIZE"
    ? "Image is too large. Maximum file size is 12 MB."
    : (err.message || "Invalid upload.");
  res.status(status).json({ error: message });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`BG Remover running at http://localhost:${port}`));
