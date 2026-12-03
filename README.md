# לו״ז פרטני

שיבוץ שיעורים פרטניים לאייפון: אפליקציית אינטרנט שמותקנת למסך הבית. מבוססת על OnIt.

- **מורים** – כל מורה עם צבע משלו.
- **תלמידים** – רשימה (אפשר להדביק רשימה שלמה), וכל שיעור משויך לתלמיד אחד או לקבוצה קטנה.
- **סינון** – כפתור 👤 מציג רק את הלו״ז של תלמיד אחד או מורה אחד.
- **התנגשויות** – אזהרה כשאותו תלמיד או אותו מורה משובצים פעמיים באותה שעה.
- כל המידע נשמר בטלפון בלבד. גיבוי ותזכורות במייל דרך Apps Script בחשבון הגוגל שלי (אותו סקריפט של OnIt, בפריסה נפרדת).
- הריפו מכיל רק את קוד האפליקציה, בלי מידע אישי ובלי קוד חיבור.

## Code structure

Plain HTML, CSS and JavaScript modules – no framework and no build step. GitHub Pages serves the files as they are.

```
index.html            page markup only
css/app.css           all styles
sw.js                 service worker (offline support)
js/
  main.js             wires the page together (start here)
  config.js           constants: names, storage keys, palette, reminder options
  store.js            the data, its stored format (JSDoc types), load/save/migrate
  model.js            read-only questions: teacher/student lookups, lesson titles
  recurrence.js       repeating lessons: when they occur, how to describe them
  schedule.js         what happens on a day, holiday conflicts, clashes
  lessons.js          creating, editing and deleting lessons (data only)
  todos.js            day and lesson todos (data only)
  filter.js           "show only this student/teacher"
  sync.js             backup to Google (Apps Script)
  reminders.js        builds the e-mail reminders sent through Google
  backupFile.js       backup to / restore from a JSON file
  location.js         Waze / Google Maps / Apple Maps links
  data/holidays.js    Israeli holidays 2025–2036
  util/               dates, DOM and colour helpers
  ui/                 everything that draws or handles taps
    calendar.js       month, week and day views
    gestures.js       pinch, swipe, drag to create
    viewport.js       current view, date and zoom
    sheets.js         bottom sheets, dialogs, toasts
    lessonEditor.js   the lesson sheet
    teacherEditor.js  the teacher sheet
    students.js       student sheet, bulk add, filter picker and bar
    settings.js       settings sheet
    todoList.js, todoSheet.js, dayInfo.js, banners.js, welcome.js
```

Data flows one way: UI code changes `state.data` and calls `commit()`, which saves to the phone, marks the change for Google sync and redraws the calendar.

The stored data keeps OnIt's field names (`cats` for teachers, `events` for lessons, `st` for students…), so existing backups keep working. `store.js` documents every field.

## Development

```sh
npm install          # only needed for linting/formatting
npm run serve        # http://localhost:8000
npm run lint         # ESLint
npm run format       # Prettier
```

**עדכון גרסה:** אחרי שינוי בקבצים, להעלות את `CACHE_VERSION` ב-`sw.js` כדי שהטלפון יקלוט את הגרסה החדשה. קובץ חדש ב-`js/` צריך להיכנס גם לרשימת `FILES` שם.
