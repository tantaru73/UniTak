import { addDays, dateKey, dateLabel, dayDifference, monthCells, monthLabel, weekdays, weekStart } from './dates.js';
import { calendarEntries, itemColor, orderedTasks, taskStatus, thisWeekEntries, unclassifiedEventType } from './store.js';
import { icon } from './icons.js';

export const nav = {
  home: ['ホーム', 'home'], tasks: ['課題管理', 'tasks'], calendar: ['カレンダー', 'calendar'],
  timetable: ['時間割', 'timetable'],
};

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

const e = escapeHtml;
const tag = (text, tone) => `<span class="tag tone-${tone}">${e(text)}</span>`;
const empty = (message, glyph = 'archive') => `<div class="empty">${icon(glyph, 24)}<p>${message}</p></div>`;
const taskToggle = task => `<button type="button" class="task-check${task.done ? ' checked' : ''}" role="checkbox" aria-checked="${task.done}" aria-label="${e(task.title)}の完了" data-action="toggle-task" data-id="${e(task.id)}">${task.done ? icon('check', 13) : ''}</button>`;

function itemAppearance(color, baseClass = '') {
  const value = itemColor(color);
  const classes = value ? `${baseClass} has-item-color`.trim() : baseClass;
  return `${classes ? ` class="${classes}"` : ''}${value ? ` style="--item-color:${value}"` : ''}`;
}

export function button(label, action, glyph = 'plus', attrs = '', kind = 'primary') {
  return `<button type="button" class="button ${kind}" data-action="${action}" ${attrs}>${glyph ? icon(glyph, 18) : ''}<span>${e(label)}</span></button>`;
}

function heading(title, subtitle, action = '') {
  return `<div class="page-heading"><div><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${action}</div>`;
}

function cardHeading(title, glyph, action = '') {
  return `<div class="card-heading"><h2>${icon(glyph, 19)}${title}</h2>${action}</div>`;
}

function textLink(label, page, query = '') {
  return `<a class="text-link" href="#${page}${query}">${label}</a>`;
}

export function sidebar(page) {
  const item = ([key, [label, glyph]]) => `<a href="#${key}" class="nav-link${page === key ? ' active' : ''}"${page === key ? ' aria-current="page"' : ''}>${icon(glyph, 19)}<span>${label}</span></a>`;
  return `<a class="brand" href="#home"><span class="brand-icon">${icon('logo', 25)}</span><strong class="brand-text">UniTak</strong></a>
    <nav class="navigation" aria-label="メイン">${Object.entries(nav).map(item).join('')}</nav>`;
}

export function topbar(page, today, menuOpen) {
  return `<div class="crumb"><button type="button" class="icon-button menu-toggle" data-action="menu" aria-label="メニュー" aria-controls="sidebar" aria-expanded="${menuOpen}">${icon('menu', 22)}</button>${icon(nav[page][1], 18)}<span>${nav[page][0]}</span></div><time class="top-date" datetime="${today}">${dateLabel(today, { year: true })}</time>`;
}

function kpi(label, count, caption, href) {
  return `<a class="kpi card" href="${href}"><span class="kpi-label">${label}</span><span class="kpi-value">${count}<small>件</small></span><span class="kpi-caption">${caption}</span></a>`;
}

function deadlineLabel(task, today) {
  const days = dayDifference(task.due, today);
  if (days < 0) return tag('期限超過', 'red');
  if (days === 0) return tag('今日まで', 'red');
  if (days < 3) return tag(`あと${days}日`, 'amber');
  return tag(`あと${days}日`, 'slate');
}

function dashboardTasks(tasks, today) {
  if (!tasks.length) return empty('未完了の課題はありません。', 'checkCircle');
  return `<div class="table-scroll"><table class="task-table dashboard-table"><thead><tr><th scope="col">課題名</th><th scope="col">提出期限</th><th scope="col">残り日数</th></tr></thead><tbody>${tasks.map(task => `
    <tr><td><div class="task-name">${taskToggle(task)}<button class="row-title" type="button" data-action="edit-task" data-id="${e(task.id)}"><strong>${e(task.title)}</strong>${task.className ? `<small>${e(task.className)}</small>` : ''}</button></div></td><td><time datetime="${task.due}">${dateLabel(task.due)}</time></td><td>${deadlineLabel(task, today)}</td></tr>`).join('')}</tbody></table></div>`;
}

function dashboardClasses(slots, data) {
  if (!slots.length) return empty('今日の授業はありません。', 'book');
  return `<ol class="today-classes">${slots.map(slot => {
    const [start, end] = data.settings.periodTimes[slot.period - 1];
    return `<li><div class="class-time"><strong>${start}</strong><small>${end}</small></div>
      <button type="button"${itemAppearance(slot.color, 'class-entry schedule-entry')} data-action="edit-slot" data-id="${e(slot.id)}">
        <span class="class-period">${slot.period}限</span><strong>${e(slot.name)}</strong>${slot.room ? `<small>${icon('pin', 13)}${e(slot.room)}</small>` : ''}
      </button></li>`;
  }).join('')}</ol>`;
}

function eventTypeTag(name, color) {
  return `<span${itemAppearance(color, 'tag')}>${e(name)}</span>`;
}

function agenda(entries, withDate = true) {
  if (!entries.length) return empty(withDate ? '今週の予定はありません。' : 'この日の課題や予定はありません。', 'calendar');
  return `<ul class="agenda">${entries.map(entry => {
    const details = [entry.time, entry.className, entry.done ? '完了' : ''].filter(Boolean).map(e).join(' ・ ');
    const label = entry.kind === 'task' ? tag('課題', 'blue') : eventTypeTag(entry.typeName, entry.typeColor);
    return `<li><button type="button" class="agenda-row" data-action="edit-${entry.kind}" data-id="${e(entry.id)}">${withDate ? `<time datetime="${entry.date}" class="agenda-date">${dateLabel(entry.date)}</time>` : ''}<span class="agenda-title"><strong>${e(entry.title)}</strong>${details ? `<small>${details}</small>` : ''}</span>${label}</button></li>`;
  }).join('')}</ul>`;
}

function miniCalendar(now, today, entries) {
  const dateSet = new Set(entries.map(entry => entry.date));
  return `<div class="mini-calendar"><div class="mini-head">${monthLabel(now)}</div><div class="mini-grid">${[1, 2, 3, 4, 5, 6, 0].map(day => `<span class="mini-weekday">${weekdays[day]}</span>`).join('')}${monthCells(now, true).map(date => {
    const key = dateKey(date);
    return `<a href="#calendar/${key}" class="mini-day${key === today ? ' today' : ''}${date.getMonth() !== now.getMonth() ? ' muted' : ''}${dateSet.has(key) ? ' has-entry' : ''}" ${key === today ? 'aria-current="date"' : ''} aria-label="${dateLabel(key)}${dateSet.has(key) ? '、登録あり' : ''}">${date.getDate()}</a>`;
  }).join('')}</div></div>`;
}

export function home(data, now) {
  const today = dateKey(now);
  const tasks = orderedTasks(data.tasks.filter(task => !task.done));
  const dueSoon = tasks.filter(task => task.due >= today && dayDifference(task.due, today) <= 2);
  const late = tasks.filter(task => task.due < today).length;
  const slots = data.slots.filter(slot => slot.weekday === now.getDay()).sort((a, b) => a.period - b.period);
  const weekEntries = thisWeekEntries(data, now);
  const events = weekEntries.filter(entry => entry.kind === 'event');
  const weekDeadlines = weekEntries.filter(entry => entry.kind === 'task' && !entry.done).length;
  const monday = weekStart(now);
  const weekRange = `${dateLabel(dateKey(monday), { weekday: false })} 〜 ${dateLabel(dateKey(addDays(monday, 6)), { weekday: false })}`;
  return `${heading('ダッシュボード', `今週が締切の未完了課題は ${weekDeadlines} 件です。`, button('課題を追加', 'new-task'))}
  <div class="kpi-grid">
    ${kpi('未完了の課題', tasks.length, late ? `期限超過 ${late}件` : '期限超過なし', '#tasks/open')}
    ${kpi('期限が近い課題', dueSoon.length, '今日から2日以内', '#tasks/soon')}
    ${kpi('完了済みの課題', data.tasks.length - tasks.length, `全${data.tasks.length}件の課題`, '#tasks/done')}
    ${kpi('今日の授業', slots.length, dateLabel(today), '#timetable')}
  </div>
  <div class="dashboard-grid">
    <section class="card dashboard-card">${cardHeading('提出期限が近い課題', 'tasks', textLink('すべての課題', 'tasks'))}${dashboardTasks(tasks.slice(0, 5), today)}</section>
    <section class="card dashboard-card">${cardHeading('今日の授業', 'timetable', textLink('時間割を見る', 'timetable'))}${dashboardClasses(slots, data)}</section>
    <section class="card dashboard-card">${cardHeading('今週の予定', 'calendar', `<span class="card-meta">${weekRange}</span>`)}${agenda(events)}</section>
    <section class="card dashboard-card">${cardHeading('今月のカレンダー', 'calendar', textLink('カレンダーを開く', 'calendar'))}${miniCalendar(now, today, calendarEntries(data))}</section>
  </div>`;
}

export const taskFilters = { all: 'すべて', open: '未完了', soon: '期限が近い', done: '完了' };

export function matchesTask(task, filter, query, today) {
  const days = dayDifference(task.due, today);
  if (filter === 'open' && task.done) return false;
  if (filter === 'done' && !task.done) return false;
  if (filter === 'soon' && (task.done || days < 0 || days > 2)) return false;
  const text = `${task.title} ${task.className || ''} ${task.notes || ''}`;
  return text.toLocaleLowerCase('ja').includes(query.trim().toLocaleLowerCase('ja'));
}

function tasksTable(tasks, today) {
  if (!tasks.length) return empty('表示できる課題がありません。', 'tasks');
  return `<div class="table-scroll"><table class="task-table full-task-table"><thead><tr><th scope="col">課題名</th><th scope="col">授業</th><th scope="col">提出期限</th><th scope="col">状態</th><th scope="col"><span class="sr-only">編集</span></th></tr></thead><tbody>${tasks.map(task => {
    const [status, tone] = taskStatus(task, today);
    const remove = task.done ? `<button type="button" class="task-delete" data-action="delete-task" data-id="${e(task.id)}" aria-label="${e(task.title)}を削除">削除</button>` : '';
    return `<tr><td><div class="task-name">${taskToggle(task)}<button class="row-title${task.done ? ' strike' : ''}" type="button" data-action="edit-task" data-id="${e(task.id)}"><strong>${e(task.title)}</strong>${task.className ? `<small class="mobile-class">${e(task.className)}</small>` : ''}</button></div></td><td class="task-class-cell">${e(task.className || '—')}</td><td><time datetime="${task.due}">${dateLabel(task.due)}</time></td><td><div class="task-status">${tag(status, tone)}${remove}</div></td><td class="task-edit-cell"><button class="icon-button" type="button" data-action="edit-task" data-id="${e(task.id)}" aria-label="${e(task.title)}を編集">${icon('edit', 17)}</button></td></tr>`;
  }).join('')}</tbody></table></div>`;
}

export function taskResults(data, today, filter, query) {
  const results = orderedTasks(data.tasks.filter(task => matchesTask(task, filter, query, today)));
  return `${tasksTable(results, today)}<div class="table-footer">${results.length}件の課題</div>`;
}

export function tasksPage(data, today, filter, query) {
  return `${heading('課題管理', '完了または期限超過から48時間が経った課題は一覧から外れます。', button('課題を追加', 'new-task'))}<section class="card">
    <div class="task-toolbar"><nav class="tabs" aria-label="課題の絞り込み">${Object.entries(taskFilters).map(([key, label]) => `<a href="#tasks/${key}"${key === filter ? ' aria-current="page" class="active"' : ''}>${label}</a>`).join('')}</nav><label class="search">${icon('search', 18)}<span class="sr-only">課題を検索</span><input id="task-search" type="search" placeholder="課題を検索" value="${e(query)}"></label></div>
    <div id="task-results" aria-live="polite">${taskResults(data, today, filter, query)}</div></section>`;
}

export function calendarPage(data, month, selected, today) {
  const byDate = new Map();
  const entries = calendarEntries(data);
  for (const entry of entries) {
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(entry);
  }
  const legendTypes = entries.some(entry => entry.kind === 'event' && entry.type === unclassifiedEventType.id)
    ? [...data.eventTypes, unclassifiedEventType] : data.eventTypes;
  return `${heading('カレンダー', '課題の提出期限、試験、その他の予定を日付ごとに確認できます。', button('予定を追加', 'new-event'))}
    <div class="calendar-layout"><section class="card calendar-card"><div class="calendar-toolbar"><div class="month-controls"><button type="button" class="icon-button" data-action="prior-month" aria-label="前の月">${icon('chevronLeft', 19)}</button><h2>${monthLabel(month)}</h2><button type="button" class="icon-button" data-action="next-month" aria-label="次の月">${icon('chevronRight', 19)}</button></div>${button('今日', 'today', '', '', 'secondary')}</div>
    <div class="calendar-grid">${[1, 2, 3, 4, 5, 6, 0].map(day => `<div class="calendar-weekday day-${day}">${weekdays[day]}</div>`).join('')}${monthCells(month).map(date => {
      const key = dateKey(date);
      const entries = byDate.get(key) || [];
      const preview = entries.slice(0, 2).map(entry => `<span${itemAppearance(entry.typeColor, 'day-entry tone-blue')}><i></i><span>${e(entry.title)}</span></span>`).join('');
      return `<button type="button" class="calendar-day${key === today ? ' today' : ''}${key === selected ? ' selected' : ''}${date.getMonth() !== month.getMonth() ? ' muted' : ''}" data-action="select-day" data-date="${key}" aria-pressed="${key === selected}" aria-label="${dateLabel(key)}、${entries.length}件"><span class="day-number">${date.getDate()}</span><span class="day-entries">${preview}${entries.length > 2 ? `<small>ほか${entries.length - 2}件</small>` : ''}</span></button>`;
    }).join('')}</div></section>
    <section class="card selected-day">${cardHeading(dateLabel(selected), 'calendar')}${agenda(byDate.get(selected) || [], false)}<div class="selected-actions">${button('この日に予定を追加', 'new-event', 'plus', '', 'secondary')}</div></section></div>
    <div class="calendar-legend">${tag('課題の締切', 'blue')}${legendTypes.map(({ name, color }) => eventTypeTag(name, color)).join('')}</div>`;
}

function timetableCell(slot, day, period) {
  const position = `${weekdays[day]}曜${period}限`;
  if (!slot) return `<td><button type="button" class="slot empty-slot" data-action="new-slot"
    data-day="${day}" data-period="${period}" aria-label="${position}に授業を追加">${icon('plus', 17)}</button></td>`;

  const roomLabel = slot.room ? `、教室 ${e(slot.room)}` : '';
  return `<td><button${itemAppearance(slot.color, 'slot schedule-entry')} type="button" data-action="edit-slot" data-id="${e(slot.id)}"
    aria-label="${position}の${e(slot.name)}を編集${roomLabel}">
    <strong>${e(slot.name)}</strong>
    ${slot.room ? `<small>${e(slot.room)}</small>` : ''}
  </button></td>`;
}

export function timetablePage(data, now) {
  const shownDays = data.settings.weekends ? [1, 2, 3, 4, 5, 6, 0] : [1, 2, 3, 4, 5];
  const slots = new Map(data.slots.map(slot => [`${slot.weekday}-${slot.period}`, slot]));
  const actions = `<div class="timetable-actions">${button('時限の時刻を変更', 'edit-period-times', '', '', 'secondary')}${button('授業を追加', 'new-slot')}</div>`;
  const today = now.getDay();
  const columns = shownDays.map(day => `<th scope="col"${day === today ? ' class="today-column"' : ''}>${weekdays[day]}曜日${day === today ? '<small>今日</small>' : ''}</th>`).join('');
  const rows = data.settings.periodTimes.map(([start, end], index) => {
    const period = index + 1;
    const cells = shownDays.map(day => timetableCell(slots.get(`${day}-${period}`), day, period)).join('');
    return `<tr><th scope="row"><strong>${period}限</strong><small>${start}<br>${end}</small></th>${cells}</tr>`;
  }).join('');
  return `<div class="timetable-page">
    ${heading('時間割', '授業のマスを押すと、授業名や表示色を変更できます。', actions)}
    <section class="card timetable-card">
      <div class="timetable-toolbar"><label class="setting-check"><input id="timetable-weekends" type="checkbox"${data.settings.weekends ? ' checked' : ''}>土日を表示</label></div>
      <div class="timetable-scroll" tabindex="0" aria-label="週間時間割">
        <table class="timetable" style="--day-count: ${shownDays.length}">
          <thead><tr><th scope="col">時限</th>${columns}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  </div>`;
}
