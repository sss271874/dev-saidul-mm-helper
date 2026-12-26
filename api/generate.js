export const config = {
  maxDuration: 60
};

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "google/gemini-2.5-flash";

const outputSchema = {
  type: "object",
  properties: {
    area: {
      type: "string",
      description: "Neighborhood, locality, or area name where the business is located. Empty string if not found."
    },
    listingName: {
      type: "string",
      description: "Official business or listing name as shown in the files/text. Empty string if not found."
    },
    businessSince: {
      type: "string",
      description: "Year or date the business started (e.g., 2018 or Since 2015). Empty string if not found."
    },
    address: {
      type: "string",
      description: "Full street address including shop/floor/road/city if available. Empty string if not found."
    },
    categories: {
      type: "array",
      description: "3 to 5 concise, recommended business categories supported by the supplied evidence.",
      items: { type: "string" }
    },
    phoneNumber: {
      type: "string",
      description: "Phone/mobile number(s) explicitly found in the files/text. Empty string if not found."
    },
    services: {
      type: "array",
      description: "Up to 7 concise, specific services offered by the business.",
      items: { type: "string" }
    },
    facilities: {
      type: "array",
      description: "Up to 7 concise facilities or amenities explicitly mentioned or clearly visible (e.g., AC, Wi-Fi, Parking, Home Delivery).",
      items: { type: "string" }
    },
    paymentMethods: {
      type: "string",
      description: "Accepted payment methods (e.g., Cash, bKash, Nagad, Card) explicitly supported. Empty string if not found."
    },
    openingHours: {
      type: "string",
      description: "Opening and closing days/times explicitly supported. Empty string if not found."
    }
  },
  required: [
    "area",
    "listingName",
    "businessSince",
    "address",
    "categories",
    "phoneNumber",
    "services",
    "facilities",
    "paymentMethods",
    "openingHours"
  ],
  additionalProperties: false
};

const SYSTEM_INSTRUCTION = [
  "You are a careful business listing information extraction assistant.",
  "Analyze ALL supplied pictures, documents, extracted document text, and user instructions together.",
  "Extract ONLY facts supported by the supplied inputs. Never invent a phone number, address, year, service, facility, payment method, or opening hours.",
  "If a value is not visible or stated anywhere, return an empty string (or empty array for list fields).",
  "For categories, provide 3 to 5 concise recommended categories that accurately match the business evidence.",
  "For services and facilities, provide up to 7 concise, non-duplicate items each.",
  "Understand English, Bangla, and Banglish instructions cleanly.",
  "Return strictly valid JSON matching the required schema."
].join(" ");

const MAX_PARTS = 200;
const PROCESS_CONCURRENCY = 4;

function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function cleanArray(value, limit) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    const text = cleanString(item);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current], current);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => runWorker()
  );
  await Promise.all(workers);
  return results;
}

function extractMessageText(messageContent) {
  if (typeof messageContent === "string") {
    return messageContent;
  }
  if (Array.isArray(messageContent)) {
    return messageContent
      .map((item) => (typeof item?.text === "string" ? item.text : ""))
      .join("\n");
  }
  return "";
}

function parseJsonResponse(rawText) {
  const trimmed = String(rawText || "").trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  return JSON.parse(unfenced);
}

// Convert a temporary Vercel Blob reference into an OpenRouter content part.
// - text/plain blobs are downloaded and sent as inline text parts.
// - images are passed directly via their public Vercel Blob HTTPS URL.
// - PDFs are downloaded and sent as base64 data URLs via OpenRouter's `file` part.
async function processCloudFile(fileUrl, mimeType, fileName) {
  const url = new URL(fileUrl);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".public.blob.vercel-storage.com")) {
    throw new Error("Invalid cloud file URL.");
  }

  const normalizedMime = (mimeType || "application/octet-stream")
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (normalizedMime.startsWith("image/")) {
    return {
      type: "image_url",
      image_url: {
        url: url.toString()
      }
    };
  }

  const source = await fetch(url);
  if (!source.ok) {
    throw new Error(`Cloud file download failed (${source.status}).`);
  }

  const resolvedMime = (normalizedMime || source.headers.get("content-type") || "application/octet-stream")
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (resolvedMime === "text/plain") {
    const text = await source.text();
    if (!text.trim()) return null;
    const label = fileName ? `\nDOCUMENT: ${fileName}\n` : "\nDOCUMENT TEXT:\n";
    return { type: "text", text: label + text };
  }

  const bytes = Buffer.from(await source.arrayBuffer());
  if (!bytes.length) {
    throw new Error("Uploaded file is empty.");
  }

  const base64Data = bytes.toString("base64");
  const dataUrl = `data:${resolvedMime};base64,${base64Data}`;

  return {
    type: "file",
    file: {
      filename: fileName || "document.pdf",
      file_data: dataUrl
    }
  };
}

function getSiteOrigin(req) {
  if (process.env.OPENROUTER_SITE_URL) {
    return process.env.OPENROUTER_SITE_URL;
  }
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin.startsWith("http")) {
    return origin;
  }
  const host = req.headers?.host;
  if (typeof host === "string" && host) {
    return `https://${host}`;
  }
  return "";
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "Vercel Environment Variables-এ OPENROUTER_API_KEY সেট করা হয়নি।"
    });
  }

  try {
    const { parts: incoming } = req.body || {};
    if (!Array.isArray(incoming) || incoming.length === 0) {
      return res.status(400).json({
        error: "Invalid input. অন্তত একটি Picture, Document অথবা Prompt দিন।"
      });
    }
    if (incoming.length > MAX_PARTS) {
      return res.status(400).json({
        error: `একসাথে সর্বোচ্চ ${MAX_PARTS} টি item পাঠানো যাবে।`
      });
    }

    const resolved = await runWithConcurrency(incoming, PROCESS_CONCURRENCY, async (part) => {
      if (part?.text && typeof part.text === "string") {
        return part.text.trim() ? { type: "text", text: part.text } : null;
      }
      if (part?.cloudFile?.url && part?.cloudFile?.mimeType) {
        return await processCloudFile(
          part.cloudFile.url,
          part.cloudFile.mimeType,
          part.cloudFile.name
        );
      }
      if (part?.inlineData?.data && part?.inlineData?.mimeType) {
        const mime = part.inlineData.mimeType.split(";")[0].trim().toLowerCase();
        const dataUrl = `data:${mime};base64,${part.inlineData.data}`;
        if (mime.startsWith("image/")) {
          return {
            type: "image_url",
            image_url: { url: dataUrl }
          };
        }
        return {
          type: "file",
          file: {
            filename: part.inlineData.name || "document.pdf",
            file_data: dataUrl
          }
        };
      }
      throw new Error("Unsupported AI input part.");
    });

    const contentParts = resolved.filter(Boolean);
    if (!contentParts.length) {
      return res.status(400).json({
        error: "ফাইল বা Prompt থেকে কোনো valid তথ্য পাওয়া যায়নি।"
      });
    }

    const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
    const headers = {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "X-Title": process.env.OPENROUTER_APP_NAME || "Dev Saidul Mm Helper"
    };

    const siteOrigin = getSiteOrigin(req);
    if (siteOrigin) {
      headers["HTTP-Referer"] = siteOrigin;
    }

    const openRouterResponse = await fetch(OPENROUTER_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: "system", content: SYSTEM_INSTRUCTION },
          { role: "user", content: contentParts }
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "business_listing_extraction",
            strict: true,
            schema: outputSchema
          }
        }
      })
    });

    const responseText = await openRouterResponse.text();
    let payload = null;
    try {
      payload = responseText ? JSON.parse(responseText) : {};
    } catch {
      throw new Error(`OpenRouter returned invalid response (${openRouterResponse.status}).`);
    }

    if (!openRouterResponse.ok) {
      const message =
        payload?.error?.message ||
        payload?.error ||
        `OpenRouter request failed (${openRouterResponse.status}).`;
      throw new Error(typeof message === "string" ? message : JSON.stringify(message));
    }

    const text = extractMessageText(payload?.choices?.[0]?.message?.content);
    if (!text.trim()) {
      throw new Error("OpenRouter returned an empty response.");
    }

    const parsed = parseJsonResponse(text);
    const data = {
      area: cleanString(parsed.area),
      listingName: cleanString(parsed.listingName),
      businessSince: cleanString(parsed.businessSince),
      address: cleanString(parsed.address),
      categories: cleanArray(parsed.categories, 5),
      phoneNumber: cleanString(parsed.phoneNumber),
      services: cleanArray(parsed.services, 7),
      facilities: cleanArray(parsed.facilities, 7),
      paymentMethods: cleanString(parsed.paymentMethods),
      openingHours: cleanString(parsed.openingHours)
    };

    return res.status(200).json({ data });
  } catch (error) {
    console.error("OpenRouter API error:", error);
    return res.status(500).json({
      error: error.message || "OpenRouter থেকে তথ্য আনা যায়নি। API key, model এবং ফাইলের format পরীক্ষা করুন।"
    });
  }
}
