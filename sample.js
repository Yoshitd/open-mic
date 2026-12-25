// What the preview shows outside the installed app. No real people.
import { countWords } from './text.js';
const SAID = [
  [12, 'cursor', 'Добави тест за случая, в който файлът липсва, и после оправи съобщението за грешка.'],
  [47, 'journal', 'Днес най-после разбрах защо собствените вектори са важни. Помогна ми да си ги представя като посоки, които матрицата само разтяга.\n\nУтре искам да реша пет задачи и чак тогава да гледам следващата лекция.'],
  [95, 'cursor', 'The second cut of the trailer is too slow. Drop the shot of the empty corridor and start on the door.'],
  [60 * 26, 'copy', 'Мляко, хляб, батерии за микрофона и подарък за Secret Santa.'],
  [60 * 29, 'cursor', 'Could you review the parser branch today? The only open question is how it treats an empty line at the end of the file.'],
  [60 * 51, 'journal', 'Легнах късно, но сцената с коридора стана. Светлината от прозореца свърши повече работа от двете лампи.'],
];
export const sampleHistory = () => SAID.map(([minutes, target, text], i) => ({
  id: `sample-${i}`, at: new Date(Date.now() - minutes * 60_000).toISOString(), text, raw: null, target, words: countWords(text), saved: target === 'journal' ? 'sample' : null,
}));
export const sampleSettings = { lang: 'auto', words: 'Ledge, whisper.cpp, eigenvector, собствен вектор', replacements: [{ from: 'клод', to: 'Claude' }, { from: 'пул рикуест', to: 'pull request' }] };
