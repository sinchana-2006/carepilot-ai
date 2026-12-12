import express from 'express';

/**
 * Pluggable TTS router:
 * - If SARVAM_API_KEY is configured, synthesizes speech via Sarvam Bulbul TTS API.
 * - Otherwise informs the client to use browser speechSynthesis (zero-latency sentence streaming).
 */
export function createTtsRouter(): express.Router {
  const router = express.Router();

  router.get('/provider', (_req, res) => {
    const hasSarvam = Boolean(process.env.SARVAM_API_KEY && process.env.SARVAM_API_KEY.trim().length > 0);
    res.json({
      provider: hasSarvam ? 'sarvam_bulbul' : 'browser_speech_synthesis',
      sarvam_configured: hasSarvam,
    });
  });

  router.post('/', async (req, res) => {
    const { text, lang = 'en-IN' } = req.body || {};
    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'text is required' });
      return;
    }

    const sarvamKey = process.env.SARVAM_API_KEY?.trim();
    if (!sarvamKey) {
      res.json({
        provider: 'browser_speech_synthesis',
        audio_base64: null,
      });
      return;
    }

    try {
      const targetLangCode = /[\u0900-\u097F]/.test(text) || lang === 'hi' || lang === 'hi-IN' ? 'hi-IN' : 'en-IN';
      const upstream = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': sarvamKey,
        },
        body: JSON.stringify({
          inputs: [text.slice(0, 480)],
          target_language_code: targetLangCode,
          speaker: 'meera',
          model: 'bulbul:v1',
          enable_preprocessing: true,
        }),
      });

      if (!upstream.ok) {
        res.json({
          provider: 'browser_speech_synthesis',
          audio_base64: null,
          warning: `Sarvam TTS returned ${upstream.status}; falling back to browser speechSynthesis`,
        });
        return;
      }

      const data = (await upstream.json()) as { audios?: string[] };
      const audioBase64 = data.audios?.[0] || null;
      res.json({
        provider: audioBase64 ? 'sarvam_bulbul' : 'browser_speech_synthesis',
        audio_base64: audioBase64,
        mime_type: 'audio/wav',
      });
    } catch {
      res.json({
        provider: 'browser_speech_synthesis',
        audio_base64: null,
      });
    }
  });

  return router;
}
