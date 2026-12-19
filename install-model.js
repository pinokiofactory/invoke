// Installs the default image-index embedding model through the InvokeAI API.
// install.js starts InvokeAI temporarily in single-user mode for this step.
const fs = require("fs");
const path = require("path");

const port = process.argv[2] || "9090";
const base = `http://127.0.0.1:${port}/api/v2/models`;
const source = "apple/DFN2B-CLIP-ViT-L-14-39B";
const name = "DFN2B-CLIP-ViT-L-14-39B";
const modelsDir = path.join(__dirname, "app", "models");
const weightPattern = /\.(bin|safetensors|ckpt|pt|pth|onnx|gguf)$/i;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The database keeps a record even when its files were deleted from disk.
// Only treat a model as installed when its folder and weights exist.
function hasModelFiles(model) {
  if (!model.path) return false;
  const dir = path.isAbsolute(model.path) ? model.path : path.join(modelsDir, model.path);
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).some((entry) => {
      if (!entry.isFile() || !weightPattern.test(entry.name)) return false;
      const stat = fs.statSync(path.join(dir, entry.name));
      return stat.size > 0;
    });
  } catch {
    return false;
  }
}

async function waitForServer() {
  console.log("Waiting for the temporary InvokeAI server...");
  const deadline = Date.now() + 10 * 60 * 1000;
  while (true) {
    try {
      const res = await fetch(`${base}/?model_type=clip_vision`);
      if (res.ok) return res.json();
    } catch {
      // Server is not ready yet.
    }
    if (Date.now() > deadline) {
      throw new Error("The temporary InvokeAI server did not start.");
    }
    await sleep(1000);
  }
}

async function main() {
  const data = await waitForServer();
  const matches = (data.models || []).filter((model) => model.source === source || model.name === name);

  if (matches.some(hasModelFiles)) {
    console.log(`Model ${source} is already installed.`);
    return;
  }

  // Remove records whose files are gone so the reinstall does not create duplicates.
  for (const stale of matches) {
    console.log(`Removing stale model record ${stale.key} (files missing).`);
    const del = await fetch(`${base}/i/${encodeURIComponent(stale.key)}`, { method: "DELETE" });
    if (!del.ok && del.status !== 404) {
      throw new Error(`Remove request failed: ${del.status} ${await del.text()}`);
    }
  }

  let install = await fetch(`${base}/install?source=${encodeURIComponent(source)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (install.status === 409) {
    console.log(`Model ${source} is already installed.`);
    return;
  }
  if (!install.ok) {
    throw new Error(`Install request failed: ${install.status} ${await install.text()}`);
  }

  let job = await install.json();
  let lastKey = "";
  while (true) {
    const percent = job.total_bytes ? Math.floor((job.bytes / job.total_bytes) * 100) : null;
    const key = `${job.status}:${percent === null ? "" : Math.floor(percent / 5)}`;
    if (key !== lastKey) {
      lastKey = key;
      const progress = percent === null ? "" : ` (${percent}%)`;
      console.log(`Model ${source}: ${job.status}${progress}`);
    }
    if (job.status === "completed") {
      console.log(`Model ${source} installed.`);
      return;
    }
    if (job.status === "error" || job.status === "cancelled") {
      throw new Error(job.error_reason || job.error || `Model install ${job.status}.`);
    }
    await sleep(3000);
    const poll = await fetch(`${base}/install/${job.id}`);
    if (!poll.ok) {
      throw new Error(`Status request failed: ${poll.status} ${await poll.text()}`);
    }
    job = await poll.json();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
