import { addDays, fromKey } from './dates.js';

export const storageKey = 'unitak.v1';
const defaultEventType = { id: 'default-task', name: '課題', color: '#d34c57' };
const completedEventType = { id: 'completed-task', name: '課題完了', color: '#55a571' };
const examEventType = { id: 'default-exam', name: '試験', color: '#d5a028' };
const previousTaskColor = '#9774cc';
const colorPalette = [
  ['#5d95ed', '薄い青（既定）'], ['#55a571', '緑'], [examEventType.color, '黄'],
  ['#9774cc', '紫'], ['#d47197', 'ピンク'], ['#747981', 'グレー'],
];
const eventTypePalette = [...colorPalette, [defaultEventType.color, '赤']];
export const defaultSlotColor = colorPalette[0][0];
const taskRetentionMs = 48 * 60 * 60 * 1000;
const periodCount = 6;
const defaultPeriodRules = { start: '09:00', duration: 95, breakMinutes: 10, lunchMinutes: 50, lunchAfter: 2 };
const previousDefaultPeriodTimes = [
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

function colorOptions(additional, palette = colorPalette) {
  const options = new Map(palette);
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
  return colorOptions(data.eventTypes.map(type => type.color), eventTypePalette);
}

export function eventTypeFor(types, id, fallbackId = defaultEventType.id) {
  return types.find(type => type.id === id) ?? types.find(type => type.id === fallbackId) ?? types[0] ?? defaultEventType;
}

export function isTaskEventType(id) {
  return id === defaultEventType.id || id === completedEventType.id;
}

function normalizeEventTypes(savedTypes, examPresetAdded) {
  const types = (Array.isArray(savedTypes) ? savedTypes : []).filter(type => type?.id && type.name);
  const addExam = !examPresetAdded && !types.some(type => type.id === examEventType.id || type.name === examEventType.name);
  const task = types.find(type => type.id === defaultEventType.id)
    ?? types.find(type => type.name === defaultEventType.name && type.id !== completedEventType.id);
  const completed = types.find(type => type.id === completedEventType.id)
    ?? types.find(type => type.name === completedEventType.name && type !== task);
  const migratedIds = new Map();
  if (task) migratedIds.set(task.id, defaultEventType.id);
  if (completed) migratedIds.set(completed.id, completedEventType.id);

  // 以前の既定色だけを赤に更新する。手動で選んだ色は引き継ぐ。
  const taskColor = itemColor(task?.color);
  const usesPreviousDefault = task?.id === defaultEventType.id && taskColor === previousTaskColor
    && completed?.id !== completedEventType.id;
  const eventTypes = [
    {
      ...defaultEventType,
      name: task?.name ?? defaultEventType.name,
      color: usesPreviousDefault ? defaultEventType.color : taskColor || defaultEventType.color,
    },
    {
      ...completedEventType,
      name: completed?.name ?? completedEventType.name,
      color: itemColor(completed?.color) || completedEventType.color,
    },
    ...(addExam ? [{ ...examEventType }] : []),
    ...types.filter(type => !migratedIds.has(type.id))
      .map(type => ({ ...type, color: itemColor(type.color) || defaultSlotColor })),
  ];
  return { eventTypes, migratedIds };
}

function periodTimeError(times) {
  if (!Array.isArray(times) || times.length !== periodCount) return 'すべての時限の時刻を入力してください。';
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
  if (!Number.isInteger(lunchAfter) || lunchAfter < 1 || lunchAfter >= periodCount) return { error: '昼休みを入れる時限を選択してください。' };

  const times = [];
  let current = timeToMinutes(start);
  for (let period = 1; period <= periodCount; period++) {
    const end = current + duration;
    if (end >= minutesPerDay) return { error: '最終時限の終了が翌日になります。開始時刻や時間の長さを調整してください。' };
    times.push([minutesToTime(current), minutesToTime(end)]);
    current = end + (period === lunchAfter ? lunchMinutes : breakMinutes);
  }
  return { times };
}

const defaultPeriodTimes = calculatePeriodTimes(defaultPeriodRules).times;

export function initialData(now = new Date()) {
  const today = now.getDay();
  return {
    version: 1, tasks: [], events: [], slots: [],
    eventTypes: [{ ...defaultEventType }, { ...completedEventType }, { ...examEventType }],
    defaultEventTypeId: defaultEventType.id,
    examPresetAdded: true,
    settings: {
      weekends: today === 0 || today === 6,
      periodTimes: structuredClone(defaultPeriodTimes), periodRules: { ...defaultPeriodRules }, classColors: [],
    },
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
      const { weekends = initial.settings.weekends, periodTimes, periodRules, classColors } = data.settings ?? {};
      const calculated = periodRules ? calculatePeriodTimes(periodRules).times : null;
      // 以前の初期値だけを更新し、保存された時限や設定は引き継ぐ。
      const usesPreviousDefaults = !calculated && JSON.stringify(periodTimes) === JSON.stringify(previousDefaultPeriodTimes);
      const useSavedTimes = !usesPreviousDefaults && !periodTimeError(periodTimes);
      const settings = {
        weekends,
        periodTimes: useSavedTimes ? periodTimes : calculated ?? structuredClone(defaultPeriodTimes),
        periodRules: calculated ? periodRules : useSavedTimes ? null : { ...defaultPeriodRules },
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
      // 旧版にだけ「試験」を補い、利用者が削除した後は再追加しない。
      const { eventTypes, migratedIds } = normalizeEventTypes(data.eventTypes, data.examPresetAdded);
      const defaultEventTypeId = defaultEventType.id;
      const previousDefaultId = migratedIds.get(data.defaultEventTypeId) ?? data.defaultEventTypeId ?? defaultEventTypeId;
      const events = data.events.map(event => {
        const typeId = migratedIds.get(event.type) ?? event.type;
        return { ...withClassName(event), type: eventTypeFor(eventTypes, typeId, previousDefaultId).id };
      });
      const normalized = { ...data, tasks, events, slots, settings, eventTypes, defaultEventTypeId, examPresetAdded: true };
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

export function calendarEntries(data) {
  const types = new Map(data.eventTypes.map(type => [type.id, type]));
  const fallback = eventTypeFor(data.eventTypes, data.defaultEventTypeId);
  return [
    ...data.tasks.map(task => {
      const preset = task.done ? completedEventType : defaultEventType;
      const type = types.get(preset.id) ?? preset;
      return { ...task, date: task.due, kind: 'task', time: '', typeName: type.name, typeColor: type.color, canComplete: true };
    }),
    ...data.events.map(event => {
      const type = types.get(event.type) ?? fallback;
      return {
        ...event,
        kind: 'event',
        type: type.id,
        typeName: type.name,
        typeColor: type.color,
        canComplete: isTaskEventType(type.id),
        done: type.id === completedEventType.id,
      };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title, 'ja'));
}

export function setCalendarCompletion(data, kind, id, done) {
  if (kind === 'task') {
    const task = data.tasks.find(entry => entry.id === id);
    if (!task) return false;
    Object.assign(task, taskCompletion(task, done));
    return true;
  }
  if (kind !== 'event') return false;
  const event = data.events.find(entry => entry.id === id);
  if (!event || !isTaskEventType(event.type)) return false;
  event.type = done ? completedEventType.id : defaultEventType.id;
  return true;
}

export function removeRecord(data, collection, id) {
  data[collection] = data[collection].filter(item => item.id !== id);
}

export function removeEventType(data, id) {
  if (isTaskEventType(id) || !data.eventTypes.some(type => type.id === id)) return false;
  removeRecord(data, 'eventTypes', id);
  data.defaultEventTypeId = eventTypeFor(data.eventTypes, data.defaultEventTypeId).id;
  for (const event of data.events) {
    if (event.type === id) event.type = data.defaultEventTypeId;
  }
  return true;
}
