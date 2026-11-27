export function setupHelp() {
  const dialog = document.getElementById('helpDialog'), search = document.getElementById('helpSearch');
  const topics = [...dialog.querySelectorAll('[data-help-topic]')];
  const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const text = new Map(topics.map(topic => [topic,normalize(topic.textContent)]));
  let previousOpen;
  const filter = () => {
    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
    if (terms.length && !previousOpen) previousOpen = new Map(topics.map(topic => [topic,topic.open]));
    let count = 0;
    for (const topic of topics) {
      topic.hidden = !terms.every(term => text.get(topic).includes(term));
      if (!topic.hidden) count++;
      if (terms.length) topic.open = !topic.hidden;
      else if (previousOpen) topic.open = previousOpen.get(topic);
    }
    if (!terms.length) previousOpen = undefined;
    document.getElementById('helpEmpty').hidden = count > 0;
    document.getElementById('helpResults').textContent = terms.length ? `${count} de ${topics.length} temas coinciden con tu búsqueda.` : `${topics.length} temas · Abre un apartado o busca una función.`;
  };
  const open = () => {
    if (dialog.open) return;
    search.value = ''; filter(); dialog.showModal();
    document.getElementById('helpContent').scrollTop = 0; search.focus({preventScroll:true});
  };
  search.addEventListener('input',filter);
  dialog.querySelectorAll('[data-help-target]').forEach(button => button.addEventListener('click',() => {
    search.value = ''; filter();
    const target = document.getElementById(button.dataset.helpTarget);
    target.open = true; target.scrollIntoView({block:'start',behavior:'instant'});
    target.querySelector('summary').focus({preventScroll:true});
  }));
  document.getElementById('helpButton').addEventListener('click',open);
  document.getElementById('closeHelp').addEventListener('click',() => dialog.close());
  dialog.addEventListener('keydown',event => { if (event.key === 'Escape') { event.preventDefault(); dialog.close(); } });
  dialog.addEventListener('click',event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  window.addEventListener('keydown',event => { if (event.key === 'F1') { event.preventDefault(); open(); } });
  filter();
}
