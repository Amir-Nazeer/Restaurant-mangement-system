import { Router } from 'express';

const router = Router();

// Twilio voice webhook: returns TwiML with Connect stream verb
router.post('/incoming', (req, res) => {
  const host = req.headers.host || 'localhost:5000';
  
  // Use wss:// for secure connections if running on ngrok/production, ws:// for localhost
  const protocol = host.includes('localhost') ? 'ws' : 'wss';
  const streamUrl = `${protocol}://${host}/media-stream`;
  
  console.log(`[Twilio Voice] Incoming call. Streaming to: ${streamUrl}`);
  
  res.type('text/xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Amy">Welcome to Bella Italia. Please wait while we connect you to our AI receptionist.</Say>
  <Connect>
    <Stream url="${streamUrl}" />
  </Connect>
</Response>`);
});

export default router;
