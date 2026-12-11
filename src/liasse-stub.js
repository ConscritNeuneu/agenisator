// Placeholder page used by the documents that are not rendered yet: title and co-owner name.
// A real renderer replaces its stub module's body; the plumbing (page breaks, hook) stays the same.
export function renderStub(target, title, docs) {
  const h = document.createElement('h1');
  h.className = 'liasse-stub-title';
  h.textContent = title;
  const p = document.createElement('p');
  p.className = 'liasse-stub-holder';
  p.textContent = docs.holder.name;
  target.replaceChildren(h, p);
}
