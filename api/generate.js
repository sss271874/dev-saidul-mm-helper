const outputSchema = {
  type: "object",
  properties: {
    area: { type: "string" },
    listingName: { type: "string" },
    businessSince: { type: "string" },
    address: { type: "string" },
    categories: { type: "array", items: { type: "string" } },
    phoneNumber: { type: "string" },
    services: { type: "array", items: { type: "string" } },
    facilities: { type: "array", items: { type: "string" } },
    paymentMethods: { type: "string" },
    openingHours: { type: "string" }
  },
  additionalProperties: false,
  required: ["area", "listingName", "businessSince", "address", "categories", "phoneNumber", "services", "facilities", "paymentMethods", "openingHours"]
};

// Auto switch: উপর থেকে নিচে একটার পর একটা free model try করবে।
// OPENROUTER_MODELS না দিলে (বা "auto" দিলে) list নিজে থেকেই তৈরি হবে।
const DEFAULT_MODELS = [
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  "openrouter/free" // শেষ backup: OpenRouter নিজে একটা free model বেছে নেয়
];

const PER_MODEL_TIMEOUT = 25000;
const TOTAL_TIMEOUT = 55000;
export const maxDuration = 60;

function checkBlobUrl(fileUrl) {
  const url = new URL(fileUrl);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".public.blob.vercel-storage.com")) {
    throw new Error("Invalid cloud file URL.");
  }
  return url.href;
}

function toContent(part) {
  if (part?.text && typeof part.text === "string") {
    return { type: "text", text: part.text };
  }
  let source, mimeType;
  if (part?.cloudFile?.url && part?.cloudFile?.mimeType) {
    source = checkBlobUrl(part.cloudFile.url);
    mimeType = part.cloudFile.mimeType;
  } else if (part?.inlineData?.data && part?.inlineData?.mimeType) {
    mimeType = part.inlineData.mimeType;
    source = `data:${mimeType};base64,${part.inlineData.data}`;
  } else {
    throw new Error("Unsupported input part.");
  }
  if (mimeType === "application/pdf") {
    return { type: "file", file: { filename: "upload.pdf", file_data: source } };
  }
  if (["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    return { type: "image_url", image_url: { url: source } };
  }
  throw new Error(`Unsupported file type: ${mimeType}`);
}

function parseJson(text) {
  const start = text?.indexOf("{") ?? -1;
  const end = text?.lastIndexOf("}") ?? -1;
  if (start < 0 || end < start) throw new Error("JSON পাওয়া যায়নি");
  const data = JSON.parse(text.slice(start, end + 1));
  const missing = outputSchema.required.filter((key) => !(key in data));
  if (missing.length) throw new Error(`Missing fields: ${missing.join(", ")}`);
  return data;
}

async function askModel(model, content, hasPdf, timeout) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        {
          role: "system",
          content: `Reply with ONLY one JSON object, no markdown. It must match this JSON schema: ${JSON.stringify(outputSchema)}`
        },
        { role: "user", content }
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "listing", strict: true, schema: outputSchema }
      },
      ...(hasPdf && { plugins: [{ id: "file-parser", pdf: { engine: "cloudflare-ai" } }] })
    })
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) {
    const error = new Error(result.error?.message || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return parseJson(result.choices?.[0]?.message?.content);
}

// OpenRouter থেকে এখনকার free model-এর list আনে (ছবি পড়তে ও JSON দিতে পারে এমন)।
// list আনা না গেলে উপরের DEFAULT_MODELS ব্যবহার হবে।
async function getAutoModels() {
  try {
    const response = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return DEFAULT_MODELS;
    const { data } = await response.json();
    const found = data
      .filter((m) =>
        m.id.endsWith(":free") &&
        m.architecture?.input_modalities?.includes("image") &&
        m.architecture?.output_modalities?.includes("text") &&
        m.supported_parameters?.some((p) => p === "response_format" || p === "structured_outputs"))
      .map((m) => m.id);
    if (!found.length) return DEFAULT_MODELS;
    // পরিচিত ভালো model আগে, তারপর নতুনগুলো
    const preferred = DEFAULT_MODELS.filter((id) => found.includes(id));
    const others = found.filter((id) => !preferred.includes(id));
    return [...preferred, ...others].slice(0, 4).concat("openrouter/free");
  } catch {
    return DEFAULT_MODELS;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(500).json({ error: "Vercel Environment Variables-এ OPENROUTER_API_KEY সেট করা হয়নি।" });
  }

  let content;
  try {
    const { parts } = req.body || {};
    if (!Array.isArray(parts) || parts.length === 0 || parts.length > 35) {
      return res.status(400).json({ error: "Invalid input. Picture/Document/Prompt দিন।" });
    }
    content = parts.map(toContent);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const hasPdf = content.some((item) => item.type === "file");
  const custom = (process.env.OPENROUTER_MODELS || "").split(",").map((m) => m.trim()).filter((m) => m && m !== "auto");
  const models = custom.length ? custom : await getAutoModels();
  const deadline = Date.now() + TOTAL_TIMEOUT;
  const failures = [];

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) break;
    try {
      const data = await askModel(model, content, hasPdf, Math.min(PER_MODEL_TIMEOUT, remaining));
      for (const [key, max] of [["categories", 5], ["services", 7], ["facilities", 7]]) {
        data[key] = Array.isArray(data[key]) ? data[key].slice(0, max) : [];
      }
      return res.status(200).json({ data, model });
    } catch (error) {
      console.warn(`${model} failed:`, error.message);
      failures.push(`${model}: ${error.message}`);
      if (error.status === 401) break; // key ভুল হলে অন্য model try করে লাভ নেই
    }
  }

  return res.status(502).json({ error: `সব free model fail করেছে। ${failures.join(" | ")}` });
}
