/** First-run welcome sheet. */
import { saveMeta, state } from '../store.js';
import { $ } from '../util/dom.js';
import { openSettings } from './settings.js';
import { afterSheetCloses, closeSheet, openSheet } from './sheets.js';

const BODY = `
  <div class="card" style="line-height:1.75">
    1️⃣ <b>מורים</b> – כל מורה מקבל צבע משלו (⚙ הגדרות)<br>
    2️⃣ <b>תלמידים</b> – אחד אחד, או רשימה שלמה בהדבקה (⚙ הגדרות)<br>
    3️⃣ <b>שיעור חדש</b> – הכפתור הצבעוני, נגיעה בשעה ריקה, או לחיצה ארוכה וגרירה. בשיעור בוחרים מורה ומשייכים תלמידים<br>
    👤 <b>סינון</b> – הכפתור למעלה מציג רק את הלו״ז של תלמיד אחד או של מורה אחד<br>
    ⏰ <b>התנגשויות</b> – אזהרה כשאותו תלמיד או אותו מורה משובצים פעמיים באותה שעה<br>
    🔁 <b>שיעורים חוזרים</b> – כל שבוע, כל שבועיים, או סירוגין
  </div>
  <div class="btns"><button class="btn pri" id="w-t">להוסיף מורים ותלמידים</button></div>
  <div class="btns"><button class="btn sm" id="w-go">אחר כך</button></div>`;

/** Shows the welcome sheet once per device. */
export function welcomeOnce() {
  const { meta } = state;
  if (meta.welcomed) return;
  meta.welcomed = 1;
  meta.firstUse = Date.now();
  saveMeta();
  openSheet('ברוך הבא ללו״ז פרטני 👋', BODY, (sheet) => {
    $('#w-t', sheet).onclick = () => {
      closeSheet();
      afterSheetCloses(openSettings);
    };
    $('#w-go', sheet).onclick = () => closeSheet();
  });
}
