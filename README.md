# LifeBridge AI

**LifeBridge AI** is a production-grade, multimodal emergency triage web application. Built for the **PromptWars Hackathon** at Google, it targets the Health & Emergency Response vertical.

This tool aims to act as a bridge between a chaotic emergency and professional medical responders by immediately analyzing chaotic audiovisual inputs alongside text and outputting a highly structured, prioritized medical triage response.

## Architecture

- **Backend:** Node.js, Express, Multer (in-memory uploads), Helmet (security), Express Rate Limit.
- **Frontend:** Single HTML page with Vanilla JS and inline CSS. Fully responsive design built with Tailwind via CDN.
- **AI Integration:** Google Gemini 1.5 Flash (vision, audio, text multimodal reasoning) and Google Cloud Text-to-Speech (TTS) via REST API.

*Assumption / Choice:* We chose **gemini-1.5-flash** over **Pro** as it allows 15 RPM on the free tier, which is critical for a smooth hackathon demo, compared to Pro's 2 RPM limit.

## Setup Instructions

Ensure you have Node.js installed on your machine.

1. Clone or copy the repository.
2. Navigate to the project folder.
3. Keep the `.env` file as is, or use `.env.example` to create your own:
   \`\`\`
   GEMINI_API_KEY=your_gemini_api_key_here
   PORT=3000
   NODE_ENV=development
   \`\`\`
4. Install dependencies:
   \`\`\`powershell
   npm install
   \`\`\`
5. Start the server:
   \`\`\`powershell
   npm run dev
   \`\`\`
6. Open your browser and go to \`http://localhost:3000\`.

## Features

- **Multimodal Inputs:** Describe an emergency via voice (microphone), upload audio, upload/drag-and-drop imagery, or type messy text.
- **Live Voice-to-Text:** Live transcriptions utilizing the `SpeechRecognition` API.
- **Voice Recording:** Records audio via the `MediaRecorder` API directly from the browser. 
- **TTS Callbacks:** Generates a calm, synthesized audio message for the user using Google Cloud TTS.
- **Intelligent Structured Output:** Analyzes symptoms, flags contraindications, identifies medications in imagery, outputs confidence, estimates patient demographics, and formulates steps.
- **Offline History:** Keeps your incident history stored inside the browser's `localStorage`.
- **Paramedic PDF Generation:** Easy download of the structured report for arriving EMTs.
