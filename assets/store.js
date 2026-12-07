import { addDays, dateKey, fromKey, weekStart } from './dates.js';

export const storageKey = 'unitak.v1';
export const unclassifiedEventType = { id: '', name: '未分類', color: '#8d9fb7' };
const colorPalette = [
  ['#5d95ed', '薄い青（既定）'], ['#55a571', '緑'], ['#d5a028', '黄'],
  ['#9774cc', '紫'], ['#d47197', 'ピンク'], ['#747981', 'グレー'],
];
export const defaultSlotColor = colorPalette[0][0];
const taskRetentionMs = 48 * 60 * 60 * 1000;
const defaultPeriodTimes = [
  ['09:00', '10:30'], ['10:45', '12:15'], ['13:00', '14:30'],
  ['14:45', '16:15'], ['16:30', '18:00'], ['18:10', '19:40'],
];
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const minutesPerDay = 24 * 60;

export function itemColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '';
}

export function classNames(slots) {
  return [...new Set(slots.map(slot => slot.name))].sort((a, b) => a.localeCompare(b, 'ja'));
}

export function classRoom(slots, name) {
  return slots.find(slot => slot.name === name)?.room ?? '';
}

export function applyClassColor(slots, entry, previous, colorChanged) {
  if (colorChanged) {
    for (const slot of slots) {
      if (slot.name === entry.name) slot.color = entry.color;
    }
    return entry.color;
  }
  const sameClass = previous?.name === entry.name ? previous : slots.find(slot => slot.name === entry.name);
  return sameClass ? itemColor(sameClass.color) : entry.color;
}

function colorOptions(additional) {
  const options = new Map(colorPalette);
  for (const value of additional) {
    const color = itemColor(value);
    if (color && !options.has(color)) options.set(color, color.toUpperCase());
  }
  return [...options];
}

export function slotColorOptions(data) {
  return colorOptions([...data.settings.classColors, ...data.slots.map(slot => slot.color)]);
}

export function eventTypeColorOptions(data) {
  return colorOptions(data.eventTypes.map(type => type.color));
}

export function eventTypeFor(types, id) {
  return types.find(type => type.id === id) || unclassifiedEventType;
}

function periodTimeError(times) {
  if (!Array.isArray(times) || times.length !== defaultPeriodTimes.length) return 'すべての時限の時刻を入力してください。';
  for (const [index, pair] of times.entries()) {
    const period = index + 1;
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(time => typeof time === 'string' && clockTime.test(time))) {
      return `${period}限の開始・終了時刻を入力してください。`;
    }
    const [start, end] = pair;
    if (start >= end) return `${period}限の終了時刻は開始時刻より後にしてください。`;
    if (index > 0 && start < times[index - 1][1]) return `${period}限の開始時刻が${index}限の終了時刻より前になっています。`;
  }
  return '';
}

function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(minutes) {
  return [Math.floor(minutes / 60), minutes % 60].map(value => String(value).padStart(2, '0')).join(':');
}

export function periodRulesFromTimes(times) {
  const gaps = times.slice(1).map(([start], index) => timeToMinutes(start) - timeToMinutes(times[index][1]));
  const lunchMinutes = Math.max(...gaps);
  const lunchIndex = gaps[1] === lunchMinutes ? 1 : gaps.indexOf(lunchMinutes);
  return {
    start: times[0][0], duration: timeToMinutes(times[0][1]) - timeToMinutes(times[0][0]),
    breakMinutes: gaps.find((_, index) => index !== lunchIndex), lunchMinutes, lunchAfter: lunchIndex + 1,
  };
}

export function calculatePeriodTimes({ start, duration, breakMinutes, lunchMinutes, lunchAfter }) {
  if (!clockTime.test(start)) return { error: '1限の開始時刻を入力してください。' };
  if (!Number.isInteger(duration) || duration < 1) return { error: '授業時間は1分以上の整数で入力してください。' };
  if (![breakMinutes, lunchMinutes].every(value => Number.isInteger(value) && value >= 0)) {
    return { error: '休み時間と昼休みは0分以上の整数で入力してください。' };
  }
  const count = defaultPeriodTimes.length;
  if (!Number.isInteger(lunchAfter) || lunchAfter < 1 || lunchAfter >= count) return { error: '昼休みを入れる時限を選択してください。' };

  const times = [];
  let current = timeToMinutes(start);
  for (let period = 1; period <= count; period++) {
    const end = current + duration;
    if (end >= minutesPerDay) return { error: '最終時限の終了が翌日になります。開始時刻や時間の長さを調整してください。' };
    times.push([minutesToTime(current), minutesToTime(end)]);
    current = end + (period === lunchAfter ? lunchMinutes : breakMinutes);
  }
  return { times };
}

export function initialData(now = new Date()) {
  const today = now.getDay();
  return {
    version: 1, tasks: [], events: [], slots: [], eventTypes: [],
    settings: { weekends: today === 0 || today === 6, periodTimes: structuredClone(defaultPeriodTimes), periodRules: null, classColors: [] },
  };
}

export function createRepository(storage, now = () => new Date()) {
  const initial = initialData(now());
  let legacyCompletionTime;
  return {
    load() {
      const raw = storage.getItem(storageKey);
      if (!raw) return structuredClone(initial);
      const data = JSON.parse(raw);
      if (data.version !== 1 || !['tasks', 'events', 'slots'].every(key => Array.isArray(data[key]))) {
        throw new Error('保存データの形式を読み込めません。');
      }
      const { weekends, periodTimes, periodRules, classColors } = { ...initial.settings, ...data.settings };
      // 時限の時刻を持たない保存データも、既存の授業を保ったまま開く。
      const settings = {
        weekends,
        periodTimes: periodTimeError(periodTimes) ? structuredClone(defaultPeriodTimes) : periodTimes,
        periodRules: periodRules && !calculatePeriodTimes(periodRules).error ? periodRules : null,
        classColors: Array.isArray(classColors) ? [...new Set(classColors.map(itemColor).filter(Boolean))] : [],
      };
      // 旧版で講義IDを使っていた授業や課題を、保存済みの名前から復元する。
      const legacyCourses = new Map((Array.isArray(data.courses) ? data.courses : []).map(course => [course.id, course]));
      const withClassName = ({ courseId, ...entry }) => ({ ...entry, className: entry.className ?? legacyCourses.get(courseId)?.name ?? '' });
      const slots = data.slots.map(({ courseId, ...slot }) => {
        if (slot.name) return slot;
        const course = legacyCourses.get(courseId);
        return { ...slot, name: course?.name || '授業', room: slot.room || course?.room || '' };
      });
      const tasks = data.tasks.map(withClassName);
      const missingCompletionTimes = tasks.filter(task => task.done && !Number.isFinite(task.completedAt));
      if (missingCompletionTimes.length) {
        // 旧版に完了日時がない場合は、更新版で初めて読み込んだ時刻を起点にする。
        legacyCompletionTime ??= now().getTime();
        for (const task of missingCompletionTimes) task.completedAt = legacyCompletionTime;
      }
      const eventTypes = (Array.isArray(data.eventTypes) ? data.eventTypes : [])
        .filter(type => type?.id && type.name)
        .map(type => ({ ...type, color: itemColor(type.color) || defaultSlotColor }));
      const normalized = { ...data, tasks, events: data.events.map(withClassName), slots, settings, eventTypes };
      if (missingCompletionTimes.length) {
        try {
          storage.setItem(storageKey, JSON.stringify(normalized));
        } catch {
          // 書き込みが制限されていても、読み取れたデータは表示する。
        }
      }
      return normalized;
    },
    save(data) {
      storage.setItem(storageKey, JSON.stringify(data));
    },
  };
}

export function taskCompletion(previous, done, now = Date.now()) {
  const priorTime = previous?.done && Number.isFinite(previous.completedAt) ? previous.completedAt : now;
  return { done, completedAt: done ? priorTime : null };
}

export function taskVisibility(tasks, now) {
  let nextExpiry = Infinity;
  const visible = tasks.filter(task => {
    // 提出日は日付のみなので、翌日の午前0時から48時間を数える。
    const duePassedAt = addDays(fromKey(task.due), 1).getTime();
    const dueExpiry = Number.isFinite(duePassedAt) ? duePassedAt + taskRetentionMs : Infinity;
    const completionExpiry = task.done && Number.isFinite(task.completedAt) ? task.completedAt + taskRetentionMs : Infinity;
    const expiresAt = Math.min(dueExpiry, completionExpiry);
    if (expiresAt <= now) return false;
    nextExpiry = Math.min(nextExpiry, expiresAt);
    return true;
  });
  return { tasks: visible, nextExpiry };
}

export function taskStatus(task, today) {
  if (task.done) return ['完了', 'green'];
  if (task.due < today) return ['期限超過', 'red'];
  if (task.due === today) return ['今日', 'red'];
  return ['未完了', 'blue'];
}

export function orderedTasks(tasks) {
  return [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due) || a.title.localeCompare(b.title, 'ja'));
}

export function calendarEntries(data) {
  const types = new Map(data.eventTypes.map(type => [type.id, type]));
  return [
    ...data.tasks.map(task => ({ ...task, date: task.due, kind: 'task', type: 'task', time: '' })),
    ...data.events.map(event => {
      const type = types.get(event.type) || unclassifiedEventType;
      return { ...event, kind: 'event', type: type.id, typeName: type.name, typeColor: type.color };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title, 'ja'));
}

export function thisWeekEntries(data, now) {
  const start = weekStart(now);
  const first = dateKey(start);
  const last = dateKey(addDays(start, 6));
  return calendarEntries(data).filter(entry => entry.date >= first && entry.date <= last);
}

export function removeRecord(data, collection, id) {
  data[collection] = data[collection].filter(item => item.id !== id);
}

export function removeEventType(data, id) {
  if (!data.eventTypes.some(type => type.id === id)) return false;
  removeRecord(data, 'eventTypes', id);
  for (const event of data.events) {
    if (event.type === id) event.type = unclassifiedEventType.id;
  }
  return true;
}
