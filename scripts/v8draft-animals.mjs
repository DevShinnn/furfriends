/* The animals a question names, by word or by breed (v8-draft sprint, 2026-11-28; moved here from v8draft-filter.mjs so
   the v8-draft-2 prompt builder runs the same check before labeling). */
import { BREED_DB } from "../src/lib/breeds.js";
import { withEnglish } from "../src/lib/knowledge.js";

/* User's decision 2026-11-28, after a2-11361 (a golden retriever paired with a cat). Breeds: the app's breed guide
   (breeds.js, with their other names) and common breed words. */
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (list) => new RegExp(`\\b(${list.filter(Boolean).map((t) => esc(String(t).toLowerCase())).join("|")})\\b`, "i");
const breedsOf = (species) => BREED_DB.filter((b) => b.species === species).flatMap((b) => [b.name, ...(b.aka || [])]);
const DOG = /\b(dogs?|pupp(y|ies)|doggy|doggo|canine|aso|tuta)\b/i, CAT = /\b(cats?|kittens?|kitty|feline|pusa|kuting)\b/i;
const DOG_BREED = words([...breedsOf("Dog"), "retriever", "labrador", "labradoodle", "doodle", "goldendoodle", "terrier", "bulldog", "rottweiler", "husky", "shepherd",
  "spaniel", "schnauzer", "collie", "pitbull", "pit bull", "boxer", "great dane", "mastiff", "shiba", "akita", "doberman", "yorkie", "bichon", "greyhound", "malinois", "chow chow"]);
const CAT_BREED = words([...breedsOf("Cat"), "tabby", "calico"]);
export const animalsNamed = (text) => {
  const t = withEnglish(text || "");
  return { dog: DOG.test(t) || DOG_BREED.test(text || ""), cat: CAT.test(t) || CAT_BREED.test(text || "") };
};
/* True when the question names only the other animal (by word or breed) than the pet's. */
export const namesOtherAnimal = (question, species) => {
  const n = animalsNamed(question);
  return !!species && ((species === "cat" && n.dog && !n.cat) || (species === "dog" && n.cat && !n.dog));
};
