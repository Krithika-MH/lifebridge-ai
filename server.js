import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import multer from "multer";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import { fileURLToPath } from "url";
import rateLimit from "express-rate-limit";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000, 
  max: 20,
  message: { error: "Too many requests, please try again later.", code: 429 }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("audio/") || file.mimetype.startsWith("image/") || file.mimetype.startsWith("video/")) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file type. Only audio and images are allowed."));
    }
  }
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const MODEL_NAME = "gemini-2.0-flash"; 

const SYSTEM_PROMPT = `You are LifeBridge AI, an emergency medical triage assistant. 
Analyze ALL provided inputs (audio transcription if audio provided, 
image content if image provided, and any text). 
Extract every possible detail from messy, chaotic, panicked inputs.

MESSY INPUT HANDLING: Even if the audio is unclear, image is blurry, 
or text is incoherent — extract maximum information. 
Make educated inferences. Flag uncertainties.

MEDICATION IDENTIFICATION: If any medication bottle, pill, or package 
is visible in images, identify the medication name, dosage if visible, 
and any relevant warnings.

RESPOND ONLY IN THIS EXACT JSON FORMAT (no markdown, no backticks):
{
  "patient": {
    "estimated_age": "number or range as string or unknown",
    "gender": "male or female or unknown",
    "description": "brief physical description if visible"
  },
  "inputQuality": {
    "audioClarity": "clear or muffled or noisy or not_provided",
    "imageClarity": "clear or blurry or dark or not_provided",
    "textCoherence": "coherent or fragmented or not_provided",
    "overallConfidence": "HIGH or MEDIUM or LOW"
  },
  "identifiedMedications": [
    {"name": "string", "dosage": "string or unknown", "concern": "string or none"}
  ],
  "symptoms": ["symptom1", "symptom2"],
  "possibleConditions": [
    {"condition": "string", "probability": "HIGH or MEDIUM or LOW", "reasoning": "string"}
  ],
  "riskLevel": "LOW or MODERATE or HIGH or CRITICAL",
  "riskJustification": "detailed explanation",
  "immediateSteps": ["Step 1...", "Step 2...", "Step 3..."],
  "doNotDo": ["warning1", "warning2"],
  "callEmergency": true,
  "emergencyNumber": "112",
  "calmMessage": "A calm reassuring sentence for the distressed person",
  "familyAlertMessage": "Concise SMS-ready message for family",
  "paramedicsNote": "Technical medical summary for paramedics",
  "aiConfidenceStatement": "Honest statement about AI confidence and limitations",
  "followUpActions": ["action1", "action2"],
  "incidentId": "will be set by server"
}`;

async function callGeminiWithRetry(model, contents, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await model.generateContent(contents);
      return result;
    } catch (error) {
      const isRateLimit = error.message?.includes('429') || 
                          error.message?.includes('quota') ||
                          error.message?.includes('rate');
      if (isRateLimit && attempt < maxRetries) {
        const waitMs = attempt * 4000;
        console.log(`Rate limited. Waiting ${waitMs}ms before retry ${attempt + 1}...`);
        await new Promise(resolve => setTimeout(resolve, waitMs));
        continue;
      }
      throw error;
    }
  }
}

app.get("/api/health", (req, res) => res.json({ status: "ok", model: MODEL_NAME }));

app.get("/api/config", (req, res) => res.json({ mapsKey: process.env.MAPS_API_KEY || null }));

app.post("/api/tts", apiLimiter, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: "Missing text", code: 400 });
    const url = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${process.env.GEMINI_API_KEY}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "en-US", name: "en-US-Neural2-F" },
        audioConfig: { audioEncoding: "MP3", speakingRate: 0.85 }
      })
    });
    if (!response.ok) return res.status(200).json({ error: "tts_unavailable" });
    const data = await response.json();
    return res.json({ audioContent: data.audioContent });
  } catch (err) {
    return res.status(200).json({ error: "tts_unavailable" });
  }
});

const cpUpload = upload.fields([{ name: 'audio', maxCount: 1 }, { name: 'image', maxCount: 1 }]);

app.post("/api/analyze", apiLimiter, cpUpload, async (req, res) => {
  try {
    const textDesc = req.body.text ? req.body.text.trim().substring(0, 2000) : "";
    const audioFile = req.files?.['audio']?.[0];
    const imageFile = req.files?.['image']?.[0];

    if (!textDesc && !audioFile && !imageFile) {
      return res.status(400).json({ error: "No input provided.", code: 400 });
    }

    const parts = [];
    if (imageFile) {
      parts.push({ inlineData: { mimeType: imageFile.mimetype, data: imageFile.buffer.toString("base64") } });
    }
    if (audioFile) {
      let mime = audioFile.mimetype;
      if (mime.includes(";")) mime = mime.split(";")[0];
      parts.push({ inlineData: { mimeType: mime, data: audioFile.buffer.toString("base64") } });
    }
    if (textDesc) parts.push({ text: textDesc });
    parts.push({ text: "Respond ONLY in the exact JSON format requested, no markdown fences." });

    const model = genAI.getGenerativeModel({
      model: MODEL_NAME,
      systemInstruction: SYSTEM_PROMPT,
      generationConfig: { temperature: 0.1, maxOutputTokens: 2048 },
      safetySettings: [
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' }
      ]
    });

    let result = await callGeminiWithRetry(model, parts);
    let rawResponse = result.response.text();

    function lenientParse(str) {
      let cleaned = str.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
      cleaned = cleaned.replace(/,(\s*[}\]])/g, '$1'); // trailing commas
      try {
        return JSON.parse(cleaned);
      } catch (e) {
        if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) {
          return { error: "Failed to parse JSON, received plain text", raw: cleaned };
        }
        throw e;
      }
    }

    let triageData;
    try {
      triageData = lenientParse(rawResponse);
    } catch (err) {
      parts.push({ text: "The previous response was not valid JSON. You MUST respond ONLY in valid JSON. No other text." });
      result = await callGeminiWithRetry(model, parts, 1);
      triageData = lenientParse(result.response.text());
    }

    triageData.incidentId = uuidv4();
    triageData.timestamp = new Date().toISOString();
    return res.json(triageData);
  } catch (error) {
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: "File exceeds 10MB limit.", code: 413 });
      return res.status(400).json({ error: `Upload error: ${error.message}`, code: 400 });
    }
    if (error.isQuota) return res.status(429).json({ error: error.message, code: 429 });
    return res.status(500).json({ error: error.message, code: 500 });
  }
});

app.use((err, req, res, next) => res.status(500).json({ error: "Internal error", code: 500 }));

app.listen(PORT, () => console.log(`LifeBridge AI running on port ${PORT} using ${MODEL_NAME}`));
