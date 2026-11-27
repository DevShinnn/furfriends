/* Local test profiles for the v8 companion groundwork (src/lib/companion/). SIMULATED: made up for tests, not real
   pets or owners. Same fields as the app's pet records (Supabase pets table, its medical log and weight log). */
export const TODAY = "2026-11-27";
export const MOCHI = { id: "sim-mochi", name: "Mochi", species: "Cat", breed: "Puspin", gender: "Female", ageYears: 0, ageMonths: 4, weight: 1.8,
  weights: [{ date: "2026-10-01", kg: 1.2 }, { date: "2026-11-12", kg: 1.8 }], medical: [] };
// A profile weight but no logged weight: no weight line, since the day it was weighed isn't known.
export const BANTAY = { id: "sim-bantay", name: "Bantay", species: "Dog", breed: "Aspin", gender: "Male", ageYears: 3, ageMonths: 0, weight: 12,
  weights: [], medical: [{ type: "Surgery", title: "Neuter (kapon)", date: "2024-06-01" }] };
export const LOLA = { id: "sim-lola", name: "Lola", species: "Cat", breed: "Persian", gender: "Female", ageYears: 13, ageMonths: 0, weight: 4.1,
  weights: [{ date: "2025-03-03", kg: 4.1 }], medical: [{ type: "Illness", title: "Chronic kidney disease", date: "2025-02-10" }] };
export const OSCAR = { id: "sim-oscar", name: "Oscar", species: "Dog", breed: "Mixed", gender: "Male", ageYears: 8, ageMonths: 0, weight: 0, medical: [] };
// Almost nothing filled in: the template must say nothing about what's missing.
export const CHOCO = { id: "sim-choco", name: "Choco", species: "Dog", breed: "", gender: "", ageYears: 0, ageMonths: 0, weight: null, medical: [] };
export const TWO_PETS = [MOCHI, BANTAY];
