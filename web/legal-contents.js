/* Build navigation from the actual legal headings; the legal copy remains in HTML. */
(function () {
  'use strict';
  var main = document.querySelector('.legal-document main');
  if (!main) return;
  var headings = Array.prototype.slice.call(main.querySelectorAll('section > h2'));
  if (!headings.length) return;
  var nav = document.createElement('nav');
  nav.className = 'legal-contents';
  nav.setAttribute('aria-label', 'On this page');
  var title = document.createElement('h2');
  title.textContent = 'On this page';
  nav.appendChild(title);
  var list = document.createElement('ol');
  headings.forEach(function (heading, index) {
    if (!heading.id) heading.id = 'section-' + (index + 1);
    var item = document.createElement('li');
    var link = document.createElement('a');
    link.href = '#' + heading.id;
    link.textContent = heading.textContent;
    item.appendChild(link);
    list.appendChild(item);
  });
  nav.appendChild(list);
  main.insertBefore(nav, main.firstChild);
})();
