// Unit tests: cast/voice-cast + person biography mapping (mock TMDB payloads).
// Run: node scripts/test_cast_person.mjs
import assert from "node:assert";
import { mapCastDetailed, mapPersonPayload, splitVoice } from "../src/lib/cast.ts";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };

ok("splitVoice strips (voice) suffix", () => {
  assert.deepEqual(splitVoice("Monkey D. Luffy (voice)"), { character: "Monkey D. Luffy", isVoice: true });
  assert.deepEqual(splitVoice("Walter White"), { character: "Walter White", isVoice: false });
  assert.deepEqual(splitVoice(undefined), { character: "", isVoice: false });
});

ok("castDetailed: order, photos, voice flag, dedupe, cap", () => {
  const cast = mapCastDetailed([
    { id: 2, name: "Aaron Paul", character: "Jesse Pinkman", profile_path: "/ap.jpg", known_for_department: "Acting", order: 1 },
    { id: 1, name: "Bryan Cranston", character: "Walter White", profile_path: "/bc.jpg", known_for_department: "Acting", order: 0 },
    { id: 1, name: "Bryan Cranston", character: "Walter White", order: 5 },
    { id: 3, name: "Mayumi Tanaka", character: "Monkey D. Luffy (voice)", order: 2 },
    { name: "", order: 3 },
  ]);
  assert.equal(cast.length, 3);
  assert.equal(cast[0].name, "Bryan Cranston");
  assert.equal(cast[0].character, "Walter White");
  assert.equal(cast[0].profileUrl, "https://image.tmdb.org/t/p/w185/bc.jpg");
  assert.equal(cast[2].character, "Monkey D. Luffy");
  assert.equal(cast[2].isVoice, true);
  assert.equal(cast[2].profileUrl, undefined);
});

const personPayload = {
  id: 17419,
  name: "Bryan Cranston",
  biography: "Bryan Lee Cranston is an American actor.",
  birthday: "1956-03-07",
  deathday: null,
  place_of_birth: "Hollywood, California, USA",
  known_for_department: "Acting",
  profile_path: "/bc.jpg",
  popularity: 42.5,
  also_known_as: ["Bryan Lee Cranston"],
  combined_credits: {
    cast: [
      { id: 1396, media_type: "tv", name: "Breaking Bad", character: "Walter White", poster_path: "/bb.jpg", first_air_date: "2008-01-20", genre_ids: [18, 80], adult: false, vote_average: 8.9, popularity: 300 },
      { id: 1396, media_type: "tv", name: "Breaking Bad", character: "Heisenberg", poster_path: "/bb.jpg", first_air_date: "2008-01-20", genre_ids: [18, 80], adult: false, vote_average: 8.9, popularity: 300 },
      { id: 999, media_type: "movie", title: "Adult Film", character: "X", genre_ids: [18], adult: true, popularity: 500 },
      { id: 862, media_type: "movie", title: "Family Movie", character: "Dad (voice)", genre_ids: [10751, 16], adult: false, release_date: "2020-05-01", popularity: 100 },
      { id: 555, media_type: "person", name: "Not a title", popularity: 999 },
    ],
  },
};

ok("person: biography fields + filmography dedupe/merge", () => {
  const p = mapPersonPayload(personPayload, "adult");
  assert.equal(p.name, "Bryan Cranston");
  assert.match(p.biography, /American actor/);
  assert.equal(p.birthday, "1956-03-07");
  assert.equal(p.placeOfBirth, "Hollywood, California, USA");
  assert.equal(p.profileUrl, "https://image.tmdb.org/t/p/w500/bc.jpg");
  const bb = p.filmography.find((f) => f.titleId === "tmdb-tv-1396");
  assert.ok(bb);
  assert.equal(bb.character, "Walter White / Heisenberg");
  assert.equal(bb.year, 2008);
  assert.equal(bb.kind, "tv");
  assert.ok(!p.filmography.some((f) => f.name === "Not a title"));
});

ok("person filmography age-filtered: teen drops adult, kids strictly family", () => {
  const teen = mapPersonPayload(personPayload, "teen");
  assert.ok(!teen.filmography.some((f) => f.name === "Adult Film"));
  assert.ok(teen.filmography.some((f) => f.name === "Breaking Bad"));
  const kids = mapPersonPayload(personPayload, "kids");
  assert.deepEqual(kids.filmography.map((f) => f.name), ["Family Movie"]);
  assert.equal(kids.filmography[0].isVoice, true);
  assert.equal(kids.filmography[0].character, "Dad");
});

ok("filmography: talk/news/reality Self credits sort after scripted roles", () => {
  const p = mapPersonPayload({
    id: 17419, name: "Bryan Cranston",
    combined_credits: { cast: [
      { id: 59941, media_type: "tv", name: "The Tonight Show Starring Jimmy Fallon", character: "Self - Guest", genre_ids: [10767], popularity: 900 },
      { id: 45789, media_type: "tv", name: "Conan", character: "Himself", genre_ids: [10767, 35], popularity: 800 },
      { id: 1396, media_type: "tv", name: "Breaking Bad", character: "Walter White", genre_ids: [18, 80], popularity: 300 },
      { id: 1399, media_type: "tv", name: "Some Reality Show", character: "Host", genre_ids: [10764], popularity: 700 },
      { id: 862, media_type: "movie", title: "Family Movie", character: "Dad (voice)", genre_ids: [10751, 16], popularity: 100 },
      { id: 1400, media_type: "tv", name: "Evening News", character: "Self", genre_ids: [10763], popularity: 950 },
    ] },
  }, "adult");
  assert.deepEqual(p.filmography.map((f) => f.name), [
    "Breaking Bad", "Family Movie",
    "Evening News", "The Tonight Show Starring Jimmy Fallon", "Conan", "Some Reality Show",
  ]);
});

ok("filmography: all-talk person keeps popularity order (never emptied)", () => {
  const p = mapPersonPayload({
    id: 1, name: "Talk Host",
    combined_credits: { cast: [
      { id: 10, media_type: "tv", name: "Show A", character: "Host", genre_ids: [10767], popularity: 50 },
      { id: 11, media_type: "tv", name: "Show B", character: "Self", genre_ids: [10767], popularity: 90 },
    ] },
  }, "adult");
  assert.deepEqual(p.filmography.map((f) => f.name), ["Show B", "Show A"]);
});

console.log(`\n${n}/${n} cast/person tests passed`);
