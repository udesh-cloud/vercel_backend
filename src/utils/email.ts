import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

// Configure the transporter using SMTP variables from process.env
let transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST!,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: (Number(process.env.SMTP_PORT) === 465), // use true for port 465
  auth: {
    user: process.env.SMTP_USER!,
    pass: process.env.SMTP_PASS!,
  },
  // timeouts to avoid long blocking waits in production
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 10000,
});

// Verify transporter at startup and attempt a secure (465) fallback if the standard port times out
transporter.verify()
  .then(() => {
    console.log('SMTP transporter verified: ready to send messages');
  })
  .catch(async (err: any) => {
    console.error('SMTP transporter verification failed:', err);

    // If initial attempt failed and we're not already using port 465, try secure TLS on 465 as a fallback.
    const configuredPort = Number(process.env.SMTP_PORT) || 587;
    if (configuredPort !== 465) {
      try {
        const fallback = nodemailer.createTransport({
          host: process.env.SMTP_HOST!,
          port: 465,
          secure: true,
          auth: {
            user: process.env.SMTP_USER!,
            pass: process.env.SMTP_PASS!,
          },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 10000,
        });

        await fallback.verify();
        // Replace the transporter with the working secure fallback
        transporter = fallback;
        console.log('SMTP fallback succeeded: using secure port 465');
      } catch (fallbackErr: any) {
        console.error('SMTP fallback (465) also failed:', fallbackErr);
      }
    }
  });

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export const sendEmail = async ({
  to,
  subject,
  html,
  text,
}: SendEmailOptions) => {
  try {
    const info = await transporter.sendMail({
      from: process.env.EMAIL_FROM!,
      to,
      subject,
      html,
      text,
    });
    console.log("Email sent successfully:", info.messageId);
    return info;
  } catch (error: any) {
    // Log full error object (not just message) so Render logs include codes/timeouts
    console.error('❌ Email sending failed:', error);
    throw error;
  }
};

// Simple reusable HTML template renderer for transactional emails.
export const renderTemplate = (opts: { title?: string; preheader?: string; bodyHtml: string; buttonText?: string; buttonUrl?: string; footerHtml?: string }) => {
  const { title = 'HackOnX', preheader = '', bodyHtml, buttonText, buttonUrl, footerHtml = '' } = opts;
  const buttonHtml = buttonText && buttonUrl ? `
    <div style="text-align:center;margin:24px 0;">
      <a href="${buttonUrl}" style="background-color:#2563eb;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:600;">${buttonText}</a>
    </div>
  ` : '';

  return `
  <!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width,initial-scale=1" />
      <title>${title}</title>
    </head>
    <body style="font-family:Inter, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial; background:#f6f9fc; margin:0; padding:24px;">
      <div style="max-width:680px;margin:0 auto;background:#ffffff;padding:28px;border-radius:12px;box-shadow:0 6px 18px rgba(15,23,42,0.06);">
        <h2 style="margin:0 0 8px;color:#0f172a;font-size:20px">${title}</h2>
        ${preheader ? `<p style="margin:0 0 12px;color:#475569">${preheader}</p>` : ''}
        <div style="color:#0f172a;line-height:1.6">${bodyHtml}</div>
        ${buttonHtml}
        ${footerHtml ? `<div style="margin-top:20px;color:#64748b;font-size:13px">${footerHtml}</div>` : ''}
      </div>
      <div style="max-width:680px;margin:12px auto;color:#94a3b8;font-size:12px;text-align:center">If you did not request this, you can ignore this email.</div>
    </body>
  </html>
  `;
};

// Helper to send templated transactional emails
export const sendTemplateEmail = async (params: { to: string; subject: string; title?: string; preheader?: string; bodyHtml: string; buttonText?: string; buttonUrl?: string; footerHtml?: string; textFallback?: string }) => {
  const html = renderTemplate({ title: params.title, preheader: params.preheader, bodyHtml: params.bodyHtml, buttonText: params.buttonText, buttonUrl: params.buttonUrl, footerHtml: params.footerHtml });
  const text = params.textFallback || 'Please use the button in this email to complete the action.';
  return sendEmail({ to: params.to, subject: params.subject, html, text });
};
