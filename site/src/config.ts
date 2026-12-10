// The ONE place for the owner's name and contacts.
// Real values live in site/.env (not in git, see .env.example); without it the build uses placeholders.
const env = import.meta.env;

export const site = {
  name: "Isatay", // first name only, chosen by the owner
  role: "Junior DevOps engineer",
  github: env.GITHUB_URL || "https://github.com/your-github", // PLACEHOLDER fallback
  email: env.CONTACT_EMAIL || "you@example.com", // PLACEHOLDER fallback
  telegram: env.CONTACT_TELEGRAM || "your_handle", // PLACEHOLDER fallback, without the @
  cv: env.CV_URL || "", // empty = no CV link shown
  recordedOn: "", // date of the real replay recording; empty = no recording yet, the page says the data is simulated (F23 fills it)
};
