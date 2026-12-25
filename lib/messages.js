/** What each error code from our server means to a participant. Generic on purpose. */
export const errorText = {
  invalid: "Something in the form is not right. Please check and try again.",
  invalid_phone: "Enter a valid 10-digit Indian mobile number.",
  invalid_name: "Enter your name (2 to 80 letters).",
  invalid_email: "Enter a valid email address.",
  invalid_college: "Choose your college from the list, or press \"My college is not listed\" and type its name (3 to 120 letters).",
  invalid_course: "Enter your course and year.",
  invalid_student_id: "Enter your college ID / roll number.",
  invalid_upi: "Enter the UPI ID you paid from (like name@okaxis).",
  invalid_payer: "Enter the name on the UPI account you paid from.",
  invalid_utr: "Enter the UPI transaction ID (UTR): 8 to 30 letters or digits.",
  file_too_big: "The screenshot is too big (max 3 MB).",
  file_type: "The screenshot must be a PNG, JPG or WebP image.",
  invalid_team: "Check the team: the number of members or a member's details are not valid.",
  invalid_extra: "Please answer the program questions.",
  invalid_team_name: "Enter your team name.",
  unknown_field: "The form sent something it should not. Please reload the page and try again.",
  closed: "Registration for this program is closed.",
  sold_out: "Sorry, this program is full.",
  duplicate: "This phone number is already registered for this program. If it is Unpaid and you want to change it, enter its reference code. Lost the code? Ask the coordinator.",
  not_found: "We could not find that registration. Check the reference code and phone number.",
  expired: "This registration expired. Please register again.",
  already_paid: "This registration is already paid.",
  utr_used: "That transaction ID has already been used.",
  not_paid: "The payment did not go through. Please try again.",
  bad_signature: "We could not confirm that payment. If money was taken it shows as Paid within a few minutes; otherwise please try again.",
  amount_mismatch: "The payment amount did not match the fee. The organisers will contact you.",
  payment_failed: "The payment did not go through. Please try again.",
  wrong_status: "This registration cannot take a payment right now.",
  rate_limited: "Too many attempts. Please wait a few minutes and try again.",
  unavailable: "Registration is temporarily unavailable. Please try again soon.",
  server: "Something went wrong on our side. Please try again.",
  network: "Could not reach the server. Check your connection and try again.",
};

export const messageFor = (code) => errorText[code] ?? errorText.server;

/** POST JSON (or FormData) to our API; always resolves to { ok, ... } or { ok: false, error }. */
export async function post(url, body) {
  try {
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    const r = await fetch(url, {
      method: "POST",
      headers: isForm ? undefined : { "Content-Type": "application/json" },
      body: isForm ? body : JSON.stringify(body),
    });
    const d = await r.json().catch(() => null);
    return d && typeof d.ok === "boolean" ? d : { ok: false, error: "server" };
  } catch {
    return { ok: false, error: "network" };
  }
}
