require("dns").setServers(["8.8.8.8", "1.1.1.1"]);
require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const os = require("os");
const http = require("http");
const https = require("https");
const selfsigned = require("selfsigned");
const QRCode = require("qrcode");

mongoose.set("bufferCommands", false);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const ADMIN_PIN = process.env.ADMIN_PIN || "1234";
const modelsDir = path.join(__dirname, "public", "models");
const uploadsDir = path.join(__dirname, "public", "uploads");
fs.mkdirSync(modelsDir, { recursive: true });
fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({ storage: multer.memoryStorage() });

let DEFAULT_DISHES = [
  { _id: "local-1", name: "Butter Chicken", price: 450, description: "Tender tandoor-kissed chicken in a velvety tomato-cream sauce.", imageUrl: "/uploads/butter_chicken.png", modelUrl: "/models/butter_chicken.glb" },
  { _id: "local-2", name: "Truffle Tagliatelle", price: 550, description: "Hand-rolled egg tagliatelle with parmesan cream and black truffle.", imageUrl: "/uploads/truffle_tagliatelle.png", modelUrl: "/models/truffle_tagliatelle.glb" },
  { _id: "local-3", name: "Italian Pizza Margherita", price: 420, description: "Wood-fired Neapolitan pizza with San Marzano tomatoes and mozzarella.", imageUrl: "/uploads/pizza_margherita.png", modelUrl: "/models/pizza_margherita.glb" },
  { _id: "local-4", name: "Classic Burger", price: 350, description: "Juicy beef patty with melted cheddar on a toasted brioche bun.", imageUrl: "/uploads/classic_burger.png", modelUrl: "/models/classic_burger.glb" },
  { _id: "local-5", name: "Sushi Platter", price: 750, description: "Chef's selection of 12 premium salmon, tuna, and nigiri pieces.", imageUrl: "/uploads/sushi_platter.png", modelUrl: "/models/sushi_platter.glb" },
  { _id: "local-6", name: "Crispy Masala Dosa", price: 220, description: "Crispy golden crepe stuffed with spiced potato masala and chutney.", imageUrl: "/uploads/masala_dosa.png", modelUrl: "/models/masala_dosa.glb" }
];

function getLocalIP() {
  const nets = os.networkInterfaces();
  let fallback = "127.0.0.1";
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) {
        if (/wi-?fi|wlan|wireless/i.test(name)) return net.address;
        fallback = net.address;
      }
    }
  }
  return fallback;
}

function requireAdmin(req, res, next) {
  const pin = req.headers["x-admin-pin"];
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: "Unauthorized: Invalid Restaurant Admin PIN." });
  }
  next();
}

const DishSchema = new mongoose.Schema({
  name: String,
  price: Number,
  description: String,
  imageUrl: String,
  modelUrl: String,
});
const Dish = mongoose.models.SimpleDish || mongoose.model("SimpleDish", DishSchema);

if (process.env.MONGODB_URI) {
  mongoose
    .connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
    .then(async () => {
      console.log("Connected to MongoDB!");
      if ((await Dish.countDocuments()) === 0) {
        await Dish.insertMany(DEFAULT_DISHES.map(({ _id, ...rest }) => rest));
        console.log("Seeded 6 classic dishes!");
      }
    })
    .catch((err) => {
      console.error("MongoDB Unreachable -> Running in Local Fallback Mode.");
      console.error("Reason:", err.message);
    });
} else {
  console.warn("MONGODB_URI missing in .env -> Running in Local Fallback Mode.");
}

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.post("/api/admin/login", (req, res) => {
  const { pin } = req.body || {};
  if (pin === ADMIN_PIN) return res.json({ ok: true });
  res.status(401).json({ error: "Incorrect Admin PIN" });
});

app.get("/api/qr", async (req, res) => {
  try {
    const ip = getLocalIP();
    const url = `https://${ip}:4443`;
    const qrDataUrl = await QRCode.toDataURL(url, { width: 260, margin: 2 });
    res.json({ url, ip, qrDataUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/models", (req, res) => {
  const files = fs.readdirSync(modelsDir).filter((f) => f.toLowerCase().endsWith(".glb"));
  res.json(files);
});

app.get("/api/dishes", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.json(DEFAULT_DISHES);
    }
    const dishes = await Dish.find().sort({ _id: -1 }).maxTimeMS(4000);
    res.json(dishes.length ? dishes : DEFAULT_DISHES);
  } catch (err) {
    res.json(DEFAULT_DISHES);
  }
});

async function connectWithRetry(Client, space, opts, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await Client.connect(space, opts); }
    catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 5000)); }
  }
  throw lastErr;
}

async function generate3DFromImage(imageBuffer, mimeType) {
  const { Client } = await import("@gradio/client");
  const token = process.env.HF_TOKEN && process.env.HF_TOKEN.startsWith("hf_") ? process.env.HF_TOKEN : undefined;
  const imageBlob = new Blob([imageBuffer], { type: mimeType || "image/png" });

  const c = await connectWithRetry(Client, "TencentARC/InstantMesh", token ? { hf_token: token } : {});
  const api = await c.view_api();

  const prepEp = api.named_endpoints["/preprocess"];
  const prepParam = prepEp?.parameters?.[0]?.parameter_name || "input_image";
  const prepPayload = { [prepParam]: imageBlob };
  if (prepEp?.parameters?.some((p) => p.parameter_name === "do_remove_background")) {
    prepPayload.do_remove_background = true;
  }
  const prep = await c.predict("/preprocess", prepPayload);

  const mvsEp = api.named_endpoints["/generate_mvs"];
  const mvsParam = mvsEp?.parameters?.[0]?.parameter_name || "input_image";
  const mvsPayload = { [mvsParam]: prep.data[0] };
  if (mvsEp?.parameters?.some((p) => p.parameter_name === "sample_steps")) mvsPayload.sample_steps = 30;
  if (mvsEp?.parameters?.some((p) => p.parameter_name === "sample_seed")) mvsPayload.sample_seed = 42;
  await c.predict("/generate_mvs", mvsPayload);

  const mesh = await c.predict("/make3d", {});

  const out = mesh.data.find((d) => (typeof d === "string" ? d.endsWith(".glb") : d?.url?.endsWith(".glb"))) || mesh.data[1] || mesh.data[0];
  const glbRemoteUrl = typeof out === "string" ? out : out?.url;
  if (!glbRemoteUrl) throw new Error("InstantMesh did not return a .glb file");

  const glbResponse = await fetch(glbRemoteUrl, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
  if (!glbResponse.ok) throw new Error("Failed to download generated .glb");
  const glbBuffer = Buffer.from(await glbResponse.arrayBuffer());
  const fileName = `hf3d-${Date.now()}.glb`;
  fs.writeFileSync(path.join(modelsDir, fileName), glbBuffer);
  return `/models/${fileName}`;
}

app.post("/api/dishes", requireAdmin, upload.single("file"), async (req, res) => {
  try {
    const { name, price, description, existingModel } = req.body;
    const file = req.file;

    let savedModelUrl = existingModel ? `/models/${existingModel}` : "";
    let savedImageUrl = "";

    if (file) {
      const ext = path.extname(file.originalname).toLowerCase();
      if (ext === ".glb") {
        const fileName = `dish-${Date.now()}.glb`;
        fs.writeFileSync(path.join(modelsDir, fileName), file.buffer);
        savedModelUrl = `/models/${fileName}`;
      } else {
        const imgName = `img-${Date.now()}${ext || ".jpg"}`;
        fs.writeFileSync(path.join(uploadsDir, imgName), file.buffer);
        savedImageUrl = `/uploads/${imgName}`;

        console.log("Generating 3D .glb from 2D image via Hugging Face InstantMesh...");
        savedModelUrl = await generate3DFromImage(file.buffer, file.mimetype);
        console.log("Generated 3D model:", savedModelUrl);
      }
    }

    if (!savedModelUrl) {
      return res.status(400).json({ error: "Upload a 2D dish photo or select a .glb file." });
    }

    const payload = {
      name: name || "Moroccan Dish",
      price: Number(price) || 100,
      description: description || "",
      imageUrl: savedImageUrl,
      modelUrl: savedModelUrl,
    };

    if (mongoose.connection.readyState === 1) {
      const dish = await Dish.create(payload);
      return res.json({ dish });
    }

    const localDish = { _id: `local-${Date.now()}`, ...payload };
    DEFAULT_DISHES.unshift(localDish);
    res.json({ dish: localDish });
  } catch (err) {
    console.error("3D Generation Error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/dishes/:id", requireAdmin, async (req, res) => {
  try {
    const { name, price, description } = req.body;
    if (mongoose.connection.readyState === 1 && !req.params.id.startsWith("local-")) {
      const dish = await Dish.findByIdAndUpdate(
        req.params.id,
        { name, price: Number(price) || 0, description },
        { new: true }
      );
      return res.json({ dish });
    }
    const idx = DEFAULT_DISHES.findIndex((d) => d._id === req.params.id);
    if (idx !== -1) {
      DEFAULT_DISHES[idx] = { ...DEFAULT_DISHES[idx], name, price: Number(price) || 0, description };
      return res.json({ dish: DEFAULT_DISHES[idx] });
    }
    res.status(404).json({ error: "Dish not found" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/dishes/:id", requireAdmin, async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1 && !req.params.id.startsWith("local-")) {
      await Dish.findByIdAndDelete(req.params.id);
      return res.json({ success: true });
    }
    DEFAULT_DISHES = DEFAULT_DISHES.filter((d) => d._id !== req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

(async () => {
  const localIP = getLocalIP();
  const attrs = [{ name: "commonName", value: localIP }];
  let pems;
  try {
    pems = await selfsigned.generate(attrs, {
      keySize: 2048,
      algorithm: "sha256",
      days: 365,
      extensions: [
        {
          name: "subjectAltName",
          altNames: [
            { type: 7, ip: localIP },
            { type: 7, ip: "127.0.0.1" },
            { type: 2, value: "localhost" },
          ],
        },
      ],
    });
  } catch (e) {
    pems = await selfsigned.generate(attrs, { keySize: 2048, days: 365 });
  }

  http.createServer(app).listen(4000, "0.0.0.0", () => {
    console.log(`Client Menu (PC):   http://localhost:4000`);
    console.log(`Restaurant Admin:   http://localhost:4000/admin  (PIN: ${ADMIN_PIN})`);
  });

  https.createServer({ key: pems.private, cert: pems.cert }, app).listen(4443, "0.0.0.0", () => {
    console.log(`Client Mobile AR:   https://${localIP}:4443`);
    console.log(`Admin Mobile:       https://${localIP}:4443/admin`);
  });
})();
