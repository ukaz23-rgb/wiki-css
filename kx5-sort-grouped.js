/* jdkManiacs | 推測テーブルの左右一括ソート
 * .kx5grid 内の2表が対象。曲番と推測は表示中の表から取得する。
 * 「No.」は常に掲載順に戻す。「推測」は作曲者順を切り替える。
 */
(() => {
  'use strict';

  // 上から順にグループを表示する。作曲者の追加・順序変更はここで行う。
  // names はグループ内で逆順にできる個人名、tail はその末尾に固定する表記。
  const groups = [
    { names: ['園田', '宇仁菅', '古口'], tail: ['社内'] }, // 内製
    { names: ['神藤', '真我'], tail: ['外注'] }           // 外注
  ];
  const positions = new Map();
  groups.forEach(({ names, tail }, group) => {
    names.forEach((name, rank) => positions.set(name, { group, fixed: false, rank }));
    tail.forEach((name, rank) => positions.set(name, { group, fixed: true, rank }));
  });

  // 未登録の名前は両グループの後、空欄・不明はさらにその後にまとめる。
  function positionFor(name) {
    const known = positions.get(name);
    if (known) return known;
    const unknown = /^(?:[-—–ー－?？]+|未定|不明)?$/.test(name);
    return { group: groups.length + Number(unknown), fixed: unknown, rank: 0 };
  }
  const collate = new Intl.Collator('ja', { numeric: true });

  function readTable(disc) {
    const table = disc.querySelector('table');
    if (!table || table.tBodies.length !== 1) return null;
    const [header, ...rows] = table.rows;
    if (!header || !rows.length || header.cells.length !== 3) return null;
    const labels = Array.from(header.cells, cell => cell.textContent.trim());
    if (!/^No[.．]?$/i.test(labels[0]) || labels[1] !== '曲名' ||
        !['推測', '作曲者'].includes(labels[2])) return null;
    const body = table.tBodies[0];
    if (rows.some(row => row.parentNode !== body || row.cells.length !== 3 ||
        !/^\d+$/.test(row.cells[0].textContent.trim()))) return null;
    return { disc, header, body, rows };
  }

  // 見出しやナビ内の文字のみ更新。既存アンカー、アイコン、編集URLは維持する。
  function labelsFor(part, index, page) {
    const fields = [];
    function record(root, pattern, replacement) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const before = node.data;
        if (pattern.test(before)) fields.push({ node, before, after: before.replace(pattern, replacement) });
      }
    }
    const range = /\d+\s*[〜～~–-]\s*\d+\s*曲目/;
    const label = index === 0 ? '作曲者順・前半' : '作曲者順・後半';
    part.disc.querySelectorAll('h2,h3,h4').forEach(el => record(el, range, label));
    page.querySelectorAll('.kx5nav a[href$="#kx3tracks' + (index + 1) + '"]')
      .forEach(el => record(el, range, label));
    const number = row => row.cells[0].textContent.trim();
    const source = number(part.rows[0]) + '〜' + number(part.rows[part.rows.length - 1]);
    part.disc.querySelectorAll('a[href*="/pedit/"]').forEach(el =>
      record(el, /部分編集/, '元の ' + source + ' を部分編集'));
    return fields;
  }

  function setup(grid) {
    if (grid.hasAttribute('data-kx5-sort')) return;
    const parts = Array.from(grid.querySelectorAll('.kx5disc'), readTable);
    if (parts.length !== 2 || parts.some(part => !part)) return;
    const songs = parts.flatMap(p => p.rows).map(row => {
      const name = row.cells[2].textContent.trim();
      return { row, name, ...positionFor(name),
        no: Number(row.cells[0].textContent.trim()) };
    });
    if (new Set(songs.map(s => s.no)).size !== songs.length) return;
    const page = grid.closest('.kx5page');
    const fields = parts.flatMap((part, i) => labelsFor(part, i, page));
    const controls = [];
    let direction = 0;
    grid.setAttribute('data-kx5-sort', 'ready');

    function update() {
      for (const { node, before, after } of fields) node.data = direction ? after : before;
      for (const { cell, button, arrow, byName } of controls) {
        const active = byName === Boolean(direction);
        const next = byName
          ? '内製、外注の順にまとめ、各グループの個人名を' + (direction === 1 ? '逆順' : '指定順') + 'に並べ替え'
          : '全曲を元の曲順に戻す';
        button.title = next;
        button.setAttribute('aria-label', (byName ? '推測、' : 'No.、') + next);
        button.style.color = active ? '#007579' : 'inherit';
        arrow.textContent = byName ? (active ? (direction < 0 ? '↓' : '↑') : '↕') : (active ? '↑' : '↶');
        arrow.style.opacity = active ? '1' : '.65';
        if (active) cell.setAttribute('aria-sort', direction < 0 ? 'descending' : 'ascending');
        else cell.removeAttribute('aria-sort');
      }
    }

    function sort(byName) {
      direction = byName ? (direction === 1 ? -1 : 1) : 0;
      // 同一作曲者内は逆順時も曲番の若い順。元の配列は変更しない。
      const ordered = direction ? songs.slice().sort((a, b) =>
        a.group - b.group ||
        Number(a.fixed) - Number(b.fixed) ||
        (a.fixed ? a.rank - b.rank : direction * (a.rank - b.rank || collate.compare(a.name, b.name))) ||
        a.no - b.no
      ) : songs;
      let offset = 0;
      for (const { body, rows } of parts) {
        const fragment = document.createDocumentFragment();
        for (let i = 0; i < rows.length; i++) fragment.append(ordered[offset++].row);
        body.append(fragment);
      }
      update();
    }

    for (const { header } of parts) {
      for (const column of [0, 2]) {
        const cell = header.cells[column];
        const byName = column === 2;
        const button = document.createElement('button');
        button.type = 'button';
        button.style.cssText = 'all:unset;display:block;box-sizing:border-box;width:100%;min-height:28px;margin:-3px 0;text-align:inherit;cursor:pointer;white-space:nowrap;letter-spacing:0';
        button.addEventListener('focus', () => { if (button.matches(':focus-visible')) button.style.outline = '2px solid #008487'; });
        button.addEventListener('blur', () => { button.style.outline = ''; });
        button.textContent = cell.textContent.trim();
        const arrow = document.createElement('span');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.style.cssText = 'font: bold 12px Arial,sans-serif;margin-left:2px';
        button.append(arrow);
        button.addEventListener('click', () => sort(byName));
        cell.replaceChildren(button);
        controls.push({ cell, button, arrow, byName });
      }
    }
    update();
  }

  const start = () => document.querySelectorAll('.kx5page .kx5grid').forEach(setup);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
