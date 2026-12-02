function revealSection() {
  const id = location.hash.slice(1);
  if (!id) return;
  const target = document.getElementById(id);
  const details = target?.closest("[data-vision-depth]") || target?.querySelector("[data-vision-calculator]");
  if (details && !details.open) {
    details.open = true;
    target.scrollIntoView();
  }
}

revealSection();
addEventListener("hashchange", revealSection);
