const $ = (id) => document.getElementById(id);
const fileInput = $("fileInput"), dropZone = $("dropZone"), emptyState = $("emptyState"), editor = $("editor");
const originalPreview = $("originalPreview"), resultPreview = $("resultPreview");
let originalFile = null, resultBlob = null, originalUrl = null, resultUrl = null, toastTimer;

function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
}
function openFilePicker() { fileInput.click(); }
function validImage(file) {
  if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) { toast("Please use a PNG, JPG, or WEBP image."); return false; }
  if (file.size > 12 * 1024 * 1024) { toast("That image is over 12 MB. Please choose a smaller file."); return false; }
  return true;
}
function loadImage(file, pasted = false) {
  if (!validImage(file)) return;
  originalFile = file;
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  originalUrl = URL.createObjectURL(file); resultUrl = null; resultBlob = null;
  originalPreview.src = originalUrl; resultPreview.src = "";
  $("fileName").textContent = file.name || "pasted-screenshot.png";
  emptyState.classList.add("hidden"); editor.classList.remove("hidden");
  $("resultPlaceholder").classList.remove("hidden"); resultPreview.classList.add("hidden");
  $("resultStatus").textContent = "Waiting for AI";
  $("downloadBtn").classList.add("disabled"); $("downloadBtn").removeAttribute("href");
  $("removeBtn").disabled = false; $("removeBtn").innerHTML = "<span>✦</span> Remove background";
  if (pasted) toast("Screenshot pasted successfully!");
}
$("uploadBtn").addEventListener("click", openFilePicker);
$("replaceBtn").addEventListener("click", openFilePicker);
$("fileInput").addEventListener("change", e => { if (e.target.files[0]) loadImage(e.target.files[0]); e.target.value = ""; });
$("pasteBtn").addEventListener("click", async () => {
  try {
    if (!navigator.clipboard || !navigator.clipboard.read) { toast("Press Ctrl + V to paste. Clipboard read needs browser permission."); return; }
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find(t => t.startsWith("image/"));
      if (type) { const blob = await item.getType(type); loadImage(new File([blob], "pasted-screenshot.png", {type}), true); return; }
    }
    toast("No image found in clipboard. Copy a screenshot first.");
  } catch { toast("Clipboard access was blocked. Click the page and press Ctrl + V instead."); }
});
document.addEventListener("paste", e => {
  const items = [...(e.clipboardData?.items || [])];
  const item = items.find(i => i.type.startsWith("image/"));
  if (item) { const file = item.getAsFile(); if (file) { e.preventDefault(); loadImage(new File([file], "pasted-screenshot.png", {type:file.type}), true); } }
  else if (e.clipboardData?.getData("text")) { /* Allow normal text paste. */ }
});
["dragenter","dragover"].forEach(type => dropZone.addEventListener(type, e => { e.preventDefault(); dropZone.classList.add("dragging"); }));
["dragleave","drop"].forEach(type => dropZone.addEventListener(type, e => { e.preventDefault(); dropZone.classList.remove("dragging"); }));
dropZone.addEventListener("drop", e => { const file = [...e.dataTransfer.files].find(f => f.type.startsWith("image/")); if (file) loadImage(file); else toast("Drop an image file to get started."); });
document.addEventListener("dragover", e => e.preventDefault());
document.addEventListener("drop", e => { if (!dropZone.contains(e.target)) { e.preventDefault(); const f=[...e.dataTransfer.files].find(x=>x.type.startsWith("image/")); if(f) loadImage(f); } });

$("removeBtn").addEventListener("click", async () => {
  if (!originalFile) return;
  const btn = $("removeBtn"); btn.disabled = true; btn.innerHTML = '<span class="spinner">◌</span> Removing background…';
  $("resultStatus").textContent = "Processing"; $("resultPlaceholder").classList.remove("hidden");
  $("resultPlaceholder").querySelector("strong").textContent = "AI is working on your image…";
  try {
    const data = new FormData(); data.append("image", originalFile, originalFile.name || "image.png");
    const response = await fetch("/api/remove-background", {method:"POST", body:data});
    if (!response.ok) {
      let msg = `Background removal failed (HTTP ${response.status}).`;
      try { const payload = await response.json(); if (payload.error) msg = payload.error; } catch {}
      throw new Error(msg);
    }
    resultBlob = await response.blob(); if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(resultBlob); resultPreview.src = resultUrl;
    resultPreview.classList.remove("hidden"); $("resultPlaceholder").classList.add("hidden");
    $("resultStatus").textContent = "Background removed"; $("downloadBtn").href = resultUrl;
    $("downloadBtn").classList.remove("disabled"); toast("Background removed. Your PNG is ready!");
  } catch (err) {
    if (err instanceof TypeError && /fetch/i.test(err.message)) {
      err.message = "Cannot reach the website backend. Start the Node.js server with `npm start` and open http://localhost:3000.";
    }
    $("resultStatus").textContent = "Needs attention";
    $("resultPlaceholder").querySelector("strong").textContent = "Couldn't remove the background";
    $("resultPlaceholder").querySelector("small").textContent = err.message;
    toast(err.message);
  } finally { btn.disabled = false; btn.innerHTML = "<span>✦</span> Try again"; }
});
$("downloadBtn").addEventListener("click", e => { if (!resultUrl) { e.preventDefault(); return; } $("downloadBtn").download = "background-removed.png"; });
$("resetBtn").addEventListener("click", () => { if (originalUrl) URL.revokeObjectURL(originalUrl); if (resultUrl) URL.revokeObjectURL(resultUrl); originalFile=null; resultUrl=null; resultBlob=null; editor.classList.add("hidden"); emptyState.classList.remove("hidden"); $("resultPlaceholder").querySelector("strong").textContent="Your cut-out appears here"; $("resultPlaceholder").querySelector("small").textContent="Clean edges. Transparent background."; toast("Workspace cleared."); });
document.querySelectorAll(".swatch").forEach(btn => btn.addEventListener("click", () => { document.querySelectorAll(".swatch").forEach(b=>b.classList.remove("active")); btn.classList.add("active"); $("resultStage").style.backgroundImage = btn.dataset.bg==="transparent" ? "" : "none"; $("resultStage").style.backgroundColor = btn.dataset.bg==="transparent" ? "" : btn.dataset.bg; }));
$("customColor").addEventListener("input", e => { document.querySelectorAll(".swatch").forEach(b=>b.classList.remove("active")); $("resultStage").style.backgroundImage="none"; $("resultStage").style.backgroundColor=e.target.value; });
$("themeToggle").addEventListener("click", () => { document.body.classList.toggle("dark"); $("themeToggle").textContent=document.body.classList.contains("dark")?"☀":"☾"; });
$("mobileMenu").addEventListener("click", () => { const nav=document.querySelector("nav"); const open=nav.style.display==="flex"; nav.style.cssText=open?"":"display:flex;position:absolute;top:65px;left:12px;right:12px;z-index:9;background:var(--surface);padding:20px;border:1px solid var(--line);border-radius:14px;flex-direction:column;gap:18px;box-shadow:var(--shadow)"; });
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="v" && !["INPUT","TEXTAREA"].includes(document.activeElement.tagName)) { /* native paste event handles the image */ } });
