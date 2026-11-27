/* v8 groundwork (A5, not in the app yet): the profile template.

   v8 plan, reply rule 5: pet details come only from the profile and the health log, and nothing is said about a
   detail that's missing. These lines are made by code from the pet record (the same fields as the Supabase pets
   table: name, species, breed, gender, ageYears, ageMonths, weight, medical), so the live guard can accept them
   word for word:
     "Mochi is a 4-month-old female Puspin cat."      (only the parts the record has)
     "Bantay is a 3-year-old male Aspin dog, neutered."
     "She weighed 1.8 kg on 12 November."
   Weight changes, so it's given with the day it was logged (the weight log, `weights`: user's decision 2026-11-27):
   "She weighs 1.8 kg" would be wrong for a growing kitten weighed two months ago. A weight with no logged day (the
   profile's own number) isn't said. Age is shown as the record has it (ageYears, ageMonths: typed in, not worked out
   from a birthday, so it can be out of date too; a birthday field would be a Supabase change, not decided).
   Spayed or neutered: the pet record has no such field, so it's said only when the health log has a surgery that
   says so (spay, neuter, castration, kapon). Without one, nothing is said: "not spayed" would be a guess about a
   missing detail. (The plan's example "not spayed" can't be made from today's records.)
   The health-log entries that matter for a question are added by the existing pet notes (petNotes.js), not here. */
import { todayISO } from "../utils";

const FIXED = /\b(spay\w*|neuter\w*|castrat\w*|kapon|kinapon)\b/i;
const VAGUE_BREED = /^(mixed|mixed breed|mix|unknown|other|none|n\/a|-)$/i;

const sexOf = (pet) => (/^f/i.test(pet.gender || "") ? "female" : /^m/i.test(pet.gender || "") ? "male" : null);

function ageWords(pet) {
  const y = Number(pet.ageYears) || 0, m = Number(pet.ageMonths) || 0;
  return y ? `${y}-year-old` : m ? `${m}-month-old` : null;
}

// "an 8-year-old", "an 11-month-old", "an 18-year-old", "an Aspin"; "a 3-year-old", "a male".
const article = (words) => (/^(8|11|18|8\d)\b|^[aeiou]/i.test(words) ? "an" : "a");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// "12 November", or "3 March 2025" when it isn't this year.
const dayText = (iso, today) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${String(y) === today.slice(0, 4) ? "" : ` ${y}`}`;
};

export function profileLines(pet, { today = todayISO() } = {}) {
  if (!pet?.name) return [];
  const sex = sexOf(pet);
  const species = /^(dog|cat)$/i.test(pet.species || "") ? pet.species.toLowerCase() : null;
  const breed = pet.breed && !VAGUE_BREED.test(pet.breed.trim()) ? pet.breed.trim() : null;
  const words = [ageWords(pet), sex, breed, species || (breed ? null : "pet")].filter(Boolean).join(" ");
  const fixed = (pet.medical || []).some((r) => r.type === "Surgery" && FIXED.test(r.title || ""));
  const lines = [`${pet.name} is ${article(words)} ${words}${fixed ? (sex === "female" ? ", spayed" : ", neutered") : ""}.`];
  const weighed = (pet.weights || []).filter((w) => w.date && w.date <= today && Number(w.kg) > 0).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (weighed) lines.push(`${sex === "female" ? "She" : sex === "male" ? "He" : pet.name} weighed ${Number(weighed.kg)} kg on ${dayText(weighed.date, today)}.`);
  return lines;
}
