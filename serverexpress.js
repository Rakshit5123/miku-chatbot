const path = require('path');
const express = require('express');
const cors = require('cors');
require('dotenv').config();
const app = express();

// Use global fetch or node-fetch
const fetchFn = global.fetch || ((...args) =>
  import('node-fetch').then(({ default: f }) => f(...args))
);

app.use(cors());
app.use(express.json());

const COHERE_API_KEY = process.env.COHERE_API_KEY;

if (!COHERE_API_KEY) {
  console.warn('[WARN] COHERE_API_KEY is not set. /api/assistant will fail until you set it.');
}

// Serve static frontend
app.use(express.static(path.join(__dirname)));

app.post('/api/assistant', async (req, res) => {
  try {
    const userText = (req.body && req.body.text) || '';
    if (!COHERE_API_KEY) {
      return res.status(500).json({ error: 'Server missing COHERE_API_KEY' });
    }
    
    // Put instruction directly in the message for Cohere
    const instruct = "Reply as Miku in a fun anime style, only 2 short friendly lines max, never write long explanations. ";
    const prompt = instruct + userText;
    
    const apiRes = await fetchFn('https://api.cohere.ai/v1/chat', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${COHERE_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: prompt
      })
    });
    const data = await apiRes.json();
    const answer = data.text || "Sorry, I didn't get that!";
    res.json({ answer });
  } catch (err) {
    console.error('Assistant error:', err);
    res.status(500).json({ error: 'Assistant service error' });
  }
});

// Browser TTS fallback (no external API needed)
app.post('/api/miku-tts', async (req, res) => {
  const { text } = req.body || {};
  // Return instruction for frontend to use browser TTS
  res.json({ 
    useBrowserTTS: true, 
    text: text || "Hello!",
    voice: "japanese"
  });
});

app.get(/^(?!\/api\/).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Assistant running at http://localhost:${PORT}`);
  console.log('Endpoints: /api/assistant (chat) and /api/miku-tts (voice)');
});
