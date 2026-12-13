/**
 * ASTRA 2027: Google Sheets backup (ADD-ONLY).
 *
 * Paste this into the backup sheet: Extensions -> Apps Script (docs/SHEETS_BACKUP.md has the steps).
 * The website POSTs one row per event (registered, paid online, paid cash). This script can only
 * ADD a row at the bottom. There is no code here to edit, move or delete anything, so even someone
 * holding the secret can never change or remove rows already in the sheet.
 *
 * The secret lives in Project Settings -> Script properties as ASTRA_SECRET (never in this file).
 * It must equal GOOGLE_SHEETS_BACKUP_SECRET in the website's .env.local / Vercel settings.
 */
var COLUMNS = 14; // Time, Event, Reference, Name, Phone, Program, Paid/Unpaid, Payment, Amount, College, Class, Year, Team name, Team members
var TABS = { real: "Registrations", test: "Test rows" };

function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty("ASTRA_SECRET");
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!secret || secret.length < 32 || !same(String(body.secret || ""), secret)) return reply({ ok: false, error: "forbidden" });
    var row = body.row;
    if (!Array.isArray(row) || row.length !== COLUMNS) return reply({ ok: false, error: "invalid" });
    var clean = row.map(function (v) {
      var s = String(v === null || v === undefined ? "" : v).slice(0, 1000);
      // A value starting with = + - @ would run as a formula in Sheets: store it as plain text.
      return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    });
    var lock = LockService.getScriptLock();
    lock.waitLock(15000); // two registrations at the same moment: one after the other
    try {
      SpreadsheetApp.getActive().getSheetByName(body.test ? TABS.test : TABS.real).appendRow(clean);
    } finally {
      lock.releaseLock();
    }
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: "server" });
  }
}

// Opening the web app URL in a browser shows only this (no data).
function doGet() {
  return reply({ ok: true, service: "astra-backup" });
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Compares every character, so the time taken does not hint at how much of a guess was right.
function same(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
