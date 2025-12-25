"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendTemplateEmail = exports.renderTemplate = exports.sendEmail = void 0;
const nodemailer_1 = __importDefault(require("nodemailer"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
// Configure the transporter using SMTP variables from .env
const transporter = nodemailer_1.default.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: false, // use true for port 465
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    },
});
const sendEmail = (_a) => __awaiter(void 0, [_a], void 0, function* ({ to, subject, html, text, }) {
    try {
        const info = yield transporter.sendMail({
            from: process.env.EMAIL_FROM,
            to,
            subject,
            html,
            text,
        });
        console.log("Email sent successfully:", info.messageId);
        return info;
    }
    catch (error) {
        console.error("❌ Email sending failed:", error.message);
        throw error;
    }
});
exports.sendEmail = sendEmail;
// Simple reusable HTML template renderer for transactional emails.
const renderTemplate = (opts) => {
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
exports.renderTemplate = renderTemplate;
// Helper to send templated transactional emails
const sendTemplateEmail = (params) => __awaiter(void 0, void 0, void 0, function* () {
    const html = (0, exports.renderTemplate)({ title: params.title, preheader: params.preheader, bodyHtml: params.bodyHtml, buttonText: params.buttonText, buttonUrl: params.buttonUrl, footerHtml: params.footerHtml });
    const text = params.textFallback || 'Please use the button in this email to complete the action.';
    return (0, exports.sendEmail)({ to: params.to, subject: params.subject, html, text });
});
exports.sendTemplateEmail = sendTemplateEmail;
