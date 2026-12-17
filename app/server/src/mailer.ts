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

export function codeMessage(
  code: string,
  language: 'nl' | 'en',
  publicUrl: URL,
): { subject: string; text: string } {
  return language === 'nl'
    ? {
        subject: 'Je Kaleido-aanmeldcode',
        text: `Je aanmeldcode voor Kaleido is ${code}.\n\nDeze code is 10 minuten geldig.\n\n${publicUrl.href}\n`,
      }
    : {
        subject: 'Your Kaleido sign-in code',
        text: `Your Kaleido sign-in code is ${code}.\n\nThis code is valid for 10 minutes.\n\n${publicUrl.href}\n`,
      };
}

export function createMailer(smtp: SmtpOptions, publicUrl: URL): SendCode {
  const transport = nodemailer.createTransport(transportOptions(smtp));
  return async (to, code, language) => {
    await transport.sendMail({ from: smtp.from, to, ...codeMessage(code, language, publicUrl) });
  };
}
