function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function filterStudies(items, query) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return items.filter(item => {
    const text = normalize([item.paciente, item.estudios, item.medico, item.id_examen].join(' '));
    return terms.every(term => text.includes(term));
  });
}

module.exports = { filterStudies };
