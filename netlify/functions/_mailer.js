// netlify/functions/_mailer.js - Shared Hostinger SMTP Transport & Email Helpers
const nodemailer = require('nodemailer');

function getSmtpFrom() {
  return (process.env.SMTP_USER || 'hello@vyaaptam.com').trim();
}

function createSmtpTransporter() {
  const host = (process.env.SMTP_HOST || 'smtp.hostinger.com').trim();
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = getSmtpFrom();
  const pass = process.env.SMTP_PASS || '';

  if (!pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
}

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderText(str = '', maxLen = 120) {
  return String(str || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

module.exports = {
  getSmtpFrom,
  createSmtpTransporter,
  escapeHtml,
  sanitizeHeaderText
};
