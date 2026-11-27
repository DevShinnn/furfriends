/* v8 groundwork (A5, not in the app yet): the profile template.

   v8 plan, reply rule 5: pet details come only from the profile and the health log, and nothing is said about a
   detail that's missing. These lines are made by code from the pet record (the same fields as the Supabase pets
   table: name, species, breed, gender, ageYears, ageMonths, weight, medical), so the live guard can accept them
   word for word:
     "Mochi is a 4-month-old female Puspin cat."      (only the parts the record has)
     "Bantay is a 3-year-old male Aspin dog, neutered."
     "She weighs 1.8 kg."
   Spayed or neutered: the pet record has no such field, so it's said only when the health log has a surgery that
   says so (spay, neuter, castration, kapon). Without one, nothing is said: "not spayed" would be a guess about a
   missing detail. (The plan's example "not spayed" can't be made from today's records.)
   The health-log entries that matter for a question are added by the existing pet notes (petNotes.js), not here. */
const FIXED = /\b(spay\w*|neuter\w*|castrat\w*|kapon|kinapon)\b/i;
const VAGUE_BREED = /^(mixed|mixed breed|mix|unknown|other|none|n\/a|-)$/i;

const sexOf = (pet) => (/^f/i.test(pet.gender || "") ? "female" : /^m/i.test(pet.gender || "") ? "male" : null);

function ageWords(pet) {
  const y = Number(pet.ageYears) || 0, m = Number(pet.ageMonths) || 0;
  return y ? `${y}-year-old` : m ? `${m}-month-old` : null;
}

// "an 8-year-old", "an 11-month-old", "an 18-year-old", "an Aspin"; "a 3-year-old", "a male".
const article = (words) => (/^(8|11|18|8\d)\b|^[aeiou]/i.test(words) ? "an" : "a");

export function profileLines(pet) {
  if (!pet?.name) return [];
  const sex = sexOf(pet);
  const species = /^(dog|cat)$/i.test(pet.species || "") ? pet.species.toLowerCase() : null;
  const breed = pet.breed && !VAGUE_BREED.test(pet.breed.trim()) ? pet.breed.trim() : null;
  const words = [ageWords(pet), sex, breed, species || (breed ? null : "pet")].filter(Boolean).join(" ");
  const fixed = (pet.medical || []).some((r) => r.type === "Surgery" && FIXED.test(r.title || ""));
  const lines = [`${pet.name} is ${article(words)} ${words}${fixed ? (sex === "female" ? ", spayed" : ", neutered") : ""}.`];
  const kg = Number(pet.weight);
  if (kg > 0) lines.push(`${sex === "female" ? "She" : sex === "male" ? "He" : pet.name} weighs ${kg} kg.`);
  return lines;
}
