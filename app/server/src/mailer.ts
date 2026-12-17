import nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport/index.js';
import type { SmtpOptions } from './config.js';

export type SendCode = (to: string, code: string, language: 'nl' | 'en') => Promise<void>;

export function transportOptions(smtp: SmtpOptions): SMTPTransport.Options {
  const options: SMTPTransport.Options = {
    host: smtp.host,
    port: smtp.port,
    secure: smtp.security === 'tls',
    requireTLS: smtp.security === 'starttls',
  };
  if (smtp.username !== undefined) {
    options.auth = { user: smtp.username, pass: smtp.password ?? '' };
  }
  return options;
}

const copy = {
  nl: {
    subject: 'Je Kaleido-aanmeldcode',
    heading: 'Je aanmeldcode',
    intro: 'Vul deze code in om je aan te melden bij Kaleido.',
    validity: 'De code is 10 minuten geldig.',
    open: 'Open Kaleido',
    ignore: 'Heb je deze code niet aangevraagd? Dan kun je deze e-mail gewoon negeren.',
  },
  en: {
    subject: 'Your Kaleido sign-in code',
    heading: 'Your sign-in code',
    intro: 'Enter this code to sign in to Kaleido.',
    validity: 'This code is valid for 10 minutes.',
    open: 'Open Kaleido',
    ignore: "Didn't request this code? You can safely ignore this email.",
  },
};

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => entities[char] ?? char);

// The mockup's app icon as table cells, so it shows without loading images.
const tiles = [
  ['#8ED8C4', '#8ED8C4', '#FBE2A0'],
  ['#FBE2A0', '#F096B0', '#8ED8C4'],
  ['#8ED8C4', '#FBE2A0', ''],
];
const brandMark = `<table role="presentation" cellpadding="0" cellspacing="0" style="background:#4F46B5;border-radius:12px;padding:7px;border-collapse:separate">${tiles
  .map(
    (row) =>
      `<tr>${row
        .map((colour) =>
          colour === ''
            ? '<td style="padding:2px"><div style="width:8px;height:8px;border:2px solid #FFFFFF;border-radius:4px"></div></td>'
            : `<td style="padding:2px"><div style="width:12px;height:12px;background:${colour};border-radius:4px"></div></td>`,
        )
        .join('')}</tr>`,
  )
  .join('')}</table>`;

export function codeMessage(
  code: string,
  language: 'nl' | 'en',
  publicUrl: URL,
): { subject: string; text: string; html: string } {
  const t = copy[language];
  const link = escape(publicUrl.href);
  const font = "font-family:Nunito,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html lang="${language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${t.subject}</title></head>
<body style="margin:0;padding:0;background:#F3F1FA">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F1FA;${font}">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px">
<tr><td style="padding:0 4px 20px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td>${brandMark}</td><td style="padding-left:12px;font-size:20px;font-weight:800;color:#25223A">Kaleido</td></tr></table></td></tr>
<tr><td style="background:#FFFFFF;border-radius:24px;padding:32px 28px;box-shadow:0 10px 28px rgba(40,30,90,0.07)">
<h1 style="margin:0 0 8px;font-size:24px;font-weight:800;color:#25223A">${t.heading}</h1>
<p style="margin:0 0 24px;font-size:16px;line-height:1.5;color:#625E7A">${t.intro}</p>
<div style="margin:0 0 12px;padding:18px 0;background:#EFEDFA;border-radius:16px;text-align:center;font-size:34px;font-weight:800;letter-spacing:10px;color:#4F46B5;font-family:'SF Mono',Menlo,Consolas,monospace">${escape(code)}</div>
<p style="margin:0 0 28px;font-size:14px;color:#625E7A;text-align:center">${t.validity}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><a href="${link}" style="display:inline-block;padding:14px 28px;background:#4F46B5;border-radius:999px;color:#FFFFFF;font-size:16px;font-weight:800;text-decoration:none">${t.open}</a></td></tr></table>
</td></tr>
<tr><td style="padding:20px 8px 0;font-size:13px;line-height:1.5;color:#625E7A;text-align:center">${t.ignore}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
  const text = `${t.heading}: ${code}\n\n${t.intro}\n${t.validity}\n\n${publicUrl.href}\n\n${t.ignore}\n`;
  return { subject: t.subject, text, html };
}
export function createMailer(smtp: SmtpOptions, publicUrl: URL): SendCode {
  const transport = nodemailer.createTransport(transportOptions(smtp));
  return async (to, code, language) => {
    await transport.sendMail({ from: smtp.from, to, ...codeMessage(code, language, publicUrl) });
  };
}
