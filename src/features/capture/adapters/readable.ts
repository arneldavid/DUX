import { Readability } from '@mozilla/readability';
import { textOf } from '../dom';

/** Readability's cleaned main text, then <main>/<article>, then the body (spec section 7, step 3). */
export function readMainText(doc: Document): string {
  try {
    // Readability edits the document it is given, so give it a copy.
    const article = new Readability(doc.cloneNode(true) as Document).parse();
    const text = article?.textContent?.trim();
    if (text && text.length > 200) return text;
  } catch {
    /* fall through to the next layer */
  }
  const main = doc.querySelector('main, [role="main"], article');
  const mainText = main ? textOf(main).trim() : '';
  if (mainText.length > 200) return mainText;
  return doc.body ? textOf(doc.body).trim() : '';
}
