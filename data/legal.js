/**
 * The policy pages Razorpay checks on a merchant's website (added 2026-12-18):
 *   /contact   Contact us
 *   /terms     Terms and conditions
 *   /privacy   Privacy policy
 *   /refunds   Cancellation and refund policy
 *   /shipping  Shipping and delivery policy (no goods are shipped: says how the pass is delivered)
 * Rendered by components/Legal/LegalPage.jsx. Edit freely.
 *
 * FACTS vs DECISIONS
 *  - Facts (what the site really collects, who processes it, how payment works) are taken from the
 *    code (lib/server/validate.js, the payment flow) and are true today.
 *  - Unconfirmed facts are "TBA" (from data/site.js): the contact email, phone and postal address.
 *    Razorpay needs real ones: fill them in data/site.js (contacts, address) before applying.
 *  - Lines marked DECIDE are DRAFT policy wording: the organisers must approve them (or change them)
 *    before the site goes live. Nothing here has been approved yet.
 */
import { site, TBA } from "@/data/site";

const orgName = site.college; // the organiser named on every page
const value = (label) => site.contacts.find((c) => c.label === label)?.value || TBA;
export const contact = {
  email: value("Email"),
  phone: value("Phone"),
  address: site.address || TBA,
};

/** "Last updated" on every page (change it whenever the text changes). */
export const LEGAL_UPDATED = "December 18, 2026";

export const legalCopy = {
  eyebrow: "ASTRA 2027",
  home: "Back to ASTRA",
  updated: "Last updated",
  nav: "Policies",
};

/** Footer links, in this order. */
export const legalLinks = [
  { href: "/contact", label: "Contact us" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds" },
  { href: "/shipping", label: "Delivery" },
];

/**
 * Each page: { title, description (meta), intro, sections: [{ heading, body: [paragraphs], list?: [items] }] }.
 */
export const legalPages = {
  contact: {
    title: "Contact us",
    description: "How to reach the ASTRA 2027 organisers at Don Bosco College, Mampetta.",
    intro: `ASTRA 2027 is organised by ${orgName}. For questions about registration, payments or refunds, reach us here.`,
    sections: [
      {
        heading: "Organiser",
        list: [`Name: ${orgName}`, `Address: ${contact.address}`, `Email: ${contact.email}`, `Phone: ${contact.phone}`],
      },
      {
        heading: "Fest coordinators",
        body: [site.coordinators.join(", ")],
      },
      {
        heading: "About a registration",
        body: [
          "Please include your registration reference code (it starts with AST27-) and the mobile number you registered with. You can also check your registration at any time on the Status page.",
        ],
      },
    ],
  },

  terms: {
    title: "Terms and conditions",
    description: "The terms for registering for ASTRA 2027 programs and paying the registration fee.",
    intro: `These terms apply when you use this website or register for a program at ASTRA 2027, the intercollegiate arts and technology festival organised by ${orgName} ("we", "us"). By registering, you agree to them.`,
    sections: [
      {
        heading: "The event",
        body: [
          `ASTRA 2027 takes place on ${site.facts.find((f) => f.label === "Date")?.value || TBA} at ${site.facts.find((f) => f.label === "Venue")?.value || TBA}. Each program's details, fee and rules are shown on its page on this website. Details marked TBA are not confirmed yet.`,
        ],
      },
      {
        heading: "Registration",
        body: [
          "You register one participant or team per form. The details you give must be true and complete: we use them to contact you and to check you in on the day.",
          "After you submit the form you get a reference code. Keep it: with your mobile number it shows the status of your registration on the Status page.",
        ],
      },
      {
        heading: "Fees and payment",
        body: [
          "Each program's registration fee is shown on its page and on the form before you pay. Fees are in Indian Rupees (INR).",
          "You can pay online through Razorpay (UPI, cards, net banking and other methods Razorpay offers), or pay in cash at the ASTRA registration desk. Online payments are processed by Razorpay; we never see or store your card or bank login details.",
          "Your place is confirmed only once the payment is received: online, when Razorpay confirms it; in cash, when the registration desk records it.",
        ],
      },
      {
        heading: "On the day",
        body: [
          "Show your QR pass (on your phone or as a screenshot) at the ASTRA registration desk. Each program is run by its coordinators under the rules shown on its page.",
        ],
      },
      {
        heading: "Changes",
        body: [
          // DECIDE: the organisers' right to change the schedule.
          "If a program's time, venue or rules change, we will update this website. If a program is cancelled, the Cancellation and refund policy applies.",
        ],
      },
      {
        heading: "Contact",
        body: [`Questions about these terms: ${contact.email} or ${contact.phone}.`],
      },
    ],
  },

  privacy: {
    title: "Privacy policy",
    description: "What ASTRA 2027 collects when you register, why, and who processes it.",
    intro: `This policy explains what ${orgName} collects through this website for ASTRA 2027 and how it is used.`,
    sections: [
      {
        heading: "What we collect",
        body: ["When you register for a program:"],
        list: [
          "Your name, mobile number and email address",
          "Your college, course and year",
          "For team programs: the team name and your team members' names (their mobile numbers if you add them)",
          "Any extra answers a program's form asks for",
          "Payment records: the amount, the payment method and the payment reference from Razorpay. We do not receive or store your card number, UPI PIN or bank login.",
        ],
      },
      {
        heading: "Why we use it",
        list: [
          "To register you, confirm your payment and check you in on the event day",
          "To contact you about your registration or a change to your program",
          "To keep a record of registrations and payments for the organisers",
        ],
        body: ["We do not sell your data or use it for advertising."],
      },
      {
        heading: "Who processes it",
        body: ["Only the ASTRA organisers can see registrations. These services store or process data for us:"],
        list: [
          "Supabase: the database that stores registrations",
          "Vercel: hosts this website",
          "Razorpay: processes online payments",
          "Google: a backup copy of registrations (Google Sheets), and the map in the footer (Google Maps, loaded only when you scroll to it)",
        ],
      },
      {
        heading: "Security",
        body: [
          "Registrations are stored on our server's database and are never sent to your browser except your own status, which needs your reference code and mobile number. Your IP address is recorded with each request to limit abuse.",
        ],
      },
      {
        heading: "Cookies and storage",
        body: [
          "The public website sets no tracking or advertising cookies. It keeps small notes in your browser for the current visit only (for example, whether the intro has already played).",
        ],
      },
      {
        heading: "How long we keep it",
        // DECIDE: how long registrations are kept after the event.
        body: [`Registration records are kept for: ${TBA}.`],
      },
      {
        heading: "Your choices",
        body: [`To see, correct or delete your registration details, contact us at ${contact.email} with your reference code.`],
      },
    ],
  },

  refunds: {
    title: "Cancellation and refund policy",
    description: "When ASTRA 2027 registration fees are refunded and how.",
    intro: "This policy covers registration fees paid for ASTRA 2027 programs, online (Razorpay) or in cash at the registration desk.",
    sections: [
      {
        heading: "If we cancel a program",
        // DECIDE
        body: ["If the organisers cancel a program or the event, the registration fee for it is refunded in full."],
      },
      {
        heading: "If you cancel",
        // DECIDE: the organisers' choice. A common rule for fests is shown; change it if needed.
        body: ["Registration fees are not refundable once paid if you cancel or do not attend, except as described on this page."],
      },
      {
        heading: "Payment problems",
        body: [
          "If you were charged twice for the same registration, or money left your account but the registration does not show as paid, contact us with your reference code. After we check it with Razorpay, the extra or failed amount is refunded in full.",
        ],
      },
      {
        heading: "How refunds are paid",
        body: [
          "Online payments are refunded through Razorpay to the same account or card you paid with. Cash payments are refunded at the registration desk or as the organisers arrange with you.",
          // DECIDE: the number of working days.
          `We start an approved refund within ${TBA} working days. Your bank may take a few more days to show it.`,
        ],
      },
      {
        heading: "How to ask for a refund",
        body: [`Email ${contact.email} or call ${contact.phone} with your reference code (AST27-…) and the mobile number you registered with.`],
      },
    ],
  },

  shipping: {
    title: "Shipping and delivery policy",
    description: "How your ASTRA 2027 registration and pass are delivered. No physical goods are shipped.",
    intro: "ASTRA 2027 sells registrations for festival programs. Nothing is shipped to you.",
    sections: [
      {
        heading: "What you receive",
        body: [
          "As soon as you register you get a reference code on screen. Once your payment is confirmed, your QR pass is shown on screen and on the Status page (reference code + mobile number). Take a screenshot of it.",
          "If you choose to pay in cash, you get a cash pass straight away; your place is confirmed when you pay at the ASTRA registration desk.",
        ],
      },
      {
        heading: "Where the service is delivered",
        body: [
          `The programs take place in person at ${site.facts.find((f) => f.label === "Venue")?.value || TBA} on ${site.facts.find((f) => f.label === "Date")?.value || TBA}.`,
        ],
      },
      {
        heading: "Did not get your pass?",
        body: [`Check the Status page first. If it is still missing, contact us at ${contact.email} or ${contact.phone} with your reference code.`],
      },
    ],
  },
};
