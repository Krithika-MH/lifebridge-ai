import { GoogleGenerativeAI } from "@google/generative-ai";
import "dotenv/config";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function listModels() {
  const fetch = globalThis.fetch;
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY}`;
  const response = await fetch(url);
  const data = await response.json();
  const flashModels = data.models.filter(m => m.name.includes('flash'));
  console.log("Available flash models:");
  flashModels.forEach(m => console.log(m.name));
}

listModels();
