import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const RECIPIENT_EMAIL =
  process.env.NOTIFICATION_EMAIL || 'UnconditionalLoveMovement@yahoo.com';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeSingleLine(value: string, maxLen: number): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiline(value: string, maxLen: number): string {
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

interface JoinPayload {
  name: string;
  email: string;
  phone: string;
  city: string;
  note: string;
}

async function sendViaSmtp(payload: JoinPayload): Promise<boolean> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return false;

  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;
  const fromAddress = process.env.SMTP_FROM || user;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  const textBody = [
    'A new supporter has joined the Unconditional Love Movement.',
    '',
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone || 'Not provided'}`,
    `City / Neighborhood: ${payload.city || 'Not provided'}`,
    '',
    'Comment:',
    payload.note || '(No comment provided)',
    '',
    `Submitted: ${new Date().toISOString()}`,
  ].join('\n');

  await transporter.sendMail({
    from: fromAddress,
    to: RECIPIENT_EMAIL,
    replyTo: payload.email,
    subject: `New Member Joined: ${payload.name}`,
    text: textBody,
  });

  return true;
}

async function sendViaResend(payload: JoinPayload): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;

  const fromAddress =
    process.env.RESEND_FROM || 'Unconditional Love Movement <onboarding@resend.dev>';

  const textBody = [
    'A new supporter has joined the Unconditional Love Movement.',
    '',
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone || 'Not provided'}`,
    `City / Neighborhood: ${payload.city || 'Not provided'}`,
    '',
    'Comment:',
    payload.note || '(No comment provided)',
    '',
    `Submitted: ${new Date().toISOString()}`,
  ].join('\n');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [RECIPIENT_EMAIL],
      reply_to: payload.email,
      subject: `New Member Joined: ${payload.name}`,
      text: textBody,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Email API error (${response.status}): ${errText}`);
  }

  return true;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.post('/api/join', async (req: Request, res: Response) => {
    const raw = (req.body || {}) as Record<string, unknown>;
    const name = sanitizeSingleLine(String(raw.name ?? ''), 120);
    const email = sanitizeSingleLine(String(raw.email ?? ''), 180);
    const phone = sanitizeSingleLine(String(raw.phone ?? ''), 40);
    const city = sanitizeSingleLine(String(raw.city ?? ''), 120);
    const note = sanitizeMultiline(String(raw.note ?? ''), 2000);

    if (!name) {
      res.status(400).json({ ok: false, error: 'Name is required.' });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ ok: false, error: 'Valid email address is required.' });
      return;
    }

    const payload: JoinPayload = { name, email, phone, city, note };

    try {
      const sentSmtp = await sendViaSmtp(payload);
      if (sentSmtp) {
        res.json({ ok: true, sent: true });
        return;
      }

      const sentResend = await sendViaResend(payload);
      if (sentResend) {
        res.json({ ok: true, sent: true });
        return;
      }

      res.json({
        ok: true,
        sent: false,
        reason: 'email_not_configured',
        recipient: RECIPIENT_EMAIL,
      });
    } catch (error) {
      console.error('Failed to send join notification email:', error);
      res.status(502).json({
        ok: false,
        sent: false,
        error: 'Unable to send email right now. Please try again or use your email app.',
        recipient: RECIPIENT_EMAIL,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
