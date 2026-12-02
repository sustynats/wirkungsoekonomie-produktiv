import fs from "node:fs";

const homeFile = new URL("../../index.html", import.meta.url);
const home = fs.readFileSync(homeFile, "utf8");
const hero = /<section\b[^>]*\bhome-journey-hero\b[^>]*>[\s\S]*?<\/section>/;
const actions = /(<div class="hero-actions">[\s\S]*?)(<\/div>)/;
const action = '<a class="btn btn-secondary" href="/vision/">Vision 2040 erleben</a>';
const section = `<section class="section section-soft" id="vision-2040" aria-labelledby="vision-2040-heading">
  <p class="hero-kicker">Deutschland 2040</p>
  <h2 id="vision-2040-heading">Was wäre, wenn unsere beste Zeit noch vor uns liegt?</h2>
  <p>Wie könnte eine Gesellschaft aussehen, in der es sich wirtschaftlich lohnt, Probleme zu lösen? Die Vision verbindet bezahlbares Wohnen, gute Arbeit, wirksame Investitionen und demokratische Entscheidungen. Im Labor kannst du selbst prüfen, welche Ergebnisse sich aus den Annahmen ergeben.</p>
  <p class="home-quiet-links"><a href="/vision/">Die Vision entdecken</a><a href="/vision/dein-leben/">Dein Leben 2040</a><a href="/vision/unternehmen/">Unternehmen im Jahr 2040</a><a href="/vision/methodik/">Modelle und Belege prüfen</a></p>
</section>`;

if (!hero.test(home)) throw new Error("Missing homepage hero for Vision 2040 entry.");
const current = home.replace(hero, (block) => {
  if (block.includes(action)) return block;
  if (!actions.test(block)) throw new Error("Missing homepage actions for Vision 2040 entry.");
  return block.replace(actions, "$1"+action+"$2");
});
const existing = /<section\b[^>]*id="vision-2040"[^>]*>[\s\S]*?<\/section>/;
const html = existing.test(current)
  ? current.replace(existing, () => section)
  : current.replace(hero, (block) => block+"\n"+section);
if (html !== home) fs.writeFileSync(homeFile, html);
