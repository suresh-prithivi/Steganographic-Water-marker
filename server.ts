import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const app = express();
const PORT = 3000;

// Middleware for parsing JSON with large payload limits for audio/image base64
app.use(express.json({ limit: '50mb' }));

// Helper to get GoogleGenAI client lazily
function getGenAI() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is missing.');
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * 1. Gemini Multi-Turn Steganography Chatbot Assistant API
 */
app.post('/api/gemini/chat', async (req, res) => {
  try {
    const { messages, useThinking } = req.body;
    const ai = getGenAI();

    // Select model based on thinking mode request
    const modelName = useThinking ? 'gemini-3.1-pro-preview' : 'gemini-3.5-flash';

    const systemInstruction = `You are AudioSeal SteganoAI, an expert AI assistant specializing in audio steganography, digital watermarking, cryptographic protection, signal processing, and audio forensic analysis.
Your primary owner is Kondrati Suresh (kondratisuresh68@gmail.com).
Provide crisp, technical yet accessible answers, explain LSB bit-planes, SNR (Signal-to-Noise Ratio), Reed-Solomon redundancy, and audio encoding best practices.`;

    const contents = (messages || []).map((msg: { role: string; content: string }) => ({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }],
    }));

    const config: Record<string, any> = {
      systemInstruction,
    };

    if (useThinking) {
      config.thinkingConfig = {
        thinkingLevel: 'HIGH',
      };
      // Do NOT set maxOutputTokens when thinkingLevel is HIGH as per instructions
    }

    const response = await ai.models.generateContent({
      model: modelName,
      contents,
      config,
    });

    res.json({
      reply: response.text || 'No text output returned.',
      modelUsed: modelName,
    });
  } catch (err: any) {
    console.error('Error in /api/gemini/chat:', err);
    res.status(500).json({ error: err.message || 'Failed to generate chat response' });
  }
});

/**
 * 2. Gemini Audio Transcription API
 */
app.post('/api/gemini/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: 'Missing audioBase64 string' });
    }

    const ai = getGenAI();
    const modelName = 'gemini-3.5-flash';

    const audioPart = {
      inlineData: {
        data: audioBase64,
        mimeType: mimeType || 'audio/wav',
      },
    };

    const promptText = `Transcribe this audio recording verbatim. Provide a clean, formatted text transcript along with a concise 2-sentence summary of the spoken audio content. If the audio contains hidden noise or steganographic tones, note them as well.`;

    const response = await ai.models.generateContent({
      model: modelName,
      contents: [promptText, audioPart],
    });

    res.json({
      transcript: response.text || 'Transcription failed to produce output.',
      modelUsed: modelName,
    });
  } catch (err: any) {
    console.error('Error in /api/gemini/transcribe:', err);
    res.status(500).json({ error: err.message || 'Failed to transcribe audio' });
  }
});

/**
 * 3. Gemini High-Quality Image Generation API
 */
app.post('/api/gemini/generate-image', async (req, res) => {
  try {
    const { prompt, resolution } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const ai = getGenAI();
    // Using model gemini-3-pro-image-preview as requested for high quality images
    const modelName = 'gemini-3-pro-image-preview';

    // Map requested resolution: 1K, 2K, 4K to image size parameters or prompt context
    let resPromptModifier = '';
    if (resolution === '4K') {
      resPromptModifier = ', 4K ultra high definition, crisp details, studio lighting';
    } else if (resolution === '2K') {
      resPromptModifier = ', 2K high definition, sharp focus';
    } else {
      resPromptModifier = ', 1K standard HD display quality';
    }

    const fullPrompt = `${prompt}${resPromptModifier}`;

    const response = await ai.models.generateImages({
      model: modelName,
      prompt: fullPrompt,
      config: {
        numberOfImages: 1,
        outputMimeType: 'image/jpeg',
        aspectRatio: '1:1',
      },
    });

    const generatedImg = response.generatedImages?.[0];
    if (!generatedImg || !generatedImg.image?.imageBytes) {
      throw new Error('Image generation did not return image bytes.');
    }

    const imageBase64 = `data:image/jpeg;base64,${generatedImg.image.imageBytes}`;

    res.json({
      imageUrl: imageBase64,
      resolution: resolution || '1K',
      prompt: fullPrompt,
    });
  } catch (err: any) {
    console.error('Error in /api/gemini/generate-image:', err);
    res.status(500).json({ error: err.message || 'Failed to generate image' });
  }
});

/**
 * Start Express + Vite Server
 */
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
